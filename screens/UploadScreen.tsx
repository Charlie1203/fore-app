import { View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput, Image, Alert, ActivityIndicator, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import type { HoleResult } from '../supabase/types';
import { createRound, getUserRounds } from '../services/rounds';
import { type Club, type Course, getClubs } from '../services/courses';
import { getVueltaEnCurso, saveVueltaEnCurso, clearVueltaEnCurso } from '../services/vueltaEnCurso';
import VueltaEnVivo from '../components/VueltaEnVivo';
import { getLiveRound, requestLiveRoundPermission, stopLiveRound, updateLiveRound } from '../modules/live-round';
import { type Tournament, type TorneoRondaSeleccion, linkRoundToTournaments, getMyTournaments, getMyLoadedRoundIndexes } from '../services/tournaments';

const COLORS = {
  bg: '#0f0f0f', card: '#1a1a1a', border: '#2a2a2a',
  lime: '#c8e03a', white: '#f0f0f0', muted: '#666', dim: '#444',
  red: '#e07070', dark2: '#242424',
};

// Solo hasta elegir cancha: después se usan los pares reales de la cancha (services/courses.ts).
const DEFAULT_PARS = [4, 4, 5, 3, 4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 4, 4, 5];

// 5 = vuelta en vivo (hoyo por hoyo); después va a 4 (Publicar).
type Step = 1 | 2 | 3 | 4 | 5;
function stepTitle(step: Step, course: Course | null): string {
  if (step === 1) return 'Cargar tarjeta';
  if (step === 5) return 'Vuelta en vivo';
  if (step === 2) return `${course?.frontLabel ?? 'Ida'} · hoyos 1-9`;
  if (step === 3) return `${course?.backLabel ?? 'Vuelta'} · hoyos 10-18`;
  return 'Publicar';
}

function StepIndicator({ step }: { step: Step }) {
  return (
    <View style={styles.stepRow}>
      {[1, 2, 3, 4].map(n => (
        <View key={n} style={{ flexDirection: 'row', alignItems: 'center', flex: n < 4 ? 1 : undefined }}>
          <View style={[styles.stepDot, step >= n && styles.stepDotActive]} />
          {n < 4 && <View style={[styles.stepLine, step > n && styles.stepLineActive]} />}
        </View>
      ))}
    </View>
  );
}

function StepCancha({ course, onNext }: {
  course: Course | null;
  onNext: (course: Course, modo: 'vivo' | 'tarjeta') => void;
}) {
  const { userId } = useAuth();
  const [clubs, setClubs] = useState<Club[]>([]);
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(course);
  const [search, setSearch] = useState('');
  const [recientes, setRecientes] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const lista = await getClubs();
        if (cancelled) return;
        setClubs(lista);
        if (course) setSelectedClubId(lista.find(c => c.name === course.clubName)?.id ?? null);
        // Últimas 3 canchas jugadas, buscadas entre las que existen hoy
        // (las vueltas viejas de una cancha que ya no está se saltean).
        if (userId) {
          const rounds = await getUserRounds(userId, 15);
          const todas = lista.flatMap(c => c.courses);
          const vistas = new Set<string>();
          const list: Course[] = [];
          rounds.forEach(r => {
            const match = todas.find(c => c.clubName === r.clubName && c.name === r.courseName);
            if (match && !vistas.has(match.id) && list.length < 3) { vistas.add(match.id); list.push(match); }
          });
          if (!cancelled) setRecientes(list);
        }
      } catch (e) {
        console.error('No se pudieron cargar los clubes', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [userId]);

  const filtered = search.length > 0 ? clubs.filter(c => c.name.toLowerCase().includes(search.toLowerCase())) : [];
  const clubData = clubs.find(c => c.id === selectedClubId);

  const elegirClub = (c: Club) => {
    setSelectedClubId(c.id);
    // Un club con una sola cancha la elige sola; con varias (ej. las 6 de BAGC) se muestran abajo.
    setSelectedCourse(c.courses.length === 1 ? c.courses[0] : null);
  };

  const empezar = (modo: 'vivo' | 'tarjeta') => {
    if (selectedCourse) onNext(selectedCourse, modo);
  };

  return (
    <ScrollView keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={styles.stepContent}>
      <Text style={styles.stepTitle}>¿Dónde jugaste?</Text>

      <View style={styles.searchBox}>
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar club..."
          placeholderTextColor={COLORS.dim}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {loading && <ActivityIndicator color={COLORS.lime} style={{ marginTop: 16 }} />}

      {search.length === 0 && !loading && recientes.length === 0 && !clubData && (
        <Text style={styles.hintText}>Buscá tu club para empezar.</Text>
      )}

      {search.length === 0 && !loading && recientes.length > 0 && !clubData && (
        <>
          {recientes.map(r => (
            <TouchableOpacity
              key={r.id}
              style={[styles.option, selectedCourse?.id === r.id && styles.optionSelected]}
              onPress={() => setSelectedCourse(r)}
            >
              <View>
                <Text style={[styles.optionText, selectedCourse?.id === r.id && styles.optionTextSelected]}>{r.clubName}</Text>
                <Text style={styles.optionSub}>{r.name}</Text>
              </View>
              {selectedCourse?.id === r.id && <Ionicons name="checkmark" size={16} color={COLORS.lime} />}
            </TouchableOpacity>
          ))}
        </>
      )}

      {filtered.map(c => (
        <TouchableOpacity
          key={c.id}
          style={[styles.option, selectedClubId === c.id && styles.optionSelected]}
          onPress={() => elegirClub(c)}
        >
          <Text style={[styles.optionText, selectedClubId === c.id && styles.optionTextSelected]}>{c.name}</Text>
          {selectedClubId === c.id && <Ionicons name="checkmark" size={16} color={COLORS.lime} />}
        </TouchableOpacity>
      ))}

      {clubData && clubData.courses.length > 1 && (
        <>
          <Text style={[styles.label, { marginTop: 16 }]}>Cancha</Text>
          {clubData.courses.map(cr => (
            <TouchableOpacity
              key={cr.id}
              style={[styles.option, selectedCourse?.id === cr.id && styles.optionSelected]}
              onPress={() => setSelectedCourse(cr)}
            >
              <View>
                <Text style={[styles.optionText, selectedCourse?.id === cr.id && styles.optionTextSelected]}>{cr.name}</Text>
                <Text style={styles.optionSub}>Par {cr.pars.reduce((a, b) => a + b, 0)}</Text>
              </View>
              {selectedCourse?.id === cr.id && <Ionicons name="checkmark" size={16} color={COLORS.lime} />}
            </TouchableOpacity>
          ))}
        </>
      )}

      <TouchableOpacity
        style={[styles.nextBtn, !selectedCourse && { opacity: 0.4 }]}
        onPress={() => empezar('vivo')}
        disabled={!selectedCourse}
      >
        <Text style={styles.nextBtnText}>⛳ Empezar vuelta en vivo</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => empezar('tarjeta')} disabled={!selectedCourse} style={{ marginTop: 14, opacity: selectedCourse ? 1 : 0.4 }}>
        <Text style={styles.skipLink}>Ya jugué: cargar la tarjeta completa</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function HoleRow({ num, par, score, onInc, onDec }: {
  num: number; par: number; score: number;
  onInc: () => void; onDec: () => void;
}) {
  const diff = score - par;
  const scoreColor = diff < 0 ? COLORS.lime : diff > 0 ? COLORS.red : COLORS.muted;
  const diffLabel = diff === 0 ? 'Par' : diff > 0 ? `+${diff}` : `${diff}`;

  return (
    <View style={styles.holeRow}>
      <View style={styles.holeInfo}>
        <Text style={styles.holeNumText}>H{num}</Text>
        <Text style={styles.holeParText}>Par {par}</Text>
      </View>
      <View style={styles.holeControls}>
        <TouchableOpacity style={styles.controlBtn} onPress={onDec}>
          <Text style={styles.controlBtnText}>−</Text>
        </TouchableOpacity>
        <View style={styles.scoreBox}>
          <Text style={[styles.scoreText, { color: scoreColor }]}>{score}</Text>
          <Text style={[styles.diffText, { color: scoreColor }]}>{diffLabel}</Text>
        </View>
        <TouchableOpacity style={styles.controlBtn} onPress={onInc}>
          <Text style={styles.controlBtnText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function StepNueve({ club, course, label, offset, scores, coursePars, onInc, onDec, footer }: {
  club: string; course: string; label: string; offset: 0 | 9;
  scores: number[]; coursePars: number[];
  onInc: (i: number) => void; onDec: (i: number) => void;
  footer: React.ReactNode;
}) {
  const pars = coursePars.slice(offset, offset + 9);
  const holeScores = scores.slice(offset, offset + 9);
  const totalScore = holeScores.reduce((a, b) => a + b, 0);
  const totalPar = pars.reduce((a, b) => a + b, 0);
  const vsPar = totalScore - totalPar;

  return (
    <ScrollView keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={styles.stepContent}>
      <View style={styles.coursePill}>
        <Ionicons name="location-outline" size={14} color={COLORS.muted} />
        <Text style={styles.coursePillText}>{club} · {course}</Text>
      </View>

      <View style={styles.totalBox}>
        <View style={styles.totalItem}>
          <Text style={styles.totalVal}>{totalScore}</Text>
          <Text style={styles.totalLbl}>Score {label}</Text>
        </View>
        <View style={styles.totalDivider} />
        <View style={styles.totalItem}>
          <Text style={[styles.totalVal, { color: vsPar <= 0 ? COLORS.lime : COLORS.red }]}>
            {vsPar > 0 ? '+' : ''}{vsPar}
          </Text>
          <Text style={styles.totalLbl}>vs Par</Text>
        </View>
      </View>

      <Text style={styles.label}>{label}</Text>
      <View style={styles.holeGroup}>
        {pars.map((par, i) => (
          <HoleRow key={i} num={offset + i + 1} par={par} score={holeScores[i]} onInc={() => onInc(offset + i)} onDec={() => onDec(offset + i)} />
        ))}
      </View>

      {footer}
    </ScrollView>
  );
}

function StepPublicar({ scores, coursePars, holesPlayed, club, course, saving, onDone }: {
  scores: number[]; coursePars: number[]; holesPlayed: 9 | 18; club: string; course: string; saving: boolean;
  onDone: (opts: { photos: string[]; shareOnFeed: boolean; caption: string; selecciones: TorneoRondaSeleccion[] }) => void;
}) {
  const { userId } = useAuth();
  const [shareOnFeed, setShareOnFeed] = useState(false);
  const [comment, setComment] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [selecciones, setSelecciones] = useState<TorneoRondaSeleccion[]>([]);
  const [showTorneos, setShowTorneos] = useState(false);
  const [torneosActivos, setTorneosActivos] = useState<Tournament[]>([]);
  const [expandedTorneoId, setExpandedTorneoId] = useState<string | null>(null);
  const [roundsLoadedByTorneo, setRoundsLoadedByTorneo] = useState<Record<string, number[]>>({});
  const [loadingRoundsFor, setLoadingRoundsFor] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    getMyTournaments(userId)
      // el cierre por progreso propio es personal, no oculta el torneo para quien todavía tiene rondas por cargar
      .then(torneos => setTorneosActivos(torneos.filter(t => !t.finalizedManually)))
      .catch(() => {});
  }, [userId]);

  const toggleTorneoExpand = async (t: Tournament) => {
    if (expandedTorneoId === t.id) { setExpandedTorneoId(null); return; }
    setExpandedTorneoId(t.id);
    if (!(t.id in roundsLoadedByTorneo) && userId) {
      setLoadingRoundsFor(t.id);
      const cargadas = await getMyLoadedRoundIndexes(t.id, userId).catch(() => [] as number[]);
      setRoundsLoadedByTorneo(prev => ({ ...prev, [t.id]: cargadas }));
      setLoadingRoundsFor(null);
    }
  };

  const toggleRonda = (tournamentId: string, roundIndex: number) => {
    setSelecciones(prev => prev.some(s => s.tournamentId === tournamentId && s.roundIndex === roundIndex)
      ? prev.filter(s => !(s.tournamentId === tournamentId && s.roundIndex === roundIndex))
      : [...prev, { tournamentId, roundIndex }]);
  };

  const jugados = scores.slice(0, holesPlayed);
  const pares = coursePars.slice(0, holesPlayed);
  const totalScore = jugados.reduce((a, b) => a + b, 0);
  const totalPar = pares.reduce((a, b) => a + b, 0);
  const vsPar = totalScore - totalPar;

  const pickFromGallery = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'images',
      allowsMultipleSelection: true,
      selectionLimit: 4 - photos.length,
      quality: 0.8,
    });
    if (!result.canceled) {
      setPhotos(prev => [...prev, ...result.assets.map(a => a.uri)].slice(0, 4));
    }
  };

  const pickFromCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') return;
    const result = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (!result.canceled) {
      setPhotos(prev => [...prev, result.assets[0].uri].slice(0, 4));
    }
  };

  const removePhoto = (i: number) => setPhotos(prev => prev.filter((_, idx) => idx !== i));

  return (
    <ScrollView keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} contentContainerStyle={styles.stepContent}>

      <View style={styles.summaryPill}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="location-outline" size={12} color={COLORS.muted} />
          <Text style={styles.summaryPillCourse}>{club} · {course}{holesPlayed === 9 ? ' · 9 hoyos' : ''}</Text>
        </View>
        <View style={styles.summaryPillStats}>
          <Text style={styles.summaryPillScore}>{totalScore}</Text>
          <Text style={[styles.summaryPillVsPar, { color: vsPar <= 0 ? COLORS.lime : COLORS.red }]}>
            {vsPar > 0 ? '+' : ''}{vsPar}
          </Text>
        </View>
      </View>

      {/* Vincular a torneo */}
      {torneosActivos.length > 0 && (
        <>
          <TouchableOpacity style={styles.shareToggleRow} onPress={() => setShowTorneos(v => !v)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.shareToggleTitle}>Vincular a torneo</Text>
              <Text style={styles.shareToggleSub}>
                {selecciones.length === 0 ? 'Ninguna seleccionada' : selecciones.map(s => {
                  const t = torneosActivos.find(t => t.id === s.tournamentId);
                  return `${t?.name ?? '?'} · Ronda ${s.roundIndex + 1}`;
                }).join(', ')}
              </Text>
            </View>
            <Ionicons name={showTorneos ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.muted} />
          </TouchableOpacity>
          {showTorneos && (
            <View style={{ marginBottom: 4 }}>
              {torneosActivos.map(t => {
                const totalRondas = t.roundDates.length || 1;
                const cargadas = roundsLoadedByTorneo[t.id] ?? [];
                const rondasDisponibles = Array.from({ length: totalRondas }, (_, i) => i).filter(i => !cargadas.includes(i));
                const seleccionadasEnEsteTorneo = selecciones.filter(s => s.tournamentId === t.id).length;
                return (
                  <View key={t.id}>
                    <TouchableOpacity style={styles.torneoNoneRow} onPress={() => toggleTorneoExpand(t)}>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={[styles.torneoRowText, seleccionadasEnEsteTorneo > 0 && { color: COLORS.white, fontWeight: '600' }]}>{t.name}</Text>
                        <Text style={styles.torneoRowSub}>{t.modality}{seleccionadasEnEsteTorneo > 0 ? ` · ${seleccionadasEnEsteTorneo} seleccionada${seleccionadasEnEsteTorneo > 1 ? 's' : ''}` : ''}</Text>
                      </View>
                      <Ionicons name={expandedTorneoId === t.id ? 'chevron-up' : 'chevron-down'} size={16} color={COLORS.dim} />
                    </TouchableOpacity>
                    {expandedTorneoId === t.id && (
                      loadingRoundsFor === t.id ? (
                        <ActivityIndicator size="small" color={COLORS.lime} style={{ marginVertical: 10 }} />
                      ) : rondasDisponibles.length === 0 ? (
                        <Text style={styles.rondaVacioText}>Ya cargaste todas las rondas de este torneo.</Text>
                      ) : (
                        <View style={{ marginBottom: 6, marginLeft: 8 }}>
                          {rondasDisponibles.map(i => {
                            const sel = selecciones.some(s => s.tournamentId === t.id && s.roundIndex === i);
                            return (
                              <TouchableOpacity key={i} style={styles.rondaRow} onPress={() => toggleRonda(t.id, i)}>
                                <Text style={[styles.rondaRowText, sel && { color: COLORS.white, fontWeight: '600' }]}>Ronda {i + 1}</Text>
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
      )}

      {/* Toggle compartir */}
      <TouchableOpacity style={styles.shareToggleRow} onPress={() => setShareOnFeed(v => !v)}>
        <View style={{ flex: 1 }}>
          <Text style={styles.shareToggleTitle}>Compartir con tus seguidores</Text>
          <Text style={styles.shareToggleSub}>Aparece en el feed de tus amigos</Text>
        </View>
        <View style={[styles.shareToggleBox, shareOnFeed && styles.shareToggleBoxOn]}>
          {shareOnFeed && <Ionicons name="checkmark" size={16} color="#0f0f0f" />}
        </View>
      </TouchableOpacity>

      {shareOnFeed && (
        <>
          <View style={styles.commentBox}>
            <TextInput
              style={styles.commentInput}
              placeholder="Contá cómo estuvo la vuelta..."
              placeholderTextColor={COLORS.dim}
              value={comment}
              onChangeText={setComment}
              multiline
              maxLength={200}
            />
            <Text style={styles.commentCount}>{comment.length}/200</Text>
          </View>

          {/* Fotos */}
          <View style={styles.photosRow}>
            {photos.map((uri, i) => (
              <View key={i} style={styles.photoThumb}>
                <Image source={{ uri }} style={styles.photoThumbImg} />
                <TouchableOpacity style={styles.photoRemove} onPress={() => removePhoto(i)}>
                  <Ionicons name="close" size={12} color="#fff" />
                </TouchableOpacity>
              </View>
            ))}
            {photos.length < 4 && (
              <View style={styles.photoAddGroup}>
                <TouchableOpacity style={styles.photoAdd} onPress={pickFromCamera}>
                  <Ionicons name="camera-outline" size={22} color={COLORS.muted} />
                  <Text style={styles.photoAddText}>Cámara</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.photoAdd} onPress={pickFromGallery}>
                  <Ionicons name="image-outline" size={22} color={COLORS.muted} />
                  <Text style={styles.photoAddText}>Galería</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </>
      )}

      <TouchableOpacity
        style={[styles.nextBtn, saving && { opacity: 0.6 }]}
        onPress={() => onDone({ photos: shareOnFeed ? photos : [], shareOnFeed, caption: shareOnFeed ? comment.trim() : '', selecciones })}
        disabled={saving}
      >
        {saving
          ? <ActivityIndicator color="#0f0f0f" />
          : <Text style={styles.nextBtnText}>{shareOnFeed ? 'Publicar vuelta' : 'Guardar vuelta'}</Text>
        }
      </TouchableOpacity>
    </ScrollView>
  );
}

export default function UploadScreen() {
  const navigation = useNavigation<any>();
  const { userId } = useAuth();
  const [step, setStep] = useState<Step>(1);
  const [selected, setSelected] = useState<Course | null>(null);
  const club = selected?.clubName ?? '';
  const course = selected?.name ?? '';
  const pars = selected?.pars ?? DEFAULT_PARS;
  const [scores, setScores] = useState(DEFAULT_PARS.map(p => p));
  const [holesPlayed, setHolesPlayed] = useState<9 | 18>(18);
  const [saving, setSaving] = useState(false);
  // Vuelta en vivo: se guarda en el teléfono en cada cambio y se retoma al volver.
  const [enVivo, setEnVivo] = useState(false);
  const [hole, setHole] = useState(0);
  const [maxHole, setMaxHole] = useState(0);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  // Android: la notificación fija también puede cambiar la vuelta (−1 / +1 / siguiente).
  // Se guarda cuándo fue el último cambio hecho en la app para quedarse con el más nuevo.
  const ultimoCambio = useRef(0);
  const [permisoNotif, setPermisoNotif] = useState(0);

  const traerDeNotificacion = useCallback(() => {
    const n = getLiveRound();
    if (!n || n.updatedAt <= ultimoCambio.current) return;
    setScores(n.scores);
    setHole(n.hole);
    setMaxHole(n.maxHole);
  }, []);

  useEffect(() => {
    getVueltaEnCurso().then(v => {
      if (!v) return;
      setSelected(v.course);
      setScores(v.scores);
      setHole(v.hole);
      setMaxHole(v.maxHole ?? v.hole);
      setStartedAt(v.startedAt);
      setEnVivo(true);
      setStep(5);
      traerDeNotificacion();
    });
  }, [traerDeNotificacion]);

  // Al volver a la app, levantar lo que se haya cargado desde la notificación.
  useEffect(() => {
    if (!enVivo) return;
    const sub = AppState.addEventListener('change', estado => { if (estado === 'active') traerDeNotificacion(); });
    return () => sub.remove();
  }, [enVivo, traerDeNotificacion]);

  useEffect(() => {
    if (!enVivo || !selected || !startedAt) return;
    saveVueltaEnCurso({ course: selected, scores, hole, maxHole, startedAt }).catch(() => {});
    ultimoCambio.current = Date.now();
    updateLiveRound({
      clubName: selected.clubName,
      courseName: selected.name,
      frontLabel: selected.frontLabel,
      backLabel: selected.backLabel,
      pars: selected.pars,
      scores,
      hole,
      maxHole,
      startedAt,
      updatedAt: ultimoCambio.current,
    });
  }, [enVivo, selected, scores, hole, maxHole, startedAt, permisoNotif]);

  const inc = (i: number) => setScores(s => s.map((v, idx) => idx === i ? v + 1 : v));
  const dec = (i: number) => setScores(s => s.map((v, idx) => idx === i ? Math.max(1, v - 1) : v));

  const goBack = () => {
    if (step === 4 && enVivo) setStep(5);
    else if (step === 4) setStep(holesPlayed === 18 ? 3 : 2);
    else if (step === 3) setStep(2);
    else if (step === 2) setStep(1);
  };

  const reset = () => {
    clearVueltaEnCurso().catch(() => {});
    stopLiveRound();
    setEnVivo(false);
    setHole(0);
    setMaxHole(0);
    setStartedAt(null);
    setStep(1);
    setSelected(null);
    setScores(DEFAULT_PARS.map(p => p));
    setHolesPlayed(18);
  };

  const guardarRonda = async (holes: 9 | 18, { photos, shareOnFeed, caption, selecciones }: { photos: string[]; shareOnFeed: boolean; caption: string; selecciones: TorneoRondaSeleccion[] }) => {
    if (!userId) return;
    setSaving(true);
    try {
      const jugados = scores.slice(0, holes);
      const pares = pars.slice(0, holes);
      const totalScore = jugados.reduce((a, b) => a + b, 0);
      const totalPar = pares.reduce((a, b) => a + b, 0);
      let eagles = 0, birdies = 0, parCount = 0, bogeys = 0, doublesPlus = 0;
      const holeResults: HoleResult[] = jugados.map((score, i) => {
        const diff = score - pares[i];
        if (diff <= -2) eagles++;
        else if (diff === -1) birdies++;
        else if (diff === 0) parCount++;
        else if (diff === 1) bogeys++;
        else doublesPlus++;
        return { number: i + 1, score, par: pares[i] };
      });

      // El autor no se copia en la ronda (se trae con un join al mostrarla), y el
      // contador de rondas del perfil se calcula solo: no hay nada más que actualizar.
      const roundId = await createRound({
        userId: userId,
        courseId: selected?.id ?? null,
        courseName: course,
        clubName: club,
        holes: holeResults,
        totalScore,
        totalPar,
        eagles, birdies, pars: parCount, bogeys, doublesPlus,
        photoUris: photos,
        caption: caption || null,
        visibility: shareOnFeed ? 'public' : 'private',
      });
      // La tarjeta no se copia al torneo: se vincula la ronda real y el leaderboard la lee de ahí.
      await linkRoundToTournaments(selecciones, userId, roundId);

      reset();
      navigation.navigate('Inicio', shareOnFeed ? { showSuccess: Date.now() } : {});
    } catch (err) {
      console.error('guardarRonda error', err);
      Alert.alert('Error', 'No se pudo guardar la vuelta. Intentá de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerInner}>
          {step > 1 && step !== 5 && (
            <TouchableOpacity onPress={goBack}>
              <Text style={styles.backBtn}>← Atrás</Text>
            </TouchableOpacity>
          )}
          <Text style={styles.headerTitle}>{stepTitle(step, selected)}</Text>
        </View>
        <View style={{ paddingHorizontal: 18 }}><StepIndicator step={step === 5 ? 2 : step} /></View>
      </View>

      {step === 1 && (
        <StepCancha
          course={selected}
          onNext={(c, modo) => {
            setSelected(c);
            setScores([...c.pars]);
            if (modo === 'vivo') {
              setHole(0);
              setMaxHole(0);
              setStartedAt(new Date().toISOString());
              setEnVivo(true);
              // Android 13+: permiso para la notificación; al darlo, se vuelve a mostrar.
              requestLiveRoundPermission().then(ok => { if (ok) setPermisoNotif(n => n + 1); }).catch(() => {});
              setStep(5);
            } else {
              setStep(2);
            }
          }}
        />
      )}

      {step === 5 && selected && (
        <VueltaEnVivo
          course={selected}
          scores={scores}
          hole={hole}
          maxHole={maxHole}
          onChangeScore={(h, v) => setScores(s => s.map((x, i) => i === h ? v : x))}
          onGoTo={h => { setHole(h); setMaxHole(m => Math.max(m, h)); }}
          onFinish={h => { setHolesPlayed(h); setStep(4); }}
          onAbandon={reset}
        />
      )}

      {step === 2 && (
        <StepNueve
          club={club} course={course} label={selected?.frontLabel ?? 'Ida'} offset={0}
          scores={scores} coursePars={pars} onInc={inc} onDec={dec}
          footer={
            <View style={{ marginTop: 24, gap: 12 }}>
              <TouchableOpacity style={styles.nextBtn} onPress={() => { setHolesPlayed(18); setStep(3); }}>
                <Text style={styles.nextBtnText}>Continuar a la vuelta →</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setHolesPlayed(9); setStep(4); }}>
                <Text style={styles.skipLink}>Jugué solo 9 hoyos, guardar así</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {step === 3 && (
        <StepNueve
          club={club} course={course} label={selected?.backLabel ?? 'Vuelta'} offset={9}
          scores={scores} coursePars={pars} onInc={inc} onDec={dec}
          footer={
            <TouchableOpacity style={[styles.nextBtn, { marginTop: 24 }]} onPress={() => { setHolesPlayed(18); setStep(4); }}>
              <Text style={styles.nextBtnText}>Continuar →</Text>
            </TouchableOpacity>
          }
        />
      )}

      {step === 4 && (
        <StepPublicar
          scores={scores} coursePars={pars} holesPlayed={holesPlayed} club={club} course={course} saving={saving}
          onDone={opts => guardarRonda(holesPlayed, opts)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingTop: 10, paddingBottom: 12, gap: 8 },
  headerInner: { paddingHorizontal: 18, paddingBottom: 8 },
  headerTitle: { fontSize: 22, fontWeight: '800', color: COLORS.white },
  backBtn: { fontSize: 14, color: COLORS.lime },
  stepRow: { flexDirection: 'row', alignItems: 'center' },
  stepDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.dim },
  stepDotActive: { backgroundColor: COLORS.lime },
  stepLine: { flex: 1, height: 2, backgroundColor: COLORS.dim, marginHorizontal: 4 },
  stepLineActive: { backgroundColor: COLORS.lime },
  stepContent: { paddingHorizontal: 18, paddingBottom: 40 },
  stepTitle: { fontSize: 18, fontWeight: '700', color: COLORS.white, marginTop: 18, marginBottom: 20 },
  label: { fontSize: 11, color: COLORS.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  searchBox: { borderBottomWidth: 0.5, borderBottomColor: COLORS.border, marginBottom: 12 },
  searchInput: { paddingVertical: 12, paddingHorizontal: 0, fontSize: 14, color: COLORS.white },
  option: { paddingVertical: 14, paddingHorizontal: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 0.5, borderBottomColor: '#1a1a1a' },
  optionSelected: { },
  optionSub: { fontSize: 11, color: COLORS.dim, marginTop: 2 },
  hintText: { fontSize: 13, color: COLORS.muted, textAlign: 'center', marginTop: 24 },
  shareToggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 0.5, borderBottomColor: COLORS.border, marginBottom: 16 },
  shareToggleTitle: { fontSize: 15, fontWeight: '600', color: COLORS.white },
  shareToggleSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  shareToggleBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: COLORS.dim, alignItems: 'center', justifyContent: 'center' },
  shareToggleBoxOn: { backgroundColor: COLORS.lime, borderColor: COLORS.lime },
  optionText: { fontSize: 14, color: COLORS.white },
  optionTextSelected: { color: COLORS.lime, fontWeight: '700' },
  torneoNoneRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderBottomWidth: 0.5, borderBottomColor: '#1a1a1a' },
  torneoRowText: { fontSize: 14, color: COLORS.muted },
  torneoRowSub: { fontSize: 11, color: COLORS.dim, marginTop: 1 },
  rondaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingLeft: 8, borderBottomWidth: 0.5, borderBottomColor: '#1a1a1a' },
  rondaRowText: { fontSize: 13, color: COLORS.muted },
  rondaVacioText: { fontSize: 12, color: COLORS.dim, paddingVertical: 10, paddingLeft: 8 },
  nextBtn: { backgroundColor: COLORS.lime, borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 24 },
  nextBtnText: { fontSize: 15, fontWeight: '800', color: '#0f0f0f' },
  skipLink: { fontSize: 13, color: COLORS.muted, textAlign: 'center', fontWeight: '600' },
  coursePill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14, marginBottom: 4, borderBottomWidth: 0.5, borderBottomColor: COLORS.border },
  coursePillText: { flex: 1, fontSize: 14, color: COLORS.white, fontWeight: '600' },
  totalBox: { flexDirection: 'row', paddingVertical: 20, marginBottom: 8, borderBottomWidth: 0.5, borderBottomColor: COLORS.border },
  totalItem: { flex: 1, alignItems: 'center' },
  totalVal: { fontSize: 32, fontWeight: '800', color: COLORS.white },
  totalLbl: { fontSize: 10, color: COLORS.muted, marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
  totalDivider: { width: 0.5, backgroundColor: COLORS.border },
  holeGroup: { overflow: 'hidden' },
  holeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: '#1a1a1a' },
  holeInfo: { gap: 2 },
  holeNumText: { fontSize: 13, fontWeight: '700', color: COLORS.white },
  holeParText: { fontSize: 11, color: COLORS.dim },
  holeControls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  controlBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  controlBtnText: { fontSize: 20, color: COLORS.white, lineHeight: 24 },
  scoreBox: { width: 48, alignItems: 'center' },
  scoreText: { fontSize: 20, fontWeight: '800' },
  diffText: { fontSize: 10, fontWeight: '600' },
  summaryPill: { paddingVertical: 16, marginBottom: 4, borderBottomWidth: 0.5, borderBottomColor: COLORS.border, gap: 6 },
  summaryPillCourse: { fontSize: 12, color: COLORS.muted },
  summaryPillStats: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  summaryPillScore: { fontSize: 32, fontWeight: '800', color: COLORS.white },
  summaryPillVsPar: { fontSize: 18, fontWeight: '700' },
  commentBox: { borderBottomWidth: 0.5, borderBottomColor: COLORS.border, paddingVertical: 12 },
  commentInput: { fontSize: 14, color: COLORS.white, minHeight: 80, textAlignVertical: 'top' },
  commentCount: { fontSize: 10, color: COLORS.dim, textAlign: 'right', marginTop: 4 },

  photosRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  photoThumb: { width: 72, height: 72, borderRadius: 10, overflow: 'hidden' },
  photoThumbImg: { width: 72, height: 72 },
  photoRemove: { position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 10, width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  photoAddGroup: { flexDirection: 'row', gap: 8 },
  photoAdd: { width: 72, height: 72, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 2 },
  photoAddText: { fontSize: 10, color: COLORS.dim },
});
