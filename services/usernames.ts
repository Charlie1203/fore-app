import { supabase } from '../supabase/client';

const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;

export function isValidUsernameFormat(usernameLower: string): boolean {
	return USERNAME_REGEX.test(usernameLower);
}

/**
 * Chequeo rápido para UX mientras el usuario tipea. La fuente de verdad de
 * unicidad es el unique de profiles.username: si dos se registran a la vez
 * con el mismo usuario, el segundo signUp falla entero.
 */
export async function isUsernameAvailable(usernameLower: string): Promise<boolean> {
	const { data, error } = await supabase.rpc('username_available', { p_username: usernameLower });
	if (error) throw error;
	return data === true;
}
