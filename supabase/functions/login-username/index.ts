// Edge Function: login con @usuario + contraseña.
// El email se resuelve y se usa acá adentro, en el servidor: nunca viaja a la app.
// Así nadie puede preguntar "¿cuál es el email de @fulano?" sin saber la contraseña.
//
// Deploy: npx supabase functions deploy login-username --project-ref naxlfivgloocaanhwplz --no-verify-jwt
// (--no-verify-jwt porque se llama ANTES de estar logueado.)

import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Mismo mensaje para "no existe el usuario" y "contraseña incorrecta" a propósito.
const INVALID = { error: 'invalid_credentials' };

function json(body: unknown, status = 200) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});
}

Deno.serve(async (req) => {
	if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

	let username: string;
	let password: string;
	try {
		const body = await req.json();
		username = String(body.username ?? '').replace(/^@/, '').trim().toLowerCase();
		password = String(body.password ?? '');
	} catch {
		return json({ error: 'bad_request' }, 400);
	}
	if (!/^[a-z0-9_]{3,20}$/.test(username) || !password) return json(INVALID, 400);

	const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
		auth: { persistSession: false, autoRefreshToken: false },
	});

	const { data: profile } = await admin.from('profiles').select('id').eq('username', username).maybeSingle();
	if (!profile) return json(INVALID, 400);

	const { data: userData } = await admin.auth.admin.getUserById(profile.id);
	const email = userData?.user?.email;
	if (!email) return json(INVALID, 400);

	const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
		auth: { persistSession: false, autoRefreshToken: false },
	});
	const { data, error } = await anon.auth.signInWithPassword({ email, password });
	if (error || !data.session) {
		if (error?.status === 429) return json({ error: 'too_many_requests' }, 429);
		return json(INVALID, 400);
	}

	// La app recibe solo los tokens y los carga con supabase.auth.setSession().
	return json({
		access_token: data.session.access_token,
		refresh_token: data.session.refresh_token,
	});
});
