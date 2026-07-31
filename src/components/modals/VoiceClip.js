/**
 * VoiceClip.js — KLIQ 2026 Edition  ·  v2.0
 *
 * NEW in v2.0:
 * ─────────────────────────────────────────────────────────────────────────
 * [FEATURE] Full publish pipeline:
 *   • Destination picker: FEED (permanent) or PULSE (24h story).
 *   • handlePublish() uploads via uploadFile() then calls createPost() or
 *     createPulse() from useAppStore based on user selection.
 *   • Button label and colour adapt to chosen destination.
 *
 * [FEATURE] Save / Share to Device:
 *   • Share icon button opens native share sheet via expo-sharing.
 *   • Works across iOS/Android — user can save to Files, AirDrop, WhatsApp, etc.
 *   • MediaLibrary is not used for audio since gallery support is unreliable
 *     across platforms; expo-sharing is the correct cross-platform approach.
 *
 * [NOTE] createPost / createPulse expected in useAppStore:
 *     createPost({ content, mediaUrls, mediaType, trend, voiceMod })
 *     createPulse({ media, mediaType, trend })
 * ─────────────────────────────────────────────────────────────────────────
 *
 * Max recording duration: 3 minutes (180s) — appropriate for voice/audio clips.
 * Video uses the separate duration picker in VideoLab.js.
 *
 * Retained from v1.1:
 * ─────────────────────────────────────────────────────────────────────────
 * [BUG]   Waveform bars use stable per-bar target captured once per cycle.
 * [BUG]   stopPlay unloads audio session properly (no battery leak).
 * [BUG]   Separate recordTimerRef / playTimerRef (no timer collision).
 * [BUG]   Timer starts only after playAsync resolves (no 0:00 flash).
 * [BUG]   isStartingRef synchronous lock prevents double-tap race.
 * [BUG]   useWindowDimensions() replaces static Dimensions.get().
 * [BUG]   POST alert() crash on native fixed; now Toast + uploadFile().
 * [UX]    9-bar waveform, 3-min cap, countdown warning, auto-stop.
 * [DESIGN] Voice mods with neon glow, max-duration track, pulse ring.
 * ─────────────────────────────────────────────────────────────────────────
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity,
    Animated, Easing, SafeAreaView, Platform,
    ScrollView, useWindowDimensions, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createAudioPlayer, setAudioModeAsync, requestRecordingPermissionsAsync, AudioRecorder } from 'expo-audio';
import * as Sharing from 'expo-sharing';
import Toast from 'react-native-toast-message';
import { useAppStore } from '../../store/useAppStore';

if (typeof __DEV__ === 'undefined') {
    Object.defineProperty(
        typeof globalThis !== 'undefined' ? globalThis : global,
        '__DEV__',
        { value: process.env.NODE_ENV !== 'production', configurable: true }
    );
}

const MAX_RECORD_SECONDS = 180; // 3 minutes — appropriate for voice/audio
const BAR_COUNT = 9;

const VOICE_MODS = [
    { id: 'raw',    name: 'RAW',         icon: 'mic',           color: '#ffffff' },
    { id: 'studio', name: 'STUDIO PRO',  icon: 'headset',       color: '#00F5D4' },
    { id: 'cyber',  name: 'CYBER AI',    icon: 'hardware-chip', color: '#8338EC' },
    { id: 'echo',   name: 'CANYON ECHO', icon: 'radio',         color: '#3A86FF' },
    { id: 'anon',   name: 'INCOGNITO',   icon: 'person-circle', color: '#FF5E00' },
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
export const VoiceClip = ({ sheet, onClose, isDark }) => {
    // ── Store ──────────────────────────────────────────────────────────────
    const uploadFile  = useAppStore(s => s.uploadFile);
    const createPost  = useAppStore(s => s.createPost  ?? null);
    const createPulse = useAppStore(s => s.createPulse ?? null);

    // ── State ──────────────────────────────────────────────────────────────
    const [isRecording,    setIsRecording]    = useState(false);
    const [recording,      setRecording]      = useState(null);
    const [recordedUri,    setRecordedUri]    = useState(null);
    const [recordedDuration, setRecordedDuration] = useState(0); // 👈 שומרים את האורך המדויק
    const [isPlaying,      setIsPlaying]      = useState(false);
    const [sound,          setSound]          = useState(null);
    const [timer,          setTimer]          = useState(0);
    const [selectedMod,    setSelectedMod]    = useState(VOICE_MODS[0]);
    const [timeRemaining,  setTimeRemaining]  = useState(MAX_RECORD_SECONDS);
    const [isPosting,      setIsPosting]      = useState(false);
    const [publishTarget,  setPublishTarget]  = useState('feed');

    const trend    = sheet?.trend || '#VoiceThoughts';
    const destInfo = DESTINATIONS.find(d => d.id === publishTarget);

    const { height: SCREEN_HEIGHT } = useWindowDimensions();
    const dynamicScreenStyle = { height: SCREEN_HEIGHT * 0.85 };

    // ── Refs ───────────────────────────────────────────────────────────────
    const recordTimerRef  = useRef(null);
    const playTimerRef    = useRef(null);
    const isMounted       = useRef(true);
    const soundRef        = useRef(null);
    const isStartingRef   = useRef(false);

    const pulseAnim = useRef(new Animated.Value(1)).current;
    const barAnims  = useRef(Array.from({ length: BAR_COUNT }, () => new Animated.Value(8))).current;
    const pulseLoop = useRef(null);

    useEffect(() => {
        return () => {
            isMounted.current = false;
            clearInterval(recordTimerRef.current);
            clearInterval(playTimerRef.current);
            if (soundRef.current) {
                try { soundRef.current.pause(); soundRef.current.release(); } catch (_) {}
            }
        };
    }, []);

    // ── Waveform ───────────────────────────────────────────────────────────
    const startWaveform = useCallback(() => {
        const periods = [380, 290, 470, 330, 410, 260, 360, 440, 310];
        barAnims.forEach((anim, i) => {
            const animate = () => {
                if (!isMounted.current) return;
                const target = Math.random() * 44 + 12;
                Animated.sequence([
                    Animated.timing(anim, { toValue: target, duration: periods[i], useNativeDriver: false }),
                    Animated.timing(anim, { toValue: 8,      duration: periods[i], useNativeDriver: false }),
                ]).start(({ finished }) => { if (finished) animate(); });
            };
            animate();
        });
    }, [barAnims]);

    const stopWaveform = useCallback(() => {
        barAnims.forEach(anim => anim.stopAnimation(() => anim.setValue(8)));
    }, [barAnims]);

    // ── Pulse ──────────────────────────────────────────────────────────────
    const startPulse = useCallback(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(pulseAnim, { toValue: 1.28, duration: 580, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
                Animated.timing(pulseAnim, { toValue: 1,    duration: 580, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
            ]),
        );
        loop.start();
        pulseLoop.current = loop;
    }, [pulseAnim]);

    const stopPulse = useCallback(() => {
        pulseLoop.current?.stop();
        pulseAnim.setValue(1);
    }, [pulseAnim]);

    // ── Recording (Updated to expo-audio) ──────────────────────────────────
    const startRecording = async () => {
        if (isRecording || isStartingRef.current) return;
        isStartingRef.current = true;
        try {
            if (Platform.OS !== 'web') {
                await requestRecordingPermissionsAsync();
                await setAudioModeAsync({
                    allowsRecordingIOS: true,
                    playsInSilentMode: true,
                });
            }
            
            const newRec = new AudioRecorder();
            await newRec.recordAsync();
            
            setRecording(newRec);
            setIsRecording(true);
            setTimer(0);
            setTimeRemaining(MAX_RECORD_SECONDS);
            startPulse();
            startWaveform();

            recordTimerRef.current = setInterval(() => {
                setTimer(prev => {
                    const next = prev + 1;
                    setTimeRemaining(MAX_RECORD_SECONDS - next);
                    if (next >= MAX_RECORD_SECONDS) {
                        clearInterval(recordTimerRef.current);
                        stopRecordingInternal(newRec);
                    }
                    return next;
                });
            }, 1000);
        } catch (err) {
            if (__DEV__) console.error('[VoiceClip] Recording failed:', err);
        } finally {
            isStartingRef.current = false;
        }
    };

    const stopRecordingInternal = async (rec) => {
        if (!rec) return;
        clearInterval(recordTimerRef.current);
        if (isMounted.current) {
            setIsRecording(false);
            setRecordedDuration(timer);
            stopPulse();
            stopWaveform();
        }
        try {
            await rec.stopAndUnloadAsync();
            const uri = rec.uri; 
            if (isMounted.current) setRecordedUri(uri);
        } catch (err) {
            if (__DEV__) console.error('[VoiceClip] Stop recording failed:', err);
        }
    };

    const stopRecording = useCallback(() => {
        stopRecordingInternal(recording);
    }, [recording]);

    // ── Playback (Updated to expo-audio) ───────────────────────────────────
    const playRecord = async () => {
        if (!recordedUri) return;
        try {
            if (soundRef.current) {
                try { soundRef.current.pause(); soundRef.current.release(); } catch (_) {}
                soundRef.current = null;
            }
            
            await setAudioModeAsync({ playsInSilentMode: true });
            const newSound = createAudioPlayer({ uri: recordedUri });
            
            soundRef.current = newSound;
            setSound(newSound);
            setTimer(0);
            setIsPlaying(true);
            startPulse();
            startWaveform();

            newSound.play();

            playTimerRef.current = setInterval(() => {
                setTimer(prev => {
                    const next = prev + 1;
                    if (next >= recordedDuration) {
                        clearInterval(playTimerRef.current);
                        if (isMounted.current) {
                            setIsPlaying(false);
                            stopPulse();
                            stopWaveform();
                        }
                    }
                    return next;
                });
            }, 1000);
            
        } catch (err) {
            if (__DEV__) console.error('[VoiceClip] Playback failed:', err);
        }
    };

    const stopPlay = useCallback(async () => {
        clearInterval(playTimerRef.current);
        setIsPlaying(false);
        stopPulse();
        stopWaveform();
        if (soundRef.current) {
            try {
                soundRef.current.pause();
                soundRef.current.release();
                soundRef.current = null;
                setSound(null);
            } catch (_) {}
        }
    }, [stopPulse, stopWaveform]);

    const handleRetake = useCallback(() => {
        stopPlay();
        setRecordedUri(null);
        setRecordedDuration(0);
        setTimer(0);
        setTimeRemaining(MAX_RECORD_SECONDS);
    }, [stopPlay]);

    // ── Publish (Feed or Pulse) ────────────────────────────────────────────
    const handlePublish = useCallback(async () => {
        if (!recordedUri || !publishTarget || isPosting) return;
        setIsPosting(true);
        try {
            const audioUrl = await uploadFile(recordedUri, 'trend_voice');
            if (!audioUrl) throw new Error('Upload returned no URL');

            if (publishTarget === 'feed') {
                if (!createPost) throw new Error('createPost action not found in store');
                await createPost({
                    content: trend,
                    mediaUrls: [audioUrl],
                    mediaType: 'audio',
                    trend,
                    voiceMod: selectedMod.id,
                });
            } else {
                if (!createPulse) throw new Error('createPulse action not found in store');
                await createPulse({
                    media: audioUrl,
                    mediaType: 'audio',
                    trend,
                });
            }

            Toast.show({
                type: 'success',
                text1: publishTarget === 'feed'
                    ? `Voice drop live on Feed! 🚀`
                    : `${selectedMod.name} Pulse is live! ⚡`,
                text2: 'Your clip is processing…',
            });
            onClose();
        } catch (error) {
            if (__DEV__) console.error('[VoiceClip] Publish failed:', error);
            Toast.show({
                type: 'error',
                text1: 'Could not publish',
                text2: error?.message ?? 'Please try again.',
            });
        } finally {
            if (isMounted.current) setIsPosting(false);
        }
    }, [recordedUri, publishTarget, isPosting, uploadFile, createPost, createPulse, trend, selectedMod, onClose]);

    // ── Share / Save to Device ─────────────────────────────────────────────
    const handleShareAudio = useCallback(async () => {
        if (!recordedUri) return;
        try {
            const isAvailable = await Sharing.isAvailableAsync();
            if (!isAvailable) {
                Toast.show({ type: 'info', text1: 'Sharing not available on this device' });
                return;
            }
            await Sharing.shareAsync(recordedUri, {
                mimeType: 'audio/m4a',
                dialogTitle: 'Save or share your voice clip',
            });
        } catch (error) {
            if (__DEV__) console.error('[VoiceClip] Share failed:', error);
            Toast.show({ type: 'error', text1: 'Could not share clip', text2: 'Please try again.' });
        }
    }, [recordedUri]);

    // ── Helpers ────────────────────────────────────────────────────────────
    const formatTime = (secs) => {
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return `${m}:${s < 10 ? '0' : ''}${s}`;
    };

    const isActive = isRecording || isPlaying;
    const maxProgress = isRecording ? (timer / MAX_RECORD_SECONDS) : 0;

    // ── Render ─────────────────────────────────────────────────────────────
    return (
        <View style={[styles.container, dynamicScreenStyle]}>
            <SafeAreaView style={{ flex: 1, justifyContent: 'space-between' }}>

                {/* ── HEADER ── */}
                <View style={styles.header}>
                    <TouchableOpacity
                        onPress={onClose}
                        style={styles.iconBtn}
                        accessibilityLabel="Close voice clip"
                    >
                        <Ionicons name="close" size={26} color="#fff" />
                    </TouchableOpacity>
                    <View style={styles.trendPill}>
                        <Ionicons
                            name="mic-outline"
                            size={15}
                            color={selectedMod.color}
                            style={{ marginRight: 6 }}
                        />
                        <Text style={[styles.trendText, { color: selectedMod.color }]}>{trend}</Text>
                    </View>
                    <View style={{ width: 44 }} />
                </View>

                {/* ── CENTER VISUALIZER ── */}
                <View style={styles.centerArea}>
                    <Text style={[styles.timer, isActive && { color: selectedMod.color }]}>
                        {formatTime(timer)}
                    </Text>

                    {/* Max-duration warning */}
                    {isRecording && timeRemaining <= 30 && (
                        <Text style={styles.warningText}>{timeRemaining}s remaining</Text>
                    )}

                    <Text style={styles.statusText}>
                        {!recordedUri
                            ? (isRecording ? 'RECORDING VIBE...' : 'TAP TO DROP KNOWLEDGE')
                            : (isPlaying   ? 'PLAYING BACK...'   : 'READY TO BROADCAST')}
                    </Text>

                    {/* Waveform + mic button */}
                    <View style={styles.visualizerWrap}>
                        {barAnims.map((anim, i) => (
                            <React.Fragment key={i}>
                                {i === Math.floor(BAR_COUNT / 2) ? (
                                    <View style={styles.micArea}>
                                        <Animated.View
                                            style={[
                                                styles.pulseRing,
                                                {
                                                    transform: [{ scale: pulseAnim }],
                                                    borderColor: selectedMod.color,
                                                },
                                            ]}
                                        />
                                        {!recordedUri ? (
                                            <TouchableOpacity
                                                activeOpacity={0.8}
                                                onPress={isRecording ? stopRecording : startRecording}
                                                style={[
                                                    styles.micBtn,
                                                    isRecording && { backgroundColor: selectedMod.color },
                                                ]}
                                                accessibilityLabel={isRecording ? 'Stop recording' : 'Start recording'}
                                            >
                                                <Ionicons
                                                    name={isRecording ? 'stop' : 'mic'}
                                                    size={38}
                                                    color={isRecording ? '#000' : '#fff'}
                                                />
                                            </TouchableOpacity>
                                        ) : (
                                            <TouchableOpacity
                                                activeOpacity={0.8}
                                                onPress={isPlaying ? stopPlay : playRecord}
                                                style={[styles.micBtn, { backgroundColor: selectedMod.color }]}
                                                accessibilityLabel={isPlaying ? 'Pause playback' : 'Play recording'}
                                            >
                                                <Ionicons
                                                    name={isPlaying ? 'pause' : 'play'}
                                                    size={38}
                                                    color="#000"
                                                />
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                ) : (
                                    <Animated.View
                                        style={[
                                            styles.bar,
                                            { height: anim, backgroundColor: selectedMod.color },
                                        ]}
                                    />
                                )}
                            </React.Fragment>
                        ))}
                    </View>

                    {/* Max-duration progress bar */}
                    {isRecording && (
                        <View style={styles.maxDurationTrack}>
                            <View
                                style={[
                                    styles.maxDurationFill,
                                    {
                                        width: `${maxProgress * 100}%`,
                                        backgroundColor: timeRemaining <= 30 ? '#FF006E' : selectedMod.color,
                                    },
                                ]}
                            />
                        </View>
                    )}
                </View>

                {/* ── FOOTER ── */}
                <View style={styles.footerWrap}>

                    {/* Voice mod scroller */}
                    <View style={styles.modsContainer}>
                        <Text style={styles.modsLabel}>VOICE ENGINE</Text>
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}
                        >
                            {VOICE_MODS.map(mod => (
                                <TouchableOpacity
                                    key={mod.id}
                                    onPress={() => setSelectedMod(mod)}
                                    style={[
                                        styles.modItem,
                                        selectedMod.id === mod.id && {
                                            borderColor: mod.color,
                                            backgroundColor: `${mod.color}18`,
                                            shadowColor: mod.color,
                                            shadowOpacity: 0.4,
                                            shadowRadius: 8,
                                            elevation: 4,
                                        },
                                    ]}
                                    accessibilityLabel={`Select voice mod: ${mod.name}`}
                                >
                                    <Ionicons
                                        name={mod.icon}
                                        size={18}
                                        color={selectedMod.id === mod.id ? mod.color : '#666'}
                                    />
                                    <Text style={[
                                        styles.modText,
                                        selectedMod.id === mod.id && { color: mod.color },
                                    ]}>
                                        {mod.name}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    </View>

                    {/* Post-recording section */}
                    {recordedUri && (
                        <>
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
                                                    shadowOpacity: 0.4,
                                                    shadowRadius: 14,
                                                    elevation: 8,
                                                },
                                            ]}
                                            disabled={isPosting}
                                            accessibilityLabel={`Publish to ${dest.label}`}
                                        >
                                            <Ionicons
                                                name={dest.icon}
                                                size={20}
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
                            <View style={styles.actionRow}>
                                {/* Trash */}
                                <TouchableOpacity
                                    style={styles.retakeBtn}
                                    onPress={handleRetake}
                                    disabled={isPosting}
                                    accessibilityLabel="Delete recording"
                                >
                                    <Ionicons name="trash-outline" size={18} color="#FF2D55" />
                                    <Text style={styles.retakeText}>TRASH</Text>
                                </TouchableOpacity>

                                {/* Share / save to device */}
                                <TouchableOpacity
                                    style={styles.shareBtn}
                                    onPress={handleShareAudio}
                                    accessibilityLabel="Share or save voice clip"
                                >
                                    <Ionicons name="share-outline" size={20} color="#fff" />
                                </TouchableOpacity>

                                {/* Publish */}
                                <TouchableOpacity
                                    style={[
                                        styles.postBtn,
                                        destInfo && { backgroundColor: destInfo.color },
                                        isPosting && { opacity: 0.6 },
                                    ]}
                                    onPress={handlePublish}
                                    disabled={isPosting || !publishTarget}
                                    accessibilityLabel="Publish voice clip"
                                >
                                    {isPosting ? (
                                        <ActivityIndicator size="small" color="#000" />
                                    ) : (
                                        <>
                                            <Text style={styles.postBtnText}>
                                                {destInfo?.btnLabel ?? 'PUBLISH'}
                                            </Text>
                                            <Ionicons name="rocket" size={17} color="#000" />
                                        </>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </>
                    )}
                </View>

            </SafeAreaView>
        </View>
    );
};

// ── Styles ─────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    container: {
        width: '100%',
        backgroundColor: '#0A0A0C',
        overflow: 'hidden',
        borderRadius: 32,
        borderWidth: 1,
        borderColor: '#1F1F22',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingTop: 20,
    },
    iconBtn: {
        width: 44, height: 44, borderRadius: 22,
        backgroundColor: '#1C1C1E',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#2A2A2A',
    },
    trendPill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#1C1C1E',
        paddingHorizontal: 16, paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1, borderColor: '#2A2A2A',
    },
    trendText: { fontWeight: '900', fontSize: 12, letterSpacing: 1 },

    // Center
    centerArea: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 },
    timer: {
        fontSize: 62,
        fontWeight: '900',
        color: '#fff',
        fontVariant: ['tabular-nums'],
        letterSpacing: 2,
    },
    warningText: { color: '#FF006E', fontSize: 12, fontWeight: '900', letterSpacing: 1 },
    statusText: {
        fontSize: 11, fontWeight: '900',
        color: '#666', letterSpacing: 2,
        marginBottom: 8,
    },

    visualizerWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    bar: { width: 5, borderRadius: 3 },

    micArea: {
        position: 'relative',
        width: 130, height: 130,
        justifyContent: 'center', alignItems: 'center',
        marginHorizontal: 6,
    },
    pulseRing: {
        position: 'absolute',
        width: '100%', height: '100%',
        borderRadius: 65,
        borderWidth: 2,
        borderStyle: 'dashed',
    },
    micBtn: {
        width: 86, height: 86, borderRadius: 43,
        backgroundColor: '#1C1C1E',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#2A2A2A',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.5,
        shadowRadius: 18,
    },

    maxDurationTrack: {
        width: 220, height: 3,
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderRadius: 2,
        overflow: 'hidden',
        marginTop: 16,
    },
    maxDurationFill: { height: '100%', borderRadius: 2 },

    // Footer
    footerWrap: { paddingBottom: 28 },
    modsContainer: { marginBottom: 16 },
    modsLabel: {
        color: '#444', fontSize: 9, fontWeight: '900',
        letterSpacing: 2, marginLeft: 20, marginBottom: 10,
    },
    modItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14, paddingVertical: 9,
        borderRadius: 20,
        borderWidth: 1, borderColor: '#2A2A2A',
        backgroundColor: '#111',
        gap: 7,
    },
    modText: { color: '#555', fontSize: 11, fontWeight: '900', letterSpacing: 1 },

    // Destination picker
    destinationSection: {
        paddingHorizontal: 20,
        paddingBottom: 12,
    },
    destinationLabel: {
        color: '#3A3A3A',
        fontSize: 9, fontWeight: '900', letterSpacing: 2.5,
        marginBottom: 10,
    },
    destinationRow: { flexDirection: 'row', gap: 12 },
    destCard: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: 12, paddingHorizontal: 12,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.04)',
        borderWidth: 1, borderColor: '#222',
        gap: 4,
    },
    destLabel: { color: '#444', fontSize: 11, fontWeight: '900', letterSpacing: 1.5, marginTop: 2 },
    destSub: { color: '#2A2A2A', fontSize: 9, fontWeight: '700' },

    // Action row
    actionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        gap: 10,
    },
    retakeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,45,85,0.08)',
        paddingHorizontal: 16, paddingVertical: 14,
        borderRadius: 24,
        gap: 6,
        borderWidth: 1, borderColor: 'rgba(255,45,85,0.25)',
    },
    retakeText: { color: '#FF2D55', fontSize: 12, fontWeight: '900', letterSpacing: 1 },

    shareBtn: {
        width: 48, height: 48, borderRadius: 24,
        backgroundColor: 'rgba(255,255,255,0.08)',
        justifyContent: 'center', alignItems: 'center',
        borderWidth: 1, borderColor: '#2A2A2A',
    },

    postBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 18, paddingVertical: 14,
        borderRadius: 24,
        gap: 7,
        shadowOpacity: 0.4,
        shadowRadius: 14,
        elevation: 6,
    },
    postBtnText: { color: '#000', fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
});