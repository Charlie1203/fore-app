import { PermissionsAndroid, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// Notificación fija de Android con botones (−1 / +1 / siguiente hoyo) para cargar la
// vuelta en vivo con el teléfono bloqueado. El código nativo está en ./android.
//
// En iPhone y en Expo Go el módulo no existe: todas las funciones no hacen nada,
// así la app funciona igual (la versión de iPhone será una Live Activity).

interface LiveRoundNative {
	update(stateJson: string): void;
	getState(): string | null;
	stop(): void;
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<LiveRoundNative>('LiveRound') : null;

export interface LiveRoundState {
	clubName: string;
	courseName: string;
	frontLabel: string;
	backLabel: string;
	pars: number[];
	scores: number[];
	hole: number;
	maxHole: number;
	startedAt: string;
	updatedAt: number; // ms; gana el cambio más nuevo entre la app y la notificación
	// Vinculada a un torneo: la notificación sube cada toque a Supabase sola (sin abrir la app).
	sync?: { url: string; key: string; token: string } | null;
}

export const liveRoundAvailable = native != null;

/** Android 13+ pide permiso para mostrar notificaciones. Devuelve si se puede mostrar. */
export async function requestLiveRoundPermission(): Promise<boolean> {
	if (!native) return false;
	if (Number(Platform.Version) < 33) return true;
	const result = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as any);
	return result === PermissionsAndroid.RESULTS.GRANTED;
}

export function updateLiveRound(state: LiveRoundState): void {
	native?.update(JSON.stringify(state));
}

export function getLiveRound(): LiveRoundState | null {
	const raw = native?.getState();
	if (!raw) return null;
	try {
		return JSON.parse(raw) as LiveRoundState;
	} catch {
		return null;
	}
}

export function stopLiveRound(): void {
	native?.stop();
}
