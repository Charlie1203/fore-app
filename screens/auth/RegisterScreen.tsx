import { useEffect, useRef, useState } from 'react';
import {
	View,
	Text,
	Image,
	TouchableOpacity,
	StyleSheet,
	ActivityIndicator,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import AuthTextInput from '../../components/AuthTextInput';
import { registerWithEmail, mapAuthError, AuthFailure } from '../../services/auth';
import { updateProfile } from '../../services/profiles';
import { supabase } from '../../supabase/client';
import { isValidUsernameFormat, isUsernameAvailable } from '../../services/usernames';

const COLORS = {
	bg: '#0f0f0f',
	card: '#1a1a1a',
	border: '#2a2a2a',
	lime: '#c8e03a',
	white: '#f0f0f0',
	muted: '#666',
	red: '#e07070',
};

export default function RegisterScreen() {
	const navigation = useNavigation<any>();
	const [step, setStep] = useState<'credentials' | 'profile'>('credentials');

	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');

	const [displayName, setDisplayName] = useState('');
	const [username, setUsername] = useState('');
	const [matricula, setMatricula] = useState('');
	const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');

	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		const usernameLower = username.trim().toLowerCase();
		if (!usernameLower) {
			setUsernameStatus('idle');
			return;
		}
		if (!isValidUsernameFormat(usernameLower)) {
			setUsernameStatus('invalid');
			return;
		}
		setUsernameStatus('checking');
		if (debounceRef.current) clearTimeout(debounceRef.current);
		debounceRef.current = setTimeout(async () => {
			try {
				const available = await isUsernameAvailable(usernameLower);
				setUsernameStatus(available ? 'available' : 'taken');
			} catch {
				setUsernameStatus('idle'); // sin conexión: no bloqueamos, el registro igual valida al final
			}
		}, 400);
		return () => {
			if (debounceRef.current) clearTimeout(debounceRef.current);
		};
	}, [username]);

	// Paso 1: solo valida acá. La cuenta se crea al final del paso 2 junto con el
	// perfil (un solo signUp), así nunca queda una cuenta a medio registrar.
	const handleContinueCredentials = () => {
		if (!email || !password || !confirmPassword) {
			setError('Completá todos los campos.');
			return;
		}
		if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
			setError('El email no es válido.');
			return;
		}
		if (password !== confirmPassword) {
			setError('Las contraseñas no coinciden.');
			return;
		}
		if (password.length < 6) {
			setError('La contraseña debe tener al menos 6 caracteres.');
			return;
		}
		setError(null);
		setStep('profile');
	};

	const handleFinishProfile = async () => {
		const usernameLower = username.trim().toLowerCase();
		if (!displayName.trim()) {
			setError('Ingresá tu nombre.');
			return;
		}
		if (!isValidUsernameFormat(usernameLower)) {
			setError('El usuario debe tener 3-20 caracteres: minúsculas, números o guión bajo.');
			return;
		}
		if (usernameStatus === 'taken') {
			setError('Ese usuario ya está en uso, probá otro.');
			return;
		}
		setError(null);
		setLoading(true);
		try {
			const { needsConfirmation } = await registerWithEmail({
				email: email.trim(),
				password,
				username: usernameLower,
				displayName: displayName.trim(),
			});
			const matriculaValue = matricula.trim() || null;
			if (needsConfirmation) {
				Alert.alert('Confirmá tu email', `Te mandamos un mail a ${email.trim()}. Tocá el link y después iniciá sesión.`);
				navigation.navigate('Login');
				return;
			}
			if (matriculaValue) {
				const { data } = await supabase.auth.getUser();
				if (data.user) await updateProfile(data.user.id, { matricula: matriculaValue });
			}
			// AuthContext detecta la sesión nueva, carga el perfil y App navega solo a las Tabs.
		} catch (e) {
			if (e instanceof AuthFailure && (e.code === 'user_already_exists' || e.code === 'email_exists')) {
				setStep('credentials'); // el problema está en el email, volvemos a ese paso
			}
			if (e instanceof AuthFailure && e.code === 'unexpected_failure') setUsernameStatus('taken');
			setError(mapAuthError(e));
		} finally {
			setLoading(false);
		}
	};

	const usernameHint =
		usernameStatus === 'checking' ? 'Verificando...' :
		usernameStatus === 'available' ? 'Disponible ✓' :
		usernameStatus === 'taken' ? 'Ya está en uso' :
		usernameStatus === 'invalid' ? '3-20 caracteres: minúsculas, números o _' : '';

	return (
		<SafeAreaView style={styles.container} edges={['top', 'bottom']}>
			<KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
				<ScrollView keyboardDismissMode="on-drag" contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
					<Image source={require('../../assets/images/logo-full.png')} style={styles.logoImg} resizeMode="contain" />
					<Text style={styles.subtitle}>
						{step === 'credentials' ? 'Creá tu cuenta' : 'Elegí tu nombre de usuario'}
					</Text>

					<View style={styles.stepsRow}>
						<View style={[styles.stepDot, styles.stepDotActive]} />
						<View style={styles.stepLine} />
						<View style={[styles.stepDot, step === 'profile' && styles.stepDotActive]} />
					</View>

					{step === 'credentials' ? (
						<View style={styles.form}>
							<AuthTextInput
								icon="mail-outline"
								placeholder="Email"
								autoCapitalize="none"
								keyboardType="email-address"
								value={email}
								onChangeText={setEmail}
							/>
							<AuthTextInput
								icon="lock-closed-outline"
								placeholder="Contraseña"
								isPassword
								value={password}
								onChangeText={setPassword}
							/>
							<AuthTextInput
								icon="lock-closed-outline"
								placeholder="Confirmar contraseña"
								isPassword
								value={confirmPassword}
								onChangeText={setConfirmPassword}
							/>

							{error && <Text style={styles.error}>{error}</Text>}

							<TouchableOpacity style={styles.primaryBtn} onPress={handleContinueCredentials} disabled={loading}>
								{loading ? <ActivityIndicator color={COLORS.bg} /> : <Text style={styles.primaryBtnText}>Continuar</Text>}
							</TouchableOpacity>
						</View>
					) : (
						<View style={styles.form}>
							<AuthTextInput
								icon="person-outline"
								placeholder="Nombre y apellido"
								value={displayName}
								onChangeText={setDisplayName}
							/>
							<View>
								<AuthTextInput
									icon="at-outline"
									placeholder="usuario"
									autoCapitalize="none"
									value={username}
									onChangeText={setUsername}
								/>
								{usernameHint && (
									<Text style={[styles.hint, usernameStatus === 'available' && { color: COLORS.lime }, (usernameStatus === 'taken' || usernameStatus === 'invalid') && { color: COLORS.red }]}>
										{usernameHint}
									</Text>
								)}
							</View>
							<View>
								<AuthTextInput
									icon="card-outline"
									placeholder="Matrícula (opcional)"
									keyboardType="number-pad"
									value={matricula}
									onChangeText={setMatricula}
								/>
								<Text style={styles.hint}>La usamos para vincular tu handicap automáticamente. Si no la tenés, la podés completar más adelante</Text>
							</View>

							{error && <Text style={styles.error}>{error}</Text>}

							<TouchableOpacity style={styles.primaryBtn} onPress={handleFinishProfile} disabled={loading}>
								{loading ? <ActivityIndicator color={COLORS.bg} /> : <Text style={styles.primaryBtnText}>Crear cuenta</Text>}
							</TouchableOpacity>
						</View>
					)}

					{step === 'credentials' && (
						<TouchableOpacity onPress={() => navigation.navigate('Login')} style={styles.footerLink}>
							<Text style={styles.footerText}>
								¿Ya tenés cuenta? <Text style={{ color: COLORS.lime }}>Ingresá</Text>
							</Text>
						</TouchableOpacity>
					)}
				</ScrollView>
			</KeyboardAvoidingView>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	container: { flex: 1, backgroundColor: COLORS.bg },
	scroll: { flexGrow: 1, justifyContent: 'center', padding: 24 },
	logoImg: { width: '100%', height: 250, alignSelf: 'center' },
	subtitle: { fontSize: 14, color: COLORS.muted, textAlign: 'center', marginTop: 8, marginBottom: 20 },
	stepsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 24, gap: 6 },
	stepDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.border },
	stepDotActive: { backgroundColor: COLORS.lime },
	stepLine: { width: 28, height: 1, backgroundColor: COLORS.border },
	form: { gap: 12 },
	hint: { fontSize: 12, color: COLORS.muted, marginTop: 6, marginLeft: 4 },
	error: { color: COLORS.red, fontSize: 13, textAlign: 'center' },
	primaryBtn: {
		backgroundColor: COLORS.lime,
		borderRadius: 12,
		paddingVertical: 14,
		alignItems: 'center',
		marginTop: 8,
	},
	primaryBtnText: { color: COLORS.bg, fontSize: 15, fontWeight: '800' },
	footerLink: { marginTop: 24, alignItems: 'center' },
	footerText: { color: COLORS.muted, fontSize: 13 },
});
