import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import type { UserDoc } from '../firebase/types';
import { getFollowList } from '../services/follows';

const COLORS = {
  bg: '#0f0f0f', card: '#1a1a1a', border: '#2a2a2a',
  lime: '#c8e03a', white: '#f0f0f0', muted: '#666', dim: '#444',
};

type Mode = 'followers' | 'following';

function initialsOf(name: string): string {
  return name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';
}

function Avatar({ initials, photoURL, size = 42 }: { initials: string; photoURL?: string | null; size?: number }) {
  if (photoURL) return <Image source={{ uri: photoURL }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ backgroundColor: COLORS.lime, width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#0f0f0f', fontSize: size * 0.36, fontWeight: '700' }}>{initials}</Text>
    </View>
  );
}

export default function FollowListScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { firebaseUser } = useAuth();
  const uid: string = route.params.uid;
  const mode: Mode = route.params.mode;
  const title: string = route.params.title ?? (mode === 'followers' ? 'Seguidores' : 'Siguiendo');

  const [users, setUsers] = useState<UserDoc[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // El perfil de cada uno viene por join, así nunca se muestra un nombre viejo.
    let cancelled = false;
    getFollowList(uid, mode)
      .then(list => { if (!cancelled) setUsers(list); })
      .catch(e => console.error('No se pudo cargar la lista', e))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [uid, mode]);

  const abrirPerfil = (u: UserDoc) => {
    if (u.uid === firebaseUser?.uid) {
      navigation.navigate('Tabs', { screen: 'Perfil' });
    } else {
      navigation.navigate('PerfilUsuario', { viewUser: { uid: u.uid, name: u.displayName, initials: initialsOf(u.displayName), bg: COLORS.lime, color: '#0f0f0f', handicap: u.handicap ?? undefined } });
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="arrow-back" size={22} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={COLORS.lime} style={{ marginTop: 48 }} />
      ) : users.length === 0 ? (
        <Text style={styles.empty}>
          {mode === 'followers' ? 'Todavía no tiene seguidores.' : 'Todavía no sigue a nadie.'}
        </Text>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
          {users.map(u => (
            <TouchableOpacity key={u.uid} style={styles.row} onPress={() => abrirPerfil(u)}>
              <Avatar initials={initialsOf(u.displayName)} photoURL={u.photoURL} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowName} numberOfLines={1}>{u.displayName}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>@{u.username}{u.handicap != null ? ` · HCP ${u.handicap}` : ''}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={COLORS.dim} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingVertical: 14,
    borderBottomWidth: 0.5, borderBottomColor: COLORS.border,
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: COLORS.white },
  empty: { textAlign: 'center', color: COLORS.muted, fontSize: 13, marginTop: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: '#1a1a1a' },
  rowName: { fontSize: 14, fontWeight: '600', color: COLORS.white },
  rowSub: { fontSize: 12, color: COLORS.muted, marginTop: 1 },
});
