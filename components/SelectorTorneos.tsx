import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { type Tournament, type TorneoRondaSeleccion, getMyTournaments, getMyLoadedRoundIndexes } from '../services/tournaments';

const COLORS = {
	border: '#2a2a2a', lime: '#c8e03a', white: '#f0f0f0', muted: '#666', dim: '#444',
};

/**
 * "Vincular a torneo": lista los torneos activos del usuario y deja elegir a qué
 * ronda de cada uno va la tarjeta. Lo usan la pantalla de publicar y la vuelta en
 * vivo (para que el resto la siga en el leaderboard mientras se juega).
 */
export default function SelectorTorneos({ selecciones, onChange, onTorneos }: {
	selecciones: TorneoRondaSeleccion[];
	onChange: (s: TorneoRondaSeleccion[]) => void;
	onTorneos?: (torneos: Tournament[]) => void;
}) {
	const { userId } = useAuth();
	const [abierto, setAbierto] = useState(false);
	const [torneos, setTorneos] = useState<Tournament[]>([]);
	const [expandido, setExpandido] = useState<string | null>(null);
	const [cargadasPorTorneo, setCargadasPorTorneo] = useState<Record<string, number[]>>({});
	const [cargandoDe, setCargandoDe] = useState<string | null>(null);

	useEffect(() => {
		if (!userId) return;
		getMyTournaments(userId)
			// el cierre por progreso propio es personal, no oculta el torneo para quien todavía tiene rondas por cargar
			.then(ts => {
				const activos = ts.filter(t => !t.finalizedManually);
				setTorneos(activos);
				onTorneos?.(activos);
			})
			.catch(() => {});
	}, [userId]);

	const toggleExpandir = async (t: Tournament) => {
		if (expandido === t.id) { setExpandido(null); return; }
		setExpandido(t.id);
		if (!(t.id in cargadasPorTorneo) && userId) {
			setCargandoDe(t.id);
			const cargadas = await getMyLoadedRoundIndexes(t.id, userId).catch(() => [] as number[]);
			setCargadasPorTorneo(prev => ({ ...prev, [t.id]: cargadas }));
			setCargandoDe(null);
		}
	};

	const toggleRonda = (tournamentId: string, roundIndex: number) => {
		const yaEsta = selecciones.some(s => s.tournamentId === tournamentId && s.roundIndex === roundIndex);
		onChange(yaEsta
			? selecciones.filter(s => !(s.tournamentId === tournamentId && s.roundIndex === roundIndex))
			// Una vuelta va a una sola ronda de cada torneo.
			: [...selecciones.filter(s => s.tournamentId !== tournamentId), { tournamentId, roundIndex }]);
	};

	if (torneos.length === 0) return null;

	return (
		<>
			<TouchableOpacity style={styles.toggleRow} onPress={() => setAbierto(v => !v)}>
				<View style={{ flex: 1 }}>
					<Text style={styles.toggleTitle}>Vincular a torneo</Text>
					<Text style={styles.toggleSub}>
						{selecciones.length === 0 ? 'Ninguna seleccionada' : selecciones.map(s => {
							const t = torneos.find(t => t.id === s.tournamentId);
							return `${t?.name ?? '?'} · Ronda ${s.roundIndex + 1}`;
						}).join(', ')}
					</Text>
				</View>
				<Ionicons name={abierto ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.muted} />
			</TouchableOpacity>
			{abierto && (
				<View style={{ marginBottom: 4 }}>
					{torneos.map(t => {
						const totalRondas = t.roundDates.length || 1;
						const cargadas = cargadasPorTorneo[t.id] ?? [];
						const disponibles = Array.from({ length: totalRondas }, (_, i) => i).filter(i => !cargadas.includes(i));
						const elegida = selecciones.find(s => s.tournamentId === t.id);
						return (
							<View key={t.id}>
								<TouchableOpacity style={styles.torneoRow} onPress={() => toggleExpandir(t)}>
									<View style={{ flex: 1, gap: 1 }}>
										<Text style={[styles.torneoText, !!elegida && { color: COLORS.white, fontWeight: '600' }]}>{t.name}</Text>
										<Text style={styles.torneoSub}>{t.modality}{elegida ? ` · Ronda ${elegida.roundIndex + 1}` : ''}</Text>
									</View>
									<Ionicons name={expandido === t.id ? 'chevron-up' : 'chevron-down'} size={16} color={COLORS.dim} />
								</TouchableOpacity>
								{expandido === t.id && (
									cargandoDe === t.id ? (
										<ActivityIndicator size="small" color={COLORS.lime} style={{ marginVertical: 10 }} />
									) : disponibles.length === 0 ? (
										<Text style={styles.vacio}>Ya cargaste todas las rondas de este torneo.</Text>
									) : (
										<View style={{ marginBottom: 6, marginLeft: 8 }}>
											{disponibles.map(i => {
												const sel = elegida?.roundIndex === i;
												return (
													<TouchableOpacity key={i} style={styles.rondaRow} onPress={() => toggleRonda(t.id, i)}>
														<Text style={[styles.rondaText, sel && { color: COLORS.white, fontWeight: '600' }]}>Ronda {i + 1}</Text>
														{sel && <Ionicons name="checkmark" size={16} color={COLORS.lime} />}
													</TouchableOpacity>
												);
											})}
										</View>
									)
								)}
							</View>
						);
					})}
				</View>
			)}
		</>
	);
}

const styles = StyleSheet.create({
	toggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 0.5, borderBottomColor: COLORS.border, marginBottom: 16 },
	toggleTitle: { fontSize: 15, fontWeight: '600', color: COLORS.white },
	toggleSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
	torneoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderBottomWidth: 0.5, borderBottomColor: '#1a1a1a' },
	torneoText: { fontSize: 14, color: COLORS.muted },
	torneoSub: { fontSize: 11, color: COLORS.dim, marginTop: 1 },
	rondaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingLeft: 8, borderBottomWidth: 0.5, borderBottomColor: '#1a1a1a' },
	rondaText: { fontSize: 13, color: COLORS.muted },
	vacio: { fontSize: 12, color: COLORS.dim, paddingVertical: 10, paddingLeft: 8 },
});
