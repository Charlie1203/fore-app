// Tipos de las tablas de Supabase (ver supabase/schema.sql). Las columnas
// van en snake_case tal cual vienen de Postgres.

// profiles
export interface Profile {
	id: string;
	username: string; // lowercase, único, sin '@'
	display_name: string;
	photo_url: string | null;
	matricula: string | null; // el handicap se sincroniza a partir de esto
	handicap: number | null; // no se edita a mano
	club: string | null;
	bio: string | null;
	created_at: string;
	updated_at: string;
}

// Vista profile_stats: contadores calculados, nunca guardados.
export interface ProfileStats {
	id: string;
	followers_count: number;
	following_count: number;
	rounds_count: number;
	best_score: number | null;
}

export type ProfileUpdate = Partial<Pick<Profile, 'display_name' | 'username' | 'photo_url' | 'matricula' | 'club' | 'bio'>>;

// Hoyo de una tarjeta (rounds.holes es un array jsonb de estos).
export interface HoleResult {
	number: number;
	score: number;
	par: number;
}

export type TournamentModality = 'Stroke Play' | 'Stableford' | 'Match Play';

// Usuario como lo usan las pantallas (camelCase), armado desde profiles +
// la vista profile_stats con toAppUser() de services/profiles.ts.
export interface AppUser {
	uid: string;
	username: string;
	displayName: string;
	photoURL: string | null;
	matricula: string | null;
	handicap: number | null; // no se edita a mano: se sincroniza a partir de la matrícula
	club: string | null;
	bio: string | null;
	followersCount: number;
	followingCount: number;
	roundsCount: number;
	bestScore: number | null;
}
