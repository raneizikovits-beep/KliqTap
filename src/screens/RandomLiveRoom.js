// client/src/screens/RandomLiveRoom.js
// ⭐️ V4.2 ENTERPRISE PRODUCTION: Notch/Status Bar Fix & Live Text Chat Integrated ⭐️

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator,
  Animated, Dimensions, Platform, Modal, TextInput, FlatList,
  KeyboardAvoidingView
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { createAgoraRtcEngine, ChannelProfileType, ClientRoleType, RtcSurfaceView } from 'react-native-agora';
import Toast from 'react-native-toast-message';
import { useAppStore } from '../store/useAppStore';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

if (typeof __DEV__ === 'undefined') {
  Object.defineProperty(
    typeof globalThis !== 'undefined' ? globalThis : global,
    '__DEV__',
    { value: process.env.NODE_ENV !== 'production', configurable: true }
  );
}

export default function RandomLiveRoom({ onClose }) {
  const insets = useSafeAreaInsets();
  
  // ── Store Data ─────────────────────────────────────────────────────────────
  const socket = useAppStore(state => state.socket);
  const user = useAppStore(state => state.user);
  const agoraAppId = useAppStore(state => state.settings?.agoraAppId || process.env.EXPO_PUBLIC_AGORA_APP_ID || "YOUR_AGORA_APP_ID");

  // ── State Management ───────────────────────────────────────────────────────
  const [joined, setJoined] = useState(false);
  const [remoteUid, setRemoteUid] = useState(0);
  const [status, setStatus] = useState("Scanning network for a match...");
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const [isFrontCamera, setIsFrontCamera] = useState(true);
  const [callDuration, setCallDuration] = useState(0);
  const [icebreaker, setIcebreaker] = useState(null);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [floatingHearts, setFloatingHearts] = useState([]);
  const [genderFilter, setGenderFilter] = useState('ALL');

  // ── Live Text Chat State ──────────────────────────────────────────────────
  const [chatMessages, setChatMessages] = useState([]);
  const [textInput, setTextInput] = useState('');
  const [showChatInput, setShowChatInput] = useState(false);

  // ── Refs ───────────────────────────────────────────────────────────────────
  const engineRef = useRef(null);
  const callTimerRef = useRef(null);
  const isMounted = useRef(true);
  const chatListRef = useRef(null);

  // ── Call Timer ─────────────────────────────────────────────────────────────
  const startTimer = useCallback(() => {
    stopTimer();
    setCallDuration(0);
    callTimerRef.current = setInterval(() => {
      if (isMounted.current) {
        setCallDuration(prev => prev + 1);
      }
    }, 1000);
  }, []);

  const stopTimer = useCallback(() => {
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
  }, []);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // ── Agora Initialization ───────────────────────────────────────────────────
  const setupAgoraEngine = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      engineRef.current = createAgoraRtcEngine();
      engineRef.current.initialize({ appId: agoraAppId });
      engineRef.current.enableVideo();

      engineRef.current.addListener('onJoinChannelSuccess', () => {
        if (!isMounted.current) return;
        setJoined(true);
        setStatus("Connected!");
        startTimer();
      });

      engineRef.current.addListener('onUserJoined', (connection, uid) => {
        if (!isMounted.current) return;
        setRemoteUid(uid);
        setStatus("");
        Toast.show({ type: 'success', text1: 'Partner Matched! 🎉' });
      });

      engineRef.current.addListener('onUserOffline', () => {
        if (!isMounted.current) return;
        setRemoteUid(0);
        setChatMessages([]);
        setStatus("Partner disconnected. Searching next...");
        stopTimer();
        findNewPartner();
      });
    } catch (e) {
      if (__DEV__) console.error("[RandomLiveRoom] Agora Init Error:", e);
      Toast.show({ type: 'error', text1: 'Media Error', text2: 'Failed to initialize camera engine.' });
    }
  }, [agoraAppId, startTimer, stopTimer]);

  // ── Partner Matching ───────────────────────────────────────────────────────
  const findNewPartner = useCallback(async () => {
    if (!isMounted.current) return;
    setJoined(false);
    setRemoteUid(0);
    setIcebreaker(null);
    setChatMessages([]);
    stopTimer();
    setStatus("Scanning network for a match...");

    try {
      if (engineRef.current && Platform.OS !== 'web') {
        await engineRef.current.leaveChannel();
      }
    } catch (e) {
      if (__DEV__) console.warn("[RandomLiveRoom] Leave channel error:", e);
    }

    if (socket) {
      socket.emit('join_random_queue', { userId: user?.id, genderFilter });
    }
  }, [socket, user?.id, genderFilter, stopTimer]);

  // ── Socket Events Setup ───────────────────────────────────────────────────
  useEffect(() => {
    isMounted.current = true;
    setupAgoraEngine();
    findNewPartner();

    if (socket) {
      socket.on('match_found', async ({ channelName, token, uid }) => {
        if (!isMounted.current) return;
        setStatus("Match found! Connecting stream...");
        try {
          if (engineRef.current && Platform.OS !== 'web') {
            await engineRef.current.joinChannel(token, channelName, uid, {
              channelProfile: ChannelProfileType.ChannelProfileCommunication,
              clientRoleType: ClientRoleType.ClientRoleBroadcaster,
              publishMicrophoneTrack: true,
              publishCameraTrack: true,
              autoSubscribeAudio: true,
              autoSubscribeVideo: true,
            });
          } else {
            setJoined(true);
            setRemoteUid(999);
            startTimer();
          }
        } catch (err) {
          Toast.show({ type: 'error', text1: 'Connection Error', text2: 'Could not join video channel.' });
        }
      });

      socket.on('partner_left', () => {
        if (!isMounted.current) return;
        Toast.show({ type: 'info', text1: 'Partner skipped' });
        findNewPartner();
      });

      socket.on('live_reaction', ({ emoji }) => {
        triggerHeartAnimation(emoji);
      });

      socket.on('icebreaker_prompt', ({ text }) => {
        if (isMounted.current) setIcebreaker(text);
      });

      // קבלת הודעות טקסט בלייב
      socket.on('chat_message', ({ text }) => {
        if (!isMounted.current) return;
        setChatMessages(prev => [...prev, { id: Date.now().toString(), text, sender: 'partner' }]);
        setTimeout(() => chatListRef.current?.scrollToEnd({ animated: true }), 100);
      });
    }

    return () => {
      isMounted.current = false;
      stopTimer();
      if (socket) {
        socket.off('match_found');
        socket.off('partner_left');
        socket.off('live_reaction');
        socket.off('icebreaker_prompt');
        socket.off('chat_message');
        socket.emit('leave_random_queue');
      }
      if (engineRef.current && Platform.OS !== 'web') {
        engineRef.current.leaveChannel();
        engineRef.current.release();
      }
    };
  }, [setupAgoraEngine, findNewPartner, socket, startTimer, stopTimer]);

  // ── Hardware Controls ──────────────────────────────────────────────────────
  const toggleMute = () => {
    setIsMuted(prev => !prev);
    engineRef.current?.muteLocalAudioStream(!isMuted);
  };

  const toggleVideo = () => {
    setIsVideoMuted(prev => !prev);
    engineRef.current?.muteLocalVideoStream(!isVideoMuted);
  };

  const switchCamera = () => {
    setIsFrontCamera(prev => !prev);
    engineRef.current?.switchCamera();
  };

  // ── Text Chat Actions ──────────────────────────────────────────────────────
  const handleSendChatMessage = () => {
    const trimmed = textInput.trim();
    if (!trimmed) return;

    setChatMessages(prev => [...prev, { id: Date.now().toString(), text: trimmed, sender: 'me' }]);
    setTextInput('');

    if (socket) {
      socket.emit('send_chat_message', { text: trimmed });
    }
    setTimeout(() => chatListRef.current?.scrollToEnd({ animated: true }), 100);
  };

  const sendReaction = (emoji) => {
    triggerHeartAnimation(emoji);
    if (socket) {
      socket.emit('send_random_reaction', { emoji });
    }
  };

  const triggerHeartAnimation = (emoji) => {
    const id = Date.now().toString();
    setFloatingHearts(prev => [...prev, { id, emoji }]);
    setTimeout(() => {
      if (isMounted.current) {
        setFloatingHearts(prev => prev.filter(h => h.id !== id));
      }
    }, 2000);
  };

  const requestAiIcebreaker = () => {
    if (socket) {
      socket.emit('request_icebreaker');
      Toast.show({ type: 'info', text1: '🤖 AI Icebreaker requested!' });
    }
  };

  const handleReportUser = (reason) => {
    setShowReportModal(false);
    if (socket) {
      socket.emit('report_partner', { reason, partnerUid: remoteUid });
    }
    Toast.show({ type: 'success', text1: 'Report Submitted', text2: 'Thank you for keeping KliqTap safe.' });
    findNewPartner();
  };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        
        {/* ── Remote Video Stream (Main View) ────────────────────────────────── */}
        <View style={styles.remoteView}>
          {remoteUid !== 0 ? (
            <RtcSurfaceView canvas={{ uid: remoteUid }} style={StyleSheet.absoluteFill} />
          ) : (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color="#00F5D4" />
              <Text style={styles.statusText}>{status}</Text>
            </View>
          )}

          {/* Floating Heart Reactions */}
          <View style={styles.heartContainer} pointerEvents="none">
            {floatingHearts.map(h => (
              <FloatingHeart key={h.id} emoji={h.emoji} />
            ))}
          </View>

          {/* Top HUD Stats (מיושר במדויק מתחת ל-Status Bar) */}
          <View style={[styles.topHud, { top: insets.top + 10 }]}>
            <TouchableOpacity style={styles.glassBadge} onPress={() => setShowReportModal(true)}>
              <Ionicons name="shield-checkmark" size={16} color="#00F5D4" />
              <Text style={styles.badgeText}>SAFE MODE</Text>
            </TouchableOpacity>

            {joined && (
              <View style={styles.timerBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.timerText}>{formatTimer(callDuration)}</Text>
              </View>
            )}

            <TouchableOpacity style={styles.iconGlassBtn} onPress={() => setShowFilterModal(true)}>
              <Ionicons name="options-outline" size={20} color="#fff" />
            </TouchableOpacity>
          </View>

          {/* AI Icebreaker Overlay Banner */}
          {icebreaker && (
            <View style={[styles.icebreakerBanner, { top: insets.top + 65 }]}>
              <Ionicons name="sparkles" size={18} color="#FF006E" />
              <Text style={styles.icebreakerText}>{icebreaker}</Text>
            </View>
          )}

          {/* Live Chat Overlay Messages */}
          <View style={styles.chatOverlayContainer} pointerEvents="none">
            <FlatList
              ref={chatListRef}
              data={chatMessages}
              keyExtractor={item => item.id}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => (
                <View style={[styles.chatBubble, item.sender === 'me' ? styles.chatBubbleMe : styles.chatBubblePartner]}>
                  <Text style={styles.chatText}>{item.text}</Text>
                </View>
              )}
            />
          </View>
        </View>

        {/* ── Local Camera Preview (PIP) ──────────────────────────────────────── */}
        {joined && !isVideoMuted && (
          <View style={[styles.localPipView, { top: insets.top + 60 }]}>
            <RtcSurfaceView canvas={{ uid: 0 }} style={StyleSheet.absoluteFill} />
          </View>
        )}

        {/* ── Main Interactive HUD Controls ──────────────────────────────────── */}
        <View style={styles.bottomControlsArea}>
          
          {/* Chat Input Bar (נגלה בלחיצה או קבוע) */}
          {showChatInput && (
            <View style={styles.chatInputRow}>
              <TextInput
                style={styles.chatTextInput}
                placeholder="Type a message..."
                placeholderTextColor="#888"
                value={textInput}
                onChangeText={setTextInput}
                onSubmitEditing={handleSendChatMessage}
                returnKeyType="send"
              />
              <TouchableOpacity style={styles.chatSendBtn} onPress={handleSendChatMessage}>
                <Ionicons name="send" size={18} color="#fff" />
              </TouchableOpacity>
            </View>
          )}

          {/* Reaction Quick Bar */}
          <View style={styles.reactionRow}>
            <TouchableOpacity style={styles.chatToggleBtn} onPress={() => setShowChatInput(prev => !prev)}>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color="#fff" />
            </TouchableOpacity>

            {['❤️', '🔥', '😂', '👑'].map(emoji => (
              <TouchableOpacity key={emoji} style={styles.reactionBtn} onPress={() => sendReaction(emoji)}>
                <Text style={{ fontSize: 18 }}>{emoji}</Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity style={styles.aiBtn} onPress={requestAiIcebreaker}>
              <Ionicons name="hardware-chip-outline" size={16} color="#fff" />
              <Text style={styles.aiBtnText}>AI VIBE</Text>
            </TouchableOpacity>
          </View>

          {/* Main Action Buttons */}
          <View style={styles.mainControlsRow}>
            <TouchableOpacity style={styles.controlCircleBtn} onPress={toggleMute}>
              <Ionicons name={isMuted ? "mic-off" : "mic"} size={22} color={isMuted ? "#FF006E" : "#fff"} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.controlCircleBtn} onPress={toggleVideo}>
              <Ionicons name={isVideoMuted ? "videocam-off" : "videocam"} size={22} color={isVideoMuted ? "#FF006E" : "#fff"} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.controlCircleBtn} onPress={switchCamera}>
              <Ionicons name="camera-reverse" size={22} color="#fff" />
            </TouchableOpacity>

            <TouchableOpacity style={styles.closeCircleBtn} onPress={onClose}>
              <Ionicons name="close" size={26} color="#fff" />
            </TouchableOpacity>

            {/* SKIP / NEXT BUTTON */}
            <TouchableOpacity style={styles.nextGradientBtn} onPress={findNewPartner}>
              <Text style={styles.nextBtnText}>NEXT</Text>
              <Ionicons name="shuffle-sharp" size={22} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Modals */}
        <Modal visible={showFilterModal} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Match Preferences</Text>
              <Text style={styles.modalSub}>Select discovery vectors:</Text>
              <View style={styles.filterOptionsRow}>
                {['ALL', 'NEARBY', 'GLOBAL'].map(f => (
                  <TouchableOpacity
                    key={f}
                    style={[styles.filterChip, genderFilter === f && styles.activeFilterChip]}
                    onPress={() => setGenderFilter(f)}
                  >
                    <Text style={[styles.filterChipText, genderFilter === f && styles.activeFilterText]}>{f}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setShowFilterModal(false)}>
                <Text style={styles.modalCloseText}>Apply Filters</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <Modal visible={showReportModal} transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={[styles.modalTitle, { color: '#FF006E' }]}>Report Partner</Text>
              <Text style={styles.modalSub}>Select reason for safety violation:</Text>
              {['Inappropriate Content', 'Harassment', 'Spam / Bot', 'Other'].map(reason => (
                <TouchableOpacity key={reason} style={styles.reportOptionBtn} onPress={() => handleReportUser(reason)}>
                  <Text style={styles.reportOptionText}>{reason}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[styles.modalCloseBtn, { backgroundColor: '#333' }]} onPress={() => setShowReportModal(false)}>
                <Text style={styles.modalCloseText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const FloatingHeart = ({ emoji }) => {
  const animY = useRef(new Animated.Value(0)).current;
  const animOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(animY, { toValue: -220, duration: 1800, useNativeDriver: true }),
      Animated.timing(animOpacity, { toValue: 0, duration: 1800, useNativeDriver: true }),
    ]).start();
  }, [animY, animOpacity]);

  return (
    <Animated.Text style={[styles.floatingEmojiText, { transform: [{ translateY: animY }], opacity: animOpacity }]}>
      {emoji}
    </Animated.Text>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  remoteView: { flex: 1, backgroundColor: '#0D0D0E', justifyContent: 'center', alignItems: 'center' },
  loadingBox: { alignItems: 'center', gap: 14 },
  statusText: { color: '#00F5D4', fontSize: 15, fontWeight: '700', letterSpacing: 0.5 },
  localPipView: {
    position: 'absolute', right: 16, width: 100, height: 145,
    borderRadius: 18, overflow: 'hidden', borderWidth: 2, borderColor: '#00F5D4', zIndex: 30,
    shadowColor: '#00F5D4', shadowOpacity: 0.4, shadowRadius: 10, elevation: 8
  },
  topHud: {
    position: 'absolute', left: 16, right: 16,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 20
  },
  glassBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 20, borderWidth: 1, borderColor: 'rgba(0,245,212,0.3)'
  },
  badgeText: { color: '#00F5D4', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  timerBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF006E' },
  timerText: { color: '#fff', fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'] },
  iconGlassBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)'
  },
  icebreakerBanner: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(0,0,0,0.85)', paddingHorizontal: 16, paddingVertical: 10,
    borderRadius: 16, borderWidth: 1, borderColor: '#FF006E', maxWidth: '85%', zIndex: 20
  },
  icebreakerText: { color: '#fff', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  
  // Chat Overlay
  chatOverlayContainer: { position: 'absolute', bottom: 120, left: 16, width: '70%', maxHeight: 180, zIndex: 25 },
  chatBubble: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, marginBottom: 6, maxWidth: '90%' },
  chatBubbleMe: { backgroundColor: 'rgba(0, 245, 212, 0.25)', alignSelf: 'flex-start', borderWidth: 1, borderColor: '#00F5D4' },
  chatBubblePartner: { backgroundColor: 'rgba(0, 0, 0, 0.65)', alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.2)' },
  chatText: { color: '#fff', fontSize: 13, fontWeight: '600' },

  bottomControlsArea: { position: 'absolute', bottom: 25, left: 16, right: 16, gap: 12, zIndex: 40 },
  chatInputRow: { flexDirection: 'row', gap: 8, backgroundColor: 'rgba(0,0,0,0.85)', padding: 6, borderRadius: 20, borderWidth: 1, borderColor: '#00F5D4' },
  chatTextInput: { flex: 1, color: '#fff', fontSize: 14, paddingHorizontal: 12, height: 38 },
  chatSendBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#00F5D4', justifyContent: 'center', alignItems: 'center' },

  reactionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chatToggleBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(0,245,212,0.2)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#00F5D4' },
  reactionBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.12)', justifyContent: 'center', alignItems: 'center' },
  aiBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#8338EC', paddingHorizontal: 12, height: 40, borderRadius: 20 },
  aiBtnText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 1 },

  mainControlsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  controlCircleBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  closeCircleBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#FF006E', justifyContent: 'center', alignItems: 'center' },
  nextGradientBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#3A86FF', paddingHorizontal: 26, height: 48, borderRadius: 24 },
  nextBtnText: { color: '#fff', fontSize: 15, fontWeight: '900', letterSpacing: 1 },

  heartContainer: { position: 'absolute', bottom: 120, right: 30, width: 60, height: 250, justifyContent: 'flex-end', alignItems: 'center' },
  floatingEmojiText: { fontSize: 32, position: 'absolute' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalContent: { width: '100%', backgroundColor: '#1C1C1E', borderRadius: 24, padding: 22, borderWidth: 1, borderColor: '#2C2C2E', gap: 14 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: '#fff' },
  modalSub: { fontSize: 13, color: '#888' },
  filterOptionsRow: { flexDirection: 'row', gap: 10, marginVertical: 10 },
  filterChip: { flex: 1, paddingVertical: 12, borderRadius: 14, backgroundColor: '#2C2C2E', alignItems: 'center' },
  activeFilterChip: { backgroundColor: '#00F5D4' },
  filterChipText: { color: '#aaa', fontWeight: '700', fontSize: 12 },
  activeFilterText: { color: '#000', fontWeight: '900' },
  reportOptionBtn: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#2C2C2E' },
  reportOptionText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  modalCloseBtn: { backgroundColor: '#00F5D4', paddingVertical: 14, borderRadius: 16, alignItems: 'center', marginTop: 10 },
  modalCloseText: { color: '#000', fontWeight: '900', fontSize: 14 }
});