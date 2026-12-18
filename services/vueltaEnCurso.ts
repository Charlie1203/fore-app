import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Course } from './courses';

// La vuelta que se está jugando hoyo por hoyo. Vive solo en el teléfono (no en
// Supabase) y se guarda en cada toque: si se cierra la app, se queda sin
// batería o entra una llamada, al volver se sigue en el mismo hoyo. Se borra al
// publicarla o al abandonarla. Más adelante la pantalla bloqueada (Live
// Activity / notificación de Android) va a leer y escribir este mismo estado.
export interface VueltaEnCurso {
	course: Course; // copia completa: la vuelta sigue aunque cambie la cancha en la base
	scores: number[]; // 18 golpes; los hoyos todavía no jugados arrancan en el par
	hole: number; // hoyo que se está mirando, 0-based
	maxHole?: number; // hasta dónde se llegó: volver a un hoyo anterior para corregir no 'borra' los siguientes
	startedAt: string;
}

const KEY = 'fore.vueltaEnCurso';

export async function getVueltaEnCurso(): Promise<VueltaEnCurso | null> {
	try {
		const raw = await AsyncStorage.getItem(KEY);
		return raw ? (JSON.parse(raw) as VueltaEnCurso) : null;
	} catch {
		return null;
	}
}

export async function saveVueltaEnCurso(v: VueltaEnCurso): Promise<void> {
	await AsyncStorage.setItem(KEY, JSON.stringify(v));
}

export async function clearVueltaEnCurso(): Promise<void> {
	await AsyncStorage.removeItem(KEY);
}
