// client/src/components/modals/LiveRoom.js
// ⭐️ V2.3 — PRODUCTION LIVE: Fixed API Failsafe & Highlight Publisher ⭐️

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, Keyboard, Platform, ActivityIndicator,
  useWindowDimensions, Animated, Alert, SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, Camera } from 'expo-camera';
import { VideoView, useVideoPlayer } from 'expo-video';
import { fetchAPI } from '../../store/api';
import { useAppStore } from '../../store/useAppStore';
import { trackEvent } from '../../utils/analytics';

const HIGHLIGHT_MAX_SECONDS = 60;

const formatTime = (secs) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

const STATUS = { IDLE: 'idle', CONNECTING: 'connecting', LIVE: 'live', ENDED: 'ended', ERROR: 'error' };

const PreviewVideo = React.memo(function PreviewVideo({ uri }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });

  if (Platform.OS === 'web') {
    return (
      <video
        src={uri}
        style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', top: 0, left: 0 }}
        autoPlay
        loop
        playsInline
      />
    );
  }

  return <VideoView style={StyleSheet.absoluteFill} player={player} contentFit="cover" />;
});

export const LiveRoom = ({ sheet, onClose, isDark }) => {
  const { height: SCREEN_HEIGHT } = useWindowDimensions();

  const [hasPermission, setHasPermission]   = useState(null);
  const [status, setStatus]                 = useState(STATUS.IDLE);
  const [viewers, setViewers]               = useState(0);
  const [messages, setMessages]             = useState([]);
  const [comment, setComment]               = useState('');
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [floatingHearts, setFloatingHearts] = useState([]);
  const [sessionId, setSessionId]           = useState(null);
  const [connectionError, setConnectionError] = useState('');

  const [isCapturingHighlight, setIsCapturingHighlight] = useState(false);
  const [highlightTime, setHighlightTime]   = useState(0);
  const [highlightUri,  setHighlightUri]    = useState(null);
  const [caption,       setCaption]         = useState('');
  const [publishTo,     setPublishTo]       = useState('feed'); 
  const [posting,       setPosting]         = useState(false);

  const cameraRef    = useRef(null);
  const scrollViewRef = useRef(null);
  const pulseAnim    = useRef(new Animated.Value(1)).current;
  const pulseLoopRef = useRef(null);
  const socketRef    = useRef(null);
  // [FIX] Was declared but never written to — no reconnect handling existed
  // at all. Now holds the bound 'connect' handler so it can be swapped out
  // cleanly on re-subscribe / unmount without wiping other listeners the
  // shared socket may have elsewhere in the app.
  const reconnectRef = useRef(null);
  const disconnectHandlerRef = useRef(null);
  const inputRef     = useRef(null);
  const highlightTimerRef = useRef(null);
  // [FIX] expo-camera can throw if stopRecording() is called within the
  // first ~1s of recordAsync(). stopHighlight() used to just drop the call
  // in that window, leaving the user stuck on the REC screen for up to
  // HIGHLIGHT_MAX_SECONDS. This ref lets a too-early stop tap be honored as
  // soon as the minimum duration is reached, instead of being ignored.
  const stopRequestedRef = useRef(false);

  const user   = useAppStore(state => state.user);
  const socket = useAppStore(state => state.socket); 
  const trend  = sheet?.trend || '#LiveBroadcast';

  useEffect(() => {
    (async () => {
      const cam  = await Camera.requestCameraPermissionsAsync();
      const mic  = await Camera.requestMicrophonePermissionsAsync();
      setHasPermission(cam.status === 'granted' && mic.status === 'granted');
    })();
  }, []);

  useEffect(() => {
    const kbShow = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const kbHide = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(kbShow, e => setKeyboardHeight(e.endCoordinates.height));
    const hideSub = Keyboard.addListener(kbHide, () => setKeyboardHeight(0));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  useEffect(() => {
    if (status === STATUS.LIVE) {
      pulseLoopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.2, duration: 500, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1,   duration: 500, useNativeDriver: true }),
        ])
      );
      pulseLoopRef.current.start();
    } else {
      pulseLoopRef.current?.stop();
      pulseAnim.setValue(1);
    }
    return () => pulseLoopRef.current?.stop();
  }, [status]);

  const subscribeSocket = useCallback((sid) => {
    const sock = socket || socketRef.current;
    if (!sock) return;

    sock.off('viewers_update');
    sock.off('live_message');
    sock.off('stream_ended');
    // [FIX] Unbind this component's own 'connect'/'disconnect' handlers
    // (by reference, not sock.off('connect')) before re-attaching, so we
    // never touch other listeners the shared socket may carry elsewhere.
    if (reconnectRef.current) sock.off('connect', reconnectRef.current);
    if (disconnectHandlerRef.current) sock.off('disconnect', disconnectHandlerRef.current);

    sock.on('viewers_update', ({ count }) => {
      setViewers(count);
    });

    sock.on('live_message', (msg) => {
      if (msg.userId && msg.userId === user?.id) return;
      setMessages(prev => [...prev.slice(-50), msg]);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 80);
    });

    sock.on('stream_ended', () => {
      setStatus(STATUS.ENDED);
    });

    // [FIX] Previously there was no reconnect handling at all: if the
    // shared socket dropped mid-broadcast (network blip, app backgrounding)
    // the server-side room membership from 'join_live' was lost on
    // reconnect, and viewers/chat silently stopped updating with zero
    // indication to the host. Now we surface the drop and re-join on
    // reconnect.
    const handleDisconnect = () => {
      setConnectionError('Connection lost — reconnecting…');
    };
    const handleReconnect = () => {
      setConnectionError('');
      sock.emit('join_live', { sessionId: sid, userId: user?.id, trend });
    };
    disconnectHandlerRef.current = handleDisconnect;
    reconnectRef.current = handleReconnect;
    sock.on('disconnect', handleDisconnect);
    sock.on('connect', handleReconnect);

    sock.emit('join_live', { sessionId: sid, userId: user?.id, trend });
  }, [socket, user?.id, trend]);

  const startStream = useCallback(async () => {
    setStatus(STATUS.CONNECTING);
    setConnectionError('');
    setHighlightUri(null);
    setHighlightTime(0);
    setCaption('');
    try {
      // 👈 התיקון: מוסיפים zone בצורה דינמית כדי למנוע דחייה מהשרת
      const zone = sheet?.zone || sheet?.params?.zone || 'Global';

      const res = await fetchAPI('/live/start', {
        method: 'POST',
        body: JSON.stringify({ trend, userId: user?.id, zone }), 
      });
      const sid = res?.sessionId;
      if (!sid) throw new Error('Server did not return a session ID.');
      setSessionId(sid);
      setViewers(res?.initialViewers || 0);
      setStatus(STATUS.LIVE);
      subscribeSocket(sid);
    } catch (e) {
      console.warn('[LiveRoom] startStream error:', e);
      setStatus(STATUS.ERROR);
      setConnectionError(e?.message || 'Failed to start stream. Please try again.');
      Alert.alert(
        'Stream Failed',
        e?.message || 'Unable to start your live stream. Check your connection.',
        [{ text: 'OK' }]
      );
    }
  }, [trend, user?.id, sheet?.zone, sheet?.params?.zone, subscribeSocket]);

  const endStream = useCallback(async () => {
    try {
      if (sessionId) {
        await fetchAPI(`/live/end/${sessionId}`, { method: 'POST' });
      }
      const sock = socket || socketRef.current;
      if (sock) {
        sock.emit('end_live', { sessionId });
        sock.off('viewers_update');
        sock.off('live_message');
        sock.off('stream_ended');
      }
    } catch (e) {
      console.warn('[LiveRoom] endStream cleanup error:', e);
    }
    setStatus(STATUS.ENDED);
    if (!highlightUri) onClose?.();
  }, [sessionId, socket, onClose, highlightUri]);

  const toggleLive = useCallback(() => {
    if (isCapturingHighlight) {
      Alert.alert('Still Recording', 'Stop your highlight recording before ending the stream.');
      return;
    }
    if (status === STATUS.LIVE) {
      Alert.alert(
        'End Broadcast?',
        'Are you sure you want to end the live stream? All viewers will be disconnected.',
        [
          { text: 'Keep Streaming', style: 'cancel' },
          { text: 'End Stream', style: 'destructive', onPress: endStream },
        ]
      );
    } else if (status === STATUS.IDLE || status === STATUS.ERROR || status === STATUS.ENDED) {
      startStream();
    }
  }, [status, startStream, endStream, isCapturingHighlight]);

  const handleClose = useCallback(() => {
    if (status === STATUS.LIVE) {
      toggleLive();
    } else {
      onClose?.();
    }
  }, [status, toggleLive, onClose]);

  const handleSend = useCallback(() => {
    const text = comment.trim();
    if (!text) return;

    const localMsg = {
      id: Date.now().toString(),
      username: user?.username || 'You',
      text,
      isHost: true,
    };
    setMessages(prev => [...prev, localMsg]);
    setComment('');
    setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 80);

    const sock = socket || socketRef.current;
    if (sock && sessionId) {
      sock.emit('send_live_message', {
        sessionId,
        userId: user?.id,
        username: user?.username,
        text,
        isHost: true,
      });
    }

    inputRef.current?.focus();
  }, [comment, user, sessionId, socket]);

  const triggerHype = useCallback(() => {
    const id = Date.now().toString();
    const emojis = ['❤️', '🔥', '👑', '⚡️', '💜', '🎉'];
    setFloatingHearts(prev => [...prev, { id, emoji: emojis[Math.floor(Math.random() * emojis.length)] }]);
    setTimeout(() => setFloatingHearts(prev => prev.filter(h => h.id !== id)), 2000);

    const sock = socket || socketRef.current;
    if (sock && sessionId) {
      sock.emit('live_hype', { sessionId, userId: user?.id });
    }
  }, [sessionId, user?.id, socket]);

  const startHighlight = useCallback(async () => {
    if (!cameraRef.current || isCapturingHighlight || status !== STATUS.LIVE) return;
    setIsCapturingHighlight(true);
    setHighlightTime(0);
    stopRequestedRef.current = false;
    highlightTimerRef.current = setInterval(() => {
      setHighlightTime((t) => {
        const next = t + 1;
        // [FIX] Honor a stop tap that came in before the 1s guard allowed
        // it, instead of leaving the recording running silently.
        if (stopRequestedRef.current && next >= 1) {
          stopRequestedRef.current = false;
          cameraRef.current?.stopRecording();
        }
        return next;
      });
    }, 1000);
    try {
      const data = await cameraRef.current.recordAsync({ maxDuration: HIGHLIGHT_MAX_SECONDS });
      if (data?.uri) setHighlightUri(data.uri);
    } catch (e) {
      console.warn('[LiveRoom] highlight record error:', e);
      Alert.alert('Recording Failed', 'Could not capture a highlight clip. Please try again.');
    }
    clearInterval(highlightTimerRef.current);
    setIsCapturingHighlight(false);
  }, [isCapturingHighlight, status]);

  const stopHighlight = useCallback(() => {
    if (!cameraRef.current || !isCapturingHighlight) return;
    if (highlightTime >= 1) {
      cameraRef.current.stopRecording();
    } else {
      // [FIX] Previously this branch did nothing: a stop tap inside the
      // first second was lost, and the user was stuck recording until
      // HIGHLIGHT_MAX_SECONDS. Now the request is honored as soon as the
      // running timer interval reaches 1s (see startHighlight above).
      stopRequestedRef.current = true;
    }
  }, [isCapturingHighlight, highlightTime]);

  const publishHighlight = useCallback(async () => {
    if (!highlightUri || posting) return;
    const isPulse  = publishTo === 'pulse';
    const endpoint = isPulse ? '/pulse' : '/posts';
    const text     = caption?.trim() || `🔴 Live highlight — ${trend}`;

    setPosting(true);
    try {
      const form = new FormData();
      form.append('image', { uri: highlightUri, name: 'live-highlight.mp4', type: 'video/mp4' });
      form.append('text', text);
      if (isPulse) form.append('vibe', 'Happy');

      await fetchAPI(endpoint, { method: 'POST', body: form });
      trackEvent('live_highlight_published', { target: publishTo, durationSec: highlightTime }); 

      Alert.alert(
        'Posted! 🎉',
        isPulse ? 'Your highlight is live as a Pulse for 24 hours.' : 'Your highlight is live on your Feed and Profile.',
      );
      onClose?.();
    } catch (e) {
      console.error('[LiveRoom] publish error:', e?.message || e);
      Alert.alert('Upload failed', 'Could not post your highlight. Please try again.');
    } finally {
      setPosting(false);
    }
  }, [highlightUri, posting, publishTo, caption, trend, highlightTime, onClose]);

  useEffect(() => {
    return () => {
      clearInterval(highlightTimerRef.current);
      const sock = socket || socketRef.current;
      if (sock) {
        sock.off('viewers_update');
        sock.off('live_message');
        sock.off('stream_ended');
        // [FIX] reconnectRef used to hold nothing (clearTimeout on it was a
        // no-op); it now holds the bound 'connect' handler, so unbind it
        // specifically instead of leaving it attached to the shared socket
        // after this component unmounts.
        if (reconnectRef.current) sock.off('connect', reconnectRef.current);
        if (disconnectHandlerRef.current) sock.off('disconnect', disconnectHandlerRef.current);
      }
    };
  }, [socket]);

  if (hasPermission === null) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#FF006E" />
        <Text style={{ color: '#fff', marginTop: 12 }}>Checking permissions…</Text>
      </View>
    );
  }
  if (hasPermission === false) {
    return (
      <View style={styles.loadingScreen}>
        <Ionicons name="camera-off-outline" size={40} color="#FF006E" />
        <Text style={{ color: '#fff', textAlign: 'center', marginTop: 12, paddingHorizontal: 30 }}>
          Camera and microphone access is required to go live.{'\n'}
          Please enable permissions in your device settings.
        </Text>
      </View>
    );
  }

  const isLive = status === STATUS.LIVE;

  if (status === STATUS.ENDED && highlightUri) {
    return (
      <View style={[styles.container, { height: SCREEN_HEIGHT * 0.85 }]}>
        <SafeAreaView style={{ flex: 1 }}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Discard and close">
              <Ionicons name="close" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.highlightHeaderTitle}>Stream Ended</Text>
            <View style={{ width: 40 }} />
          </View>

          <View style={styles.highlightPreviewWrap}>
            <PreviewVideo uri={highlightUri} /> 
          </View>

          <TextInput
            value={caption}
            onChangeText={setCaption}
            placeholder="Say something about this highlight…"
            placeholderTextColor="#666"
            style={styles.captionInput}
            maxLength={200}
            multiline
          />

          <View style={styles.targetRow}>
            <TouchableOpacity
              style={[styles.targetChip, publishTo === 'feed' && styles.targetChipOn]}
              onPress={() => setPublishTo('feed')}
            >
              <Ionicons name="newspaper-outline" size={15} color={publishTo === 'feed' ? '#fff' : '#9A9AA8'} />
              <Text style={[styles.targetText, publishTo === 'feed' && styles.targetTextOn]}>Feed</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.targetChip, publishTo === 'pulse' && styles.targetChipOn]}
              onPress={() => setPublishTo('pulse')}
            >
              <Ionicons name="flash-outline" size={15} color={publishTo === 'pulse' ? '#fff' : '#9A9AA8'} />
              <Text style={[styles.targetText, publishTo === 'pulse' && styles.targetTextOn]}>Pulse</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.highlightFooter}>
            <TouchableOpacity style={styles.discardBtn} onPress={onClose} disabled={posting} accessibilityLabel="Discard highlight">
              <Ionicons name="trash-outline" size={20} color="#fff" />
              <Text style={styles.btnText}>Discard</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.postBtn, posting && { opacity: 0.7 }]}
              onPress={publishHighlight}
              disabled={posting}
              accessibilityLabel="Post highlight"
            >
              {posting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Text style={styles.postBtnText}>Post Highlight</Text>
                  <Ionicons name="rocket" size={18} color="#fff" />
                </>
              )}
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={[styles.container, { height: SCREEN_HEIGHT * 0.85 }]}>
      <CameraView style={StyleSheet.absoluteFill} facing="front" mode="video" ref={cameraRef} />
      <View style={styles.darkDimOverlay} pointerEvents="none" />

      <View style={styles.uiLayer}>

        <View style={styles.header}>
          <View style={styles.hostInfo}>
            <Animated.View style={[
              styles.liveBadge,
              status === STATUS.CONNECTING && { backgroundColor: '#FF8A00' },
              status === STATUS.ERROR && { backgroundColor: '#555' },
              !isLive && status === STATUS.IDLE && { backgroundColor: '#333' },
              isLive && { transform: [{ scale: pulseAnim }] },
            ]}>
              <Text style={styles.liveText}>
                {status === STATUS.CONNECTING ? 'STARTING' :
                 status === STATUS.ERROR      ? 'OFFLINE'  :
                 isLive                       ? 'LIVE'     : 'SETUP'}
              </Text>
            </Animated.View>

            {isLive && (
              <View style={styles.viewersBadge}>
                <Ionicons name="eye" size={12} color="#fff" style={{ marginRight: 4 }} />
                <Text style={styles.viewersText}>{viewers.toLocaleString()}</Text>
              </View>
            )}

            <Text style={styles.trendText} numberOfLines={1}>{trend}</Text>
          </View>

          <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={styles.streamBody}>

          {connectionError ? (
            <View style={styles.errorBanner}>
              <Ionicons name="warning-outline" size={16} color="#FFD200" />
              <Text style={styles.errorBannerText}>{connectionError}</Text>
            </View>
          ) : null}

          {isCapturingHighlight && (
            <View style={styles.highlightRecBadge} pointerEvents="none">
              <View style={styles.highlightRecDot} />
              <Text style={styles.highlightRecText}>REC {formatTime(highlightTime)}</Text>
            </View>
          )}

          {isLive && (
            <View style={styles.chatOverlayContainer}>
              <ScrollView
                ref={scrollViewRef}
                style={styles.chatScrollView}
                showsVerticalScrollIndicator={false}
                onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
              >
                {messages.length === 0 ? (
                  <Text style={styles.chatEmptyHint}>Be the first to say something! 👋</Text>
                ) : (
                  messages.map(msg => (
                    <View key={msg.id} style={styles.chatMessage}>
                      <Text style={[styles.chatUser, msg.isHost && { color: '#00F5D4' }]}>
                        {msg.username}:{' '}
                      </Text>
                      <Text style={styles.chatText}>{msg.text}</Text>
                    </View>
                  ))
                )}
              </ScrollView>
            </View>
          )}

          <View style={styles.heartOverlay} pointerEvents="none">
            {floatingHearts.map(h => (
              <FloatingHeart key={h.id} emoji={h.emoji} />
            ))}
          </View>
        </View>

        <View style={[styles.footerWrap, { paddingBottom: keyboardHeight > 0 ? keyboardHeight + 10 : 25 }]}>
          {!isLive ? (
            <View style={styles.startLiveWrap}>
              {status === STATUS.CONNECTING ? (
                <View style={[styles.startBtn, { backgroundColor: '#FF8A00', flexDirection: 'row', gap: 10 }]}>
                  <ActivityIndicator color="#fff" size="small" />
                  <Text style={styles.startBtnText}>CONNECTING…</Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.startBtn, status === STATUS.ERROR && { backgroundColor: '#555' }]}
                  onPress={toggleLive}
                  disabled={status === STATUS.CONNECTING}
                >
                  <Text style={styles.startBtnText}>
                    {status === STATUS.ERROR ? 'RETRY STREAM' : 'START STREAM PULSE'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={styles.activeFooter}>
              <TouchableOpacity onPress={triggerHype} style={styles.actionHypeBtn}>
                <Ionicons name="heart" size={24} color="#FF006E" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={isCapturingHighlight ? stopHighlight : startHighlight}
                style={[styles.actionHighlightBtn, isCapturingHighlight && styles.actionHighlightBtnActive]}
                accessibilityLabel={isCapturingHighlight ? 'Stop capturing highlight' : 'Capture a highlight clip'}
              >
                {isCapturingHighlight
                  ? <View style={styles.highlightStopSquare} />
                  : <Ionicons name="videocam" size={22} color="#fff" />}
              </TouchableOpacity>

              <View style={styles.inputWrap}>
                <TextInput
                  ref={inputRef}
                  style={styles.input}
                  placeholder="Say something to the network..."
                  placeholderTextColor="rgba(255,255,255,0.5)"
                  value={comment}
                  onChangeText={setComment}
                  onSubmitEditing={handleSend}
                  returnKeyType="send"
                  blurOnSubmit={false}
                />
              </View>

              <TouchableOpacity
                onPress={handleSend}
                style={[styles.sendBtn, !comment.trim() && { opacity: 0.4 }]}
                disabled={!comment.trim()}
              >
                <Ionicons name="send" size={18} color="#fff" />
              </TouchableOpacity>

              <TouchableOpacity style={styles.endLiveBtn} onPress={toggleLive}>
                <Ionicons name="power" size={20} color="#fff" />
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </View>
  );
};

const FloatingHeart = ({ emoji }) => {
  const floatAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim  = useRef(new Animated.Value(1)).current;
  const sideAnim  = useRef(new Animated.Value(Math.random() * 30 - 15)).current;

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(floatAnim, { toValue: -180, duration: 1800, useNativeDriver: true }),
      Animated.timing(fadeAnim,  { toValue: 0,    duration: 1800, delay: 400, useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, []);

  return (
    <Animated.Text style={[
      styles.floatingHeartEmoji,
      { transform: [{ translateY: floatAnim }, { translateX: sideAnim }], opacity: fadeAnim },
    ]}>
      {emoji}
    </Animated.Text>
  );
};

const styles = StyleSheet.create({
  container:       { width: '100%', backgroundColor: '#000', overflow: 'hidden', borderRadius: 32, borderWidth: 1, borderColor: '#1F1F22' }, 
  loadingScreen:   { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' },
  darkDimOverlay:  { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.15)' },
  uiLayer:         { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', paddingTop: Platform.OS === 'ios' ? 10 : 15 },

  header:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 15, zIndex: 30 },
  hostInfo:        { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, marginRight: 10 },
  liveBadge:       { backgroundColor: '#FF006E', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  liveText:        { color: '#fff', fontWeight: '900', fontSize: 11, letterSpacing: 1 },
  viewersBadge:    { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  viewersText:     { color: '#fff', fontWeight: '900', fontSize: 11 },
  trendText:       { color: '#fff', fontWeight: '900', fontSize: 14, textShadowColor: '#000', textShadowRadius: 6, marginLeft: 4, flex: 1 },
  closeBtn:        { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },

  errorBanner:     { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,210,0,0.3)' },
  errorBannerText: { color: '#FFD200', fontSize: 12, fontWeight: '600', flex: 1 },

  streamBody:             { flex: 1, position: 'relative', justifyContent: 'flex-end', paddingHorizontal: 15 },
  chatOverlayContainer:   { height: 150, width: '75%', marginBottom: 10 },
  chatScrollView:         { flex: 1 },
  chatEmptyHint:          { color: 'rgba(255,255,255,0.4)', fontSize: 12, fontStyle: 'italic', padding: 8 },
  chatMessage:            { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.4)', alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, marginBottom: 5, borderWidth: 0.5, borderColor: 'rgba(255,255,255,0.05)', flexWrap: 'wrap', maxWidth: '100%' },
  chatUser:               { color: '#FFBE0B', fontWeight: '900', fontSize: 13 },
  chatText:               { color: '#fff', fontSize: 13, fontWeight: '600', flex: 1 },

  heartOverlay:           { position: 'absolute', bottom: 10, right: 20, width: 60, height: 200, justifyContent: 'flex-end', alignItems: 'center' },
  floatingHeartEmoji:     { fontSize: 28, position: 'absolute' },

  footerWrap:             { paddingHorizontal: 15, width: '100%', zIndex: 30 },
  startLiveWrap:          { alignItems: 'center', marginBottom: 10 },
  startBtn:               { backgroundColor: '#FF006E', paddingHorizontal: 35, paddingVertical: 15, borderRadius: 25, flexDirection: 'row', alignItems: 'center', gap: 10 },
  startBtnText:           { color: '#fff', fontSize: 15, fontWeight: '900', letterSpacing: 1 },

  activeFooter:           { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actionHypeBtn:          { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  inputWrap:              { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 22, height: 44, justifyContent: 'center', paddingHorizontal: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  input:                  { color: '#fff', fontSize: 14, height: '100%' },
  sendBtn:                { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,150,255,0.8)', justifyContent: 'center', alignItems: 'center' },
  endLiveBtn:             { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FF006E', justifyContent: 'center', alignItems: 'center' },

  actionHighlightBtn:       { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  actionHighlightBtnActive: { backgroundColor: 'rgba(255,0,80,0.25)', borderColor: '#FF0050' },
  highlightStopSquare:      { width: 16, height: 16, borderRadius: 3, backgroundColor: '#fff' },
  highlightRecBadge:        { position: 'absolute', top: 0, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: '#FF0050', zIndex: 25 },
  highlightRecDot:          { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF0050' },
  highlightRecText:         { color: '#fff', fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'], letterSpacing: 0.5 },

  highlightHeaderTitle: { color: '#fff', fontSize: 15, fontWeight: '900', letterSpacing: 0.3 },
  highlightPreviewWrap: { flex: 1, marginHorizontal: 15, marginTop: 10, borderRadius: 22, overflow: 'hidden', backgroundColor: '#111' },
  captionInput:         { color: '#fff', fontSize: 14, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 14, marginHorizontal: 15, paddingHorizontal: 14, paddingVertical: 10, marginTop: 12, minHeight: 44, maxHeight: 90, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  targetRow:            { flexDirection: 'row', gap: 10, marginHorizontal: 15, marginTop: 10 },
  targetChip:           { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 10, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  targetChipOn:         { backgroundColor: 'rgba(255,0,110,0.22)', borderColor: '#FF006E' },
  targetText:           { color: '#9A9AA8', fontSize: 13, fontWeight: '800' },
  targetTextOn:         { color: '#fff' },
  highlightFooter:      { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 16, gap: 10 },
  discardBtn:           { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)', paddingVertical: 14, borderRadius: 22, gap: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  btnText:              { color: '#fff', fontSize: 15, fontWeight: '700' },
  postBtn:              { flex: 1.4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF006E', paddingVertical: 14, borderRadius: 22, gap: 8 },
  postBtnText:          { color: '#fff', fontSize: 15, fontWeight: '900' },
});