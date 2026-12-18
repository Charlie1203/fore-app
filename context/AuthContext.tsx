import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../supabase/client';
import { getProfile, getProfileStats, toAppUser } from '../services/profiles';
import type { AppUser, Profile, ProfileStats } from '../supabase/types';

interface AuthContextValue {
	session: Session | null;
	userId: string | null;
	profile: Profile | null;
	stats: ProfileStats | null;
	loading: boolean;
	/** Volver a leer el perfil después de editarlo (nombre, foto, etc.). */
	refreshProfile: () => Promise<void>;
	/** El perfil propio en la forma camelCase que usan las pantallas, con contadores. */
	currentUser: AppUser | null;
}

const AuthContext = createContext<AuthContextValue>({
	session: null,
	userId: null,
	profile: null,
	stats: null,
	loading: true,
	refreshProfile: async () => {},
	currentUser: null,
});

export function AuthProvider({ children }: { children: ReactNode }) {
	const [session, setSession] = useState<Session | null>(null);
	const [sessionLoaded, setSessionLoaded] = useState(false);
	const [profile, setProfile] = useState<Profile | null>(null);
	const [stats, setStats] = useState<ProfileStats | null>(null);
	const [profileLoaded, setProfileLoaded] = useState(false);

	useEffect(() => {
		supabase.auth.getSession().then(({ data }) => {
			setSession(data.session);
			setSessionLoaded(true);
		});
		// No llamar a supabase adentro de este callback (puede trabarse el lock de auth):
		// el perfil se carga en el efecto de abajo, que depende de userId.
		const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
		return () => sub.subscription.unsubscribe();
	}, []);

	const userId = session?.user.id ?? null;

	const refreshProfile = useCallback(async () => {
		if (!userId) return;
		const [p, s] = await Promise.all([getProfile(userId), getProfileStats(userId)]);
		setProfile(p);
		setStats(s);
	}, [userId]);

	useEffect(() => {
		if (!userId) {
			setProfile(null);
			setStats(null);
			setProfileLoaded(true);
			return;
		}
		setProfileLoaded(false);
		refreshProfile()
			.catch((e) => console.error('No se pudo cargar el perfil', e))
			.finally(() => setProfileLoaded(true));
	}, [userId, refreshProfile]);

	const value = useMemo<AuthContextValue>(() => ({
		session,
		userId,
		profile,
		stats,
		loading: !sessionLoaded || !profileLoaded,
		refreshProfile,
		currentUser: profile ? toAppUser(profile, stats) : null,
	}), [session, userId, profile, stats, sessionLoaded, profileLoaded, refreshProfile]);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
	return useContext(AuthContext);
}
