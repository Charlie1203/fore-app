import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  Dimensions, Animated, Modal, TextInput, KeyboardAvoidingView, Platform, Alert, Image, ActivityIndicator,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import PagerView from 'react-native-pager-view';
import { useAuth } from '../context/AuthContext';
import { logout } from '../services/auth';
import { getProfile, getProfileStats, toAppUser, updateProfile, uploadAvatar } from '../services/profiles';
import { isValidUsernameFormat } from '../services/usernames';
import * as ImagePicker from 'expo-image-picker';
import type { AppUser, Profile } from '../supabase/types';
import { type Round, getUserRounds } from '../services/rounds';
import { isFollowing, followUser, unfollowUser } from '../services/follows';
import RoundCard from '../components/RoundCard';
import DismissKeyboard from '../components/DismissKeyboard';
import { tabBarHeight } from '../components/tabBar';
import PhotoLightbox from '../components/PhotoLightbox';

const COLORS = {
  bg: '#0f0f0f',
  card: '#1a1a1a',
  border: '#2a2a2a',
  lime: '#c8e03a',
  white: '#f0f0f0',
  muted: '#666',
  dim: '#444',
  red: '#e07070',
  dark2: '#242424',
};

const SCREEN_W = Dimensions.get('window').width;
const SCREEN_H = Dimensions.get('window').height;
const TAB_BAR_H = 44;

function HcpChart({ thirdKpi, roundsCount, bestScore }: { thirdKpi: { value: number; label: string }; roundsCount: number; bestScore: number | null }) {
  return (
    <View style={styles.chartCard}>
      <Text style={styles.chartTitle}>Evolución del handicap</Text>
      <View style={styles.chartEmpty}>
        <Ionicons name="trending-down-outline" size={26} color={COLORS.dim} />
        <Text style={styles.chartEmptyText}>Todavía no hay suficiente historial para mostrar la evolución.</Text>
      </View>

      <View style={styles.kpiFooter}>
        <View style={styles.kpiItem}>
          <Text style={styles.kpiVal}>{roundsCount}</Text>
          <Text style={styles.kpiLabel}>Rondas{'\n'}cargadas</Text>
        </View>
        <View style={styles.kpiDivider} />
        <View style={styles.kpiItem}>
          <Text style={styles.kpiVal}>{bestScore ?? '—'}</Text>
          <Text style={styles.kpiLabel}>Mejor{'\n'}score</Text>
        </View>
        <View style={styles.kpiDivider} />
        <View style={styles.kpiItem}>
          <Text style={[styles.kpiVal, { color: COLORS.lime }]}>{thirdKpi.value}</Text>
          <Text style={styles.kpiLabel}>{thirdKpi.label}</Text>
        </View>
      </View>
    </View>
  );
}

// Debajo de la matrícula: de dónde sale el handicap y cuándo se actualizó.
function textoHandicap(profile: Profile | null): string {
  if (!profile?.matricula) return 'Cargá tu matrícula y tu Handicap Index se completa solo.';
  if (!profile.handicap_synced_at) return 'Buscando tu Handicap Index...';
  const fecha = new Date(profile.handicap_synced_at).toLocaleDateString('es-AR', { day: '2-digit', month: 'short' });
  if (profile.handicap == null) return `No encontramos tu matrícula (consultado el ${fecha}). Revisá el número.`;
  return `HCP Index ${profile.handicap} · actualizado el ${fecha}. Se actualiza solo los viernes.`;
}

function EditProfileModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { userId, currentUser, profile, refreshProfile } = useAuth();
  const insets = useSafeAreaInsets();
  const [displayName, setDisplayName] = useState(currentUser?.displayName ?? '');
  const [username, setUsername] = useState(currentUser?.username ?? '');
  const [matricula, setMatricula] = useState(currentUser?.matricula ?? '');
  const [club, setClub] = useState(currentUser?.club ?? '');
  const [bio, setBio] = useState(currentUser?.bio ?? '');
  const [photoURI, setPhotoURI] = useState<string | null>(currentUser?.photoURL ?? null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permiso requerido', 'Necesitamos acceso a tu galería.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (result.canceled || !userId) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadAvatar(userId, result.assets[0].uri);
      setPhotoURI(url);
      await refreshProfile();
    } catch (err: any) { console.error('AVATAR UPLOAD ERROR:', err?.message ?? err); Alert.alert('Error', 'No se pudo subir la foto.'); }
    finally { setUploadingPhoto(false); }
  };

  const handleSave = async () => {
    if (!userId) return;
    const usernameLower = username.trim().toLowerCase().replace(/^@/, '');
    if (!displayName.trim()) { Alert.alert('Falta tu nombre', 'Ingresá tu nombre.'); return; }
    if (!isValidUsernameFormat(usernameLower)) { Alert.alert('Usuario inválido', '3-20 caracteres: minúsculas, números o _'); return; }
    const nuevaMatricula = matricula.trim() || null;
    const cambioMatricula = nuevaMatricula !== (currentUser?.matricula ?? null);
    setSaving(true);
    try {
      await updateProfile(userId, {
        display_name: displayName.trim(),
        username: usernameLower,
        matricula: nuevaMatricula,
        club: club.trim() || null,
        bio: bio.trim() || null,
        // El handicap no se edita acá: se sincroniza solo a partir de la matrícula.
        // Con matrícula nueva, el handicap viejo ya no vale: se borra y AuthContext
        // lo vuelve a buscar (como el día del registro).
        ...(cambioMatricula ? { handicap: null, handicap_synced_at: null } : {}),
      });
      await refreshProfile();
      onClose();
    } catch (e: any) {
      // 23505 = unique violation de Postgres: el @usuario ya lo tiene otro.
      if (e?.code === '23505') Alert.alert('Usuario en uso', 'Ese @usuario ya lo tiene otra persona.');
      else Alert.alert('Error', 'No se pudo guardar. Intentá de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const initials = (currentUser?.displayName ?? '??').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <DismissKeyboard style={{ justifyContent: 'flex-end' }}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={[epStyles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={epStyles.handle} />
            <View style={epStyles.header}>
              <Text style={epStyles.title}>Editar perfil</Text>
              <TouchableOpacity onPress={onClose}>
                <Ionicons name="close" size={20} color={COLORS.muted} />
              </TouchableOpacity>
            </View>

            {/* Avatar */}
            <TouchableOpacity style={epStyles.avatarWrap} onPress={pickPhoto} disabled={uploadingPhoto}>
              {photoURI
                ? <Image source={{ uri: photoURI }} style={epStyles.avatarImg} />
                : <View style={epStyles.avatarFallback}><Text style={epStyles.avatarInitials}>{initials}</Text></View>
              }
              <View style={epStyles.avatarOverlay}>
                {uploadingPhoto
                  ? <Ionicons name="hourglass-outline" size={16} color="#fff" />
                  : <Ionicons name="camera" size={16} color="#fff" />
                }
              </View>
            </TouchableOpacity>

            <Text style={epStyles.label}>Nombre</Text>
            <View style={epStyles.inputBox}>
              <TextInput style={epStyles.input} value={displayName} onChangeText={setDisplayName} placeholder="Tu nombre" placeholderTextColor={COLORS.dim} />
            </View>

            <Text style={epStyles.label}>Usuario</Text>
            <View style={epStyles.inputBox}>
              <TextInput style={epStyles.input} value={username} onChangeText={setUsername} placeholder="@usuario" placeholderTextColor={COLORS.dim} autoCapitalize="none" />
            </View>

            <Text style={epStyles.label}>Matrícula</Text>
            <View style={epStyles.inputBox}>
              <TextInput style={epStyles.input} value={matricula} onChangeText={t => setMatricula(t.replace(/[^0-9]/g, ''))} placeholder="Ej: 123456" placeholderTextColor={COLORS.dim} keyboardType="number-pad" />
            </View>
            <Text style={epStyles.hintText}>{textoHandicap(profile)}</Text>

            <Text style={epStyles.label}>Club</Text>
            <View style={epStyles.inputBox}>
              <TextInput style={epStyles.input} value={club} onChangeText={setClub} placeholder="Ej: Haras Santa María" placeholderTextColor={COLORS.dim} />
            </View>

            <Text style={epStyles.label}>Bio</Text>
            <View style={[epStyles.inputBox, { paddingVertical: 10 }]}>
              <TextInput
                style={[epStyles.input, { paddingVertical: 2, minHeight: 60 }]}
                value={bio}
                onChangeText={t => setBio(t.slice(0, 150))}
                placeholder="Contá algo sobre vos"
                placeholderTextColor={COLORS.dim}
                multiline
              />
            </View>
            <Text style={epStyles.hintText}>{bio.length}/150</Text>

            <TouchableOpacity style={[epStyles.saveBtn, saving && { opacity: 0.5 }]} onPress={handleSave} disabled={saving}>
              <Text style={epStyles.saveBtnText}>{saving ? 'Guardando...' : 'Guardar'}</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </DismissKeyboard>
    </Modal>
  );
}

const epStyles = StyleSheet.create({
  sheet: { backgroundColor: '#161616', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 24, paddingTop: 12 },
  handle: { width: 36, height: 4, backgroundColor: '#333', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  title: { fontSize: 16, fontWeight: '700', color: '#f0f0f0' },
  label: { fontSize: 11, color: '#666', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6, marginTop: 14 },
  inputBox: { backgroundColor: '#1e1e1e', borderRadius: 10, borderWidth: 0.5, borderColor: '#2a2a2a', paddingHorizontal: 14, justifyContent: 'center' },
  input: { color: '#f0f0f0', fontSize: 15, paddingVertical: 12 },
  hintText: { fontSize: 11, color: '#666', marginTop: 6 },
  saveBtn: { backgroundColor: '#c8e03a', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
  saveBtnText: { color: '#0f0f0f', fontWeight: '700', fontSize: 15 },
  avatarWrap: { alignSelf: 'center', marginBottom: 8 },
  avatarImg: { width: 72, height: 72, borderRadius: 36 },
  avatarFallback: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#c8e03a', alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { fontSize: 24, fontWeight: '800', color: '#0f0f0f' },
  avatarOverlay: { position: 'absolute', bottom: 0, right: 0, width: 24, height: 24, borderRadius: 12, backgroundColor: '#333', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#161616' },
});

export type ViewUser = {
  uid: string;
  name: string;
  initials: string;
  bg?: string;
  color?: string;
  handicap?: number;
};

export default function ProfileScreen() {
  const { currentUser, userId, refreshProfile } = useAuth();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const viewUser: ViewUser | undefined = route.params?.viewUser;
  const isOwnProfile = !viewUser;
  // En la pestaña Perfil la barra de pestañas ya deja el espacio de abajo; el perfil
  // ajeno se abre encima, sin pestañas, y tiene que dejar libre la zona del sistema.
  const bottomBarH = isOwnProfile ? tabBarHeight(insets.bottom) : insets.bottom;
  const bottomSpace = isOwnProfile ? 0 : insets.bottom;

  const [tab, setTab] = useState(0);
  const [editVisible, setEditVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [fotoPerfilAbierta, setFotoPerfilAbierta] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [viewedUser, setViewedUser] = useState<AppUser | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const pagerRef = useRef<PagerView>(null);

  // Las políticas RLS deciden qué rondas se ven: las propias todas (incluso privadas),
  // las ajenas solo públicas o "amigos" si lo seguís. Se recarga al volver a la pantalla.
  const targetUid = isOwnProfile ? userId : viewUser?.uid;
  useFocusEffect(useCallback(() => {
    if (!targetUid) { setRounds([]); return; }
    let cancelled = false;
    getUserRounds(targetUid)
      .then(list => { if (!cancelled) setRounds(list); })
      .catch(e => console.error('No se pudieron cargar las rondas', e));
    return () => { cancelled = true; };
  }, [targetUid]));

  // Trae el doc real del usuario visto para tener contadores/handicap al día, no lo que se pasó al navegar.
  useEffect(() => {
    if (!viewUser?.uid) { setViewedUser(null); return; }
    let cancelled = false;
    Promise.all([getProfile(viewUser.uid), getProfileStats(viewUser.uid)])
      .then(([p, st]) => { if (!cancelled) setViewedUser(p ? toAppUser(p, st) : null); })
      .catch(() => { if (!cancelled) setViewedUser(null); });
    return () => { cancelled = true; };
  }, [viewUser?.uid]);

  useEffect(() => {
    if (!viewUser?.uid || !userId) return;
    isFollowing(userId, viewUser.uid).then(setFollowing).catch(() => {});
  }, [viewUser?.uid, userId]);

  // Después de seguir/dejar de seguir: recontar seguidores del perfil visto y
  // seguidos propios (los contadores salen de la vista profile_stats).
  const recargarContadores = async (uid: string) => {
    const [p, st] = await Promise.all([getProfile(uid), getProfileStats(uid)]);
    if (p) setViewedUser(toAppUser(p, st));
    await refreshProfile();
  };

  const onPressFollow = async () => {
    if (!viewUser?.uid || !userId || !currentUser || followBusy) return;
    if (following) {
      Alert.alert('Dejar de seguir', `¿Dejar de seguir a ${viewUser.name}?`, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Dejar de seguir', style: 'destructive', onPress: async () => {
            setFollowBusy(true);
            try { await unfollowUser(userId, viewUser.uid); setFollowing(false); recargarContadores(viewUser.uid).catch(() => {}); }
            catch { Alert.alert('Error', 'No pudimos completar la acción. Probá de nuevo.'); }
            finally { setFollowBusy(false); }
          },
        },
      ]);
    } else {
      setFollowBusy(true);
      try { await followUser(userId, viewUser.uid); setFollowing(true); recargarContadores(viewUser.uid).catch(() => {}); }
      catch { Alert.alert('Error', 'No pudimos completar la acción. Probá de nuevo.'); }
      finally { setFollowBusy(false); }
    }
  };
  const totalEagles = rounds.reduce((a, r) => a + r.eagles, 0);
  const totalBirdies = rounds.reduce((a, r) => a + r.birdies, 0);
  const roundsCount = rounds.length;
  const bestScore = rounds.length > 0 ? Math.min(...rounds.map(r => r.totalScore)) : null;
  const thirdKpi = totalEagles > 0
    ? { value: totalEagles, label: 'Eagles' }
    : { value: totalBirdies, label: 'Birdies' };

  const initials = viewUser
    ? viewUser.initials
    : (currentUser?.displayName ?? '??').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const displayUser = viewUser
    ? {
        // El nombre del perfil cargado es el actual; el que vino al navegar puede ser viejo.
        name: viewedUser?.displayName ?? viewUser.name,
        photoURL: viewedUser?.photoURL ?? null,
        initials,
        username: viewedUser ? '@' + viewedUser.username : '',
        club: viewedUser?.club ?? 'Sin club',
        handicap: viewedUser ? viewedUser.handicap : (viewUser.handicap ?? null),
        rounds: viewedUser?.roundsCount ?? 0,
        followers: viewedUser?.followersCount ?? 0,
        following: viewedUser?.followingCount ?? 0,
        avatarBg: viewUser.bg ?? COLORS.lime,
        avatarColor: viewUser.color ?? '#0f0f0f',
      }
    : {
        name: currentUser?.displayName ?? '',
        photoURL: currentUser?.photoURL ?? null,
        initials,
        username: '@' + (currentUser?.username ?? ''),
        club: currentUser?.club ?? 'Sin club',
        handicap: currentUser?.handicap ?? null,
        // Math.max por si el contador todavía no alcanzó a las rondas cargadas antes de que existiera.
        rounds: Math.max(currentUser?.roundsCount ?? 0, rounds.length),
        followers: currentUser?.followersCount ?? 0,
        following: currentUser?.followingCount ?? 0,
        avatarBg: COLORS.lime,
        avatarColor: '#0f0f0f',
      };

  // Collapsible header
  const scrollY = useRef(new Animated.Value(0)).current;
  const currentScrollY = useRef(0);
  const scrollViewRefs = useRef<(ScrollViewInstance | null)[]>([null, null, null]);
  const [headerHeight, setHeaderHeight] = useState(0);

  const headerTranslate = scrollY.interpolate({
    inputRange: [0, headerHeight || 1],
    outputRange: [0, -(headerHeight || 1)],
    extrapolate: 'clamp',
  });

  const tabBarTranslate = scrollY.interpolate({
    inputRange: [0, headerHeight || 1],
    outputRange: [0, -(headerHeight || 1)],
    extrapolate: 'clamp',
  });

  const makeScrollHandler = () =>
    Animated.event(
      [{ nativeEvent: { contentOffset: { y: scrollY } } }],
      {
        useNativeDriver: true,
        listener: (e: any) => {
          currentScrollY.current = e.nativeEvent.contentOffset.y;
        },
      }
    );

  const scrollHandler = makeScrollHandler();

  const syncNewTab = (position: number) => {
    const ref = scrollViewRefs.current[position];
    if (ref) {
      ref.scrollTo({ y: currentScrollY.current, animated: false });
    }
  };

  const handleTabPress = (i: number) => {
    setTab(i);
    pagerRef.current?.setPage(i);
    syncNewTab(i);
  };

  const handlePageSelected = (position: number) => {
    setTab(position);
    syncNewTab(position);
  };

  const handlePageScrollStateChanged = (state: string) => {
    if (state === 'dragging') {
      scrollViewRefs.current.forEach((ref, i) => {
        if (i !== tab && ref) {
          (ref as any).scrollTo({ y: currentScrollY.current, animated: false });
        }
      });
    }
  };

  const totalHeaderH = headerHeight + TAB_BAR_H + 12;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {isOwnProfile && <EditProfileModal visible={editVisible} onClose={() => setEditVisible(false)} />}
      {/* Settings menu */}
      <PhotoLightbox visible={fotoPerfilAbierta && !!displayUser.photoURL} photos={displayUser.photoURL ? [displayUser.photoURL] : []} onClose={() => setFotoPerfilAbierta(false)} />
      {isOwnProfile && (
      <Modal visible={menuVisible} animationType="fade" transparent onRequestClose={() => setMenuVisible(false)}>
        <TouchableOpacity style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }} activeOpacity={1} onPress={() => setMenuVisible(false)}>
          <View style={styles.settingsMenu}>
            <TouchableOpacity style={styles.settingsItem} onPress={() => { setMenuVisible(false); setTimeout(() => setEditVisible(true), 200); }}>
              <Ionicons name="person-outline" size={18} color={COLORS.white} />
              <Text style={styles.settingsItemText}>Editar perfil</Text>
            </TouchableOpacity>
            <View style={styles.settingsDivider} />
            <TouchableOpacity style={styles.settingsItem} onPress={() => { setMenuVisible(false); Alert.alert('Cerrar sesión', '¿Seguro?', [{ text: 'Cancelar' }, { text: 'Salir', style: 'destructive', onPress: logout }]); }}>
              <Ionicons name="log-out-outline" size={18} color={COLORS.red} />
              <Text style={[styles.settingsItemText, { color: COLORS.red }]}>Cerrar sesión</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
      )}
      <View style={{ flex: 1 }}>
        {/* Scrollable pages — PagerView takes full space */}
        <PagerView
          ref={pagerRef}
          style={{ flex: 1 }}
          initialPage={0}
          onPageSelected={e => handlePageSelected(e.nativeEvent.position)}
          onPageScrollStateChanged={e => handlePageScrollStateChanged(e.nativeEvent.pageScrollState)}
        >
          <Animated.ScrollView
            key="0"
            ref={r => { scrollViewRefs.current[0] = r as any; }}
            scrollEventThrottle={16}
            onScroll={scrollHandler}
            contentContainerStyle={[styles.feed, { paddingTop: totalHeaderH, paddingBottom: 20 + bottomSpace, minHeight: SCREEN_H - bottomBarH + headerHeight }]}
            showsVerticalScrollIndicator={false}
          >
            {rounds.length > 0
              ? rounds.map(r => <RoundCard key={r.id} round={r} onDeleted={id => setRounds(prev => prev.filter(x => x.id !== id))} />)
              : <Text style={styles.emptyHistorial}>{isOwnProfile ? 'Todavía no cargaste ninguna vuelta.' : 'Sin vueltas cargadas.'}</Text>
            }
          </Animated.ScrollView>

          <Animated.ScrollView
            key="1"
            ref={r => { scrollViewRefs.current[1] = r as any; }}
            scrollEventThrottle={16}
            onScroll={scrollHandler}
            contentContainerStyle={[styles.feed, { paddingTop: totalHeaderH, paddingBottom: 20 + bottomSpace, minHeight: SCREEN_H - bottomBarH + headerHeight }]}
            showsVerticalScrollIndicator={false}
          >
            <View style={{ marginHorizontal: 18, marginTop: 8, marginBottom: 8 }}>
              <HcpChart thirdKpi={thirdKpi} roundsCount={roundsCount} bestScore={bestScore} />
            </View>
          </Animated.ScrollView>

          <Animated.ScrollView
            key="2"
            ref={r => { scrollViewRefs.current[2] = r as any; }}
            scrollEventThrottle={16}
            onScroll={scrollHandler}
            contentContainerStyle={[styles.feed, { paddingTop: totalHeaderH, paddingBottom: 20 + bottomSpace, minHeight: SCREEN_H - bottomBarH + headerHeight }]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.achievementsEmpty}>
              <Ionicons name="trophy-outline" size={26} color={COLORS.dim} />
              <Text style={styles.achievementsEmptyText}>Todavía no tenés logros. Van a ir apareciendo a medida que juegues.</Text>
            </View>
          </Animated.ScrollView>
        </PagerView>

        {/* Floating header — scrolls up and disappears */}
        <Animated.View
          style={[styles.floatingHeader, { transform: [{ translateY: headerTranslate }] }]}
          onLayout={e => setHeaderHeight(e.nativeEvent.layout.height)}
          pointerEvents="box-none"
        >
          {!isOwnProfile && (
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="arrow-back" size={22} color={COLORS.white} />
            </TouchableOpacity>
          )}
          <View style={styles.header}>
            {displayUser.photoURL
              ? (
                <TouchableOpacity activeOpacity={0.85} onPress={() => setFotoPerfilAbierta(true)}>
                  <Image source={{ uri: displayUser.photoURL }} style={styles.avatarLarge} />
                </TouchableOpacity>
              )
              : <View style={[styles.avatarLarge, { backgroundColor: displayUser.avatarBg }]}><Text style={[styles.avatarText, { color: displayUser.avatarColor }]}>{displayUser.initials}</Text></View>
            }
            <View style={styles.headerInfo}>
              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={1}>{displayUser.name}</Text>
                <View style={styles.hcpBadge}>
                  <Text style={styles.hcpBadgeNum}>{displayUser.handicap ?? '—'}</Text>
                  <Text style={styles.hcpBadgeLabel}>HCP</Text>
                </View>
              </View>
              {!!displayUser.username && <Text style={styles.username} numberOfLines={1}>{displayUser.username}</Text>}
              <Text style={styles.club} numberOfLines={1}>📍 {displayUser.club}</Text>
            </View>
            {isOwnProfile ? (
              <TouchableOpacity style={styles.settingsBtn} onPress={() => setMenuVisible(true)}>
                <Ionicons name="settings-outline" size={20} color={COLORS.muted} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.followBtn, following && styles.followBtnActive]}
                onPress={onPressFollow}
                disabled={followBusy}
              >
                {followBusy
                  ? <ActivityIndicator size="small" color={following ? COLORS.muted : '#0f0f0f'} />
                  : <Text style={[styles.followBtnText, following && styles.followBtnTextActive]}>
                      {following ? 'Siguiendo' : 'Seguir'}
                    </Text>
                }
              </TouchableOpacity>
            )}
          </View>

          {isOwnProfile && !!currentUser?.bio && (
            <Text style={styles.bio}>{currentUser.bio}</Text>
          )}

          <View style={styles.socialRow}>
            <TouchableOpacity style={styles.socialItem} onPress={() => handleTabPress(0)}>
              <Text style={styles.socialVal}>{displayUser.rounds}</Text>
              <Text style={styles.socialLabel}>Rondas</Text>
            </TouchableOpacity>
            <View style={styles.socialDivider} />
            <TouchableOpacity
              style={styles.socialItem}
              onPress={() => navigation.navigate('FollowList', { uid: viewUser?.uid ?? userId, mode: 'following', title: `${displayUser.name} sigue a` })}
            >
              <Text style={styles.socialVal}>{displayUser.following}</Text>
              <Text style={styles.socialLabel}>Siguiendo</Text>
            </TouchableOpacity>
            <View style={styles.socialDivider} />
            <TouchableOpacity
              style={styles.socialItem}
              onPress={() => navigation.navigate('FollowList', { uid: viewUser?.uid ?? userId, mode: 'followers', title: `Seguidores de ${displayUser.name}` })}
            >
              <Text style={styles.socialVal}>{displayUser.followers}</Text>
              <Text style={styles.socialLabel}>Seguidores</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.divider} />
        </Animated.View>

        {/* Sticky tab bar — sticks at top when header scrolls away */}
        <Animated.View
          style={[
            styles.tabBar,
            {
              top: headerHeight,
              transform: [{ translateY: tabBarTranslate }],
            },
          ]}
          pointerEvents="box-none"
        >
          {['Historial', 'Stats', 'Logros'].map((label, i) => (
            <TouchableOpacity
              key={label}
              style={[styles.tabBtn, tab === i && styles.tabBtnActive]}
              onPress={() => handleTabPress(i)}
            >
              <Text style={[styles.tabBtnText, tab === i && styles.tabBtnTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },

  floatingHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    backgroundColor: COLORS.bg,
  },

  backBtn: { paddingHorizontal: 18, paddingTop: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, paddingBottom: 12 },
  avatarLarge: { width: 64, height: 64, borderRadius: 32, backgroundColor: COLORS.lime, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 22, fontWeight: '800', color: '#0f0f0f' },
  headerInfo: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, fontSize: 17, fontWeight: '700', color: COLORS.white },
  username: { fontSize: 12, color: COLORS.muted, marginTop: 1 },
  club: { fontSize: 11, color: COLORS.muted, marginTop: 4 },
  bio: { fontSize: 13, color: COLORS.white, marginHorizontal: 18, marginTop: 8, lineHeight: 18 },
  editBtn: { borderWidth: 0.5, borderColor: COLORS.dim, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  settingsBtn: { padding: 6 },
  followBtn: { borderWidth: 0.5, borderColor: COLORS.lime, backgroundColor: COLORS.lime, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 8 },
  followBtnActive: { borderColor: COLORS.dim, backgroundColor: 'transparent' },
  followBtnText: { fontSize: 13, fontWeight: '700', color: '#0f0f0f' },
  followBtnTextActive: { color: COLORS.muted },
  settingsMenu: { backgroundColor: '#1e1e1e', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: 32, paddingTop: 8 },
  settingsItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 16 },
  settingsItemText: { fontSize: 15, color: COLORS.white },
  settingsDivider: { height: 0.5, backgroundColor: COLORS.border, marginHorizontal: 24 },
  editText: { fontSize: 12, color: COLORS.muted },

  hcpBadge: { backgroundColor: COLORS.lime, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  hcpBadgeNum: { fontSize: 13, fontWeight: '800', color: '#0f0f0f' },
  hcpBadgeLabel: { fontSize: 8, fontWeight: '700', color: '#3a5010' },

  socialRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginHorizontal: 18, marginTop: 14, marginBottom: 16, backgroundColor: '#161616', borderRadius: 10, paddingVertical: 10 },
  socialItem: { flex: 1, alignItems: 'center' },
  socialVal: { fontSize: 15, fontWeight: '700', color: COLORS.muted },
  socialLabel: { fontSize: 9, color: COLORS.dim, marginTop: 1 },
  socialDivider: { width: 0.5, height: 20, backgroundColor: COLORS.border },

  kpiFooter: { flexDirection: 'row', marginTop: 14, paddingTop: 14, borderTopWidth: 0.5, borderTopColor: COLORS.border },
  kpiItem: { flex: 1, alignItems: 'center' },
  kpiVal: { fontSize: 22, fontWeight: '800', color: COLORS.white },
  kpiLabel: { fontSize: 10, color: COLORS.muted, textAlign: 'center', marginTop: 3, lineHeight: 14 },
  kpiDivider: { width: 0.5, backgroundColor: COLORS.border },

  chartCard: { backgroundColor: COLORS.card, borderRadius: 14, borderWidth: 0.5, borderColor: COLORS.border, padding: 14 },
  chartTitle: { fontSize: 11, color: COLORS.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  chartEmpty: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  chartEmptyText: { fontSize: 12, color: COLORS.muted, textAlign: 'center', paddingHorizontal: 20, lineHeight: 17 },

  divider: { height: 0.5, backgroundColor: '#222', marginHorizontal: 18, marginTop: 20, marginBottom: 4 },
  feed: { paddingBottom: 20 },
  emptyHistorial: { color: COLORS.muted, fontSize: 13, textAlign: 'center', marginTop: 48, paddingHorizontal: 24 },

  tabBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: TAB_BAR_H,
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#1e1e1e',
    backgroundColor: COLORS.bg,
    zIndex: 10,
  },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabBtnActive: { borderBottomColor: COLORS.lime },
  tabBtnText: { fontSize: 13, color: COLORS.muted, fontWeight: '600' },
  tabBtnTextActive: { color: COLORS.white, fontWeight: '700' },

  courseRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 0.5, borderColor: COLORS.border, padding: 12 },
  courseIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: COLORS.dark2, alignItems: 'center', justifyContent: 'center' },
  courseName: { fontSize: 14, fontWeight: '600', color: COLORS.white },
  courseSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  courseBest: { fontSize: 16, fontWeight: '800', color: COLORS.lime },
  courseBestLbl: { fontSize: 9, color: COLORS.muted },

  achievementsEmpty: { alignItems: 'center', gap: 8, paddingTop: 48, paddingHorizontal: 32 },
  achievementsEmptyText: { fontSize: 13, color: COLORS.muted, textAlign: 'center', lineHeight: 19 },

});
