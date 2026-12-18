import { supabase } from '../supabase/client';
import { initialsOf } from './rounds';

// Nombre, foto y handicap de miembros y autores vienen siempre por join a
// profiles: nunca se guardan copiados, así un cambio de perfil se ve en todos
// los grupos. Miembros, likes y comentarios se cuentan, no se guardan.

export interface Group {
	id: string;
	name: string;
	type: 'club' | 'privado';
	photoURL: string | null;
	membersCount: number;
	createdBy: string;
	createdAt: Date;
	lastActivityAt: Date;
}

export interface GroupMember {
	uid: string;
	displayName: string;
	photoURL: string | null;
	handicap: number | null;
	role: 'admin' | 'member';
}

export interface GroupPost {
	id: string;
	authorId: string;
	authorName: string;
	authorInitials: string;
	authorPhotoURL: string | null;
	kind: 'texto' | 'fotos' | 'sistema' | 'venta' | 'evento';
	text: string | null;
	photos: string[];
	pinned: boolean;
	likesCount: number;
	commentsCount: number;
	createdAt: Date;
}

export interface GroupComment {
	id: string;
	authorId: string;
	authorName: string;
	authorInitials: string;
	authorPhotoURL: string | null;
	text: string;
	createdAt: Date;
}

const GROUP_SELECT = '*, group_members(count)';

function toGroup(row: any): Group {
	return {
		id: row.id,
		name: row.name,
		type: row.type,
		photoURL: row.photo_url,
		membersCount: row.group_members?.[0]?.count ?? 0,
		createdBy: row.created_by,
		createdAt: new Date(row.created_at),
		lastActivityAt: new Date(row.last_activity_at),
	};
}

/** Grupos de los que el usuario es miembro, con actividad más reciente primero. */
export async function getMyGroups(userId: string): Promise<Group[]> {
	const { data, error } = await supabase
		.from('group_members')
		.select(`group:groups(${GROUP_SELECT})`)
		.eq('user_id', userId);
	if (error) throw error;
	return data
		.map((row: any) => row.group)
		.filter(Boolean)
		.map(toGroup)
		.sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
}

/** Clubes públicos, para descubrirlos en la búsqueda. */
export async function getClubGroups(): Promise<Group[]> {
	const { data, error } = await supabase.from('groups').select(GROUP_SELECT).eq('type', 'club');
	if (error) throw error;
	return data.map(toGroup);
}

/** Crea un grupo privado. El trigger add_group_creator deja al creador como admin. */
export async function createGroup(name: string, userId: string): Promise<string> {
	const { data, error } = await supabase
		.from('groups')
		.insert({ name, type: 'privado', created_by: userId })
		.select('id')
		.single();
	if (error) throw error;
	return data.id;
}

export async function updateGroupName(groupId: string, name: string): Promise<void> {
	const { error } = await supabase.from('groups').update({ name }).eq('id', groupId);
	if (error) throw error;
}

/**
 * Elimina el grupo. Miembros, posts, comentarios y los torneos del grupo se
 * borran solos (on delete cascade); en Firebase quedaban huérfanos.
 */
export async function deleteGroup(groupId: string): Promise<void> {
	const { error } = await supabase.from('groups').delete().eq('id', groupId);
	if (error) throw error;
}

export async function getGroupMembers(groupId: string): Promise<GroupMember[]> {
	const { data, error } = await supabase
		.from('group_members')
		.select('user_id, role, profile:profiles(display_name, photo_url, handicap)')
		.eq('group_id', groupId)
		.order('joined_at');
	if (error) throw error;
	return data.map((row: any) => ({
		uid: row.user_id,
		displayName: row.profile?.display_name ?? 'Jugador',
		photoURL: row.profile?.photo_url ?? null,
		handicap: row.profile?.handicap ?? null,
		role: row.role,
	}));
}

export async function getGroupMemberIds(groupId: string): Promise<string[]> {
	const { data, error } = await supabase.from('group_members').select('user_id').eq('group_id', groupId);
	if (error) throw error;
	return data.map(r => r.user_id as string);
}

/** Unirse a un grupo tipo club. Las políticas solo lo permiten en clubes. */
export async function joinGroup(groupId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('group_members').insert({ group_id: groupId, user_id: userId, role: 'member' });
	if (error && error.code !== '23505') throw error;
}

/** Un admin agrega a otro usuario. El trigger notify_group_added le deja la notificación. */
export async function addMemberToGroup(groupId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('group_members').insert({ group_id: groupId, user_id: userId, role: 'member' });
	if (error && error.code !== '23505') throw error;
}

/** Lo usan tanto "salir del grupo" (uno mismo) como el admin al sacar a otro. */
export async function removeMemberFromGroup(groupId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId);
	if (error) throw error;
}

// group_posts tiene varios caminos a profiles (autor, likes, comentarios,
// asistentes): hay que nombrar la relación del autor explícitamente.
const POST_SELECT = '*, author:profiles!group_posts_user_id_fkey(display_name, photo_url), group_post_likes(count), group_post_comments(count)';

function toGroupPost(row: any): GroupPost {
	const name: string = row.author?.display_name ?? 'Jugador';
	return {
		id: row.id,
		authorId: row.user_id,
		authorName: name,
		authorInitials: initialsOf(name),
		authorPhotoURL: row.author?.photo_url ?? null,
		kind: row.kind,
		text: row.text,
		photos: row.photos ?? [],
		pinned: row.pinned,
		likesCount: row.group_post_likes?.[0]?.count ?? 0,
		commentsCount: row.group_post_comments?.[0]?.count ?? 0,
		createdAt: new Date(row.created_at),
	};
}

/** Posts del grupo, fijados primero. Solo los miembros pueden leerlos (RLS). */
export async function getGroupPosts(groupId: string): Promise<GroupPost[]> {
	const { data, error } = await supabase
		.from('group_posts')
		.select(POST_SELECT)
		.eq('group_id', groupId)
		.order('pinned', { ascending: false })
		.order('created_at', { ascending: false });
	if (error) throw error;
	return data.map(toGroupPost);
}

/** Publica en el grupo. El trigger touch_group_activity actualiza la última actividad. */
export async function createGroupPost(groupId: string, userId: string, text: string, photoUris: string[]): Promise<void> {
	const stamp = Date.now();
	const photos = await Promise.all(photoUris.map(async (uri, i) => {
		const body = await (await fetch(uri)).arrayBuffer();
		// La política de storage exige subir dentro de la carpeta propia: {uid}/...
		const path = `${userId}/${groupId}-${stamp}-${i}.jpg`;
		const { error } = await supabase.storage.from('group-photos').upload(path, body, { contentType: 'image/jpeg' });
		if (error) throw error;
		return supabase.storage.from('group-photos').getPublicUrl(path).data.publicUrl;
	}));
	const { error } = await supabase.from('group_posts').insert({
		group_id: groupId,
		user_id: userId,
		kind: photos.length > 0 ? 'fotos' : 'texto',
		text: text || null,
		photos,
	});
	if (error) throw error;
}

export async function isGroupPostLiked(postId: string, userId: string): Promise<boolean> {
	const { data, error } = await supabase
		.from('group_post_likes')
		.select('post_id')
		.eq('post_id', postId)
		.eq('user_id', userId)
		.maybeSingle();
	if (error) throw error;
	return !!data;
}

export async function likeGroupPost(postId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('group_post_likes').insert({ post_id: postId, user_id: userId });
	if (error && error.code !== '23505') throw error;
}

export async function unlikeGroupPost(postId: string, userId: string): Promise<void> {
	const { error } = await supabase.from('group_post_likes').delete().eq('post_id', postId).eq('user_id', userId);
	if (error) throw error;
}

export async function getGroupPostComments(postId: string): Promise<GroupComment[]> {
	const { data, error } = await supabase
		.from('group_post_comments')
		.select('id, user_id, text, created_at, author:profiles(display_name, photo_url)')
		.eq('post_id', postId)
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

export async function addGroupPostComment(postId: string, userId: string, text: string): Promise<void> {
	const { error } = await supabase.from('group_post_comments').insert({ post_id: postId, user_id: userId, text });
	if (error) throw error;
}
