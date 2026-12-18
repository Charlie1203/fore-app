import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Course } from '../services/courses';

const COLORS = {
	bg: '#0f0f0f', card: '#1a1a1a', border: '#2a2a2a',
	lime: '#c8e03a', white: '#f0f0f0', muted: '#666', dim: '#444', red: '#e07070',
};

function nombreResultado(diff: number): string {
	if (diff <= -3) return 'Albatross';
	if (diff === -2) return 'Eagle';
	if (diff === -1) return 'Birdie';
	if (diff === 0) return 'Par';
	if (diff === 1) return 'Bogey';
	if (diff === 2) return 'Doble bogey';
	return `+${diff}`;
}

function formatVsPar(n: number): string {
	return n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`;
}

/**
 * Carga hoyo por hoyo mientras se juega. No guarda nada por sí misma: recibe el
 * estado y avisa los cambios; UploadScreen lo persiste en el teléfono en cada toque.
 */
export default function VueltaEnVivo({ course, scores, hole, maxHole, onChangeScore, onGoTo, onFinish, onAbandon }: {
	course: Course;
	scores: number[];
	hole: number;
	maxHole: number; // el hoyo más lejano al que se llegó
	onChangeScore: (hole: number, value: number) => void;
	onGoTo: (hole: number) => void;
	onFinish: (holesPlayed: 9 | 18) => void;
	onAbandon: () => void;
}) {
	const par = course.pars[hole];
	const score = scores[hole];
	const diff = score - par;
	const nueve = hole < 9 ? course.frontLabel : course.backLabel;

	// Cómo viene la vuelta: cuenta todos los hoyos jugados (hasta el más lejano al
	// que se llegó), aunque ahora se esté corrigiendo uno anterior.
	const jugados = scores.slice(0, maxHole + 1);
	const totalScore = jugados.reduce((a, b) => a + b, 0);
	const totalPar = course.pars.slice(0, maxHole + 1).reduce((a, b) => a + b, 0);
	const vsPar = totalScore - totalPar;

	const esUltimo = hole === 17;
	// Terminar con 9 hoyos: siempre desde el hoyo 9 (aunque ya se haya pasado al 10
	// sin querer), y también desde el 10 si todavía no se cargó nada más adelante.
	// Se guardan solo los primeros 9 (UploadScreen corta en holesPlayed).
	const puedeTerminarEn9 = hole === 8 || (hole === 9 && maxHole === 9);
	const corrigiendo = hole < maxHole;

	const confirmarAbandono = () => {
		Alert.alert('Abandonar vuelta', 'Se borra lo que cargaste de esta vuelta. ¿Seguro?', [
			{ text: 'Cancelar', style: 'cancel' },
			{ text: 'Abandonar', style: 'destructive', onPress: onAbandon },
		]);
	};

	return (
		<ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
			<Text style={styles.cancha} numberOfLines={1}>{course.clubName} · {course.name}</Text>

			<View style={styles.holeCard}>
				<Text style={styles.holeLabel}>{nueve.toUpperCase()}</Text>
				<Text style={styles.holeNumber}>Hoyo {hole + 1}</Text>
				<Text style={styles.holePar}>Par {par}</Text>

				<View style={styles.counterRow}>
					<TouchableOpacity
						style={styles.counterBtn}
						onPress={() => onChangeScore(hole, Math.max(1, score - 1))}
						hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
					>
						<Ionicons name="remove" size={34} color={COLORS.white} />
					</TouchableOpacity>
					<View style={styles.scoreBox}>
						<Text style={styles.score}>{score}</Text>
						<Text style={styles.scoreLabel}>golpes</Text>
					</View>
					<TouchableOpacity
						style={styles.counterBtn}
						onPress={() => onChangeScore(hole, score + 1)}
						hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
					>
						<Ionicons name="add" size={34} color={COLORS.white} />
					</TouchableOpacity>
				</View>

				<Text style={[styles.resultado, { color: diff <= 0 ? COLORS.lime : diff === 1 ? COLORS.white : COLORS.red }]}>
					{nombreResultado(diff)}
				</Text>
			</View>

			<View style={styles.totalRow}>
				<Text style={styles.totalLabel}>Llevás</Text>
				<Text style={[styles.totalValue, { color: vsPar <= 0 ? COLORS.lime : COLORS.white }]}>{formatVsPar(vsPar)}</Text>
				<Text style={styles.totalSub}>{totalScore} golpes en {maxHole + 1} {maxHole === 0 ? 'hoyo' : 'hoyos'}</Text>
			</View>

			<View style={styles.navRow}>
				<TouchableOpacity style={[styles.navBtn, hole === 0 && { opacity: 0.3 }]} disabled={hole === 0} onPress={() => onGoTo(hole - 1)}>
					<Ionicons name="chevron-back" size={18} color={COLORS.white} />
					<Text style={styles.navText}>Anterior</Text>
				</TouchableOpacity>
				{esUltimo ? (
					<TouchableOpacity style={[styles.navBtn, styles.navBtnPrimary]} onPress={() => onFinish(18)}>
						<Text style={styles.navTextPrimary}>Terminar vuelta</Text>
						<Ionicons name="checkmark" size={18} color="#0f0f0f" />
					</TouchableOpacity>
				) : (
					<TouchableOpacity style={[styles.navBtn, styles.navBtnPrimary]} onPress={() => onGoTo(hole + 1)}>
						<Text style={styles.navTextPrimary}>Siguiente</Text>
						<Ionicons name="chevron-forward" size={18} color="#0f0f0f" />
					</TouchableOpacity>
				)}
			</View>
			{corrigiendo && (
				<TouchableOpacity onPress={() => onGoTo(maxHole)} style={{ alignSelf: 'center', marginTop: 14 }}>
					<Text style={styles.volver}>Volver al hoyo {maxHole + 1} →</Text>
				</TouchableOpacity>
			)}
			{puedeTerminarEn9 && (
				<TouchableOpacity onPress={() => onFinish(9)} style={{ alignSelf: 'center', marginTop: 14 }}>
					<Text style={styles.link}>{hole === 8 ? 'Jugué solo 9 hoyos, terminar acá' : '¿Jugaste solo 9? Terminar con 9 hoyos'}</Text>
				</TouchableOpacity>
			)}

			{/* Mini tarjeta: tocar un hoyo salta a ese hoyo */}
			{[0, 9].map(offset => (
				<View key={offset} style={styles.miniRow}>
					{course.pars.slice(offset, offset + 9).map((p, i) => {
						const h = offset + i;
						const jugado = h <= maxHole;
						const d = scores[h] - p;
						// Se puede ir a un hoyo jugado o al siguiente, no saltar varios adelante sin querer.
						const alcanzable = h <= maxHole + 1;
						return (
							<TouchableOpacity key={h} style={[styles.miniCell, h === hole && styles.miniCellActive]} onPress={() => onGoTo(h)} disabled={!alcanzable}>
								<Text style={styles.miniNum}>{h + 1}</Text>
								<Text style={[styles.miniScore, !jugado && { color: COLORS.dim }, jugado && d < 0 && { color: COLORS.lime }, jugado && d > 1 && { color: COLORS.red }]}>
									{jugado ? scores[h] : '·'}
								</Text>
							</TouchableOpacity>
						);
					})}
				</View>
			))}

			<TouchableOpacity onPress={confirmarAbandono} style={{ alignSelf: 'center', marginTop: 28 }}>
				<Text style={styles.abandonar}>Abandonar vuelta</Text>
			</TouchableOpacity>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: { paddingHorizontal: 18, paddingBottom: 40 },
	cancha: { fontSize: 13, color: COLORS.muted, textAlign: 'center', marginBottom: 14 },
	holeCard: { backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 0.5, borderColor: COLORS.border, paddingVertical: 22, alignItems: 'center' },
	holeLabel: { fontSize: 11, color: COLORS.lime, letterSpacing: 1.2, fontWeight: '700' },
	holeNumber: { fontSize: 30, fontWeight: '800', color: COLORS.white, marginTop: 4 },
	holePar: { fontSize: 15, color: COLORS.muted, marginTop: 2 },
	counterRow: { flexDirection: 'row', alignItems: 'center', gap: 28, marginTop: 22 },
	counterBtn: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#242424', alignItems: 'center', justifyContent: 'center' },
	scoreBox: { alignItems: 'center', minWidth: 80 },
	score: { fontSize: 64, fontWeight: '800', color: COLORS.white, lineHeight: 70 },
	scoreLabel: { fontSize: 12, color: COLORS.muted },
	resultado: { fontSize: 15, fontWeight: '700', marginTop: 14 },
	totalRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginTop: 18 },
	totalLabel: { fontSize: 14, color: COLORS.muted },
	totalValue: { fontSize: 22, fontWeight: '800' },
	totalSub: { fontSize: 12, color: COLORS.dim },
	navRow: { flexDirection: 'row', gap: 12, marginTop: 22 },
	navBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 15, borderRadius: 12, backgroundColor: COLORS.card, borderWidth: 0.5, borderColor: COLORS.border },
	navBtnPrimary: { backgroundColor: COLORS.lime, borderColor: COLORS.lime },
	navText: { fontSize: 15, fontWeight: '700', color: COLORS.white },
	navTextPrimary: { fontSize: 15, fontWeight: '800', color: '#0f0f0f' },
	link: { fontSize: 13, color: COLORS.muted, textDecorationLine: 'underline' },
	volver: { fontSize: 14, color: COLORS.lime, fontWeight: '700' },
	miniRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
	miniCell: { width: 34, alignItems: 'center', paddingVertical: 6, borderRadius: 8 },
	miniCellActive: { backgroundColor: '#1a2a0a' },
	miniNum: { fontSize: 10, color: COLORS.dim },
	miniScore: { fontSize: 15, fontWeight: '700', color: COLORS.white, marginTop: 2 },
	abandonar: { fontSize: 13, color: COLORS.red },
});
