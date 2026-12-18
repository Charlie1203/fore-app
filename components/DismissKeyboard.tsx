import { Keyboard, View, type StyleProp, type ViewStyle } from 'react-native';
import type { ReactNode } from 'react';

/**
 * Tocar cualquier parte "vacía" de la pantalla (que no sea un botón, un campo
 * de texto ni algo que scrollee) cierra el teclado, como en cualquier app.
 * Solo reclama el toque si el teclado está abierto, así no interfiere con nada
 * cuando está cerrado. Los Modal son ventanas aparte: cada uno con campos de
 * texto necesita su propio DismissKeyboard adentro.
 */
export default function DismissKeyboard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
	return (
		<View
			style={[{ flex: 1 }, style]}
			onStartShouldSetResponder={() => Keyboard.isVisible()}
			onResponderRelease={() => Keyboard.dismiss()}
		>
			{children}
		</View>
	);
}
