import { supabase } from '../supabase/client';

// Las notificaciones las crean triggers en la base (te agregaron a un grupo, te
// invitaron a un torneo, te siguieron, likearon o comentaron tu vuelta). No se
// guarda el texto armado: se guarda quién y qué, y el texto se arma al leerla,
// así siempre muestra el nombre actual de la persona y del grupo/torneo.

export type NotificationType = 'group_added' | 'tournament_added' | 'new_follower' | 'round_like' | 'round_comment';

export interface AppNotification {
	id: string;
	type: NotificationType;
	icon: string; // nombre de Ionicons
	text: string;
	read: boolean;
	createdAt: Date;
	actorId: string | null;
	actorName: string | null;
	tournamentId: string | null;
	roundId: string | null;
}

const ICONS: Record<NotificationType, string> = {
	group_added: 'people-outline',
	tournament_added: 'trophy-outline',
	new_follower: 'person-add-outline',
	round_like: 'flag-outline',
	round_comment: 'chatbubble-outline',
};

function buildText(type: NotificationType, actor: string, group: string | null, tournament: string | null): string {
	switch (type) {
		case 'group_added': return `${actor} te agregó al grupo ${group ?? ''}`.trim();
		case 'tournament_added': return `${actor} te invitó al torneo ${tournament ?? ''}`.trim();
		case 'new_follower': return `${actor} empezó a seguirte`;
		case 'round_like': return `A ${actor} le gustó tu vuelta`;
		case 'round_comment': return `${actor} comentó tu vuelta`;
	}
}

// notifications tiene dos caminos a profiles (destinatario y actor): se nombra el del actor.
const NOTIF_SELECT = 'id, type, read, created_at, actor_id, tournament_id, round_id, actor:profiles!notifications_actor_id_fkey(display_name), group:groups(name), tournament:tournaments(name)';

export async function getNotifications(userId: string, max = 50): Promise<AppNotification[]> {
	const { data, error } = await supabase
		.from('notifications')
		.select(NOTIF_SELECT)
		.eq('user_id', userId)
		.order('created_at', { ascending: false })
		.limit(max);
	if (error) throw error;
	return data.map((row: any) => {
		const type = row.type as NotificationType;
		const actorName: string | null = row.actor?.display_name ?? null;
		return {
			id: row.id,
			type,
			icon: ICONS[type] ?? 'notifications-outline',
			text: buildText(type, actorName ?? 'Alguien', row.group?.name ?? null, row.tournament?.name ?? null),
			read: row.read,
			createdAt: new Date(row.created_at),
			actorId: row.actor_id,
			actorName,
			tournamentId: row.tournament_id,
			roundId: row.round_id,
		};
	});
}

export async function markNotificationsRead(ids: string[]): Promise<void> {
	if (ids.length === 0) return;
	const { error } = await supabase.from('notifications').update({ read: true }).in('id', ids);
	if (error) throw error;
}

export async function hasUnreadNotifications(userId: string): Promise<boolean> {
	const { count, error } = await supabase
		.from('notifications')
		.select('id', { count: 'exact', head: true })
		.eq('user_id', userId)
		.eq('read', false);
	if (error) throw error;
	return (count ?? 0) > 0;
}
