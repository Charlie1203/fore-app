import { useEffect, useRef } from 'react';
import { Animated, Image, PanResponder, View, type GestureResponderEvent } from 'react-native';

const MAX_SCALE = 4;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 280;
const SWIPE_MIN = 60; // px para pasar de foto o cerrar

function distancia(e: GestureResponderEvent): number {
	const [a, b] = e.nativeEvent.touches;
	return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

/**
 * Foto a pantalla completa con zoom. Maneja ella TODOS los gestos (no va dentro
 * de un ScrollView, que se queda con el primer dedo y no deja pellizcar):
 * - pellizcar: agrandar / achicar
 * - arrastrar con zoom: moverse por la foto
 * - doble toque: agrandar donde se tocó / volver
 * - sin zoom, deslizar a los costados: foto anterior / siguiente; hacia abajo: cerrar
 * - un toque afuera de la foto: cerrar
 * Solo piezas de React Native (sin módulos nativos): anda en Expo Go y llega por actualización.
 */
export default function ZoomableImage({ uri, width, height, onSwipe, onClose }: {
	uri: string;
	width: number;
	height: number;
	onSwipe?: (dir: 1 | -1) => boolean; // 1 = siguiente; false si no hay más fotos para ese lado
	onClose?: () => void;
}) {
	const scale = useRef(new Animated.Value(1)).current;
	const tx = useRef(new Animated.Value(0)).current;
	const ty = useRef(new Animated.Value(0)).current;

	const cur = useRef({ scale: 1, x: 0, y: 0 });
	const base = useRef({ scale: 1, x: 0, y: 0, dist: 0, dedos: 0, dx: 0, dy: 0 });
	const pellizco = useRef(false); // si en este gesto hubo dos dedos, no cuenta como deslizar
	const ultimoToque = useRef(0);
	const toqueSimple = useRef<ReturnType<typeof setTimeout> | null>(null);
	// Proporción de la foto (ancho/alto), para saber qué parte de la pantalla ocupa.
	const proporcion = useRef<number | null>(null);
	// Los callbacks cambian con cada render; el responder se crea una sola vez.
	const props = useRef({ onSwipe, onClose, width, height });
	props.current = { onSwipe, onClose, width, height };

	// Foto nueva: arranca sin zoom.
	useEffect(() => {
		cur.current = { scale: 1, x: 0, y: 0 };
		scale.setValue(1); tx.setValue(0); ty.setValue(0);
		proporcion.current = null;
		Image.getSize(uri, (w, h) => { if (h > 0) proporcion.current = w / h; }, () => {});
		return () => { if (toqueSimple.current) clearTimeout(toqueSimple.current); };
	}, [uri]);

	// ¿El punto (en coordenadas de la pantalla de la foto) cae sobre la foto?
	const tocaLaFoto = (px: number, py: number) => {
		const { width: w, height: h } = props.current;
		const r = proporcion.current;
		if (!r) return true; // sin medidas todavía: no cerrar por las dudas
		// resizeMode contain: entra entera, centrada.
		const fotoW = w / h > r ? h * r : w;
		const fotoH = w / h > r ? h : w / r;
		const { scale: s, x, y } = cur.current;
		const cx = w / 2 + x;
		const cy = h / 2 + y;
		return Math.abs(px - cx) <= (fotoW * s) / 2 && Math.abs(py - cy) <= (fotoH * s) / 2;
	};

	const limitar = (x: number, y: number, s: number) => {
		const { width: w, height: h } = props.current;
		const maxX = (w * s - w) / 2;
		const maxY = (h * s - h) / 2;
		return { x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) };
	};

	const aplicar = (s: number, x: number, y: number) => {
		cur.current = { scale: s, x, y };
		scale.setValue(s); tx.setValue(x); ty.setValue(y);
	};

	const animarA = (s: number, x: number, y: number) => {
		cur.current = { scale: s, x, y };
		Animated.parallel([
			Animated.spring(scale, { toValue: s, useNativeDriver: true, friction: 7 }),
			Animated.spring(tx, { toValue: x, useNativeDriver: true, friction: 7 }),
			Animated.spring(ty, { toValue: y, useNativeDriver: true, friction: 7 }),
		]).start();
	};

	const tomarBase = (e: GestureResponderEvent, dx: number, dy: number) => {
		const dedos = e.nativeEvent.touches.length;
		if (dedos >= 2) pellizco.current = true;
		base.current = {
			scale: cur.current.scale, x: cur.current.x, y: cur.current.y,
			dist: dedos >= 2 ? distancia(e) : 0, dedos, dx, dy,
		};
	};

	const dobleToque = (locationX: number, locationY: number) => {
		const { width: w, height: h } = props.current;
		if (cur.current.scale > 1.01) {
			animarA(1, 0, 0);
		} else {
			const s = DOUBLE_TAP_ZOOM;
			const p = limitar((w / 2 - locationX) * (s - 1), (h / 2 - locationY) * (s - 1), s);
			animarA(s, p.x, p.y);
		}
	};

	const responder = useRef(PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onStartShouldSetPanResponderCapture: () => true,
		onMoveShouldSetPanResponder: () => true,
		onMoveShouldSetPanResponderCapture: () => true,
		onPanResponderTerminationRequest: () => false,
		onPanResponderGrant: (e, g) => {
			pellizco.current = false;
			tomarBase(e, g.dx, g.dy);
		},
		onPanResponderMove: (e, g) => {
			const dedos = e.nativeEvent.touches.length;
			if (dedos !== base.current.dedos) { tomarBase(e, g.dx, g.dy); return; }
			const b = base.current;
			const mx = g.dx - b.dx;
			const my = g.dy - b.dy;
			if (dedos >= 2 && b.dist > 0) {
				const s = Math.max(0.8, Math.min(MAX_SCALE, b.scale * (distancia(e) / b.dist)));
				const p = limitar(b.x + mx, b.y + my, s);
				aplicar(s, p.x, p.y);
			} else if (dedos === 1 && cur.current.scale > 1.01) {
				const p = limitar(b.x + mx, b.y + my, cur.current.scale);
				aplicar(cur.current.scale, p.x, p.y);
			} else if (dedos === 1 && !pellizco.current) {
				// Sin zoom: la foto sigue al dedo (para pasar de foto o cerrar).
				aplicar(1, mx, Math.max(0, my));
			}
		},
		onPanResponderRelease: (e, g) => {
			const { scale: s, x, y } = cur.current;
			const sinMover = Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8;
			if (sinMover && !pellizco.current) {
				const ahora = Date.now();
				// pageX/pageY: la foto ocupa toda la pantalla, así que coinciden con sus coordenadas.
				const { pageX, pageY } = e.nativeEvent;
				if (ahora - ultimoToque.current < DOUBLE_TAP_MS) {
					ultimoToque.current = 0;
					if (toqueSimple.current) { clearTimeout(toqueSimple.current); toqueSimple.current = null; }
					dobleToque(pageX, pageY);
				} else {
					ultimoToque.current = ahora;
					// Un toque solo afuera de la foto la cierra; se espera por si es un doble toque.
					if (!tocaLaFoto(pageX, pageY)) {
						toqueSimple.current = setTimeout(() => {
							toqueSimple.current = null;
							props.current.onClose?.();
						}, DOUBLE_TAP_MS);
					}
				}
				return;
			}
			if (s > 1.05) {
				const p = limitar(x, y, s);
				animarA(s, p.x, p.y);
				return;
			}
			if (!pellizco.current) {
				const { onSwipe: swipe, onClose: close } = props.current;
				if (Math.abs(g.dx) > SWIPE_MIN && Math.abs(g.dx) > Math.abs(g.dy) && swipe && swipe(g.dx < 0 ? 1 : -1)) {
					return;
				}
				if (g.dy > SWIPE_MIN * 2 && g.dy > Math.abs(g.dx) && close) {
					close();
					return;
				}
			}
			animarA(1, 0, 0);
		},
	})).current;

	return (
		<View style={{ width, height, overflow: 'hidden' }} {...responder.panHandlers}>
			<Animated.Image
				source={{ uri }}
				resizeMode="contain"
				style={{ width, height, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}
			/>
		</View>
	);
}
