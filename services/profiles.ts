import { supabase } from '../supabase/client';
import { uploadImage } from './storage';
import type { AppUser, Profile, ProfileStats, ProfileUpdate } from '../supabase/types';

export async function getProfile(id: string): Promise<Profile | null> {
	const { data, error } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
	if (error) throw error;
	return data;
}

export async function getProfileStats(id: string): Promise<ProfileStats | null> {
	const { data, error } = await supabase.from('profile_stats').select('*').eq('id', id).maybeSingle();
	if (error) throw error;
	return data;
}

/**
 * Jugadores para los buscadores y selectores (buscar, agregar miembros,
 * invitar a torneo). Cada pantalla filtra por nombre/usuario en el teléfono.
 * Cuando haya muchos usuarios conviene pasar a una búsqueda del lado del servidor.
 */
export async function listUsers(max = 200): Promise<AppUser[]> {
	const { data, error } = await supabase.from('profiles').select('*').order('display_name').limit(max);
	if (error) throw error;
	return data.map(p => toAppUser(p, null));
}

/**
 * Pide al servidor que actualice el Handicap Index del usuario logueado a partir
 * de su matrícula (Edge Function sync-handicap). La app lo llama una sola vez,
 * cuando el perfil tiene matrícula y nunca se sincronizó (al registrarse o al
 * cambiar la matrícula); después se actualiza solo los viernes.
 */
export async function syncMyHandicap(): Promise<void> {
	const { error } = await supabase.functions.invoke('sync-handicap', { body: { mode: 'user' } });
	if (error) throw error;
}

export async function updateProfile(id: string, patch: ProfileUpdate): Promise<void> {
	const { error } = await supabase.from('profiles').update(patch).eq('id', id);
	if (error) throw error;
}

/**
 * Sube la foto de perfil y la deja guardada en el perfil. Cada subida usa un
 * nombre nuevo: si se pisara siempre el mismo archivo, el teléfono seguiría
 * mostrando la foto vieja que tiene en caché. Como posts, comentarios, grupos
 * y torneos traen la foto con un join al perfil, el cambio se ve en todos lados.
 */
export async function uploadAvatar(userId: string, localUri: string): Promise<string> {
	const url = await uploadImage('avatars', `${userId}/avatar-${Date.now()}.jpg`, localUri);
	await updateProfile(userId, { photo_url: url });
	return url;
}

/** Arma el usuario que usan las pantallas a partir del perfil y sus contadores. */
export function toAppUser(profile: Profile, stats: ProfileStats | null): AppUser {
	return {
		uid: profile.id,
		username: profile.username,
		displayName: profile.display_name,
		photoURL: profile.photo_url,
		matricula: profile.matricula,
		handicap: profile.handicap,
		club: profile.club,
		bio: profile.bio,
		followersCount: stats?.followers_count ?? 0,
		followingCount: stats?.following_count ?? 0,
		roundsCount: stats?.rounds_count ?? 0,
		bestScore: stats?.best_score ?? null,
	};
}
