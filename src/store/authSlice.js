// client/src/store/authSlice.js
// 🔐 V3.5 PRODUCTION: Bulletproof Refresh Token Extraction 🔐

import { Alert, AppState, Platform, ToastAndroid } from 'react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import AsyncStorage from '@react-native-async-storage/async-storage';

import * as api from './api';
import { supabase } from '../lib/supabase';
import { socialInitialState } from './socialSlice';
import { chatInitialState } from './chatSlice';
import { notificationBridge } from '../services/notificationBridge';

// ─────────────────────────────────────────────────────────────
// Auth-specific initial state
// ─────────────────────────────────────────────────────────────
const authInitialState = {
    user: null,
    token: null,
    isInitialized: false,
    isAuthLoading: false,
    needsOnboarding: false,
    _isInitializing: false,
    kliqKingId: null,
    points: 0,
    streak: 0,
    badges: [],
    dailyVibeStatus: 'The Seeker',
    userSettings: {
        gpsEnabled: true,
        showOnMap: true,
        preciseLocation: false,
        activityStatus: true,
        ghostMode: false,
        readReceipts: true,
        autoVoice: false,
        suppReminders: true,
        motoReminders: true,
        darkMode: false,
        notifications: true,
    },
    userCache: {},
    followStatuses: {},
    aiRecommendations: [],
    radarResults: { users: [], groups: [], searchContext: null },
    leaderboard: [],
    profilePeekUser: null,
    viewingUserId: null,
    pulseImageUri: null,
    _fcmRegistered: false,

    trendingTopics: [],
    featuredCards: [],
    liveZones: [],
    trendingCommunities: [],
};

export const initialGlobalState = Object.freeze({
    ...authInitialState,
    ...socialInitialState,
    ...chatInitialState,
});

const GOOGLE_WEB_CLIENT_ID =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
    '308566435476-mkic524iktgtaj7umm7rlrq4svru3ag0.apps.googleusercontent.com';

const registerPushTokenSilently = () => {
    notificationBridge.emit('auth:login', {});
};

// [FIX] Module-level (not function-local) so the "remove before re-add" guard
// below actually works across repeated createAuthSlice() calls (hot reload /
// Fast Refresh / re-init). A `let` declared inside createAuthSlice would be
// re-initialized to null on every call, making the guard a no-op — it could
// never see the previous invocation's subscription to remove it.
let appStateSubscription = null;

// ─────────────────────────────────────────────────────────────
// Slice factory
// ─────────────────────────────────────────────────────────────
export const createAuthSlice = (set, get) => {

    let isCurrentlyLoggingOut = false;

    const logoutCleanup = async (force = false) => {
        if (isCurrentlyLoggingOut) return;

        // ⭐️ התיקון: בדפדפן אנחנו לא רוצים ניתוקים אוטומטיים
        if (Platform.OS === 'web' && !force) return;

        const appState = AppState.currentState;
        if (!force && appState === 'active') {
            if (__DEV__) console.log('🛡️ [AuthSlice] Cleanup blocked: App is active, ignoring failure.');
            return; 
        }

        isCurrentlyLoggingOut = true;
        if (__DEV__) console.log('🧹 [AuthSlice] Performing full cleanup...');

        try { get().disconnectSocket?.(); } catch (e) {}
        try { get().leaveVoiceRoom?.(); } catch (e) {}
        try { get().leaveVideoRoom?.(); } catch (e) {}

        api.clearLocalTokens();
        set({ ...initialGlobalState, isInitialized: true });

        setTimeout(() => {
            isCurrentlyLoggingOut = false;
        }, 1000);
    };

    api.setAuthFailureCallback(logoutCleanup);

    let lastRefreshTime = 0;

    // [FIX] Always remove the previous subscription before adding a new one.
    // If the store slice factory runs more than once (hot reload, re-init),
    // the old listener stays alive alongside the new one — both fire on every
    // AppState change, causing the x4-x6 "App foregrounded" spam seen in logs.
    appStateSubscription?.remove();
    appStateSubscription = AppState.addEventListener('change', async (nextState) => {
        if (Platform.OS === 'web') return;

        if (nextState !== 'active') return;

        // [FIX] Increased from 15s → 30s. 15s allowed 4+ real API calls within
        // a single foreground burst. 30s is still responsive for token health
        // (JWT refresh windows are typically 15-60 min) while cutting noise.
        const now = Date.now();
        if (now - lastRefreshTime < 30_000) {
            if (__DEV__) console.log('🛡️ [AuthSlice] Throttle active, skipping duplicate check.');
            return;
        }
        lastRefreshTime = now;

        const { token } = get();
        if (!token) return;

        if (__DEV__) console.log('[AuthSlice] 📱 App foregrounded. Checking token health...');

        try {
            await api.ensureFreshToken();
            get().connectSocket?.();
        } catch (e) {
            if (__DEV__) console.warn('[AuthSlice] Foreground token check failed:', e);
        }
    });

    return {
        ...authInitialState,

        initialize: async () => {
            // [FIX] Double-init guard: _isInitializing is set to true at start
            // and false in finally{}. If somehow initialize() is called twice
            // (e.g. two callers, hot reload, React StrictMode), the second call
            // exits immediately instead of running the full init sequence again.
            if (get()._isInitializing) {
                if (__DEV__) console.log('[AuthSlice] 🛑 Init already in progress — skipping duplicate call.');
                return;
            }
            set({ _isInitializing: true });

            if (__DEV__) console.log('🚀 [AuthSlice] App initializing... (Sequential Mode)');
            const delay = (ms) => new Promise(res => setTimeout(res, ms));

            // ⭐️ התיקון הקריטי: המאזין של גוגל מחכה כאן, ברגע שהאתר נטען! ⭐️
            if (Platform.OS === 'web') {
                supabase.auth.onAuthStateChange(async (event, session) => {
                    if (event === 'SIGNED_IN' && session?.access_token) {
                        if (get().token === session.access_token) return;
                        await api.setAuthTokens(session.access_token, session.refresh_token);
                        set({ token: session.access_token, isAuthLoading: true });
                        try {
                            const apiUser = await api.fetchAPI('/users/me');
                            if (apiUser?.id) {
                                set({
                                    user: apiUser,
                                    needsOnboarding: apiUser.needsOnboarding || false,
                                    isInitialized: true,
                                    isAuthLoading: false,
                                });
                                get().connectSocket?.();
                                get().refreshAllData?.();
                            }
                        } catch (e) {
                            if (__DEV__) console.warn('[AuthSlice] Web auth: /users/me failed', e);
                            set({ isInitialized: true, isAuthLoading: false });
                        }
                    }
                    if (event === 'SIGNED_OUT') {
                        api.clearLocalTokens();
                        set({ ...authInitialState, isInitialized: true });
                    }
                });
            }

            try {
                let currentAccessToken, currentRefreshToken;

                // ─── WEB: בדוק Supabase session (אחרי OAuth redirect) ────
                if (Platform.OS === 'web') {
                    const { data: { session } } = await supabase.auth.getSession();
                    if (session?.access_token) {
                        await api.setAuthTokens(session.access_token, session.refresh_token);
                        currentAccessToken = session.access_token;
                        currentRefreshToken = session.refresh_token;
                    } else {
                        const stored = await api.loadTokensFromStorage();
                        currentAccessToken = stored.currentAccessToken;
                        currentRefreshToken = stored.currentRefreshToken;
                    }
                } else {
                    // ─── NATIVE: הלוגיקה הקיימת ────────────────────────────
                    const stored = await api.loadTokensFromStorage();
                    currentAccessToken = stored.currentAccessToken;
                    currentRefreshToken = stored.currentRefreshToken;
                }

                if (!currentAccessToken) {
                    set({ isInitialized: true, token: null, user: null, _isInitializing: false });
                    return;
                }

                await api.setAuthTokens(currentAccessToken, currentRefreshToken || null);
                set({ token: currentAccessToken });

                try {
                    const user = await api.fetchAPI('/users/me');
                    if (user?.id) {
                        set({ user, isInitialized: true, needsOnboarding: user.needsOnboarding || false });
                        get().connectSocket?.();
                        await delay(800);
                        await get().refreshAllData?.();
                        await delay(800);
                        await get().fetchSettings?.();
                        await delay(800);
                        registerPushTokenSilently();
                    }
                } catch (apiError) {
                    if (__DEV__) console.warn('[AuthSlice] Init error, but session kept.', apiError);
                    set({ isInitialized: true });
                }
            } catch (e) {
                set({ isInitialized: true, user: null, token: null });
            } finally {
                set({ _isInitializing: false });
            }
        },

        loadAuthAndMotivation: async () => {
            set({ isAuthLoading: false });
        },

        login: async (email, password) => {
            set({ isAuthLoading: true });
            try {
                const response = await api.fetchAPI('/auth/login', {
                    method: 'POST',
                    body: JSON.stringify({ email, password }),
                    auth: false,
                });

                // חולצים את הטוקנים בצורה בטוחה ללא תלות ב-casing
                const accessToken = response.access_token || response.accessToken;
                const refreshToken = response.refresh_token || response.refreshToken;
                const apiUser = response.user || response;

                await api.setAuthTokens(accessToken, refreshToken);

                // ✔️ קריאה בטוחה מה-AsyncStorage
                const pendingValue = await AsyncStorage.getItem('pending_onboarding');
                const needsOnboarding = apiUser.needsOnboarding || pendingValue === 'true' || false;

                // מחיקת הדגל כדי שהמסך לא יקפוץ שוב בעתיד
                if (pendingValue === 'true') {
                    await AsyncStorage.removeItem('pending_onboarding');
                }

                set({
                    user: apiUser,
                    token: accessToken,
                    needsOnboarding,
                    isInitialized: true,
                    isAuthLoading: false,
                });

                get().connectSocket?.();
                get().refreshAllData?.();
                get().fetchSettings?.();
                registerPushTokenSilently();
            } catch (error) {
                if (__DEV__) console.error('[AuthSlice] Login failed:', error);
                set({ isAuthLoading: false });
                throw error;
            }
        },

        loginWithGoogle: async () => {
            set({ isAuthLoading: true });

            try {
                // ─── WEB: מעבר בטוח לגוגל ──────────────────────────────
                if (Platform.OS === 'web') {
                    const { error } = await supabase.auth.signInWithOAuth({
                        provider: 'google',
                        options: {
                            redirectTo: 'https://app.kliqtap.com', 
                            scopes: 'email profile',
                        },
                    });
                    if (error) throw error;
                    return; // מסיימים כאן כי הדפדפן מנווט החוצה לגוגל
                }

                // ─── NATIVE (Android / iOS) ────────────────────────────
                GoogleSignin.configure({
                    scopes: [
                        'https://www.googleapis.com/auth/userinfo.email',
                        'https://www.googleapis.com/auth/userinfo.profile',
                    ],
                    webClientId: GOOGLE_WEB_CLIENT_ID,
                    offlineAccess: true,
                });

                await GoogleSignin.hasPlayServices();
                const userInfo = await GoogleSignin.signIn();

                const idToken = userInfo.data?.idToken || userInfo.idToken;
                if (!idToken) throw new Error('No ID token present!');

                const { data, error } = await supabase.auth.signInWithIdToken({
                    provider: 'google',
                    token: idToken,
                });

                if (error) throw error;

                await api.setAuthTokens(data.session.access_token, data.session.refresh_token);
                set({ token: data.session.access_token });

                const apiUser = await api.fetchAPI('/users/me');

                set({
                    user: apiUser,
                    needsOnboarding: apiUser.needsOnboarding || false,
                    isInitialized: true,
                    isAuthLoading: false,
                });

                get().connectSocket?.();
                get().refreshAllData?.();
                get().fetchSettings?.();
                registerPushTokenSilently();

            } catch (error) {
                if (__DEV__) console.error('[AuthSlice] Google Login failed:', error);
                
                // התיקון הקטן כדי שהשגיאה לא תתקע את הווב
                if (Platform.OS === 'web') {
                    window.alert(`Google Login Failed: ${error.message}`);
                } else {
                    Alert.alert('Google Login Failed', error.message);
                }
                
                set({ isAuthLoading: false });
            }
        },

        register: async (name, username, email, password, gender, dateOfBirth) => {
            set({ isAuthLoading: true });
            try {
                const response = await api.fetchAPI('/auth/register', {
                    method: 'POST',
                    body: JSON.stringify({ name, username, email, password, gender, dateOfBirth }),
                    auth: false,
                });

                // חולצים את הטוקנים בצורה בטוחה ללא תלות ב-casing
                const accessToken = response.access_token || response.accessToken;
                const refreshToken = response.refresh_token || response.refreshToken;
                const apiUser = response.user || response;

                if (!accessToken) {
                    // ✔️ תיקון קריטי: שמירה לזיכרון הקשיח כדי שהמידע ישרוד את אימות האימייל
                    await AsyncStorage.setItem('pending_onboarding', 'true');
                    set({ isAuthLoading: false });
                    return { requiresVerification: true };
                }

                await api.setAuthTokens(accessToken, refreshToken);

                set({
                    user: apiUser,
                    token: accessToken,
                    needsOnboarding: true,
                    isInitialized: true,
                    isAuthLoading: false,
                });

                get().connectSocket?.();
                get().refreshAllData?.();
                registerPushTokenSilently();

                return { requiresVerification: false };
            } catch (error) {
                if (__DEV__) console.error('[AuthSlice] Registration failed:', error);
                set({ isAuthLoading: false });
                throw error;
            }
        },

        resetPassword: async (email) => {
            try {
                const { error } = await supabase.auth.resetPasswordForEmail(email, {
                    redirectTo: 'https://kliqtap.com/reset-password'
                });

                if (error) throw error;
                return true;
            } catch (e) {
                throw new Error(e.message || 'Failed to send reset email.');
            }
        },

        logout: () => logoutCleanup(true),
        
        submitOnboarding: async (intentText) => {
            try {
                await api.fetchAPI('/ai/onboarding', {
                    method: 'POST',
                    body: JSON.stringify({ intent: intentText }),
                });

                const currentUser = get().user;
                set({
                    needsOnboarding: false,
                    user: currentUser ? { ...currentUser, needsOnboarding: false } : null,
                });

                get().refreshAllData?.();
            } catch (e) {
                if (__DEV__) console.error('[AuthSlice] Onboarding Submit Error:', e);
                throw e;
            }
        },

        updateUserProfile: async (updates) => {
            const { user } = get();
            if (!user) return false;

            const { birthday, ...safeUpdates } = updates;
            if (birthday) safeUpdates.dateOfBirth = birthday;

            const previousUser = user;
            set({ user: { ...user, ...updates }, profileSaving: true });
            try {
                await api.fetchAPI('/users/me', {
                    method: 'PATCH',
                    body: JSON.stringify(safeUpdates),
                });
                set({ profileSaving: false });
                if (Platform.OS === 'android') {
                    ToastAndroid.show('✓ Saved', ToastAndroid.SHORT);
                }
                get().fetchUserDataAndMotivation?.();
                return true;
            } catch (e) {
                if (__DEV__) console.error('[AuthSlice] Failed to update profile:', e);
                set({ user: previousUser, profileSaving: false });
                Alert.alert('Error', 'Failed to save profile changes.');
                return false;
            }
        },

        fetchUserDataAndMotivation: async () => {
            if (!get().token) return;
            try {
                const data = await api.fetchAPI('/users/me');
                let kingData = null;
                try { kingData = await api.fetchAPI('/kliq-king/current'); } catch (e) {}

                if (data) {
                    const isCurrentlyOnboarding = get().needsOnboarding;
                    const lockedOnboarding = isCurrentlyOnboarding
                        ? true
                        : (data.needsOnboarding || false);

                    set({
                        user: data,
                        points: data.points || 0,
                        streak: data.streak || 0,
                        badges: data.badges || [],
                        kliqKingId: kingData?.id ? String(kingData.id) : null,
                        needsOnboarding: lockedOnboarding,
                    });
                }
            } catch (e) {
                if (__DEV__) console.warn('[AuthSlice] Failed to fetch user data', e);
            }
        },

        fetchDailyVibeStatus: async () => {
            if (!get().token) return;
            try {
                const data = await api.fetchAPI('/pulse/daily-status');
                if (data?.status) {
                    set({ dailyVibeStatus: data.status });
                }
            } catch (e) {
                if (__DEV__) console.warn('[AuthSlice] Failed to fetch daily vibe status', e);
            }
        },

        leaveVideoRoom: () => {
            const { localStream, peerConnections } = get();
            if (localStream) {
                try { localStream.getTracks().forEach(t => t.stop()); } catch (e) {}
            }
            if (peerConnections) {
                Object.values(peerConnections).forEach(pc => {
                    try { pc.close(); } catch (e) {}
                });
            }
            set({ localStream: null, peerConnections: {}, currentVideoRoomId: null });
        },

        leaveVoiceRoom: () => {
            const { localStream } = get();
            if (localStream) {
                try { localStream.getTracks().forEach(t => t.stop()); } catch (e) {}
            }
            set({ currentVoiceRoomId: null, localStream: null });
        },
    };
};