import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../supabase/client';

export class AuthFailure extends Error {
	constructor(public code: string) {
		super(code);
	}
}

/**
 * Crea la cuenta. El trigger handle_new_user crea el perfil en la misma
 * operación con el username y nombre que van en `data`, así que nunca queda
 * una cuenta sin perfil. Devuelve needsConfirmation si Supabase está
 * configurado para pedir confirmación de email antes de dejar entrar.
 */
export async function registerWithEmail(params: {
	email: string;
	password: string;
	username: string;
	displayName: string;
	matricula: string | null;
}): Promise<{ needsConfirmation: boolean }> {
	const { data, error } = await supabase.auth.signUp({
		email: params.email,
		password: params.password,
		options: { data: { username: params.username, display_name: params.displayName, matricula: params.matricula } },
	});
	if (error) throw new AuthFailure(error.code ?? 'unknown');
	// Con "Confirm email" activo y un email ya registrado, Supabase no da error
	// (para no revelar qué emails existen) pero devuelve un usuario sin identidades.
	if (data.user && data.user.identities?.length === 0) throw new AuthFailure('user_already_exists');
	return { needsConfirmation: !data.session };
}

export async function loginWithEmail(email: string, password: string): Promise<void> {
	const { error } = await supabase.auth.signInWithPassword({ email, password });
	if (error) throw new AuthFailure(error.code ?? 'unknown');
}

/**
 * Login con @usuario. Pasa por la Edge Function login-username, que resuelve
 * el email del lado del servidor: el email nunca llega a la app.
 */
export async function loginWithUsername(username: string, password: string): Promise<void> {
	const { data, error } = await supabase.functions.invoke('login-username', {
		body: { username, password },
	});
	if (error) {
		let code = 'unknown';
		if (error instanceof FunctionsHttpError) {
			try {
				code = (await error.context.json()).error ?? code;
			} catch {}
		}
		throw new AuthFailure(code);
	}
	const { error: sessionError } = await supabase.auth.setSession({
		access_token: data.access_token,
		refresh_token: data.refresh_token,
	});
	if (sessionError) throw new AuthFailure(sessionError.code ?? 'unknown');
}

export async function logout(): Promise<void> {
	await supabase.auth.signOut();
}

export async function resetPassword(email: string): Promise<void> {
	const { error } = await supabase.auth.resetPasswordForEmail(email);
	if (error) throw new AuthFailure(error.code ?? 'unknown');
}

const ERROR_MESSAGES: Record<string, string> = {
	invalid_credentials: 'Usuario/email o contraseña incorrectos.',
	email_address_invalid: 'El email no es válido.',
	validation_failed: 'Revisá los datos ingresados.',
	user_already_exists: 'Ya existe una cuenta con ese email.',
	email_exists: 'Ya existe una cuenta con ese email.',
	weak_password: 'La contraseña debe tener al menos 6 caracteres.',
	email_not_confirmed: 'Todavía no confirmaste tu email. Revisá tu casilla.',
	user_banned: 'Esta cuenta fue deshabilitada.',
	over_request_rate_limit: 'Demasiados intentos. Probá de nuevo más tarde.',
	over_email_send_rate_limit: 'Demasiados mails enviados. Probá de nuevo más tarde.',
	too_many_requests: 'Demasiados intentos. Probá de nuevo más tarde.',
	// El trigger que crea el perfil falló: en la práctica, alguien tomó el usuario
	// justo entre el chequeo de disponibilidad y el registro.
	unexpected_failure: 'No pudimos crear la cuenta. Probá con otro nombre de usuario.',
};

export function mapAuthError(e: unknown): string {
	const code = e instanceof AuthFailure ? e.code : '';
	if (!code && e instanceof TypeError) return 'Error de conexión. Revisá tu internet.';
	return ERROR_MESSAGES[code] ?? 'Ocurrió un error inesperado. Probá de nuevo.';
}
