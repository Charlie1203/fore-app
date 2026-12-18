import { supabase } from '../supabase/client';
import type { Profile, ProfileStats, ProfileUpdate } from '../supabase/types';
import type { UserDoc } from '../firebase/types';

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
export async function listUsers(max = 200): Promise<UserDoc[]> {
	const { data, error } = await supabase.from('profiles').select('*').order('display_name').limit(max);
	if (error) throw error;
	return data.map(p => toLegacyUserDoc(p, null, ''));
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
	const body = await (await fetch(localUri)).arrayBuffer();
	const path = `${userId}/avatar-${Date.now()}.jpg`;
	const { error } = await supabase.storage.from('avatars').upload(path, body, { contentType: 'image/jpeg' });
	if (error) throw error;
	const { data } = supabase.storage.from('avatars').getPublicUrl(path);
	await updateProfile(userId, { photo_url: data.publicUrl });
	return data.publicUrl;
}

/**
 * Puente temporal mientras dura la migración: las pantallas que todavía no se
 * pasaron a Supabase leen un UserDoc con la forma vieja de Firebase. Se borra
 * cuando la última pantalla deje de usar UserDoc.
 */
export function toLegacyUserDoc(profile: Profile, stats: ProfileStats | null, email: string): UserDoc {
	return {
		uid: profile.id,
		username: profile.username,
		displayName: profile.display_name,
		email,
		photoURL: profile.photo_url,
		matricula: profile.matricula,
		handicap: profile.handicap,
		club: profile.club,
		clubId: null,
		bio: profile.bio,
		followersCount: stats?.followers_count ?? 0,
		followingCount: stats?.following_count ?? 0,
		roundsCount: stats?.rounds_count ?? 0,
		bestScore: stats?.best_score ?? null,
		provider: 'password',
		createdAt: null as unknown as UserDoc['createdAt'],
		updatedAt: null as unknown as UserDoc['updatedAt'],
	};
}
