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
