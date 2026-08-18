// client/src/screens/OnboardingScreen.js
// ⭐️ V2.0 — Two-step onboarding
// Step 1: Intent text — UNCHANGED, all original logic preserved
// Step 2: NEW — Import content from Gallery / Facebook / TikTok, or start fresh
//
// ⚠️  If not already installed:
//     npx expo install expo-image-picker expo-document-picker

import { trackEvent } from '../utils/analytics';
import React, { useState, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { styles as globalStyles } from '../constants/styles';
import { brand } from '../constants/data';
import { useAppStore } from '../store/useAppStore';
import PeopleHeartLogo from '../components/PeopleHeartLogo';
import {
    ActivityIndicator, Text, ScrollView,
    TouchableOpacity, TextInput,
    KeyboardAvoidingView, Platform, View, StyleSheet, Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { fetchAPI, API_BASE_URL } from '../store/api'; // ← שנה לנתיב הנכון אם שונה אצלך

// ─────────────────────────────────────────────────────────────────────────────
// Background helpers — fire-and-forget, לא חוסמים את הניווט לפיד
// ─────────────────────────────────────────────────────────────────────────────

/**
 * מעלה תמונות/סרטונים מהגלרייה כפוסטים. כיתוב ריק — המשתמש יכול לערוך אחר כך.
 * רץ ברקע אחרי הניווט, שגיאות נרשמות ב-log בלבד.
 */
async function importGalleryAssets(assets) {
    // [FIX] Was calling `api.post(...)` — `api` was never imported anywhere in
    // this file (only `fetchAPI` was), so every call here threw
    // `ReferenceError: api is not defined`. Because this runs fire-and-forget
    // inside a try/catch that only console.warns, the error was completely
    // silent — the user saw onboarding finish normally, believing their
    // photos were imported, while nothing was ever actually uploaded.
    const token = useAppStore.getState?.()?.token;
    for (const asset of assets) {
        try {
            const formData = new FormData();
            formData.append('file', {
                uri: asset.uri,
                type: asset.mimeType || 'image/jpeg',
                name: asset.fileName || `gallery_${Date.now()}.jpg`,
            });
            formData.append('text', '');          // כיתוב ריק לעריכה מאוחרת
            formData.append('source', 'gallery_import');

            await fetch(`${API_BASE_URL}/posts`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` }, // No Content-Type — fetch sets the multipart boundary itself
                body: formData,
            });
        } catch (e) {
            console.warn('[Import] Failed to upload asset:', e?.message);
        }
    }
}

/**
 * שולח ארכיב Facebook / TikTok לשרת לעיבוד אסינכרוני.
 * הקובץ מעובד ב-ImportModule בצד השרת — המשתמש לא מחכה.
 */
async function uploadArchive(file, platform) {
    // [FIX] Same bug as importGalleryAssets — `api.post` never existed here.
    const token = useAppStore.getState?.()?.token;
    try {
        const formData = new FormData();
        formData.append('archive', {
            uri: file.uri,
            type: file.mimeType || 'application/zip',
            name: file.name || `${platform}_archive.zip`,
        });
        formData.append('platform', platform);

        await fetch(`${API_BASE_URL}/import/archive`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: formData,
        });
    } catch (e) {
        console.warn(`[Import] ${platform} archive failed:`, e?.message);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-component: כרטיסיית אפשרות ייבוא
// ─────────────────────────────────────────────────────────────────────────────

function ImportOptionCard({ emoji, label, sub, onPress, isDark, disabled }) {
    return (
        <TouchableOpacity
            style={[
                localStyles.importCard,
                {
                    backgroundColor: isDark ? '#1C1C1E' : '#fff',
                    borderColor: isDark ? '#333' : '#eee',
                    opacity: disabled ? 0.5 : 1,
                },
            ]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.75}
        >
            <Text style={localStyles.importCardEmoji}>{emoji}</Text>
            <View style={localStyles.importCardText}>
                <Text style={[localStyles.importCardLabel, { color: isDark ? '#fff' : brand.ink }]}>
                    {label}
                </Text>
                <Text style={[localStyles.importCardSub, { color: isDark ? '#888' : brand.soft }]}>
                    {sub}
                </Text>
            </View>
            <Text style={{ color: isDark ? '#555' : '#ccc', fontSize: 20 }}>›</Text>
        </TouchableOpacity>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Screen
// ─────────────────────────────────────────────────────────────────────────────

export default function OnboardingScreen() {
    const [step, setStep]               = useState(1);
    const [intentText, setIntentText]   = useState('');
    const [loading, setLoading]         = useState(false);
    const [error, setError]             = useState('');

    const { user, submitOnboarding, userSettings } = useAppStore(state => ({
        user: state.user,
        submitOnboarding: state.submitOnboarding,
        userSettings: state.userSettings,
    }));

    const isDark = userSettings?.darkMode === true;

    // ── שלב 1: אימות טקסט → מעבר לשלב 2 (ללא קריאת רשת) ──────────────────
    const handleIntentSubmit = useCallback(() => {
        setError('');
        if (!intentText.trim()) {
            setError('Please share a bit about yourself so we can help you connect.');
            return;
        }
        trackEvent('onboarding_intent_submitted', { userId: user?.id, intentLength: intentText.length });
        setStep(2);
    }, [intentText, user?.id]);

    // ── סיום: קריאה ל-submitOnboarding שמנווטת לפיד ───────────────────────
    // נקרא אחרי כל בחירה בשלב 2 (ייבוא או דילוג)
    const handleFinish = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            trackEvent('onboarding_completed', { userId: user?.id, intentLength: intentText.length });
            await submitOnboarding(intentText);
            // submitOnboarding מנווט החוצה — אם לא ניווט (שגיאה), הspinner
            // מאופס ב-finally כדי שלא ייתקע.
        } catch (e) {
            const msg = e instanceof Error ? e.message : 'An unknown error occurred.';
            console.error('Onboarding Error:', msg);
            setError(msg);
        } finally {
            setLoading(false);
        }
    }, [intentText, submitOnboarding, user?.id]);

    // ── ייבוא מגלרייה ────────────────────────────────────────────────────────
    const handleGalleryImport = useCallback(async () => {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert(
                'Permission needed',
                'Please allow access to your photo library in Settings.',
            );
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.All,
            allowsMultipleSelection: true,
            selectionLimit: 30,
            quality: 0.85,
        });

        if (result.canceled || result.assets.length === 0) return;

        trackEvent('onboarding_import_gallery', { userId: user?.id, count: result.assets.length });

        // Fire-and-forget — הייבוא רץ ברקע לאחר הניווט
        importGalleryAssets(result.assets);

        handleFinish();
    }, [handleFinish, user?.id]);

    // ── ייבוא ארכיב (Facebook / TikTok) ─────────────────────────────────────
    const handleArchiveImport = useCallback(async (platform) => {
        const result = await DocumentPicker.getDocumentAsync({
            type: ['application/zip', 'application/json', '*/*'],
            copyToCacheDirectory: true,
        });

        if (result.canceled || !result.assets?.[0]) return;

        const file = result.assets[0];

        // אם הקובץ גדול מ-2GB — ייתכן שהשרת לא יוכל לטפל בו
        if (file.size && file.size > 2 * 1024 * 1024 * 1024) {
            Alert.alert(
                'File too large',
                'Please download a smaller archive from the platform settings and try again.',
            );
            return;
        }

        trackEvent('onboarding_import_archive', { userId: user?.id, platform, size: file.size });

        // Fire-and-forget — השרת מעבד את הארכיב ברקע
        uploadArchive(file, platform);

        handleFinish();
    }, [handleFinish, user?.id]);

    // ─────────────────────────────────────────────────────────────────────────
    // Renders
    // ─────────────────────────────────────────────────────────────────────────

    const renderStep1 = () => (
        <>
            <PeopleHeartLogo style={globalStyles.authLogoTop} />

            <Text style={[localStyles.title, { color: isDark ? '#fff' : brand.ink }]} numberOfLines={1}>
                Welcome, {user?.name || 'friend'}!
            </Text>

            <Text style={[localStyles.subtitle, { color: isDark ? '#ddd' : brand.ink }]}>
                What are you looking for?
            </Text>

            <Text style={[localStyles.description, { color: isDark ? '#aaa' : brand.soft }]}>
                This helps our AI find the best groups for you.
            </Text>

            <View style={localStyles.formContainer}>
                <TextInput
                    placeholder="e.g., 'I'm a medical student looking for running partners' or 'Just moved to Cebu, looking to meet new people'..."
                    placeholderTextColor="#888"
                    style={[
                        localStyles.input,
                        {
                            backgroundColor: isDark ? '#1C1C1E' : '#fff',
                            borderColor: isDark ? '#333' : '#eee',
                            color: isDark ? '#fff' : brand.ink,
                        },
                    ]}
                    value={intentText}
                    onChangeText={setIntentText}
                    autoCapitalize="sentences"
                    multiline
                />

                {error ? <Text style={localStyles.errorText}>{error}</Text> : null}

                <TouchableOpacity
                    style={localStyles.submitButton}
                    onPress={handleIntentSubmit}
                >
                    <Text style={localStyles.submitText}>Find My Kliq  →</Text>
                </TouchableOpacity>
            </View>
        </>
    );

    const renderStep2 = () => (
        <>
            <PeopleHeartLogo style={globalStyles.authLogoTop} />

            <Text style={[localStyles.title, { color: isDark ? '#fff' : brand.ink }]}>
                Bring your world here
            </Text>

            <Text style={[localStyles.description, { color: isDark ? '#aaa' : brand.soft }]}>
                Import your content from other apps, or start fresh.{'\n'}
                Your choice — you can always do this later from your profile.
            </Text>

            <View style={localStyles.importList}>
                <ImportOptionCard
                    emoji="🖼️"
                    label="From Gallery"
                    sub="Photos & videos already on your phone"
                    onPress={handleGalleryImport}
                    isDark={isDark}
                    disabled={loading}
                />
                <ImportOptionCard
                    emoji="📘"
                    label="From Facebook"
                    sub="Upload your Facebook data archive (.zip)"
                    onPress={() => handleArchiveImport('facebook')}
                    isDark={isDark}
                    disabled={loading}
                />
                <ImportOptionCard
                    emoji="🎵"
                    label="From TikTok"
                    sub="Upload your TikTok data package (.zip)"
                    onPress={() => handleArchiveImport('tiktok')}
                    isDark={isDark}
                    disabled={loading}
                />
            </View>

            {error ? <Text style={[localStyles.errorText, { marginTop: 12 }]}>{error}</Text> : null}

            {loading ? (
                <ActivityIndicator color={brand.blue} style={{ marginTop: 28 }} />
            ) : (
                <TouchableOpacity
                    style={localStyles.skipButton}
                    onPress={handleFinish}
                    disabled={loading}
                >
                    <Text style={[localStyles.skipText, { color: isDark ? '#666' : brand.soft }]}>
                        Start fresh, I'll add content later
                    </Text>
                </TouchableOpacity>
            )}
        </>
    );

    // ─────────────────────────────────────────────────────────────────────────
    return (
        <SafeAreaView style={[localStyles.safeArea, { backgroundColor: isDark ? '#000' : brand.bg }]}>

            {/* Step indicator — שני נקודות בראש המסך */}
            <View style={localStyles.stepRow}>
                <View style={[localStyles.stepDot, { backgroundColor: brand.blue }]} />
                <View style={[localStyles.stepDot, { backgroundColor: step === 2 ? brand.blue : (isDark ? '#333' : '#ddd') }]} />
            </View>

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={localStyles.keyboardView}
            >
                <ScrollView
                    contentContainerStyle={localStyles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                >
                    {step === 1 ? renderStep1() : renderStep2()}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────────────────────────────────────

const localStyles = StyleSheet.create({
    safeArea:     { flex: 1, justifyContent: 'center', alignItems: 'center' },
    keyboardView: { flex: 1, width: '100%', justifyContent: 'center' },
    scrollContent: { padding: 30, alignItems: 'center', width: '100%', paddingBottom: 50 },

    // Step indicator
    stepRow: { flexDirection: 'row', gap: 6, paddingTop: 14, paddingBottom: 2 },
    stepDot:  { width: 8, height: 8, borderRadius: 4 },

    // Typography
    title:       { fontSize: 28, fontWeight: 'bold', marginBottom: 8, textAlign: 'center' },
    subtitle:    { textAlign: 'center', marginTop: 8, fontSize: 16 },
    description: { textAlign: 'center', marginTop: 4, marginBottom: 20, lineHeight: 20 },
    errorText:   { color: brand.red, textAlign: 'center', marginBottom: 10, marginTop: 5 },

    // ── שלב 1 ──────────────────────────────────────────────────────────────
    formContainer: { width: '100%', maxWidth: 350, marginTop: 20 },
    input: {
        height: 120, textAlignVertical: 'top', paddingTop: 12, lineHeight: 20,
        borderRadius: 12, paddingHorizontal: 15, borderWidth: 1, fontSize: 16,
    },
    submitButton: {
        marginTop: 10, backgroundColor: brand.blue, paddingVertical: 15,
        borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    },
    submitText: { color: '#fff', fontWeight: '800', fontSize: 16 },

    // ── שלב 2 ──────────────────────────────────────────────────────────────
    importList: { width: '100%', maxWidth: 380, marginTop: 8, gap: 12 },

    importCard: {
        flexDirection: 'row', alignItems: 'center',
        padding: 16, borderRadius: 14, borderWidth: 1,
        gap: 14,
    },
    importCardEmoji: { fontSize: 28, width: 36, textAlign: 'center' },
    importCardText:  { flex: 1 },
    importCardLabel: { fontSize: 16, fontWeight: '700' },
    importCardSub:   { fontSize: 13, marginTop: 2 },

    // Skip
    skipButton: { marginTop: 24, padding: 12, alignItems: 'center' },
    skipText:   { fontSize: 14, textDecorationLine: 'underline' },
});