import { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ZoomableImage from './ZoomableImage';

/**
 * Visor de fotos a pantalla completa, el mismo en toda la app (feed, grupos, perfil).
 * Fondo: la app atrás oscurecida al 80%. Una foto a la vez: la propia foto maneja el
 * zoom, deslizar para pasar de foto, deslizar abajo o tocar afuera para cerrar.
 */
export default function PhotoLightbox({ visible, photos, initialIndex = 0, onClose }: {
	visible: boolean;
	photos: string[];
	initialIndex?: number;
	onClose: () => void;
}) {
	const { width, height } = useWindowDimensions();
	const [index, setIndex] = useState(initialIndex);
	useEffect(() => { if (visible) setIndex(initialIndex); }, [visible, initialIndex]);
	if (!visible || photos.length === 0) return null;
	const actual = Math.min(index, photos.length - 1);
	const pasar = (dir: 1 | -1) => {
		const nuevo = actual + dir;
		if (nuevo < 0 || nuevo >= photos.length) return false;
		setIndex(nuevo);
		return true;
	};
	return (
		<Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
			<View style={styles.overlay}>
				<ZoomableImage uri={photos[actual]} width={width} height={height} onSwipe={pasar} onClose={onClose} />
				<TouchableOpacity style={styles.close} onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
					<Ionicons name="close" size={28} color="#fff" />
				</TouchableOpacity>
				{photos.length > 1 && <Text style={styles.count}>{actual + 1} / {photos.length}</Text>}
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', alignItems: 'center', justifyContent: 'center' },
	close: { position: 'absolute', top: 50, right: 20, zIndex: 10 },
	count: { position: 'absolute', top: 56, alignSelf: 'center', color: '#fff', fontSize: 14, fontWeight: '600' },
});
