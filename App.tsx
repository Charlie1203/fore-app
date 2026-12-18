import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { tabBarBottomPadding, tabBarHeight } from "./components/tabBar";
import { View, ActivityIndicator } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import FeedScreen from "./screens/FeedScreen";
import UploadScreen from "./screens/UploadScreen";
import SearchScreen from "./screens/SearchScreen";
import ProfileScreen from "./screens/ProfileScreen";
import TorneosScreen from "./screens/TorneosScreen";
import TorneoDetailScreen from "./screens/TorneoDetailScreen";
import GlobalSearchScreen from "./screens/GlobalSearchScreen";
import NotificationsScreen from "./screens/NotificationsScreen";
import CreateTorneoScreen from "./screens/CreateTorneoScreen";
import InvitarJugadoresScreen from "./screens/InvitarJugadoresScreen";
import TorneoCreadoScreen from "./screens/TorneoCreadoScreen";
import CreateGrupoScreen from "./screens/CreateGrupoScreen";
import AgregarMiembrosScreen from "./screens/AgregarMiembrosScreen";
import FollowListScreen from "./screens/FollowListScreen";
import LoginScreen from "./screens/auth/LoginScreen";
import RegisterScreen from "./screens/auth/RegisterScreen";
import { AuthProvider, useAuth } from "./context/AuthContext";
import DismissKeyboard from "./components/DismissKeyboard";

const Tab = createBottomTabNavigator();
const AuthStackNav = createNativeStackNavigator();
const RootStack = createNativeStackNavigator();

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Inicio: "home",
  Grupos: "people",
  Torneos: "trophy",
  Perfil: "person",
};

function GolfBallTabIcon({ color }: { color: string }) {
  const d = [
    "M 11,9.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 14,9.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 17,10 a 1.1,0.7 0 0,1 2.2,0",
    "M 9,12.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 12,12.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 15,12.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 18,13 a 1.1,0.7 0 0,1 2.2,0",
    "M 8,15.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 11,15.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 14,15.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 17,16 a 1.1,0.7 0 0,1 2.2,0",
    "M 8,18.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 11,18.5 a 1.1,0.7 0 0,1 2.2,0",
    "M 14,18.5 a 1.1,0.7 0 0,1 2.2,0",
  ].join(" ");
  return (
    <View style={{
      width: 58, height: 58, borderRadius: 29,
      backgroundColor: "#c8e03a",
      alignItems: "center", justifyContent: "center",
      marginBottom: 8,
    }}>
      <Svg width={26} height={26} viewBox="0 0 24 24">
        <Circle cx="12" cy="12" r="10" stroke="#0f0f0f" strokeWidth="1.6" fill="none" />
        <Path d={d} stroke="#0f0f0f" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

function TabsNavigator() {
  // El espacio de abajo depende de cada teléfono (ver components/tabBar.ts).
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      id={undefined}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: "#111",
          borderTopColor: "#222",
          borderTopWidth: 0.5,
          paddingBottom: tabBarBottomPadding(insets.bottom),
          paddingTop: 8,
          height: tabBarHeight(insets.bottom),
        },
        tabBarActiveTintColor: "#c8e03a",
        tabBarInactiveTintColor: "#444",
        tabBarShowLabel: false,
        tabBarIcon: ({ color, focused }) => {
          if (route.name === "Cargar") return <GolfBallTabIcon color={color} />;
          return (
            <Ionicons
              name={focused ? ICONS[route.name] : (`${ICONS[route.name]}-outline` as any)}
              size={22}
              color={color}
            />
          );
        },
      })}
    >
      <Tab.Screen name="Inicio" component={FeedScreen} />
      <Tab.Screen name="Torneos" component={TorneosScreen} />
      <Tab.Screen name="Cargar" component={UploadScreen} />
      <Tab.Screen name="Grupos" component={SearchScreen} />
      <Tab.Screen name="Perfil" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

function AuthStack() {
  return (
    <AuthStackNav.Navigator id={undefined} screenOptions={{ headerShown: false }}>
      <AuthStackNav.Screen name="Login" component={LoginScreen} />
      <AuthStackNav.Screen name="Register" component={RegisterScreen} />
    </AuthStackNav.Navigator>
  );
}

function LoadingScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: "#0f0f0f", alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator color="#c8e03a" />
    </View>
  );
}

function AppStack() {
  return (
    <RootStack.Navigator id={undefined} screenOptions={{ headerShown: false }}>
      <RootStack.Screen name="Tabs" component={TabsNavigator} />
      <RootStack.Screen name="GlobalSearch" component={GlobalSearchScreen} options={{ animation: 'fade' }} />
      <RootStack.Screen name="Notifications" component={NotificationsScreen} options={{ animation: 'slide_from_right' }} />
      <RootStack.Screen name="TorneoDetail" component={TorneoDetailScreen} options={{ presentation: 'fullScreenModal' }} />
      <RootStack.Screen name="PerfilUsuario" component={ProfileScreen} options={{ animation: 'slide_from_right' }} />
      <RootStack.Screen name="CreateTorneo" component={CreateTorneoScreen} options={{ animation: 'slide_from_right' }} />
      <RootStack.Screen name="InvitarJugadores" component={InvitarJugadoresScreen} options={{ animation: 'slide_from_right' }} />
      <RootStack.Screen name="TorneoCreado" component={TorneoCreadoScreen} options={{ animation: 'fade', gestureEnabled: false }} />
      <RootStack.Screen name="CreateGrupo" component={CreateGrupoScreen} options={{ animation: 'slide_from_right' }} />
      <RootStack.Screen name="AgregarMiembros" component={AgregarMiembrosScreen} options={{ animation: 'slide_from_right' }} />
      <RootStack.Screen name="FollowList" component={FollowListScreen} options={{ animation: 'slide_from_right' }} />
    </RootStack.Navigator>
  );
}

function RootNavigator() {
  const { userId, currentUser, loading } = useAuth();

  if (loading) return <LoadingScreen />;
  if (!userId || !currentUser) return <AuthStack />;
  return <AppStack />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <DismissKeyboard>
          <NavigationContainer>
            <StatusBar style="light" />
            <RootNavigator />
          </NavigationContainer>
        </DismissKeyboard>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
