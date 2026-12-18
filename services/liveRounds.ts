import { supabase } from '../supabase/client';
import type { HoleResult } from '../supabase/types';
import type { TorneoRondaSeleccion } from './tournaments';

// Vuelta en vivo vinculada a torneos: se sube hoyo por hoyo para que el resto vea
// el leaderboard en vivo. Solo existe en la base mientras esté vinculada a algún
// torneo; al publicar la tarjeta o abandonar se borra (queda la ronda real).
// La notificación de Android sube con la misma función push_live_round usando el
// token, porque corre sin la sesión de la app.

/** Hoyos que cuentan para el score: igual que el "Llevás" de la pantalla en vivo. */
export function hoyosJugados(maxHole: number): number {
	return Math.min(18, Math.max(1, maxHole + 1));
}

/** Empieza la vuelta en vivo en la base y la vincula. Devuelve el token de escritura. */
export async function startLiveRound(params: {
	clubName: string; courseName: string; pars: number[]; scores: number[]; maxHole: number; updatedAt: number;
}): Promise<string> {
	const { data, error } = await supabase.rpc('start_live_round', {
		p_club: params.clubName,
		p_course: params.courseName,
		p_pars: params.pars,
		p_scores: params.scores,
		p_thru: hoyosJugados(params.maxHole),
		p_updated_ms: params.updatedAt,
	});
	if (error) throw error;
	return data as string;
}

/** Reemplaza los torneos a los que va la vuelta en vivo. */
export async function setLiveRoundLinks(userId: string, selecciones: TorneoRondaSeleccion[]): Promise<void> {
	const { error: delError } = await supabase.from('live_round_links').delete().eq('user_id', userId);
	if (delError) throw delError;
	if (selecciones.length === 0) return;
	const { error } = await supabase.from('live_round_links').insert(selecciones.map(s => ({
		user_id: userId,
		tournament_id: s.tournamentId,
		round_index: s.roundIndex,
	})));
	if (error) throw error;
}

/** Sube el estado actual. Si no hay señal falla en silencio: el próximo cambio sube todo de nuevo. */
export async function pushLiveRound(token: string, scores: number[], maxHole: number, updatedAt: number): Promise<void> {
	await supabase.rpc('push_live_round', {
		p_token: token,
		p_scores: scores,
		p_thru: hoyosJugados(maxHole),
		p_updated_ms: updatedAt,
	});
}

/** Vuelta publicada, abandonada o desvinculada de todos los torneos. */
export async function endLiveRound(userId: string): Promise<void> {
	const { error } = await supabase.from('live_rounds').delete().eq('user_id', userId);
	if (error) throw error;
}

export interface LiveScore {
	roundIndex: number;
	thru: number;
	totalScore: number;
	totalPar: number;
	vsPar: number;
	holes: HoleResult[];
	clubName: string;
	courseName: string;
}

// Una vuelta sin cambios en 12 horas quedó colgada (se cerró la app y nunca se publicó).
const VENCE_MS = 12 * 60 * 60 * 1000;

/** Vueltas en vivo de un torneo, por jugador. */
export async function getLiveScores(tournamentId: string): Promise<Record<string, LiveScore>> {
	const { data, error } = await supabase
		.from('live_round_links')
		.select('user_id, round_index, live:live_rounds(club_name, course_name, pars, scores, thru, updated_at)')
		.eq('tournament_id', tournamentId);
	if (error) throw error;
	const out: Record<string, LiveScore> = {};
	for (const row of data as any[]) {
		const l = row.live;
		if (!l || Date.now() - new Date(l.updated_at).getTime() > VENCE_MS) continue;
		const holes: HoleResult[] = (l.scores as number[]).slice(0, l.thru).map((score, i) => ({ number: i + 1, score, par: l.pars[i] }));
		const totalScore = holes.reduce((a, h) => a + h.score, 0);
		const totalPar = holes.reduce((a, h) => a + h.par, 0);
		out[row.user_id] = {
			roundIndex: row.round_index,
			thru: l.thru,
			totalScore,
			totalPar,
			vsPar: totalScore - totalPar,
			holes,
			clubName: l.club_name,
			courseName: l.course_name,
		};
	}
	return out;
}
