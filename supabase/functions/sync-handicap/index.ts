// Edge Function: actualiza el Handicap Index de los jugadores a partir de su matrícula.
//
// FUENTE PROVISORIA: la consulta pública de handicap de Vista Golf (no oficial,
// sin convenio). Decisión de Juan (2026-12-18) mientras se gestiona el acceso
// con la AAG. Para cambiar de fuente, reemplazar solo fetchHandicap().
//
// Modos (body JSON):
//   { "mode": "user" }   → el usuario logueado (Authorization: Bearer <su token>).
//                          Lo llama la app al registrarse.
//   { "mode": "weekly" } → tanda semanal (pg_cron, viernes). Sin auth a propósito:
//                          solo procesa perfiles no actualizados en 6 días, así que
//                          llamarla de más no genera consultas extra.
//
// Deploy: npx supabase functions deploy sync-handicap --remote=naxlfivgloocaanhwplz --no-verify-jwt --use-api --yes

import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const SOURCE = 'vistagolf';
const LOOKUP_URL = 'https://www.vistagolf.com.ar/handicap/FiltroArg.asp';
const BATCH_SIZE = 40; // por corrida semanal; el cron corre varias veces el viernes
const PAUSE_MS = 1500; // entre consulta y consulta, para no cargar la página
const USER_MIN_INTERVAL_MS = 60 * 60 * 1000; // modo 'user': como máximo una vez por hora

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
	auth: { persistSession: false, autoRefreshToken: false },
});

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function cellText(html: string): string {
	return html
		.replace(/<[^>]*>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&[a-z]+;/gi, '')
		.replace(/\s+/g, ' ')
		.trim();
}

// "12,4" → 12.4 ; "+1.2" (handicap "plus", mejor que scratch) → -1.2
function parseIndex(raw: string): number | null {
	const t = raw.replace(',', '.').trim();
	const m = t.match(/^([+-]?)(\d{1,2}(?:\.\d)?)$/);
	if (!m) return null;
	const n = parseFloat(m[2]);
	return m[1] === '+' ? -n : n;
}

/**
 * Devuelve el Handicap Index de la matrícula, null si no figura.
 * Lanza error si la página no respondió bien (para no pisar el dato con null).
 */
async function fetchHandicap(matricula: string): Promise<number | null> {
	const body = new URLSearchParams({ TxtNroMatricula: matricula, TxtApellido: '', Enviar: 'Aceptar' });
	const res = await fetch(LOOKUP_URL, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/x-www-form-urlencoded',
			'User-Agent': 'ForeGolfApp/1.0',
		},
		body,
	});
	if (!res.ok) throw new Error(`lookup HTTP ${res.status}`);
	// La página viene en Latin-1.
	const html = new TextDecoder('latin1').decode(await res.arrayBuffer());

	for (const row of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
		const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(c => cellText(c[1]));
		// Fila de resultado: Matrícula | Apellido | HCP INDEX | CLUB
		if (cells.length >= 3 && cells[0].replace(/\D/g, '') === matricula) {
			return parseIndex(cells[2]);
		}
	}
	return null;
}

async function syncProfile(profile: { id: string; matricula: string | null }) {
	const matricula = (profile.matricula ?? '').replace(/\D/g, '');
	if (!matricula) return { id: profile.id, status: 'sin_matricula' as const };
	const handicap = await fetchHandicap(matricula);
	const { error } = await admin
		.from('profiles')
		.update({ handicap, handicap_synced_at: new Date().toISOString(), handicap_source: SOURCE })
		.eq('id', profile.id);
	if (error) throw error;
	return { id: profile.id, status: handicap === null ? 'no_encontrado' as const : 'ok' as const, handicap };
}

Deno.serve(async (req) => {
	if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
	let mode = '';
	try {
		mode = (await req.json()).mode ?? '';
	} catch {
		return json({ error: 'bad_request' }, 400);
	}

	if (mode === 'user') {
		const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
		const { data: userData } = await admin.auth.getUser(token);
		if (!userData?.user) return json({ error: 'unauthorized' }, 401);
		const { data: profile } = await admin
			.from('profiles')
			.select('id, matricula, handicap, handicap_synced_at')
			.eq('id', userData.user.id)
			.maybeSingle();
		if (!profile) return json({ error: 'no_profile' }, 404);
		const last = profile.handicap_synced_at ? new Date(profile.handicap_synced_at).getTime() : 0;
		if (Date.now() - last < USER_MIN_INTERVAL_MS) {
			return json({ status: 'reciente', handicap: profile.handicap });
		}
		try {
			return json(await syncProfile(profile));
		} catch (e) {
			return json({ error: 'lookup_failed', detail: String(e) }, 502);
		}
	}

	if (mode === 'weekly') {
		const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();
		const { data: profiles, error } = await admin
			.from('profiles')
			.select('id, matricula')
			.not('matricula', 'is', null)
			.or(`handicap_synced_at.is.null,handicap_synced_at.lt.${sixDaysAgo}`)
			.limit(BATCH_SIZE);
		if (error) return json({ error: error.message }, 500);
		const results = [];
		for (const p of profiles ?? []) {
			try {
				results.push(await syncProfile(p));
			} catch (e) {
				// Si la página falla, se corta la tanda: la próxima corrida retoma.
				results.push({ id: p.id, status: 'error', detail: String(e) });
				break;
			}
			await sleep(PAUSE_MS);
		}
		return json({ procesados: results.length, results });
	}

	return json({ error: 'unknown_mode' }, 400);
});
