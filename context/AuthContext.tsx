import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../supabase/client';
import { getProfile, getProfileStats, toLegacyUserDoc } from '../services/profiles';
import type { Profile, ProfileStats } from '../supabase/types';
import type { UserDoc } from '../firebase/types';

interface AuthContextValue {
	session: Session | null;
	userId: string | null;
	profile: Profile | null;
	stats: ProfileStats | null;
	loading: boolean;
	/** Volver a leer el perfil después de editarlo (nombre, foto, etc.). */
	refreshProfile: () => Promise<void>;
	/** @deprecated Puente de migración: usar `userId`. Se borra al terminar de migrar las pantallas. */
	firebaseUser: { uid: string } | null;
	/** @deprecated Puente de migración: usar `profile`. Se borra al terminar de migrar las pantallas. */
	userDoc: UserDoc | null;
}

const AuthContext = createContext<AuthContextValue>({
	session: null,
	userId: null,
	profile: null,
	stats: null,
	loading: true,
	refreshProfile: async () => {},
	firebaseUser: null,
	userDoc: null,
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
		firebaseUser: userId ? { uid: userId } : null,
		userDoc: profile ? toLegacyUserDoc(profile, stats, session?.user.email ?? '') : null,
	}), [session, userId, profile, stats, sessionLoaded, profileLoaded, refreshProfile]);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
	return useContext(AuthContext);
}
