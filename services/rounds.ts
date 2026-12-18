import { supabase } from '../supabase/client';
import type { HoleResult } from '../firebase/types';

// Ronda lista para mostrar. El autor (nombre, foto) viene con un join a
// profiles en cada consulta: nunca se guarda copiado en la ronda, así un
// cambio de foto o nombre se ve al toque en todas las vueltas viejas.
export interface Round {
	id: string;
	userId: string;
	authorName: string;
	authorUsername: string;
	authorInitials: string;
	authorPhotoURL: string | null;
	courseName: string;
	clubName: string;
	date: Date;
	holes: HoleResult[];
	totalScore: number;
	totalPar: number;
	vsPar: number;
	eagles: number;
	birdies: number;
	pars: number;
	bogeys: number;
	doublesPlus: number;
	photos: string[];
	visibility: 'public' | 'friends' | 'private';
	likesCount: number;
	commentsCount: number;
	createdAt: Date;
}

export interface RoundComment {
	id: string;
	authorId: string;
	authorName: string;
	authorInitials: string;
	authorPhotoURL: string | null;
	text: string;
	createdAt: Date;
}

export function initialsOf(name: string): string {
	return name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';
}

// 'yyyy-mm-dd' de Postgres → Date en hora local. new Date('2026-12-17') lo
// tomaría como UTC y en Argentina mostraría el día anterior.
function parseLocalDate(isoDate: string): Date {
	const [y, m, d] = isoDate.split('-').map(Number);
	return new Date(y, m - 1, d);
}

function todayLocalISO(): string {
	const now = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const ROUND_SELECT = '*, author:profiles!rounds_user_id_fkey(id, username, display_name, photo_url), round_likes(count), round_comments(count)';

function toRound(row: any): Round {
	const name: string = row.author?.display_name ?? 'Jugador';
	return {
		id: row.id,
		userId: row.user_id,
		authorName: name,
		authorUsername: row.author?.username ?? '',
		authorInitials: initialsOf(name),
		authorPhotoURL: row.author?.photo_url ?? null,
		courseName: row.course_name,
		clubName: row.club_name,
		date: parseLocalDate(row.played_on),
		holes: row.holes,
		totalScore: row.total_score,
		totalPar: row.total_par,
		vsPar: row.vs_par,
		eagles: row.eagles,
		birdies: row.birdies,
		pars: row.pars,
		bogeys: row.bogeys,
		doublesPlus: row.doubles_plus,
		photos: row.photos ?? [],
		visibility: row.visibility,
		likesCount: row.round_likes?.[0]?.count ?? 0,
		commentsCount: row.round_comments?.[0]?.count ?? 0,
		createdAt: new Date(row.created_at),
	};
}

/**
 * Feed: rondas de los usuarios indicados (uno mismo + a quién sigue). No hace
 * falta filtrar visibilidad acá: las políticas RLS ya devuelven solo las que
 * el usuario puede ver (públicas, "amigos" si lo sigue, y las propias).
 */
export async function getFeedRounds(userIds: string[], max = 30): Promise<Round[]> {
	if (userIds.length === 0) return [];
	const { data, error } = await supabase
		.from('rounds')
		.select(ROUND_SELECT)
		.in('user_id', userIds)
		.neq('visibility', 'private')
		.order('created_at', { ascending: false })
		.limit(max);
	if (error) throw error;
	return data.map(toRound);
}

/** Rondas de un perfil. Para uno mismo incluye las privadas; para otros, RLS filtra solo. */
export async function getUserRounds(userId: string, max?: number): Promise<Round[]> {
	let q = supabase
		.from('rounds')
		.select(ROUND_SELECT)
		.eq('user_id', userId)
		.order('played_on', { ascending: false })
		.order('created_at', { ascending: false });
	if (max) q = q.limit(max);
	const { data, error } = await q;
	if (error) throw error;
	return data.map(toRound);
}

/** Ranking mensual: rondas públicas jugadas desde `since`. */
export async function getPublicRoundsSince(since: Date): Promise<Round[]> {
	const pad = (n: number) => String(n).padStart(2, '0');
	const sinceISO = `${since.getFullYear()}-${pad(since.getMonth() + 1)}-${pad(since.getDate())}`;
	const { data, error } = await supabase
		.from('rounds')
		.select(ROUND_SELECT)
		.eq('visibility', 'public')
		.gte('played_on', sinceISO)
		.order('played_on', { ascending: false });
	if (error) throw error;
	return data.map(toRound);
}

/** Sube las fotos de una ronda a {uid}/... (la política de storage exige la carpeta propia). */
async function uploadRoundPhotos(userId: string, uris: string[]): Promise<string[]> {
	const stamp = Date.now();
	return Promise.all(uris.map(async (uri, i) => {
		const body = await (await fetch(uri)).arrayBuffer();
		const path = `${userId}/${stamp}-${i}.jpg`;
		const { error } = await supabase.storage.from('round-photos').upload(path, body, { contentType: 'image/jpeg' });
		if (error) throw error;
		return supabase.storage.from('round-photos').getPublicUrl(path).data.publicUrl;
	}));
}

export async function createRound(params: {
	userId: string;
	courseName: string;
	clubName: string;
	holes: HoleResult[];
	totalScore: number;
	totalPar: number;
	eagles: number;
	birdies: number;
	pars: number;
	bogeys: number;
	doublesPlus: number;
	photoUris: string[];
	caption: string | null;
	visibility: Round['visibility'];
}): Promise<string> {
	const photos = params.photoUris.length > 0 ? await uploadRoundPhotos(params.userId, params.photoUris) : [];
	const { data, error } = await supabase
		.from('rounds')
		.insert({
			user_id: params.userId,
			course_name: params.courseName,
			club_name: params.clubName,
			played_on: todayLocalISO(),
			holes: params.holes,
			total_score: params.totalScore,
			total_par: params.totalPar,
			eagles: params.eagles,
			birdies: params.birdies,
			pars: params.pars,
			bogeys: params.bogeys,
			doubles_plus: params.doublesPlus,
			photos,
			caption: params.caption,
			visibility: params.visibility,
		})
		.select('id')
		.single();
	if (error) throw error;
	return data.id;
}

/** Borra la ronda. Likes, comentarios y vínculos a torneos se borran solos (on delete cascade). */
export async function deleteRound(roundId: string): Promise<void> {
	const { error } = await supabase.from('rounds').delete().eq('id', roundId);
	if (error) throw error;
}

export async function isRoundLiked(roundId: string, userId: string): Promise<boolean> {
	const { data, error } = await supabase
		.from('round_likes')
		.select('round_id')
		.eq('round_id', roundId)
		.eq('user_id', userId)
		.maybeSingle();
	if (error) throw error;
	return !!data;
}

export async function likeRound(roundId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('round_likes').insert({ round_id: roundId, user_id: userId });
	// 23505 = ya estaba likeada (doble tap): no es un error para el usuario.
	if (error && error.code !== '23505') throw error;
}

export async function unlikeRound(roundId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('round_likes').delete().eq('round_id', roundId).eq('user_id', userId);
	if (error) throw error;
}

export async function getRoundComments(roundId: string): Promise<RoundComment[]> {
	const { data, error } = await supabase
		.from('round_comments')
		.select('id, user_id, text, created_at, author:profiles(display_name, photo_url)')
		.eq('round_id', roundId)
		.order('created_at', { ascending: true });
	if (error) throw error;
	return data.map((row: any) => {
		const name: string = row.author?.display_name ?? 'Jugador';
		return {
			id: row.id,
			authorId: row.user_id,
			authorName: name,
			authorInitials: initialsOf(name),
			authorPhotoURL: row.author?.photo_url ?? null,
			text: row.text,
			createdAt: new Date(row.created_at),
		};
	});
}

export async function addRoundComment(roundId: string, userId: string, text: string): Promise<void> {
	const { error } = await supabase.from('round_comments').insert({ round_id: roundId, user_id: userId, text });
	if (error) throw error;
}
