/**
 * VideoLab.js — KLIQ 2026 Edition  ·  v2.0 (V55 Upgraded)
 *
 * NEW in v2.0:
 * ─────────────────────────────────────────────────────────────────────────
 * [FEATURE] Duration picker — before recording starts the user selects:
 *   15s (quick clip) | 30s (short form) | 60s (standard — default) | 3m (long form)
 *   Standard is 60s which matches TikTok/Instagram Reels/YouTube Shorts.
 *   The picker is locked while recording; auto-stop triggers at the selected limit.
 *   Progress ring animation duration syncs with the selection.
 *
 * [FEATURE] Full publish pipeline:
 *   • Destination picker in preview screen: FEED (permanent) or PULSE (24h story).
 *   • handlePublish() uploads via uploadFile() then calls createPost() or
 *     createPulse() from useAppStore based on user selection.
 *   • Post button text and colour change with the chosen destination.
 *   • Post button disabled until a destination is selected.
 *
 * [FEATURE] Save to Device:
 *   • Download icon in preview header saves the video to the device gallery
 *     via expo-media-library. Requests permission on first use.
 *
 * [NOTE] createPost / createPulse are expected in useAppStore. Adjust names
 *   and payload shape to match your store:
 *     createPost({ content, mediaUrls, mediaType, trend })
 *     createPulse({ media, mediaType, trend })
 * ─────────────────────────────────────────────────────────────────────────
 *
 * Retained from v1.1:
 * ─────────────────────────────────────────────────────────────────────────
 * [BUG]   isLiveRef now properly gates rapid double-tap starts (sync lock).
 * [BUG]   pulseAnim loop stopped via loopRef before reset — no lingering loops.
 * [BUG]   trendViewers stable via useMemo — no re-randomise each render.
 * [PERF]  scoreInterval uses ref accumulator for batched state updates.
 * [BUG]   scanlineOverlay scoped to web-only (CSS backgroundImage unsupported on native).
 * [BUG]   useWindowDimensions() replaces static Dimensions.get() — rotation-safe.
 * [BUG]   POST alert() crash on native fixed; now uses Toast + uploadFile().
 * [UX]    Hype button, flip camera, speed modes, gamification HUD.
 * [DESIGN] Progress ring, neon corners, viewers badge, score tracker.
 * ─────────────────────────────────────────────────────────────────────────
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, SafeAreaView,
    ActivityIndicator, Animated, Easing, ScrollView, Platform,
    useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, Camera } from 'expo-camera';
import { VideoView, useVideoPlayer } from 'expo-video'; // 👈 עודכן ל-expo-video
import * as MediaLibrary from 'expo-media-library';
import Toast from 'react-native-toast-message';
import { useAppStore } from '../../store/useAppStore';

if (typeof __DEV__ === 'undefined') {
    Object.defineProperty(
        typeof globalThis !== 'undefined' ? globalThis : global,
        '__DEV__',
        { value: process.env.NODE_ENV !== 'production', configurable: true }
    );
}

// ── Duration options (world standards for short-form video) ───────────────
const DURATIONS = [
    { id: 15,  label: '15s', sub: 'Quick' },
    { id: 30,  label: '30s', sub: 'Short' },
    { id: 60,  label: '60s', sub: 'Standard' },
    { id: 180, label: '3m',  sub: 'Long' },
];

// ── Speed modes ───────────────────────────────────────────────────────────
const SPEED_MODES = [
    { id: '0.3x', label: '0.3×' },
    { id: '0.5x', label: '0.5×' },
    { id: '1x',   label: '1×'   },
    { id: '2x',   label: '2×'   },
    { id: '3x',   label: '3×'   },
];

// ── Destination options ───────────────────────────────────────────────────
const DESTINATIONS = [
    {
        id: 'feed',
        label: 'FEED',
        sub: 'Permanent post',
        icon: 'grid-outline',
        color: '#3A86FF',
        btnLabel: 'POST TO FEED',
        btnTextColor: '#fff',
    },
    {
        id: 'pulse',
        label: 'PULSE',
        sub: '24h · disappears',
        icon: 'flash-outline',
        color: '#FF006E',
        btnLabel: 'DROP PULSE',
        btnTextColor: '#fff',
    },
];

// ── Stable viewers count ──────────────────────────────────────────────────
function useStableViewers(sheet) {
    return useMemo(
        () => sheet?.viewers ?? Math.floor(Math.random() * 49000 + 1000),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [],
    );
}

// ── 🆕 PreviewVideo Component (expo-video integration) ─────────────────────
const PreviewVideo = ({ uri, style }) => {
    const player = useVideoPlayer(uri, (p) => {
        p.loop = true;
        p.play();
    });

    return (
        <VideoView
            style={style}
            player={player}
            allowsFullscreen={false}
            allowsPictureInPicture={false}
            contentFit="cover"
        />
    );
};

// ─────────────────────────────────────────────────────────────────────────
export const VideoLab = ({ sheet, onClose, isDark }) => {
    // ── Store ──────────────────────────────────────────────────────────────
    const uploadFile  = useAppStore(s => s.uploadFile);
    const createPost  = useAppStore(s => s.createPost  ?? null);
    const createPulse = useAppStore(s => s.createPulse ?? null);

    // ── State ──────────────────────────────────────────────────────────────
    const [hasPermission,      setHasPermission]      = useState(null);
    const [hasAudioPermission, setHasAudioPermission] = useState(null);
    const [isRecording,        setIsRecording]        = useState(false);
    const [recordedVideo,      setRecordedVideo]      = useState(null);
    const [recordingTime,      setRecordingTime]      = useState(0);
    const [kliqScore,          setKliqScore]          = useState(0);
    const [hypeCount,          setHypeCount]          = useState(0);
    const [selectedSpeed,      setSelectedSpeed]      = useState('1x');
    const [selectedDuration,   setSelectedDuration]   = useState(60); // default 60s
    const [cameraFacing,       setCameraFacing]       = useState('front');
    const [isPosting,          setIsPosting]          = useState(false);
    const [publishTarget,      setPublishTarget]      = useState('feed');

    // ── Refs ───────────────────────────────────────────────────────────────
    const cameraRef          = useRef(null);
    const timerRef           = useRef(null);
    const scoreRef           = useRef(0);
    const isLiveRef          = useRef(false);
    const loopRef            = useRef(null);
    const isMounted          = useRef(true);
    const selectedDurationRef = useRef(60); // avoids stale closure in setInterval

    const pulseAnim = useRef(new Animated.Value(1)).current;
    const scoreAnim = useRef(new Animated.Value(1)).current;
    const ringAnim  = useRef(new Animated.Value(0)).current;

    const trend        = sheet?.trend || '#VideoChallenge';
    const trendViewers = useStableViewers(sheet);
    const destInfo     = DESTINATIONS.find(d => d.id === publishTarget);

    const { height: SCREEN_HEIGHT } = useWindowDimensions();
    const dynamicScreenStyle = { height: SCREEN_HEIGHT * 0.85 };

    // Sync duration ref whenever state changes
    useEffect(() => { selectedDurationRef.current = selectedDuration; }, [selectedDuration]);

    // Cleanup on unmount
    useEffect(() => () => { isMounted.current = false; }, []);

    // ── Permissions ────────────────────────────────────────────────────────
    useEffect(() => {
        (async () => {
            const cam   = await Camera.requestCameraPermissionsAsync();
            const audio = await Camera.requestMicrophonePermissionsAsync();
            setHasPermission(cam.status === 'granted');
            setHasAudioPermission(audio.status === 'granted');
        })();
    }, []);

    // ── Recording engine ───────────────────────────────────────────────────
    useEffect(() => {
        if (!isRecording) {
            if (loopRef.current) { loopRef.current.stop(); loopRef.current = null; }
            pulseAnim.setValue(1);
            ringAnim.setValue(0);
            clearInterval(timerRef.current);
            isLiveRef.current = false;
            return;
        }

        isLiveRef.current = true;

        // Pulse loop
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 1.25, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
                Animated.timing(pulseAnim, { toValue: 1,    duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            ]),
        );
        loop.start();
        loopRef.current = loop;

        // Progress ring — uses the ref so it always gets the latest selected duration
        Animated.timing(ringAnim, {
            toValue: 1,
            duration: selectedDurationRef.current * 1000,
            easing: Easing.linear,
            useNativeDriver: false,
        }).start();

        // Timer + auto-stop
        timerRef.current = setInterval(() => {
            setRecordingTime(prev => {
                const next = prev + 1;
                if (next >= selectedDurationRef.current) {
                    clearInterval(timerRef.current);
                    cameraRef.current?.stopRecording();
                }
                return next;
            });
        }, 1000);

        // Score accumulator
        const scoreInterval = setInterval(() => {
            scoreRef.current += Math.floor(Math.random() * 8) + 1;
            setKliqScore(scoreRef.current);
            Animated.sequence([
                Animated.timing(scoreAnim, { toValue: 1.4, duration: 80, useNativeDriver: true }),
                Animated.timing(scoreAnim, { toValue: 1,   duration: 80, useNativeDriver: true }),
            ]).start();
        }, 500);

        return () => {
            clearInterval(timerRef.current);
            clearInterval(scoreInterval);
        };
    }, [isRecording]);

    // ── Camera actions ─────────────────────────────────────────────────────
    const startRecording = async () => {
        if (!cameraRef.current || isLiveRef.current) return;
        isLiveRef.current = true;

        setRecordingTime(0);
        setKliqScore(0);
        setHypeCount(0);
        scoreRef.current = 0;
        setIsRecording(true);
        try {
            const data = await cameraRef.current.recordAsync({ maxDuration: selectedDuration });
            if (isMounted.current) setRecordedVideo(data.uri);
        } catch (error) {
            if (__DEV__) console.error('[VideoLab] Record error:', error);
        }
        if (isMounted.current) setIsRecording(false);
    };

    const stopRecording = () => {
        if (cameraRef.current && isRecording) cameraRef.current.stopRecording();
    };

    const handleRetake = () => {
        setRecordedVideo(null);
        setRecordingTime(0);
        setKliqScore(0);
        setHypeCount(0);
        scoreRef.current = 0;
    };

    // ── Publish (Feed or Pulse) ────────────────────────────────────────────
    const handlePublish = useCallback(async () => {
        if (!recordedVideo || !publishTarget || isPosting) return;
        setIsPosting(true);
        try {
            const videoUrl = await uploadFile(recordedVideo, 'trend_video');
            if (!videoUrl) throw new Error('Upload returned no URL');

            if (publishTarget === 'feed') {
                if (!createPost) throw new Error('createPost action not found in store');
                await createPost({
                    content: trend,
                    mediaUrls: [videoUrl],
                    mediaType: 'video',
                    trend,
                });
            } else {
                if (!createPulse) throw new Error('createPulse action not found in store');
                await createPulse({
                    media: videoUrl,
                    mediaType: 'video',
                    trend,
                });
            }

            Toast.show({
                type: 'success',
                text1: publishTarget === 'feed' ? `Dropping to ${trend}! 🚀` : 'Video Pulse is live! ⚡',
                text2: 'Processing your clip…',
            });
            onClose();
        } catch (error) {
            if (__DEV__) console.error('[VideoLab] Publish failed:', error);
            Toast.show({
                type: 'error',
                text1: 'Could not publish',
                text2: error?.message ?? 'Please try again.',
            });
        } finally {
            if (isMounted.current) setIsPosting(false);
        }
    }, [recordedVideo, publishTarget, isPosting, uploadFile, createPost, createPulse, trend, onClose]);

    // ── Save to Device ─────────────────────────────────────────────────────
    const handleSaveToDevice = useCallback(async () => {
        if (!recordedVideo) return;
        try {
            const { status } = await MediaLibrary.requestPermissionsAsync();
            if (status !== 'granted') {
                Toast.show({ type: 'error', text1: 'Gallery permission denied', text2: 'Enable in device Settings.' });
                return;
            }
            await MediaLibrary.saveToLibraryAsync(recordedVideo);
            Toast.show({ type: 'success', text1: '💾 Video saved to Gallery!' });
        } catch (error) {
            if (__DEV__) console.error('[VideoLab] Save failed:', error);
            Toast.show({ type: 'error', text1: 'Save failed', text2: 'Please try again.' });
        }
    }, [recordedVideo]);

    // ── Helpers ────────────────────────────────────────────────────────────
    const triggerHype = useCallback(() => {
        setHypeCount(prev => prev + 1);
        Animated.sequence([
            Animated.timing(scoreAnim, { toValue: 1.5, duration: 80, useNativeDriver: true }),
            Animated.timing(scoreAnim, { toValue: 1,   duration: 80, useNativeDriver: true }),
        ]).start();
    }, []);

    const flipCamera = useCallback(() =>
        setCameraFacing(prev => prev === 'front' ? 'back' : 'front'), []);

    const formatTime = (secs) => {
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return `${m}:${s < 10 ? '0' : ''}${s}`;
    };

    // ── Guards ─────────────────────────────────────────────────────────────
    if (hasPermission === null || hasAudioPermission === null) {
        return (
            <View style={[styles.loadingScreen, dynamicScreenStyle]}>
                <ActivityIndicator size="large" color="#00F5D4" />
            </View>
        );
    }
    if (!hasPermission || !hasAudioPermission) {
        return (
            <View style={[styles.loadingScreen, dynamicScreenStyle]}>
                <Ionicons name="videocam-off-outline" size={48} color="#444" />
                <Text style={styles.permissionText}>
                    Camera & Microphone access required.{'\n'}Please enable in Settings.
                </Text>
            </View>
        );
    }

    // ── Preview Screen ────────────────────────────────────────────────     if (recordedVideo) {
    if (recordedVideo) {
        return (
            <View style={[styles.container, dynamicScreenStyle]}>
                <SafeAreaView style={{ flex: 1 }}>

                    {/* Header */}
                    <View style={styles.previewHeader}>
                        <TouchableOpacity
                            onPress={handleRetake}
                            style={styles.iconBtn}
                            disabled={isPosting}
                            accessibilityLabel="Discard and retake"
                        >
                            <Ionicons name="close" size={28} color="#fff" />
                        </TouchableOpacity>

                        <View style={styles.trendPill}>
                            <Ionicons name="sparkles" size={16} color="#00F5D4" style={{ marginRight: 6 }} />
                            <Text style={styles.trendTitle}>{trend}</Text>
                        </View>

                        {/* Save to device */}
                        <TouchableOpacity
                            style={styles.iconBtn}
                            onPress={handleSaveToDevice}
                            accessibilityLabel="Save video to device"
                        >
                            <Ionicons name="download-outline" size={22} color="#fff" />
                        </TouchableOpacity>
                    </View>

                    {/* Video preview using expo-video */}
                    <View style={styles.videoPreviewWrap}>
                        {Platform.OS === 'web' ? (
                            <video src={recordedVideo} style={{ width: '100%', height: '100%', objectFit: 'cover' }} controls autoPlay playsInline />
                        ) : (
                            <PreviewVideo uri={recordedVideo} style={StyleSheet.absoluteFill} />
                        )}
                        <View style={styles.scanlineOverlay} pointerEvents="none" />

                        {/* KLIQ score badge */}
                        <View style={styles.scoreChipOverlay}>
                            <Text style={styles.scoreChipLabel}>KLIQ SCORE</Text>
                            <Text style={styles.scoreChipValue}>{kliqScore.toLocaleString()}</Text>
                        </View>
                    </View>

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

                    {/* Action footer */}
                    <View style={styles.previewFooter}>
                        <TouchableOpacity
                            style={styles.retakeBtn}
                            onPress={handleRetake}
                            disabled={isPosting}
                            accessibilityLabel="Retake video"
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
                            accessibilityLabel="Publish video"
                        >
                            {isPosting ? (
                                <ActivityIndicator size="small" color="#fff" />
                            ) : (
                                <>
                                    <Ionicons name="rocket" size={18} color="#fff" />
                                    <Text style={styles.postBtnText}>{destInfo?.btnLabel ?? 'PUBLISH'}</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>

                </SafeAreaView>
            </View>
        );
    }

    // ── Recording Screen ───────────────────────────────────────────────────
    return (
        <View style={[styles.container, dynamicScreenStyle]}>
            <CameraView
                style={StyleSheet.absoluteFill}
                facing={cameraFacing}
                ref={cameraRef}
            >
                <View style={styles.scanlineOverlay} pointerEvents="none" />

                {/* AI corner reticles */}
                <View style={styles.aiOverlay} pointerEvents="none">
                    <View style={styles.cornerTL} />
                    <View style={styles.cornerTR} />
                    <View style={styles.cornerBL} />
                    <View style={styles.cornerBR} />
                </View>

                <SafeAreaView style={{ flex: 1, justifyContent: 'space-between' }}>

                    {/* Header */}
                    <View style={styles.header}>
                        <TouchableOpacity
                            onPress={onClose}
                            style={styles.iconBtn}
                            accessibilityLabel="Close video lab"
                        >
                            <Ionicons name="chevron-down" size={28} color="#fff" />
                        </TouchableOpacity>

                        <View style={styles.headerCenter}>
                            <View style={styles.trendLiveBadge}>
                                <View style={styles.liveDot} />
                                <Text style={styles.liveText}>
                                    {trendViewers.toLocaleString()} IN TREND
                                </Text>
                            </View>
                            <Text style={styles.trendTitleHUD}>{trend}</Text>
                        </View>

                        <TouchableOpacity
                            style={styles.iconBtn}
                            onPress={flipCamera}
                            accessibilityLabel="Flip camera"
                        >
                            <Ionicons name="camera-reverse-outline" size={24} color="#fff" />
                        </TouchableOpacity>
                    </View>

                    {/* Gamification HUD */}
                    <View style={styles.scoreHUDContainer} pointerEvents="none">
                        <Text style={styles.aiText}>VIRAL POTENTIAL TRACKER</Text>
                        <View style={styles.scoreHUDRow}>
                            <View style={styles.scoreStat}>
                                <Animated.Text
                                    style={[styles.scoreStatValue, { transform: [{ scale: scoreAnim }] }]}
                                >
                                    {kliqScore.toLocaleString()}
                                </Animated.Text>
                                <Text style={styles.scoreStatLabel}>KLIQ SCORE</Text>
                            </View>
                            <View style={styles.scoreDivider} />
                            <View style={styles.scoreStat}>
                                <Text style={styles.scoreStatValue}>{hypeCount.toLocaleString()}</Text>
                                <Text style={styles.scoreStatLabel}>HYPE 🔥</Text>
                            </View>
                            {isRecording && (
                                <>
                                    <View style={styles.scoreDivider} />
                                    <View style={styles.scoreStat}>
                                        <Text style={[styles.scoreStatValue, { color: '#FF006E' }]}>
                                            {formatTime(recordingTime)}
                                        </Text>
                                        <Text style={styles.scoreStatLabel}>
                                            / {formatTime(selectedDuration)}
                                        </Text>
                                    </View>
                                </>
                            )}
                        </View>
                    </View>

                    {/* Duration picker (hidden while recording) */}
                    {!isRecording && (
                        <View style={styles.durationBar}>
                            <Text style={styles.durationBarLabel}>MAX DURATION</Text>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
                            >
                                {DURATIONS.map(d => (
                                    <TouchableOpacity
                                        key={d.id}
                                        onPress={() => setSelectedDuration(d.id)}
                                        style={[
                                            styles.durationPill,
                                            selectedDuration === d.id && styles.durationPillActive,
                                        ]}
                                        accessibilityLabel={`Set max duration to ${d.label}`}
                                    >
                                        <Text style={[
                                            styles.durationPillText,
                                            selectedDuration === d.id && { color: '#00F5D4' },
                                        ]}>
                                            {d.label}
                                        </Text>
                                        <Text style={[
                                            styles.durationPillSub,
                                            selectedDuration === d.id && { color: 'rgba(0,245,212,0.6)' },
                                        ]}>
                                            {d.sub}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        </View>
                    )}

                    {/* Speed mode bar */}
                    <View style={styles.speedBar}>
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}
                        >
                            {SPEED_MODES.map(mode => (
                                <TouchableOpacity
                                    key={mode.id}
                                    onPress={() => setSelectedSpeed(mode.id)}
                                    style={[
                                        styles.speedPill,
                                        selectedSpeed === mode.id && styles.speedPillActive,
                                    ]}
                                    accessibilityLabel={`Speed: ${mode.label}`}
                                >
                                    <Text style={[
                                        styles.speedPillText,
                                        selectedSpeed === mode.id && { color: '#00F5D4' },
                                    ]}>
                                        {mode.label}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    </View>

                    {/* Controls */}
                    <View style={styles.footer}>
                        <View style={styles.recordActionRow}>

                            {/* Hype */}
                            <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={triggerHype}
                                style={styles.hypeActionBtn}
                                accessibilityLabel="Add hype"
                            >
                                <Ionicons name="flame" size={24} color="#FF006E" />
                            </TouchableOpacity>

                            {/* Shutter + progress ring */}
                            <View style={styles.shutterStack}>
                                {isRecording && (
                                    <Animated.View
                                        style={[
                                            styles.progressRingTrack,
                                            { transform: [{ scale: pulseAnim }] },
                                        ]}
                                    />
                                )}
                                <Animated.View
                                    style={[
                                        styles.recordOuterRing,
                                        {
                                            transform: [{ scale: isRecording ? pulseAnim : new Animated.Value(1) }],
                                            borderColor: isRecording ? '#FF006E' : '#fff',
                                        },
                                    ]}
                                >
                                    <TouchableOpacity
                                        style={[styles.recordBtn, isRecording && styles.recordingActive]}
                                        onPress={isRecording ? stopRecording : startRecording}
                                        accessibilityLabel={isRecording ? 'Stop recording' : 'Start recording'}
                                    >
                                        {isRecording && <View style={styles.stopSquare} />}
                                    </TouchableOpacity>
                                </Animated.View>
                            </View>

                            {/* Gallery-style icon placeholder */}
                            <TouchableOpacity
                                style={styles.hypeActionBtn}
                                onPress={flipCamera}
                                accessibilityLabel="Flip camera"
                            >
                                <Ionicons name="albums-outline" size={22} color="#fff" />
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
        backgroundColor: '#050505',
        overflow: 'hidden',
        borderRadius: 32,
        borderWidth: 1,
        borderColor: '#1F1F22',
    },
    loadingScreen: {
        width: '100%',
        backgroundColor: '#000',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 16,
    },
    permissionText: {
        color: '#888',
        fontSize: 14,
        textAlign: 'center',
        paddingHorizontal: 40,
        lineHeight: 22,
    },

    scanlineOverlay: Platform.OS === 'web' ? {
        ...StyleSheet.absoluteFillObject,
        backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.06) 2px, rgba(0,0,0,0.06) 4px)',
        pointerEvents: 'none',
    } : {
        ...StyleSheet.absoluteFillObject,
        pointerEvents: 'none',
    },

    // AI corners
    aiOverlay: {
        ...StyleSheet.absoluteFillObject,
        margin: 20,
        borderWidth: 1,
        borderColor: 'rgba(0,245,212,0.08)',
    },
    cornerTL: { position: 'absolute', top: -1,    left: -1,  width: 28, height: 28, borderTopWidth: 2,    borderLeftWidth: 2,    borderColor: '#00F5D4' },
    cornerTR: { position: 'absolute', top: -1,    right: -1, width: 28, height: 28, borderTopWidth: 2,    borderRightWidth: 2,   borderColor: '#00F5D4' },
    cornerBL: { position: 'absolute', bottom: -1, left: -1,  width: 28, height: 28, borderBottomWidth: 2, borderLeftWidth: 2,    borderColor: '#00F5D4' },
    cornerBR: { position: 'absolute', bottom: -1, right: -1, width: 28, height: 28, borderBottomWidth: 2, borderRightWidth: 2,   borderColor: '#00F5D4' },

    // Header
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 15,
    },
    headerCenter: { alignItems: 'center' },
    iconBtn: {
        width: 44, height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#333',
    },
    trendLiveBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(0,245,212,0.15)',
        paddingHorizontal: 10, paddingVertical: 4,
        borderRadius: 12, marginBottom: 4,
    },
    liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#00F5D4', marginRight: 6 },
    liveText: { fontSize: 10, color: '#00F5D4', fontWeight: '900', letterSpacing: 1 },
    trendTitleHUD: { color: '#fff', fontWeight: 'bold', fontSize: 16 },

    // Gamification HUD
    scoreHUDContainer: { alignItems: 'center', paddingVertical: 12 },
    aiText: {
        color: '#00F5D4',
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: 3,
        marginBottom: 8,
        textShadowColor: '#00F5D4',
        textShadowRadius: 8,
    },
    scoreHUDRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.5)',
        paddingHorizontal: 20, paddingVertical: 10,
        borderRadius: 20,
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
        gap: 20,
    },
    scoreStat: { alignItems: 'center' },
    scoreDivider: { width: 1, height: 30, backgroundColor: 'rgba(255,255,255,0.1)' },
    scoreStatValue: {
        color: '#fff',
        fontSize: 28,
        fontWeight: '900',
        fontVariant: ['tabular-nums'],
        textShadowColor: '#00F5D4',
        textShadowRadius: 10,
    },
    scoreStatLabel: { color: '#666', fontSize: 9, fontWeight: '900', letterSpacing: 1, marginTop: 2 },

    // Duration picker
    durationBar: { marginBottom: 6 },
    durationBarLabel: {
        color: '#444',
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: 2,
        marginLeft: 20,
        marginBottom: 8,
    },
    durationPill: {
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 18,
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderWidth: 1,
        borderColor: 'transparent',
        gap: 2,
    },
    durationPillActive: {
        backgroundColor: 'rgba(0,245,212,0.1)',
        borderColor: '#00F5D4',
    },
    durationPillText: {
        color: '#777',
        fontSize: 13,
        fontWeight: '900',
        letterSpacing: 0.5,
    },
    durationPillSub: {
        color: '#444',
        fontSize: 9,
        fontWeight: '700',
    },

    // Speed bar
    speedBar: { marginBottom: 12 },
    speedPill: {
        paddingHorizontal: 14, paddingVertical: 7,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1, borderColor: 'transparent',
    },
    speedPillActive: {
        backgroundColor: 'rgba(0,245,212,0.12)',
        borderColor: '#00F5D4',
    },
    speedPillText: { color: '#888', fontSize: 12, fontWeight: '900', letterSpacing: 1 },

    // Controls
    footer: { paddingBottom: 40, alignItems: 'center' },
    recordActionRow: { flexDirection: 'row', alignItems: 'center', gap: 24 },
    shutterStack: { position: 'relative', width: 90, height: 90, justifyContent: 'center', alignItems: 'center' },
    progressRingTrack: {
        position: 'absolute',
        width: 90, height: 90, borderRadius: 45,
        borderWidth: 3, borderColor: '#FF006E',
        opacity: 0.6,
    },
    recordOuterRing: {
        width: 84, height: 84, borderRadius: 42,
        borderWidth: 4,
        justifyContent: 'center', alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.3)',
    },
    recordBtn: {
        width: 66, height: 66, borderRadius: 33,
        backgroundColor: '#00F5D4',
        justifyContent: 'center', alignItems: 'center',
        shadowColor: '#00F5D4', shadowOpacity: 0.8, shadowRadius: 15,
    },
    recordingActive: { borderRadius: 14, backgroundColor: '#FF006E', shadowColor: '#FF006E' },
    stopSquare: { width: 24, height: 24, backgroundColor: '#fff', borderRadius: 4 },
    hypeActionBtn: {
        width: 50, height: 50, borderRadius: 25,
        backgroundColor: 'rgba(255,0,110,0.12)',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: 'rgba(255,0,110,0.25)',
    },

    // Preview
    trendPill: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: 'rgba(0,245,212,0.15)',
        paddingHorizontal: 16, paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1, borderColor: '#00F5D4',
    },
    trendTitle: { color: '#00F5D4', fontWeight: '900', fontSize: 14, letterSpacing: 0.5 },

    previewHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingTop: 15,
        paddingBottom: 10,
    },
    videoPreviewWrap: {
        flex: 1,
        backgroundColor: '#111',
        borderRadius: 24,
        marginHorizontal: 15,
        overflow: 'hidden',
    },
    scoreChipOverlay: {
        position: 'absolute',
        top: 12,
        right: 12,
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.65)',
        paddingHorizontal: 12, paddingVertical: 6,
        borderRadius: 14,
        borderWidth: 1, borderColor: '#333',
    },
    scoreChipLabel: { color: '#666', fontSize: 8, fontWeight: '900', letterSpacing: 1 },
    scoreChipValue: { color: '#00F5D4', fontSize: 14, fontWeight: '900' },

    // Destination picker
    destinationSection: {
        paddingHorizontal: 20,
        paddingTop: 14,
        paddingBottom: 10,
    },
    destinationLabel: {
        color: '#444',
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: 2.5,
        marginBottom: 10,
    },
    destinationRow: { flexDirection: 'row', gap: 12 },
    destCard: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: 13,
        paddingHorizontal: 12,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.05)',
        borderWidth: 1,
        borderColor: '#222',
        gap: 5,
    },
    destLabel: { color: '#555', fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginTop: 2 },
    destSub: { color: '#333', fontSize: 9, fontWeight: '700' },

    previewFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 14,
        gap: 12,
    },
    retakeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.12)',
        paddingHorizontal: 22, paddingVertical: 14,
        borderRadius: 24,
        gap: 8,
        borderWidth: 1, borderColor: '#333',
    },
    btnText: { color: '#fff', fontSize: 14, fontWeight: '900', letterSpacing: 1 },
    postBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#00F5D4',
        paddingHorizontal: 22, paddingVertical: 14,
        borderRadius: 24,
        gap: 8,
        shadowColor: '#00F5D4',
        shadowOpacity: 0.55,
        shadowRadius: 18,
        elevation: 8,
    },
    postBtnText: { color: '#fff', fontSize: 14, fontWeight: '900', letterSpacing: 1 },
});