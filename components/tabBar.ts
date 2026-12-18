// Alto de la barra de pestañas. Desde Android 15 (y siempre en Expo SDK 58) la
// app dibuja también detrás de los botones del sistema, así que el espacio de
// abajo no puede ser fijo: depende de cada teléfono (3 botones de Android ~48,
// rayita del iPhone ~34, gestos de Android ~20). Se pide con useSafeAreaInsets()
// y se pasa acá. El mínimo de 20 mantiene el aspecto de siempre en teléfonos sin
// barra del sistema.
export const TAB_BAR_CONTENT_H = 60;

export function tabBarBottomPadding(bottomInset: number): number {
	return Math.max(bottomInset, 20);
}

export function tabBarHeight(bottomInset: number): number {
	return TAB_BAR_CONTENT_H + tabBarBottomPadding(bottomInset);
}
