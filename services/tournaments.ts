import { supabase } from '../supabase/client';
import { initialsOf } from './rounds';
import type { HoleResult, TournamentModality } from '../supabase/types';
import { type LiveScore, getLiveScores } from './liveRounds';

// Nada copiado: participantes traen su perfil por join, y las tarjetas del
// leaderboard son las rondas reales vinculadas en tournament_rounds. Cantidad
// de participantes, rondas jugadas y vsPar total se calculan al leer.

export interface Tournament {
	id: string;
	name: string;
	modality: TournamentModality;
	groupId: string | null; // null = torneo abierto
	groupName: string | null;
	createdBy: string;
	createdByName: string;
	roundDates: (string | null)[]; // ISO yyyy-mm-dd, null = "a definir"
	participantUids: string[];
	participantsCount: number;
	roundsWithScores: number[]; // índices de ronda con al menos una tarjeta de algún participante
	roundsPlayedBy: Record<string, number>; // uid → rondas cargadas ("finalizado" es personal, ver estadoDeTorneo)
	finalizedManually: boolean;
	createdAt: Date;
}

export interface TournamentRoundScore {
	roundIndex: number; // 0-based, posición dentro de roundDates
	roundId: string;
	totalScore: number;
	totalPar: number;
	vsPar: number;
	holes: HoleResult[];
	courseName: string;
	clubName: string;
	date: Date;
}

export interface TournamentParticipant {
	uid: string;
	displayName: string;
	initials: string;
	photoURL: string | null;
	handicap: number | null;
	roundsPlayed: number;
	vsParTotal: number; // la clasificación se ordena por esto
	roundScores: Record<string, TournamentRoundScore>; // clave = roundIndex como string
	live: LiveScore | null; // vuelta que está jugando ahora, vinculada a este torneo
	joinedAt: Date;
}

// tournaments tiene dos caminos a profiles (creador y participantes): se nombra el del creador.
const TOURNAMENT_SELECT = '*, group:groups(name), creator:profiles!tournaments_created_by_fkey(display_name), tournament_participants(user_id, tournament_rounds(round_index))';

function toTournament(row: any): Tournament {
	const participants: any[] = row.tournament_participants ?? [];
	const indices = new Set<number>();
	const roundsPlayedBy: Record<string, number> = {};
	participants.forEach(p => {
		const trs: any[] = p.tournament_rounds ?? [];
		roundsPlayedBy[p.user_id] = trs.length;
		trs.forEach(tr => indices.add(tr.round_index));
	});
	return {
		id: row.id,
		name: row.name,
		modality: row.modality,
		groupId: row.group_id,
		groupName: row.group?.name ?? null,
		createdBy: row.created_by,
		createdByName: row.creator?.display_name ?? '',
		roundDates: row.round_dates ?? [],
		participantUids: participants.map(p => p.user_id),
		participantsCount: participants.length,
		roundsWithScores: [...indices].sort((a, b) => a - b),
		roundsPlayedBy,
		finalizedManually: row.finalized_manually,
		createdAt: new Date(row.created_at),
	};
}

export async function getTournament(tournamentId: string): Promise<Tournament | null> {
	const { data, error } = await supabase.from('tournaments').select(TOURNAMENT_SELECT).eq('id', tournamentId).maybeSingle();
	if (error) throw error;
	return data ? toTournament(data) : null;
}

/** Torneos donde el usuario es participante. */
export async function getMyTournaments(userId: string): Promise<Tournament[]> {
	const { data, error } = await supabase
		.from('tournament_participants')
		.select(`tournament:tournaments(${TOURNAMENT_SELECT})`)
		.eq('user_id', userId);
	if (error) throw error;
	return data.map((row: any) => row.tournament).filter(Boolean).map(toTournament);
}

export async function getGroupTournaments(groupId: string): Promise<Tournament[]> {
	const { data, error } = await supabase
		.from('tournaments')
		.select(TOURNAMENT_SELECT)
		.eq('group_id', groupId)
		.order('created_at', { ascending: false });
	if (error) throw error;
	return data.map(toTournament);
}

// 'yyyy-mm-dd' → Date local (new Date('2026-12-20') lo toma como UTC y en Argentina da el día anterior).
export function parseLocalDate(isoDate: string): Date {
	const [y, m, d] = isoDate.split('-').map(Number);
	return new Date(y, m - 1, d);
}

/** Primeros participantes (para la fila de avatares de las tarjetas de torneo). */
export async function getParticipantPreviews(tournamentId: string, max = 4): Promise<{ uid: string; initials: string; photoURL: string | null }[]> {
	const { data, error } = await supabase
		.from('tournament_participants')
		.select('user_id, profile:profiles(display_name, photo_url)')
		.eq('tournament_id', tournamentId)
		.order('joined_at')
		.limit(max);
	if (error) throw error;
	return data.map((row: any) => ({
		uid: row.user_id,
		initials: initialsOf(row.profile?.display_name ?? '?'),
		photoURL: row.profile?.photo_url ?? null,
	}));
}

/** Participantes con su perfil actual y sus tarjetas vinculadas, en orden de inscripción. */
export async function getParticipants(tournamentId: string): Promise<TournamentParticipant[]> {
	const [{ data, error }, enVivo] = await Promise.all([
		supabase
			.from('tournament_participants')
			.select('user_id, joined_at, profile:profiles(display_name, photo_url, handicap), tournament_rounds(round_index, round:rounds(id, total_score, total_par, vs_par, holes, course_name, club_name, played_on))')
			.eq('tournament_id', tournamentId)
			.order('joined_at'),
		// Si falla (sin señal), el leaderboard se muestra igual con las tarjetas ya publicadas.
		getLiveScores(tournamentId).catch(() => ({} as Record<string, LiveScore>)),
	]);
	if (error) throw error;
	return data.map((row: any) => {
		const name: string = row.profile?.display_name ?? 'Jugador';
		const roundScores: Record<string, TournamentRoundScore> = {};
		for (const tr of row.tournament_rounds ?? []) {
			const r = tr.round;
			if (!r) continue; // no debería pasar: la ronda vinculada es visible para los participantes
			roundScores[String(tr.round_index)] = {
				roundIndex: tr.round_index,
				roundId: r.id,
				totalScore: r.total_score,
				totalPar: r.total_par,
				vsPar: r.vs_par,
				holes: r.holes,
				courseName: r.course_name,
				clubName: r.club_name,
				date: parseLocalDate(r.played_on),
			};
		}
		const scores = Object.values(roundScores);
		return {
			uid: row.user_id,
			displayName: name,
			initials: initialsOf(name),
			photoURL: row.profile?.photo_url ?? null,
			handicap: row.profile?.handicap ?? null,
			roundsPlayed: scores.length,
			vsParTotal: scores.reduce((a, s) => a + s.vsPar, 0),
			roundScores,
			// Si ya publicó la tarjeta de esa ronda, manda la publicada.
			live: enVivo[row.user_id] && !roundScores[String(enVivo[row.user_id].roundIndex)] ? enVivo[row.user_id] : null,
			joinedAt: new Date(row.joined_at),
		};
	});
}

/** Crea un torneo. El trigger add_tournament_creator deja al creador como participante. */
export async function createTournament(params: {
	name: string;
	modality: TournamentModality;
	groupId: string | null;
	roundDates: (string | null)[];
}, userId: string): Promise<string> {
	const { data, error } = await supabase
		.from('tournaments')
		.insert({
			name: params.name,
			modality: params.modality,
			group_id: params.groupId,
			created_by: userId,
			round_dates: params.roundDates,
		})
		.select('id')
		.single();
	if (error) throw error;
	return data.id;
}

export async function updateTournament(tournamentId: string, patch: { name: string; roundDates: (string | null)[] }): Promise<void> {
	const { error } = await supabase
		.from('tournaments')
		.update({ name: patch.name, round_dates: patch.roundDates })
		.eq('id', tournamentId);
	if (error) throw error;
}

/** El propio jugador se une (por ejemplo, desde la pestaña Torneos de un grupo). */
export async function joinTournament(tournamentId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('tournament_participants').insert({ tournament_id: tournamentId, user_id: userId });
	if (error && error.code !== '23505') throw error;
}

/** El creador suma a otro jugador. El trigger notify_tournament_added le deja la notificación. */
export async function addParticipantToTournament(tournamentId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('tournament_participants').insert({ tournament_id: tournamentId, user_id: userId });
	if (error && error.code !== '23505') throw error;
}

/** Lo usan tanto "salir del torneo" (uno mismo) como el admin al sacar a otro. Sus tarjetas vinculadas se desvinculan solas. */
export async function removeParticipantFromTournament(tournamentId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('tournament_participants').delete().eq('tournament_id', tournamentId).eq('user_id', userId);
	if (error) throw error;
}

/** El creador elimina el torneo. Participantes y vínculos se borran solos (on delete cascade); las rondas no. */
export async function deleteTournament(tournamentId: string): Promise<void> {
	const { error } = await supabase.from('tournaments').delete().eq('id', tournamentId);
	if (error) throw error;
}

/** El admin cierra el torneo a mano: queda "finalizado" para todos, hayan cargado sus rondas o no. */
export async function finalizeTournament(tournamentId: string): Promise<void> {
	const { error } = await supabase.from('tournaments').update({ finalized_manually: true }).eq('id', tournamentId);
	if (error) throw error;
}

export interface TorneoRondaSeleccion {
	tournamentId: string;
	roundIndex: number; // 0-based, posición dentro de roundDates
}

/** Índices de ronda que el usuario ya cargó en un torneo (para no ofrecer cargarlas de nuevo). */
export async function getMyLoadedRoundIndexes(tournamentId: string, userId: string): Promise<number[]> {
	const { data, error } = await supabase
		.from('tournament_rounds')
		.select('round_index')
		.eq('tournament_id', tournamentId)
		.eq('user_id', userId);
	if (error) throw error;
	return data.map(r => r.round_index as number);
}

/** Vincula una ronda recién publicada a una o más rondas de torneo. */
export async function linkRoundToTournaments(selecciones: TorneoRondaSeleccion[], userId: string, roundId: string): Promise<void> {
	if (selecciones.length === 0) return;
	const { error } = await supabase.from('tournament_rounds').insert(selecciones.map(s => ({
		tournament_id: s.tournamentId,
		user_id: userId,
		round_index: s.roundIndex,
		round_id: roundId,
	})));
	if (error) throw error;
}

export type TorneoEstado = 'próximo' | 'en curso' | 'finalizado';

/** Deriva el estado del torneo para quien lo está mirando — no se guarda en el doc.
 * "Finalizado" es siempre alguna de estas dos cosas, nunca una fecha: (a) ESTE jugador ya
 * cargó todas sus rondas (aunque al resto le falten — cada uno ve su propio progreso), o
 * (b) el admin cerró el torneo entero a mano (finalizedManually). Las fechas de roundDates
 * solo se usan para decidir si todavía no arrancó ("próximo"), nunca para cerrarlo solas —
 * ese fue el bug: alguien cargaba sus rondas y el torneo se veía "finalizado" para todos. */
export function estadoDeTorneo(roundDates: (string | null)[], roundsWithScores: number[] = [], misRoundsPlayed: number = 0, finalizedManually: boolean = false): TorneoEstado {
	if (finalizedManually) return 'finalizado';

	const total = roundDates.length;
	if (total > 0 && misRoundsPlayed >= total) return 'finalizado';

	const empezoPorCarga = roundsWithScores.length > 0;
	const fechas = roundDates.filter((d): d is string => !!d).map(parseLocalDate).sort((a, b) => a.getTime() - b.getTime());
	if (fechas.length === 0) return empezoPorCarga ? 'en curso' : 'próximo';

	const hoy = new Date();
	hoy.setHours(0, 0, 0, 0);
	const primera = fechas[0];
	if (hoy < primera) return empezoPorCarga ? 'en curso' : 'próximo';

	return 'en curso';
}

/** Cuántas rondas propias ya se cargaron, para mostrar "Ronda X de Y" — es personal,
 * como estadoDeTorneo: no mira lo que cargaron los demás participantes. */
export function rondaActualDeTorneo(roundDates: (string | null)[], misRoundsPlayed: number = 0): number {
	const total = roundDates.length || 1;
	return Math.min(misRoundsPlayed, total);
}
