/**
 * PhotoStudio.js — KLIQ 2026 Edition  ·  v2.0
 *
 * NEW in v2.0:
 * ─────────────────────────────────────────────────────────────────────────
 * [FEATURE] Full publish pipeline:
 *   • Destination picker in preview screen: FEED (permanent) or PULSE (24h story).
 *   • handlePublish() uploads via uploadFile() then calls createPost() or
 *     createPulse() from useAppStore based on user selection.
 *   • Post button text changes dynamically with the chosen destination.
 *   • Post button disabled until a destination is selected.
 *
 * [FEATURE] Save to Device:
 *   • "↓" icon button in preview header saves the photo to the device gallery
 *     via expo-media-library. Requests permission on first use.
 *
 * [NOTE] createPost / createPulse are expected to exist in useAppStore.
 *   Adjust the action names and payload shape to match your store:
 *     createPost({ content, mediaUrls, mediaType, trend, filter })
 *     createPulse({ media, mediaType, trend })
 * ─────────────────────────────────────────────────────────────────────────
 *
 * Retained from v1.1:
 * ─────────────────────────────────────────────────────────────────────────
 * [BUG]   Duplicate postBtnText style key resolved.
 * [BUG]   flashMode 3-state cycle (off → on → auto) with matching icons.
 * [BUG]   isMounted ref guard prevents native module errors on unmount.
 * [PERF]  Filter overlay uses pointerEvents="none".
 * [BUG]   useWindowDimensions() replaces static Dimensions.get() — rotation-safe.
 * [BUG]   POST alert() crash on native fixed; now uses Toast + uploadFile().
 * [UX]    Pinch-to-zoom via PanResponder (guarded defensive optional-chaining).
 * [UX]    3-second self-timer with countdown overlay.
 * [UX]    Flash cycle / flip / gallery picker.
 * [DESIGN] Neon reticle corners, AI-lock badge, vignette, filter swatches.
 * ─────────────────────────────────────────────────────────────────────────
 */

if (typeof __DEV__ === 'undefined') {
    Object.defineProperty(
        typeof globalThis !== 'undefined' ? globalThis : global,
        '__DEV__',
        { value: process.env.NODE_ENV !== 'production', configurable: true }
    );
}

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, Image,
    SafeAreaView, ActivityIndicator, useWindowDimensions,
    Animated, ScrollView, PanResponder,
    Platform, Alert, TextInput
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, Camera } from 'expo-camera';
import * as MediaLibrary from 'expo-media-library';
import Toast from 'react-native-toast-message';
import { useAppStore } from '../../store/useAppStore';

// ── Constants ─────────────────────────────────────────────────────────────
const FILTERS = [
    { id: 'none',   name: 'RAW',    color: 'transparent',           swatch: '#888888' },
    { id: 'cyber',  name: 'CYBER',  color: 'rgba(0,245,212,0.18)',  swatch: '#00F5D4' },
    { id: 'noir',   name: 'NOIR',   color: 'rgba(0,0,0,0.42)',      swatch: '#222222' },
    { id: 'chrome', name: 'CHROME', color: 'rgba(58,134,255,0.20)', swatch: '#3A86FF' },
    { id: 'flare',  name: 'FLARE',  color: 'rgba(255,0,110,0.18)',  swatch: '#FF006E' },
    { id: 'dusk',   name: 'DUSK',   color: 'rgba(255,190,11,0.16)', swatch: '#FFBE0B' },
    { id: 'void',   name: 'VOID',   color: 'rgba(131,56,236,0.22)', swatch: '#8338EC' },
];

const FLASH_STATES = [
    { mode: 'off',  icon: 'flash-off',     color: '#fff'    },
    { mode: 'on',   icon: 'flash',         color: '#FFBE0B' },
    { mode: 'auto', icon: 'flash-outline', color: '#00F5D4' },
];

const DESTINATIONS = [
    {
        id: 'feed',
        label: 'FEED',
        sub: 'Permanent post',
        icon: 'grid-outline',
        color: '#3A86FF',
        btnLabel: 'POST TO FEED',
    },
    {
        id: 'pulse',
        label: 'PULSE',
        sub: '24h · disappears',
        icon: 'flash-outline',
        color: '#FF006E',
        btnLabel: 'DROP PULSE',
    },
];

// ─────────────────────────────────────────────────────────────────────────
export const PhotoStudio = ({ sheet, onClose, isDark }) => {
    const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = useWindowDimensions();

    // ── Store ──────────────────────────────────────────────────────────────
    const uploadFile   = useAppStore(s => s.uploadFile);
    // Adjust these names to match your store implementation:
    const createPost  = useAppStore(s => s.createPost  ?? null);
    const createPulse = useAppStore(s => s.createPulse ?? null);

    // ── State ──────────────────────────────────────────────────────────────
    const [hasPermission,  setHasPermission]  = useState(null);
    const [flashIndex,     setFlashIndex]     = useState(0);
    const [selectedFilter, setSelectedFilter] = useState(FILTERS[0]);
    const [capturedPhoto,  setCapturedPhoto]  = useState(null);
    const [isProcessing,   setIsProcessing]   = useState(false);
    const [isPosting,      setIsPosting]      = useState(false);
    const [cameraFacing,   setCameraFacing]   = useState('back');
    const [countdown,      setCountdown]      = useState(null);
    const [zoom,           setZoom]           = useState(0);
    const [showAILock,     setShowAILock]     = useState(false);
    const [publishTarget,  setPublishTarget]  = useState('feed'); // default to Feed

    // ── Refs ───────────────────────────────────────────────────────────────
    const cameraRef    = useRef(null);
    const isMounted    = useRef(true);
    const shutterAnim  = useRef(new Animated.Value(1)).current;
    const reticleAnim  = useRef(new Animated.Value(0.4)).current;
    const aiLockAnim   = useRef(new Animated.Value(0)).current;
    const countdownRef = useRef(null);
    const lastDistance = useRef(null);

    const trend     = sheet?.trend       || '#MorningVibe';
    const themeName = sheet?.params?.theme || 'Studio Mode';
    const flash     = FLASH_STATES[flashIndex];
    const destInfo  = DESTINATIONS.find(d => d.id === publishTarget);

    // ── Permissions ────────────────────────────────────────────────────────
    useEffect(() => {
        (async () => {
            const { status } = await Camera.requestCameraPermissionsAsync();
            if (isMounted.current) setHasPermission(status === 'granted');
        })();
        return () => { isMounted.current = false; };
    }, []);

    // ── Reticle pulse when processing ─────────────────────────────────────
    useEffect(() => {
        if (isProcessing) {
            Animated.loop(
                Animated.sequence([
                    Animated.timing(reticleAnim, { toValue: 1,   duration: 300, useNativeDriver: true }),
                    Animated.timing(reticleAnim, { toValue: 0.4, duration: 300, useNativeDriver: true }),
                ]),
            ).start();
        } else {
            reticleAnim.setValue(0.4);
        }
    }, [isProcessing]);

    // ── AI Lock badge ──────────────────────────────────────────────────────
    const flashAILock = useCallback(() => {
        setShowAILock(true);
        Animated.sequence([
            Animated.timing(aiLockAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
            Animated.delay(800),
            Animated.timing(aiLockAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
        ]).start(() => { if (isMounted.current) setShowAILock(false); });
    }, []);

    // ── Pinch-to-zoom ──────────────────────────────────────────────────────
    const pinchResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: (_, g) => g.numberActiveTouches === 2,
            onMoveShouldSetPanResponder:  (_, g) => g.numberActiveTouches === 2,
            onPanResponderMove: (_, g) => {
                if (g.numberActiveTouches !== 2) return;
                const dx = g._touchHistory?.touchBank
                    ? Object.values(g._touchHistory.touchBank)
                          .filter(t => t.touchActive)
                          .slice(0, 2)
                    : [];
                if (dx.length < 2) return;
                const dist = Math.hypot(
                    dx[0].currentPageX - dx[1].currentPageX,
                    dx[0].currentPageY - dx[1].currentPageY,
                );
                if (lastDistance.current !== null) {
                    const delta = (dist - lastDistance.current) / SCREEN_WIDTH;
                    setZoom(prev => Math.min(1, Math.max(0, prev + delta)));
                }
                lastDistance.current = dist;
            },
            onPanResponderRelease: () => { lastDistance.current = null; },
        }),
    ).current;

    // ── Shutter ────────────────────────────────────────────────────────────
    const triggerCapture = useCallback(async () => {
        if (!cameraRef.current || isProcessing) return;
        Animated.sequence([
            Animated.timing(shutterAnim, { toValue: 0.75, duration: 80,  useNativeDriver: true }),
            Animated.timing(shutterAnim, { toValue: 1,    duration: 120, useNativeDriver: true }),
        ]).start();
        setIsProcessing(true);
        try {
            const photo = await cameraRef.current.takePictureAsync({ quality: 0.92, skipProcessing: false });
            if (isMounted.current) {
                setCapturedPhoto(photo.uri);
                flashAILock();
            }
        } catch (err) {
            if (__DEV__) console.error('[PhotoStudio] Capture error:', err);
        } finally {
            if (isMounted.current) setIsProcessing(false);
        }
    }, [isProcessing, flashAILock]);

    // ── Publish (Feed or Pulse) ────────────────────────────────────────────
    const handlePublish = useCallback(async () => {
        if (!capturedPhoto || !publishTarget || isPosting) return;
        setIsPosting(true);
        try {
            // Step 1 — upload
            const photoUrl = await uploadFile(capturedPhoto, 'trend_photo');
            if (!photoUrl) throw new Error('Upload returned no URL');

            // Step 2 — create post or pulse
            // [FIX] These were called with an { content, mediaUrls, ... } object,
            // matching this file's OWN header-comment guess at the store's shape.
            // The real actions (socialSlice.js) are positional:
            //   createPost(text, groupId, imageUri, originalPostId)
            //   createPulse(text, imageUri, vibe)
            // The object form silently dropped photoUrl entirely -- the whole
            // object became `text`, and imageUri stayed null/undefined. Every
            // publish from this screen posted with no photo attached.
            //
            // NOT fixed here: `filter` has no home in either real signature --
            // neither action accepts one. See the note below handlePublish:
            // the selected filter is currently a pure UI overlay (a tinted
            // View drawn on top of the live/preview image) and is never baked
            // into the actual photo pixels before upload, so even a matching
            // parameter wouldn't yet do anything real without that separately.
            if (publishTarget === 'feed') {
                if (!createPost) throw new Error('createPost action not found in store');
                await createPost(trend, null, photoUrl, null);
            } else {
                if (!createPulse) throw new Error('createPulse action not found in store');
                await createPulse(trend, photoUrl, 'Neutral');
            }

            Toast.show({
                type: 'success',
                text1: publishTarget === 'feed' ? 'Posted to Feed! 🚀' : 'Pulse is live! ⚡',
                text2: 'Processing your masterpiece…',
            });
            onClose();
        } catch (error) {
            if (__DEV__) console.error('[PhotoStudio] Publish failed:', error);
            Toast.show({
                type: 'error',
                text1: 'Could not publish',
                text2: error?.message ?? 'Please try again.',
            });
        } finally {
            if (isMounted.current) setIsPosting(false);
        }
    }, [capturedPhoto, publishTarget, isPosting, uploadFile, createPost, createPulse, trend, selectedFilter, onClose]);

    // ── Save to Device ─────────────────────────────────────────────────────
    const handleSaveToDevice = useCallback(async () => {
        if (!capturedPhoto) return;
        try {
            const { status } = await MediaLibrary.requestPermissionsAsync();
            if (status !== 'granted') {
                Toast.show({ type: 'error', text1: 'Gallery permission denied', text2: 'Enable in device Settings.' });
                return;
            }
            await MediaLibrary.saveToLibraryAsync(capturedPhoto);
            Toast.show({ type: 'success', text1: '💾 Saved to Gallery!' });
        } catch (error) {
            if (__DEV__) console.error('[PhotoStudio] Save failed:', error);
            Toast.show({ type: 'error', text1: 'Save failed', text2: 'Please try again.' });
        }
    }, [capturedPhoto]);

    // ── Self-timer ─────────────────────────────────────────────────────────
    const startSelfTimer = useCallback(() => {
        if (countdown !== null || isProcessing) return;
        let t = 3;
        setCountdown(t);
        countdownRef.current = setInterval(() => {
            t -= 1;
            if (t <= 0) {
                clearInterval(countdownRef.current);
                setCountdown(null);
                triggerCapture();
            } else {
                setCountdown(t);
            }
        }, 1000);
    }, [countdown, isProcessing, triggerCapture]);

    useEffect(() => () => clearInterval(countdownRef.current), []);

    const cycleFlash = useCallback(() => setFlashIndex(prev => (prev + 1) % FLASH_STATES.length), []);
    const flipCamera = useCallback(() => setCameraFacing(prev => prev === 'back' ? 'front' : 'back'), []);

    // ── Guards ─────────────────────────────────────────────────────────────
    if (hasPermission === null) {
        return (
            <View style={[styles.loadingScreen, { height: SCREEN_HEIGHT * 0.85 }]}>
                <ActivityIndicator size="large" color="#00F5D4" />
            </View>
        );
    }
    if (!hasPermission) {
        return (
            <View style={[styles.loadingScreen, { height: SCREEN_HEIGHT * 0.85 }]}>
                <Ionicons name="camera-off-outline" size={48} color="#444" />
                <Text style={styles.permText}>Camera access denied.</Text>
            </View>
        );
    }

    // ── Preview Screen ─────────────────────────────────────────────────────
    if (capturedPhoto) {
        return (
            <View style={[styles.container, { height: SCREEN_HEIGHT * 0.85 }]}>
                <Image source={{ uri: capturedPhoto }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: selectedFilter.color }]} />
                <View style={styles.vignette} pointerEvents="none" />

                <SafeAreaView style={{ flex: 1, justifyContent: 'space-between' }}>

                    {/* Header */}
                    <View style={styles.header}>
                        <TouchableOpacity
                            onPress={() => setCapturedPhoto(null)}
                            style={styles.glassBtn}
                            disabled={isPosting}
                            accessibilityLabel="Retake photo"
                        >
                            <Ionicons name="close" size={26} color="#fff" />
                        </TouchableOpacity>

                        <View style={styles.statusPill}>
                            <View style={styles.liveDot} />
                            <Text style={styles.statusText}>PREVIEW</Text>
                        </View>

                        {/* Save to device */}
                        <TouchableOpacity
                            onPress={handleSaveToDevice}
                            style={styles.glassBtn}
                            accessibilityLabel="Save photo to device"
                        >
                            <Ionicons name="download-outline" size={22} color="#fff" />
                        </TouchableOpacity>
                    </View>

                    {/* Filter badge */}
                    {selectedFilter.id !== 'none' && (
                        <View style={styles.filterBadgeCenter}>
                            <View style={[styles.filterDot, { backgroundColor: selectedFilter.swatch }]} />
                            <Text style={styles.filterBadgeText}>{selectedFilter.name}</Text>
                        </View>
                    )}

                    {/* Destination picker + action buttons */}
                    <View style={styles.previewBottomArea}>

                        {/* Destination picker */}
                        <View style={styles.destinationSection}>
                            <Text style={styles.destinationLabel}>PUBLISH TO</Text>
                            <View style={styles.destinationRow}>
                                {DESTINATIONS.map(dest => (
                                    <TouchableOpacity
                                        key={dest.id}
                                        onPress={() => setPublishTarget(dest.id)}
                                        style={[
                                            styles.destCard,
                                            publishTarget === dest.id && {
                                                borderColor: dest.color,
                                                backgroundColor: `${dest.color}1A`,
                                                shadowColor: dest.color,
                                                shadowOpacity: 0.45,
                                                shadowRadius: 16,
                                                elevation: 10,
                                            },
                                        ]}
                                        disabled={isPosting}
                                        accessibilityLabel={`Publish to ${dest.label}`}
                                    >
                                        <Ionicons
                                            name={dest.icon}
                                            size={22}
                                            color={publishTarget === dest.id ? dest.color : '#444'}
                                        />
                                        <Text style={[
                                            styles.destLabel,
                                            publishTarget === dest.id && { color: dest.color },
                                        ]}>
                                            {dest.label}
                                        </Text>
                                        <Text style={styles.destSub}>{dest.sub}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>

                        {/* Action row */}
                        <View style={styles.previewFooter}>
                            <TouchableOpacity
                                style={styles.retakeBtn}
                                onPress={() => setCapturedPhoto(null)}
                                disabled={isPosting}
                                accessibilityLabel="Retake photo"
                            >
                                <Ionicons name="refresh" size={18} color="#fff" />
                                <Text style={styles.btnText}>RETAKE</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[
                                    styles.postBtn,
                                    destInfo && { backgroundColor: destInfo.color, shadowColor: destInfo.color },
                                    isPosting && { opacity: 0.55 },
                                ]}
                                onPress={handlePublish}
                                disabled={isPosting || !publishTarget}
                                accessibilityLabel="Publish content"
                            >
                                {isPosting ? (
                                    <ActivityIndicator size="small" color="#fff" />
                                ) : (
                                    <>
                                        <Text style={styles.postBtnText}>
                                            {destInfo?.btnLabel ?? 'PUBLISH'}
                                        </Text>
                                        <Ionicons name="rocket" size={17} color="#fff" />
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>

                </SafeAreaView>
            </View>
        );
    }

    // ── Studio (Live Camera) Screen ────────────────────────────────────────
    return (
        <View style={[styles.container, { height: SCREEN_HEIGHT * 0.85 }]} {...pinchResponder.panHandlers}>
            <CameraView
                style={StyleSheet.absoluteFill}
                facing={cameraFacing}
                flash={flash.mode}
                zoom={zoom}
                ref={cameraRef}
            >
                <View
                    style={[StyleSheet.absoluteFill, { backgroundColor: selectedFilter.color }]}
                    pointerEvents="none"
                />
                <View style={styles.vignette} pointerEvents="none" />

                {/* Corner reticles */}
                <Animated.View
                    style={[styles.reticleContainer, { opacity: reticleAnim }]}
                    pointerEvents="none"
                >
                    <View style={[styles.reticleMain, { width: SCREEN_WIDTH * 0.58, height: SCREEN_WIDTH * 0.58 }]}>
                        <View style={[styles.reticleCorner, styles.tl]} />
                        <View style={[styles.reticleCorner, styles.tr]} />
                        <View style={[styles.reticleCorner, styles.bl]} />
                        <View style={[styles.reticleCorner, styles.br]} />
                        <View style={styles.reticleCentreH} />
                        <View style={styles.reticleCentreV} />
                    </View>
                </Animated.View>

                {/* AI Lock badge */}
                {showAILock && (
                    <Animated.View style={[styles.aiLockBadge, { opacity: aiLockAnim }]} pointerEvents="none">
                        <Ionicons name="scan" size={14} color="#00F5D4" />
                        <Text style={styles.aiLockText}>LOCK</Text>
                    </Animated.View>
                )}

                <SafeAreaView style={{ flex: 1 }}>

                    {/* Header */}
                    <View style={styles.header}>
                        <TouchableOpacity onPress={onClose} style={styles.glassBtn} accessibilityLabel="Close photo studio">
                            <Ionicons name="chevron-down" size={28} color="#fff" />
                        </TouchableOpacity>
                        <View style={styles.trendBadge}>
                            <Text style={styles.trendBadgeTitle}>{themeName.toUpperCase()}</Text>
                            <Text style={styles.trendBadgeSub}>{trend}</Text>
                        </View>
                        <TouchableOpacity
                            onPress={cycleFlash}
                            style={[styles.glassBtn, flash.mode !== 'off' && styles.neonBorder]}
                            accessibilityLabel={`Flash: ${flash.mode}`}
                        >
                            <Ionicons name={flash.icon} size={22} color={flash.color} />
                        </TouchableOpacity>
                    </View>

                    {/* Countdown */}
                    {countdown !== null && (
                        <View style={styles.countdownOverlay} pointerEvents="none">
                            <Text style={styles.countdownText}>{countdown}</Text>
                        </View>
                    )}

                    {/* Zoom indicator */}
                    {zoom > 0.02 && (
                        <View style={styles.zoomPill} pointerEvents="none">
                            <Text style={styles.zoomText}>{(1 + zoom * 9).toFixed(1)}×</Text>
                        </View>
                    )}

                    {/* Bottom HUD */}
                    <View style={styles.bottomHUD}>
                        {/* Filter scroller */}
                        <View style={styles.filterBar}>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}
                            >
                                {FILTERS.map(f => (
                                    <TouchableOpacity
                                        key={f.id}
                                        onPress={() => setSelectedFilter(f)}
                                        style={[
                                            styles.filterPill,
                                            selectedFilter.id === f.id && styles.activeFilterPill,
                                        ]}
                                        accessibilityLabel={`Filter: ${f.name}`}
                                    >
                                        <View style={[styles.filterSwatch, { backgroundColor: f.swatch }]} />
                                        <Text style={[
                                            styles.filterName,
                                            selectedFilter.id === f.id && { color: '#00F5D4' },
                                        ]}>
                                            {f.name}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        </View>

                        <View style={styles.shutterRow}>
                            {/* Self-timer */}
                            <TouchableOpacity
                                onPress={startSelfTimer}
                                style={[styles.sideBtn, countdown !== null && styles.sideBtnActive]}
                                accessibilityLabel="3-second self timer"
                            >
                                <Ionicons name="timer-outline" size={26} color={countdown !== null ? '#FFBE0B' : '#fff'} />
                            </TouchableOpacity>

                            {/* Shutter */}
                            <TouchableOpacity
                                activeOpacity={0.9}
                                onPress={triggerCapture}
                                disabled={isProcessing || countdown !== null}
                                accessibilityLabel="Take photo"
                            >
                                <Animated.View style={[styles.shutterOuter, { transform: [{ scale: shutterAnim }] }]}>
                                    <View style={styles.shutterInner}>
                                        {isProcessing && <ActivityIndicator color="#000" />}
                                    </View>
                                </Animated.View>
                            </TouchableOpacity>

                            {/* Flip */}
                            <TouchableOpacity onPress={flipCamera} style={styles.sideBtn} accessibilityLabel="Flip camera">
                                <Ionicons name="camera-reverse-outline" size={26} color="#fff" />
                            </TouchableOpacity>
                        </View>
                    </View>

                </SafeAreaView>
            </CameraView>
        </View>
    );
};

// ── Styles ─────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: {
        width: '100%',
        backgroundColor: '#000',
        overflow: 'hidden',
        borderRadius: 32,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
    },
    loadingScreen: {
        backgroundColor: '#000',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 14,
    },
    permText: { color: '#888', fontSize: 14 },

    vignette: {
        ...StyleSheet.absoluteFillObject,
        borderWidth: 60,
        borderColor: 'rgba(0,0,0,0.35)',
        borderRadius: 32,
    },

    // Header
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 20,
    },
    glassBtn: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: 'rgba(0,0,0,0.4)',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.15)',
    },
    neonBorder: {
        borderColor: '#00F5D4',
        shadowColor: '#00F5D4',
        shadowOpacity: 0.5,
        shadowRadius: 10,
    },
    trendBadge: { alignItems: 'center' },
    trendBadgeTitle: {
        color: '#fff',
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: 2,
        opacity: 0.6,
    },
    trendBadgeSub: {
        color: '#00F5D4',
        fontSize: 16,
        fontWeight: 'bold',
        letterSpacing: 0.5,
    },

    // Status
    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.6)',
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 20,
    },
    liveDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#FF006E',
        marginRight: 8,
    },
    statusText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 1 },

    // AI Lock
    aiLockBadge: {
        position: 'absolute',
        top: '42%',
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.7)',
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: '#00F5D4',
        gap: 6,
    },
    aiLockText: { color: '#00F5D4', fontSize: 11, fontWeight: '900', letterSpacing: 2 },

    // Reticle
    reticleContainer: {
        ...StyleSheet.absoluteFillObject,
        justifyContent: 'center',
        alignItems: 'center',
    },
    reticleMain: {
        position: 'relative',
        justifyContent: 'center',
        alignItems: 'center',
    },
    reticleCorner: {
        position: 'absolute',
        width: 22,
        height: 22,
        borderColor: 'rgba(0,245,212,0.55)',
        borderWidth: 2,
    },
    tl: { top: 0, left: 0,  borderRightWidth: 0, borderBottomWidth: 0 },
    tr: { top: 0, right: 0, borderLeftWidth: 0,  borderBottomWidth: 0 },
    bl: { bottom: 0, left: 0,  borderRightWidth: 0, borderTopWidth: 0 },
    br: { bottom: 0, right: 0, borderLeftWidth: 0,  borderTopWidth: 0 },
    reticleCentreH: { position: 'absolute', width: 16, height: 1,  backgroundColor: 'rgba(0,245,212,0.3)' },
    reticleCentreV: { position: 'absolute', width: 1,  height: 16, backgroundColor: 'rgba(0,245,212,0.3)' },

    // Countdown
    countdownOverlay: {
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        justifyContent: 'center', alignItems: 'center',
    },
    countdownText: {
        fontSize: 120,
        fontWeight: '900',
        color: 'rgba(255,255,255,0.85)',
        textShadowColor: '#00F5D4',
        textShadowRadius: 30,
    },

    // Zoom
    zoomPill: {
        alignSelf: 'center',
        backgroundColor: 'rgba(0,0,0,0.55)',
        paddingHorizontal: 12,
        paddingVertical: 5,
        borderRadius: 14,
        marginTop: 8,
    },
    zoomText: { color: '#fff', fontSize: 12, fontWeight: '900', letterSpacing: 1 },

    // Bottom HUD
    bottomHUD: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingBottom: 30 },
    filterBar: { marginBottom: 22 },
    filterPill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        borderColor: 'transparent',
        gap: 7,
    },
    activeFilterPill: {
        backgroundColor: 'rgba(0,245,212,0.1)',
        borderColor: '#00F5D4',
    },
    filterSwatch: {
        width: 10, height: 10, borderRadius: 5,
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
    },
    filterName: { color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 1 },

    filterBadgeCenter: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        backgroundColor: 'rgba(0,0,0,0.55)',
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 14,
        gap: 6,
    },
    filterDot: { width: 8, height: 8, borderRadius: 4 },
    filterBadgeText: { color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 1 },

    shutterRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        paddingHorizontal: 30,
    },
    shutterOuter: {
        width: 84, height: 84, borderRadius: 42,
        borderWidth: 4, borderColor: '#fff',
        justifyContent: 'center', alignItems: 'center',
        shadowColor: '#fff', shadowOpacity: 0.3, shadowRadius: 15,
    },
    shutterInner: {
        width: 66, height: 66, borderRadius: 33,
        backgroundColor: '#fff',
        justifyContent: 'center', alignItems: 'center',
    },
    sideBtn: {
        width: 50, height: 50,
        justifyContent: 'center', alignItems: 'center',
        borderRadius: 25,
    },
    sideBtnActive: {
        backgroundColor: 'rgba(255,190,11,0.15)',
        borderWidth: 1,
        borderColor: 'rgba(255,190,11,0.4)',
    },

    // Preview
    previewBottomArea: {
        paddingBottom: 20,
    },

    // Destination picker
    destinationSection: {
        paddingHorizontal: 20,
        paddingBottom: 16,
    },
    destinationLabel: {
        color: '#555',
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: 2.5,
        marginBottom: 10,
    },
    destinationRow: {
        flexDirection: 'row',
        gap: 12,
    },
    destCard: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: 14,
        paddingHorizontal: 12,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.1)',
        gap: 5,
    },
    destLabel: {
        color: '#666',
        fontSize: 11,
        fontWeight: '900',
        letterSpacing: 1.5,
        marginTop: 2,
    },
    destSub: {
        color: '#3A3A3A',
        fontSize: 9,
        fontWeight: '700',
        letterSpacing: 0.3,
    },

    // Preview footer
    previewFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        gap: 12,
    },
    retakeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 14,
        borderRadius: 25,
        backgroundColor: 'rgba(255,255,255,0.12)',
        gap: 8,
    },
    postBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 20,
        paddingVertical: 14,
        borderRadius: 25,
        backgroundColor: '#3A86FF',
        gap: 8,
        shadowColor: '#3A86FF',
        shadowOpacity: 0.55,
        shadowRadius: 18,
        elevation: 8,
    },
    btnText:     { color: '#fff', fontWeight: '900', fontSize: 13 },
    postBtnText: { color: '#fff', fontWeight: '900', fontSize: 13, letterSpacing: 0.5 },
});