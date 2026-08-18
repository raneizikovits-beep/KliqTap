/**
 * VoiceClip.js — KLIQ 2026 Edition  ·  v2.2 (Android Hardware Guard Fix)
 *
 * NEW in v2.2:
 * ─────────────────────────────────────────────────────────────────────────
 * [BUG FIX] Android MediaRecorder `IllegalStateException` on rapid stop.
 *           Added a hardware throttle: if stop() is called under 1 second 
 *           from start(), we inject a 600ms breather to allow the hardware 
 *           to safely close the audio pipeline.
 * [BUG FIX] Added `isStoppingRef` to completely eliminate double-stop 
 *           race conditions.
 * [FAILSAFE] If the hardware does reject the stop command, the Catch block
 *           now cleanly resets the UI state back to 0:00 instead of 
 *           leaving the user trapped in a frozen recording state.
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
    View, Text, StyleSheet, TouchableOpacity,
    Animated, Easing, SafeAreaView, Platform,
    ScrollView, useWindowDimensions, ActivityIndicator, Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Camera } from 'expo-camera';
import { 
    useAudioPlayer, 
    useAudioRecorder, 
    setAudioModeAsync, 
    RecordingPresets 
} from 'expo-audio';
import * as Sharing from 'expo-sharing';
import Toast from 'react-native-toast-message';
import { useAppStore } from '../../store/useAppStore';

const MAX_RECORD_SECONDS = 180; // 3 minutes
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

export const VoiceClip = ({ sheet, onClose, isDark }) => {
    const uploadFile  = useAppStore(s => s.uploadFile);
    const createPost  = useAppStore(s => s.createPost  ?? null);
    const createPulse = useAppStore(s => s.createPulse ?? null);

    const [isRecording,    setIsRecording]    = useState(false);
    const [recordedUri,    setRecordedUri]    = useState(null);
    const [recordedDuration, setRecordedDuration] = useState(0); 
    const [isPlaying,      setIsPlaying]      = useState(false);
    const [timer,          setTimer]          = useState(0);
    const [selectedMod,    setSelectedMod]    = useState(VOICE_MODS[0]);
    const [timeRemaining,  setTimeRemaining]  = useState(MAX_RECORD_SECONDS);
    const [isPosting,      setIsPosting]      = useState(false);
    const [publishTarget,  setPublishTarget]  = useState('feed');

    const trend    = sheet?.trend || '#VoiceThoughts';
    const destInfo = DESTINATIONS.find(d => d.id === publishTarget);

    const { height: SCREEN_HEIGHT } = useWindowDimensions();
    const dynamicScreenStyle = { height: SCREEN_HEIGHT * 0.85 };

    const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
    const audioPlayer = useAudioPlayer(recordedUri);

    const recordTimerRef  = useRef(null);
    const playTimerRef    = useRef(null);
    const isMounted       = useRef(true);
    const isStartingRef   = useRef(false);
    const isStoppingRef   = useRef(false); // 👈 הגנה מפני קריאות כפולות לכיבוי
    const timerValueRef   = useRef(0);

    const pulseAnim = useRef(new Animated.Value(1)).current;
    const barAnims  = useRef(Array.from({ length: BAR_COUNT }, () => new Animated.Value(8))).current;
    const pulseLoop = useRef(null);

    useEffect(() => {
        isMounted.current = true;
        return () => {
            isMounted.current = false;
            if (recordTimerRef.current) clearInterval(recordTimerRef.current);
            if (playTimerRef.current) clearInterval(playTimerRef.current);
        };
    }, []);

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

    const startRecording = async () => {
        if (isRecording || isStartingRef.current || isStoppingRef.current) return;
        isStartingRef.current = true;
        try {
            if (Platform.OS !== 'web') {
                await Camera.requestMicrophonePermissionsAsync();
                await setAudioModeAsync({
                    allowsRecording: true,
                    playsInSilentMode: true,
                });
            }
            
            await audioRecorder.prepareToRecordAsync();
            audioRecorder.record();
            
            setIsRecording(true);
            setTimer(0);
            timerValueRef.current = 0;
            setTimeRemaining(MAX_RECORD_SECONDS);
            startPulse();
            startWaveform();

            recordTimerRef.current = setInterval(() => {
                timerValueRef.current += 1;
                setTimer(timerValueRef.current);
                setTimeRemaining(MAX_RECORD_SECONDS - timerValueRef.current);
                
                if (timerValueRef.current >= MAX_RECORD_SECONDS) {
                    clearInterval(recordTimerRef.current);
                    stopRecordingInternal();
                }
            }, 1000);
        } catch (err) {
            if (__DEV__) console.error('[VoiceClip] Recording failed:', err);
            Alert.alert('Recording Failed', 'Could not start recording. Please check your mic permissions.');
        } finally {
            isStartingRef.current = false;
        }
    };

    const stopRecordingInternal = async () => {
        if (isStoppingRef.current) return;
        isStoppingRef.current = true;

        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        
        if (isMounted.current) {
            setIsRecording(false);
            setRecordedDuration(timerValueRef.current);
            stopPulse();
            stopWaveform();
        }
        
        try {
            // 👈 הגנת החומרה החדשה: מניעת IllegalStateException במכשירי אנדרואיד
            if (Platform.OS === 'android' && timerValueRef.current < 1) {
                await new Promise(resolve => setTimeout(resolve, 600)); 
            }
            
            await audioRecorder.stop();
            if (isMounted.current && audioRecorder.uri) {
                setRecordedUri(audioRecorder.uri);
            }
        } catch (err) {
            if (__DEV__) console.error('[VoiceClip] Stop recording failed:', err);
            // 👈 גיבוי מערכת (Failsafe): אם קורס - איפוס ה-UI למצב התחלתי
            if (isMounted.current) {
                setRecordedUri(null);
                setRecordedDuration(0);
                setTimer(0);
                timerValueRef.current = 0;
                setTimeRemaining(MAX_RECORD_SECONDS);
            }
        } finally {
            isStoppingRef.current = false;
        }
    };

    const stopRecording = useCallback(() => {
        stopRecordingInternal();
    }, [audioRecorder]);

    const playRecord = async () => {
        if (!recordedUri) return;
        try {
            await setAudioModeAsync({ playsInSilentMode: true });
            
            audioPlayer.seekTo(0);
            audioPlayer.play();
            
            setTimer(0);
            timerValueRef.current = 0;
            setIsPlaying(true);
            startPulse();
            startWaveform();

            playTimerRef.current = setInterval(() => {
                timerValueRef.current += 1;
                setTimer(timerValueRef.current);
                
                if (timerValueRef.current >= recordedDuration) {
                    clearInterval(playTimerRef.current);
                    if (isMounted.current) {
                        setIsPlaying(false);
                        stopPulse();
                        stopWaveform();
                        audioPlayer.seekTo(0);
                    }
                }
            }, 1000);
            
        } catch (err) {
            if (__DEV__) console.error('[VoiceClip] Playback failed:', err);
        }
    };

    const stopPlay = useCallback(() => {
        if (playTimerRef.current) clearInterval(playTimerRef.current);
        setIsPlaying(false);
        stopPulse();
        stopWaveform();
        if (audioPlayer) {
            try {
                audioPlayer.pause();
                audioPlayer.seekTo(0);
            } catch (_) {}
        }
    }, [stopPulse, stopWaveform, audioPlayer]);

    const handleRetake = useCallback(() => {
        stopPlay();
        setRecordedUri(null);
        setRecordedDuration(0);
        setTimer(0);
        timerValueRef.current = 0;
        setTimeRemaining(MAX_RECORD_SECONDS);
    }, [stopPlay]);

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

    const formatTime = (secs) => {
        const m = Math.floor(secs / 60);
        const s = secs % 60;
        return `${m}:${s < 10 ? '0' : ''}${s}`;
    };

    const isActive = isRecording || isPlaying;
    const maxProgress = isRecording ? (timer / MAX_RECORD_SECONDS) : 0;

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

                    {isRecording && timeRemaining <= 30 && (
                        <Text style={styles.warningText}>{timeRemaining}s remaining</Text>
                    )}

                    <Text style={styles.statusText}>
                        {!recordedUri
                            ? (isRecording ? 'RECORDING VIBE...' : 'TAP TO DROP KNOWLEDGE')
                            : (isPlaying   ? 'PLAYING BACK...'   : 'READY TO BROADCAST')}
                    </Text>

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

                    {recordedUri && (
                        <>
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

                            <View style={styles.actionRow}>
                                <TouchableOpacity
                                    style={styles.retakeBtn}
                                    onPress={handleRetake}
                                    disabled={isPosting}
                                    accessibilityLabel="Delete recording"
                                >
                                    <Ionicons name="trash-outline" size={18} color="#FF2D55" />
                                    <Text style={styles.retakeText}>TRASH</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={styles.shareBtn}
                                    onPress={handleShareAudio}
                                    accessibilityLabel="Share or save voice clip"
                                >
                                    <Ionicons name="share-outline" size={20} color="#fff" />
                                </TouchableOpacity>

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