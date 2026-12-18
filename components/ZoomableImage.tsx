import { useRef } from 'react';
import { Animated, PanResponder, View, type GestureResponderEvent } from 'react-native';

const MAX_SCALE = 4;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 280;

function distancia(e: GestureResponderEvent): number {
	const [a, b] = e.nativeEvent.touches;
	return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

/**
 * Foto a pantalla completa con zoom: pellizcar para agrandar, arrastrar para
 * moverse cuando está agrandada, doble toque para agrandar / volver.
 * Hecha solo con piezas de React Native (sin módulos nativos), así anda en
 * Expo Go y llega por actualización sin reinstalar la app.
 * Avisa con onZoomChange para que el carrusel no pase de foto mientras hay zoom.
 */
export default function ZoomableImage({ uri, width, height, onZoomChange }: {
	uri: string;
	width: number;
	height: number;
	onZoomChange?: (zoomed: boolean) => void;
}) {
	const scale = useRef(new Animated.Value(1)).current;
	const tx = useRef(new Animated.Value(0)).current;
	const ty = useRef(new Animated.Value(0)).current;

	// Valores "actuales" (los Animated.Value no se leen sincrónicamente).
	const cur = useRef({ scale: 1, x: 0, y: 0 });
	// Al empezar cada gesto (o cuando cambia la cantidad de dedos) se toma la base.
	const base = useRef({ scale: 1, x: 0, y: 0, dist: 0, dedos: 0, dx: 0, dy: 0 });
	const ultimoToque = useRef(0);
	const zoomed = useRef(false);

	const avisarZoom = (z: boolean) => {
		if (z !== zoomed.current) {
			zoomed.current = z;
			onZoomChange?.(z);
		}
	};

	// No dejar que la foto se vaya fuera de la pantalla.
	const limitar = (x: number, y: number, s: number) => {
		const maxX = (width * s - width) / 2;
		const maxY = (height * s - height) / 2;
		return { x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) };
	};

	const aplicar = (s: number, x: number, y: number) => {
		cur.current = { scale: s, x, y };
		scale.setValue(s);
		tx.setValue(x);
		ty.setValue(y);
	};

	const animarA = (s: number, x: number, y: number) => {
		cur.current = { scale: s, x, y };
		avisarZoom(s > 1.01);
		Animated.parallel([
			Animated.spring(scale, { toValue: s, useNativeDriver: true, friction: 7 }),
			Animated.spring(tx, { toValue: x, useNativeDriver: true, friction: 7 }),
			Animated.spring(ty, { toValue: y, useNativeDriver: true, friction: 7 }),
		]).start();
	};

	const tomarBase = (e: GestureResponderEvent, dx: number, dy: number) => {
		const dedos = e.nativeEvent.touches.length;
		base.current = {
			scale: cur.current.scale, x: cur.current.x, y: cur.current.y,
			dist: dedos >= 2 ? distancia(e) : 0, dedos, dx, dy,
		};
	};

	const responder = useRef(PanResponder.create({
		// Dos dedos = zoom. Un dedo solo si ya hay zoom (para moverse); si no, el carrusel pasa de foto.
		onStartShouldSetPanResponder: e => e.nativeEvent.touches.length >= 2 || zoomed.current,
		onStartShouldSetPanResponderCapture: e => e.nativeEvent.touches.length >= 2,
		onMoveShouldSetPanResponder: e => e.nativeEvent.touches.length >= 2 || zoomed.current,
		onMoveShouldSetPanResponderCapture: e => e.nativeEvent.touches.length >= 2 || zoomed.current,
		onPanResponderTerminationRequest: () => false,
		onPanResponderGrant: (e, g) => tomarBase(e, g.dx, g.dy),
		onPanResponderMove: (e, g) => {
			const dedos = e.nativeEvent.touches.length;
			if (dedos !== base.current.dedos) { tomarBase(e, g.dx, g.dy); return; }
			const b = base.current;
			if (dedos >= 2 && b.dist > 0) {
				const s = Math.max(0.8, Math.min(MAX_SCALE, b.scale * (distancia(e) / b.dist)));
				const p = limitar(b.x + (g.dx - b.dx), b.y + (g.dy - b.dy), s);
				aplicar(s, p.x, p.y);
				avisarZoom(true);
			} else if (dedos === 1 && cur.current.scale > 1) {
				const p = limitar(b.x + (g.dx - b.dx), b.y + (g.dy - b.dy), cur.current.scale);
				aplicar(cur.current.scale, p.x, p.y);
			}
		},
		onPanResponderRelease: () => {
			const { scale: s, x, y } = cur.current;
			if (s <= 1.05) animarA(1, 0, 0);
			else { const p = limitar(x, y, s); animarA(s, p.x, p.y); }
		},
	})).current;

	// Doble toque: detectado aparte del gesto (así funciona también sin zoom).
	const onTouchEnd = (e: GestureResponderEvent) => {
		if (e.nativeEvent.touches.length > 0) return;
		const ahora = Date.now();
		if (ahora - ultimoToque.current < DOUBLE_TAP_MS) {
			ultimoToque.current = 0;
			if (cur.current.scale > 1.01) {
				animarA(1, 0, 0);
			} else {
				// Agranda hacia donde se tocó.
				const { locationX, locationY } = e.nativeEvent;
				const s = DOUBLE_TAP_ZOOM;
				const p = limitar((width / 2 - locationX) * (s - 1), (height / 2 - locationY) * (s - 1), s);
				animarA(s, p.x, p.y);
			}
		} else {
			ultimoToque.current = ahora;
		}
	};

	return (
		<View style={{ width, height, overflow: 'hidden' }} onTouchEnd={onTouchEnd} {...responder.panHandlers}>
			<Animated.Image
				source={{ uri }}
				resizeMode="contain"
				style={{ width, height, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}
			/>
		</View>
	);
}
