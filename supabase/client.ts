import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

// La publishable key es pública a propósito: va dentro de la app y la seguridad
// la ponen las políticas RLS de supabase/schema.sql. La secret key NUNCA va acá.
export const SUPABASE_URL = 'https://naxlfivgloocaanhwplz.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_DN85ae25XPzWDdOmUQvjcQ_uECRlC9u';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
	auth: {
		storage: AsyncStorage,
		autoRefreshToken: true,
		persistSession: true,
		detectSessionInUrl: false, // en React Native no hay URL de navegador
	},
});

// Refresca el token solo mientras la app está en primer plano (recomendación oficial para React Native).
AppState.addEventListener('change', (state) => {
	if (state === 'active') {
		supabase.auth.startAutoRefresh();
	} else {
		supabase.auth.stopAutoRefresh();
	}
});
