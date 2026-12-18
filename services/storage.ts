import { File } from 'expo-file-system';
import { supabase } from '../supabase/client';

/**
 * Sube una imagen local (uri de expo-image-picker) a un bucket público y
 * devuelve su URL. Lee el archivo con expo-file-system: `fetch(uri).arrayBuffer()`
 * en algunos teléfonos devolvía unos pocos bytes de basura en vez de la imagen
 * (le pasó a una foto de perfil, que quedó de 14 bytes y no se veía).
 * La política de storage exige que `path` empiece con la carpeta del usuario: {uid}/...
 */
export async function uploadImage(bucket: 'avatars' | 'round-photos' | 'group-photos', path: string, localUri: string): Promise<string> {
	const body = await new File(localUri).arrayBuffer();
	// Una foto real nunca pesa menos de 1 KB: si llega algo así, la lectura falló.
	if (body.byteLength < 1024) throw new Error(`No se pudo leer la imagen (${body.byteLength} bytes)`);
	const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: 'image/jpeg' });
	if (error) throw error;
	return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
