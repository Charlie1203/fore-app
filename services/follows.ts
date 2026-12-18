import { supabase } from '../supabase/client';
import { toLegacyUserDoc } from './profiles';
import type { UserDoc } from '../firebase/types';

// Los contadores de seguidores/seguidos no se guardan: la vista profile_stats
// los cuenta desde la tabla follows, así nunca quedan desincronizados.

export async function isFollowing(followerUid: string, followingUid: string): Promise<boolean> {
	const { data, error } = await supabase
		.from('follows')
		.select('follower_id')
		.eq('follower_id', followerUid)
		.eq('following_id', followingUid)
		.maybeSingle();
	if (error) throw error;
	return !!data;
}

/** followerUid empieza a seguir a followingUid. El trigger le deja una notificación al seguido. */
export async function followUser(followerUid: string, followingUid: string): Promise<void> {
	const { error } = await supabase.from('follows').insert({ follower_id: followerUid, following_id: followingUid });
	// 23505 = ya lo seguía (doble tap): no es un error para el usuario.
	if (error && error.code !== '23505') throw error;
}

/** followerUid deja de seguir a followingUid. */
export async function unfollowUser(followerUid: string, followingUid: string): Promise<void> {
	const { error } = await supabase.from('follows').delete().eq('follower_id', followerUid).eq('following_id', followingUid);
	if (error) throw error;
}

/** Ids de las personas que sigue `uid`. */
export async function getFollowingIds(uid: string): Promise<string[]> {
	const { data, error } = await supabase.from('follows').select('following_id').eq('follower_id', uid);
	if (error) throw error;
	return data.map(f => f.following_id as string);
}

/**
 * Seguidores o seguidos de `uid`, con el perfil actual de cada uno (join a
 * profiles): nunca un nombre o foto viejos.
 */
export async function getFollowList(uid: string, mode: 'followers' | 'following'): Promise<UserDoc[]> {
	const query = mode === 'followers'
		? supabase.from('follows').select('profile:profiles!follows_follower_id_fkey(*)').eq('following_id', uid)
		: supabase.from('follows').select('profile:profiles!follows_following_id_fkey(*)').eq('follower_id', uid);
	const { data, error } = await query.order('created_at', { ascending: false });
	if (error) throw error;
	return data
		.map((row: any) => row.profile)
		.filter(Boolean)
		.map((p: any) => toLegacyUserDoc(p, null, ''));
}
