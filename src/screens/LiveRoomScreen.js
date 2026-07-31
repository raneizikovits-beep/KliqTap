// client/src/screens/LiveRoomScreen.js
// 🚀 V4.1 IMMERSIVE PRODUCTION: Full-bleed stage, real keyboard fix, gift combos,
// double-tap-to-heart, animated viewer count, Top Gifters rail, Host Controls.
//
// ⚠️ REQUIRED PROJECT-LEVEL CONFIG (cannot be fixed from inside this file):
// The "whole screen jumps up" bug is Android's native window-pan behavior
// (windowSoftInputMode="adjustPan", the RN/Expo default) fighting with this
// component's own keyboard handling — the two stack and over-compensate.
// Fix it once, in app.json:
//
//   "expo": { "android": { "softwareKeyboardLayoutMode": "resize" } }
//
// (bare workflow: set android:windowSoftInputMode="adjustResize" on the
// Activity in AndroidManifest.xml instead). Once set, Android natively
// resizes the window instead of panning it — that's why below we only
// apply JS keyboard padding on iOS. Android needs zero JS help once this
// flag is set correctly; adding JS padding on top of native pan is exactly
// what caused the double-jump you saw in the screenshots.
//
// KEY ARCHITECTURE: stage/header/action-rail are siblings OUTSIDE the
// keyboard-aware block, so they physically cannot move when the keyboard
// opens — only the chat+input block at the bottom does.

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Pressable, FlatList, TextInput,
  Image, KeyboardAvoidingView, Platform, Animated, SafeAreaView, Dimensions,
  Modal, Alert, LayoutAnimation, UIManager, Share
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { brand } from '../constants/data';
import { useAppStore } from '../store/useAppStore';
import { chatService } from '../store/chatService'; // 🐛 the real home of the socket — NOT useAppStore
import { createAgoraRtcEngine, ChannelProfileType, ClientRoleType, RtcSurfaceView } from 'react-native-agora';
import { fetchAPI } from '../store/api'; // ⭐️ אותו helper שכבר בשימוש ב-LiveDiscoveryScreen - מצרף auth נכון

// ⭐️ שולף טוקן RTC אמיתי מהשרת (במקום token: null) - השרת מייצר אותו בעזרת
// ה-App Certificate ששמור רק שם.
const fetchAgoraToken = async (channelName, isHost) => {
  return fetchAPI(`/agora/token?channelName=${encodeURIComponent(channelName)}&isHost=${isHost}`);
  // מחזיר ישירות { token, appId, expiresInSeconds }
};

// Enable smooth LayoutAnimation-based transitions on Android (iOS has it by default)
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
const animateNextLayout = () => LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);


const { width, height } = Dimensions.get('window');

const FALLBACK_HOST_AVATAR = 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=400&q=80';
// Co-hosts are populated ONLY from real WebRTC/socket state — no fake placeholder count.

// ─── 🎁 Gift Catalog (Matches Backend) ─────────────────────────
// rarity drives the card glow color in the gift panel
const GIFTS_CATALOG = [
  { id: 'ROSE',    name: 'Rose',       cost: 5,   emoji: '🌹', color: '#FF0050', rarity: 'common' },
  { id: 'BEER',    name: 'Cheers',     cost: 10,  emoji: '🍻', color: '#FFBE0B', rarity: 'common' },
  { id: 'CROWN',   name: 'Crown',      cost: 25,  emoji: '👑', color: '#FFD700', rarity: 'rare' },
  { id: 'CAR',     name: 'Sports Car', cost: 100, emoji: '🏎️', color: '#FF006E', rarity: 'epic' },
  { id: 'DIAMOND', name: 'Diamond',    cost: 500, emoji: '💎', color: '#00F5D4', rarity: 'legendary' },
];

const RARITY_GLOW = {
  common:    ['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.02)'],
  rare:      ['rgba(255,215,0,0.22)', 'rgba(255,215,0,0.04)'],
  epic:      ['rgba(255,0,110,0.28)', 'rgba(131,56,236,0.10)'],
  legendary: ['rgba(0,245,212,0.35)', 'rgba(131,56,236,0.15)'],
};

const formatDuration = (totalSeconds) => {
  const m = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const s = (totalSeconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};

// ─── Sub-components ─────────────────────────────────────────────

const LiveBadge = ({ pulseAnim }) => (
  <LinearGradient colors={['#FF2D55', '#FF6B35']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.liveBadge}>
    <Animated.View style={[styles.liveDot, { opacity: pulseAnim }]} />
    <Text style={styles.liveText}>LIVE</Text>
  </LinearGradient>
);

const ViewersBadge = ({ count, scaleAnim }) => (
  <Animated.View style={[styles.viewersBadge, { transform: [{ scale: scaleAnim }] }]}>
    <Ionicons name="eye" size={13} color="#fff" />
    <Text style={styles.viewersText}>{Math.max(0, count)}</Text>
  </Animated.View>
);

const DurationBadge = ({ seconds }) => (
  <View style={styles.viewersBadge}>
    <Ionicons name="time-outline" size={13} color="#fff" />
    <Text style={styles.viewersText}>{formatDuration(seconds)}</Text>
  </View>
);

const CoHostCircle = ({ coHost }) => (
  <View style={styles.coHostCircle}>
    {/* Future WebRTC <RTCView> goes here, replacing this static avatar once a real peer connection exists */}
    <Image source={{ uri: coHost.avatarUrl || 'https://i.pravatar.cc/150' }} style={styles.coHostImg} />
    {coHost.isMicMuted && <View style={styles.micMutedBadge}><Ionicons name="mic-off" size={10} color="#fff" /></View>}
  </View>
);

const TopGiftersStrip = ({ gifters }) => {
  if (!gifters?.length) return null;
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <View style={styles.topGiftersStrip}>
      {gifters.map((g, i) => (
        <View key={g.name + i} style={styles.topGifterChip}>
          <Text style={styles.topGifterMedal}>{medals[i]}</Text>
          <Image source={{ uri: g.avatar || `https://i.pravatar.cc/100?u=${g.name}` }} style={styles.topGifterAvatar} />
          <Text style={styles.topGifterName} numberOfLines={1}>{g.name}</Text>
        </View>
      ))}
    </View>
  );
};

// Trust & Safety Report
async function _submitSecurityReport(reportedId, reason) {
  if (!reportedId) return false;
  try {
    const token = useAppStore.getState?.()?.token;
    if (!token) return false;
    const resp = await fetch('https://api.kliqtap.com/security/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reportedId: String(reportedId), reason }),
    });
    return resp.ok;
  } catch { return false; }
}

const ChatMessage = React.memo(({ item, onReport }) => {
  if (item.type === 'system') {
    return (
      <View style={styles.systemMessageContainer}>
        <Ionicons name="sparkles" size={11} color="#00F5D4" style={{ marginRight: 4 }} />
        <Text style={styles.systemMessageText}>{item.text}</Text>
      </View>
    );
  }
  if (item.type === 'gift') {
    return (
      <View style={styles.giftMessageContainer}>
        <Text style={styles.giftMessageText}>
          <Text style={{ fontWeight: '900' }}>{item.username}</Text> sent {item.emoji} {item.giftName}
        </Text>
      </View>
    );
  }
  return (
    <TouchableOpacity
      style={styles.chatMessageRow}
      onLongPress={() => onReport && onReport(item.userId, item.username)}
      delayLongPress={400}
      activeOpacity={0.9}
    >
      <Image source={{ uri: item.avatarUrl || 'https://i.pravatar.cc/100?img=12' }} style={styles.chatAvatar} />
      <View style={styles.chatBubble}>
        <Text style={[styles.chatUser, item.isHost && { color: '#00F5D4' }]}>{item.username}</Text>
        <Text style={styles.chatText}>{item.text}</Text>
      </View>
    </TouchableOpacity>
  );
});

// Full-bleed stage — sits behind everything, absolute, never affected by keyboard.
// Until a real WebRTC/HLS video source is wired in, a static placeholder image reads
// as "demo". A very slow Ken-Burns breathing zoom is the same trick premium apps use
// for idle/placeholder art so the screen never feels frozen — remove once real video
// frames are flowing into this component (video should NOT have this animation).
const StageBackground = ({ isVideoOff, hostAvatar, isHost, cameraFacing, remoteHostUid }) => {
  const breatheAnim = useRef(new Animated.Value(1)).current;
  const [permission, requestPermission] = useCameraPermissions();

  useEffect(() => {
    if (isHost && !permission?.granted) {
      requestPermission();
    }
  }, [isHost, permission?.granted]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breatheAnim, { toValue: 1.06, duration: 9000, useNativeDriver: true }),
        Animated.timing(breatheAnim, { toValue: 1.0, duration: 9000, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);

  // ── HOST: real Agora local camera preview (web keeps using expo-camera — Agora's
  // native module doesn't exist on web, same class of gap as the old calling bug) ──
  if (isHost) {
    if (isVideoOff) {
      // Host chose to turn their camera off mid-broadcast — show their avatar instead of a black screen
      return (
        <View style={StyleSheet.absoluteFillObject}>
          <View style={styles.avatarOnlyBg}>
            <Image source={{ uri: hostAvatar }} style={styles.avatarOnlyBgImage} blurRadius={25} />
            <View style={styles.avatarGlow}>
              <Image source={{ uri: hostAvatar }} style={styles.hostAvatarLarge} />
            </View>
          </View>
          <LinearGradient colors={['rgba(0,0,0,0.75)', 'rgba(0,0,0,0.35)', 'transparent']} style={styles.stageTopGradient} />
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.92)']} style={styles.stageBottomGradient} />
        </View>
      );
    }
    if (Platform.OS !== 'web' && !permission?.granted) {
      // Waiting on the OS permission dialog / user denied it
      return (
        <View style={[StyleSheet.absoluteFillObject, styles.permissionWaitBg]}>
          <Ionicons name="camera-outline" size={40} color="rgba(255,255,255,0.5)" />
          <Text style={styles.permissionWaitText}>
            {permission?.canAskAgain === false ? 'Camera permission denied — enable it in Settings' : 'Waiting for camera permission…'}
          </Text>
        </View>
      );
    }
    return (
      <View style={StyleSheet.absoluteFillObject}>
        {Platform.OS === 'web' ? (
          <CameraView style={StyleSheet.absoluteFillObject} facing={cameraFacing} />
        ) : (
          // uid: 0 always means "my own local preview" in Agora, regardless of my real uid
          <RtcSurfaceView style={StyleSheet.absoluteFillObject} canvas={{ uid: 0 }} />
        )}
        <LinearGradient colors={['rgba(0,0,0,0.75)', 'rgba(0,0,0,0.35)', 'transparent']} style={styles.stageTopGradient} />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.92)']} style={styles.stageBottomGradient} />
      </View>
    );
  }

  // ── VIEWER: real Agora remote stream, once we actually know the host's uid
  // (arrives via the onUserJoined event — see the Agora useEffect below). Falls back
  // to the avatar placeholder on web, while the host isn't live yet, or if the host
  // has their camera off — never shows a blank/broken surface. ──
  const showAvatarFallback = isVideoOff || Platform.OS === 'web' || !remoteHostUid;
  return (
    <View style={StyleSheet.absoluteFillObject}>
      {showAvatarFallback ? (
        <View style={styles.avatarOnlyBg}>
          <Animated.Image source={{ uri: hostAvatar }} style={[styles.avatarOnlyBgImage, { transform: [{ scale: breatheAnim }] }]} blurRadius={25} />
          <View style={styles.avatarGlow}>
            <Image source={{ uri: hostAvatar }} style={styles.hostAvatarLarge} />
          </View>
        </View>
      ) : (
        <RtcSurfaceView style={StyleSheet.absoluteFillObject} canvas={{ uid: remoteHostUid }} />
      )}
      {/* Top gradient — keeps header legible over bright video */}
      <LinearGradient
        colors={['rgba(0,0,0,0.75)', 'rgba(0,0,0,0.35)', 'transparent']}
        style={styles.stageTopGradient}
      />
      {/* Bottom gradient — keeps chat legible, fades video into black */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.92)']}
        style={styles.stageBottomGradient}
      />
    </View>
  );
};

// Burst heart spawned exactly where the user double-tapped the stage (TikTok/BIGO signature gesture)
const TapBurstHeart = ({ x, y }) => {
  const scaleAnim = useRef(new Animated.Value(0)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim  = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scaleAnim, { toValue: 1, friction: 3, tension: 120, useNativeDriver: true }),
      Animated.timing(floatAnim, { toValue: -90, duration: 900, useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 0, duration: 700, delay: 300, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <Animated.Text
      style={[
        styles.tapBurstHeart,
        { left: x - 22, top: y - 22, opacity: fadeAnim, transform: [{ scale: scaleAnim }, { translateY: floatAnim }] },
      ]}
    >
      ❤️
    </Animated.Text>
  );
};

const HostInfoBar = ({ hostAvatar, hostName, isFollowing, onToggleFollow, isHost }) => (
  <View style={styles.hostInfoBar}>
    <View style={styles.hostAvatarRing}>
      <Image source={{ uri: hostAvatar }} style={styles.hostInfoAvatar} />
    </View>
    <Text style={styles.hostInfoName} numberOfLines={1}>@{hostName}</Text>
    {!isHost && (
      <TouchableOpacity
        style={[styles.followBtn, isFollowing && styles.followBtnActive]}
        onPress={onToggleFollow}
        activeOpacity={0.85}
      >
        {isFollowing ? (
          <Ionicons name="checkmark" size={14} color="#fff" />
        ) : (
          <>
            <Ionicons name="add" size={14} color="#0A0A0A" />
            <Text style={styles.followBtnText}>Follow</Text>
          </>
        )}
      </TouchableOpacity>
    )}
  </View>
);

const REACTION_EMOJIS = ['❤️', '🔥', '😂', '👏', '😮', '🎉'];

const ActionRail = ({ heartCount, onSendHeart, onOpenGift, onShare, onOpenReactionPicker, onOpenHeartsList }) => (
  <View style={styles.actionRail}>
    <TouchableOpacity style={styles.railBtn} onPress={onOpenGift} activeOpacity={0.8}>
      <LinearGradient colors={['#8338EC', '#C026D3']} style={styles.railBtnGradient}>
        <Ionicons name="gift" size={24} color="#fff" />
      </LinearGradient>
      <Text style={styles.railBtnLabel}>Gift</Text>
    </TouchableOpacity>

    <View style={styles.railBtn}>
      <TouchableOpacity
        onPress={() => onSendHeart()}
        onLongPress={onOpenReactionPicker}
        delayLongPress={350}
        activeOpacity={0.8}
      >
        <View style={[styles.railBtnGradient, { backgroundColor: 'rgba(255,255,255,0.15)' }]}>
          <Ionicons name="heart" size={24} color="#FF2D78" />
        </View>
      </TouchableOpacity>
      {/* Tapping the number specifically opens "who reacted" — like PostLikesModal, for live */}
      <TouchableOpacity onPress={onOpenHeartsList} hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}>
        <Text style={styles.railBtnLabel}>{heartCount > 999 ? `${(heartCount / 1000).toFixed(1)}k` : heartCount}</Text>
      </TouchableOpacity>
    </View>

    <TouchableOpacity style={styles.railBtn} onPress={onShare} activeOpacity={0.8}>
      <View style={[styles.railBtnGradient, { backgroundColor: 'rgba(255,255,255,0.15)' }]}>
        <Ionicons name="share-social" size={22} color="#fff" />
      </View>
      <Text style={styles.railBtnLabel}>Share</Text>
    </TouchableOpacity>
  </View>
);

const HostControlsBar = ({ isMicMuted, onToggleMic, isVideoOff, onToggleVideo, onFlipCamera, onEndLive }) => (
  <View style={styles.hostControlsBar}>
    <TouchableOpacity style={[styles.hostControlBtn, isMicMuted && styles.hostControlBtnMuted]} onPress={onToggleMic}>
      <Ionicons name={isMicMuted ? 'mic-off' : 'mic'} size={18} color="#fff" />
    </TouchableOpacity>
    <TouchableOpacity style={[styles.hostControlBtn, isVideoOff && styles.hostControlBtnMuted]} onPress={onToggleVideo}>
      <Ionicons name={isVideoOff ? 'videocam-off' : 'videocam'} size={18} color="#fff" />
    </TouchableOpacity>
    <TouchableOpacity style={styles.hostControlBtn} onPress={onFlipCamera}>
      <Ionicons name="camera-reverse" size={18} color="#fff" />
    </TouchableOpacity>
    <TouchableOpacity style={styles.hostControlBtn}>
      <Ionicons name="color-wand" size={18} color="#fff" />
    </TouchableOpacity>
    <TouchableOpacity style={styles.endLiveBtn} onPress={onEndLive}>
      <Text style={styles.endLiveBtnText}>End</Text>
    </TouchableOpacity>
  </View>
);

const QUICK_EMOJIS = ['❤️', '🔥', '😂', '👏', '😍', '🎉', '😮', '💯', '🙌', '😢', '👑', '💎', '🥳', '😎', '🤩', '💪'];

const BottomBar = ({ inputText, onChangeText, onSend, isEmojiBarOpen, onToggleEmojiBar, onPickEmoji }) => (
  <View>
    {isEmojiBarOpen && (
      <View style={styles.emojiBar}>
        {QUICK_EMOJIS.map(e => (
          <TouchableOpacity key={e} onPress={() => onPickEmoji(e)} style={styles.emojiBarBtn}>
            <Text style={styles.emojiBarEmoji}>{e}</Text>
          </TouchableOpacity>
        ))}
      </View>
    )}
    <View style={styles.bottomBar}>
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.chatInput} placeholder="Add a comment..." placeholderTextColor="rgba(255,255,255,0.5)"
          value={inputText} onChangeText={onChangeText} onSubmitEditing={onSend} returnKeyType="send"
        />
      </View>
      <TouchableOpacity style={styles.emojiToggleBtn} onPress={onToggleEmojiBar}>
        <Ionicons name={isEmojiBarOpen ? 'close' : 'happy-outline'} size={20} color="#fff" />
      </TouchableOpacity>
      <TouchableOpacity style={styles.sendBtn} onPress={onSend} disabled={!inputText.trim()}>
        <Ionicons name="send" size={18} color={inputText.trim() ? '#fff' : 'rgba(255,255,255,0.35)'} />
      </TouchableOpacity>
    </View>
  </View>
);

// ─── Floating Heart Animation ─────────────────────────────────────────────
const FloatingHeart = ({ emoji }) => {
  const floatAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim  = useRef(new Animated.Value(1)).current;
  const sideAnim  = useRef(new Animated.Value(Math.random() * 40 - 20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(floatAnim, { toValue: -300, duration: 2200, useNativeDriver: true }),
      Animated.timing(fadeAnim,  { toValue: 0, duration: 2200, delay: 600, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <Animated.Text style={[styles.floatingHeartEmoji, { transform: [{ translateY: floatAnim }, { translateX: sideAnim }], opacity: fadeAnim }]}>
      {emoji}
    </Animated.Text>
  );
};


// ─────────────────────────────────────────────
// Main Screen (LiveRoomScreen)
// ─────────────────────────────────────────────

export default function LiveRoomScreen({ roomId, roomName, zone, onClose, isHost: isHostProp }) {
  const { user, points } = useAppStore();

  // 🐛 ROOT-CAUSE FIX #2: turns out nothing anywhere in the app ever actually
  // CALLS connectSocket() — it's defined in chatSlice.js/socialSlice.js but
  // never invoked (no login-flow file calls it). So chatService.socket was
  // never being created in the first place, no matter how long anything
  // waited for it. This screen now triggers the connection itself if it
  // isn't already up, instead of passively hoping something else did it.
  const [socket, setSocket] = useState(chatService.socket || null);
  useEffect(() => {
    if (chatService.socket?.connected) { setSocket(chatService.socket); return; }

    // Actively kick off the connection — safe to call even if something else
    // already did; chatService.connect() no-ops if already connected as this user.
    useAppStore.getState().connectSocket?.();

    const interval = setInterval(() => {
      if (chatService.socket) {
        setSocket(chatService.socket);
        clearInterval(interval);
      }
    }, 300);
    // Give up after ~8s so this doesn't poll forever if auth/token is missing —
    // at that point connectSocket() itself would have already logged why it bailed.
    const timeout = setTimeout(() => clearInterval(interval), 8000);
    return () => { clearInterval(interval); clearTimeout(timeout); };
  }, []);

  // ─── State ────────────────────────────────
  const [messages, setMessages]         = useState([]);
  const [inputText, setInputText]       = useState('');
  const [isEmojiBarOpen, setIsEmojiBarOpen] = useState(false);
  const [viewersCount, setViewersCount] = useState(zone?.viewers || 1);
  const [elapsedSec, setElapsedSec]     = useState(0);
  const [isVideoOff, setIsVideoOff]     = useState(false);
  const [isMicMuted, setIsMicMuted]     = useState(false);
  const [cameraFacing, setCameraFacing] = useState('front');
  const [isFollowing, setIsFollowing]   = useState(!!zone?.isFollowing);
  const [heartCount, setHeartCount]     = useState(0);
  const [heartSenders, setHeartSenders] = useState([]); // 🆕 attribution list — who sent hearts
  const [isHeartsListOpen, setIsHeartsListOpen] = useState(false);
  const [isReactionPickerOpen, setIsReactionPickerOpen] = useState(false);

  // Hype & Gifts
  const [floatingHearts, setFloatingHearts] = useState([]);
  const [tapHearts, setTapHearts] = useState([]); // double-tap-to-heart bursts
  const [isGiftPanelOpen, setIsGiftPanelOpen] = useState(false);
  const [activeGiftDisplay, setActiveGiftDisplay] = useState(null); // { sender, emoji, name, combo }
  const [topGifters, setTopGifters] = useState([]);
  const [coHosts, setCoHosts] = useState([]); // real co-hosts only, empty until WebRTC co-hosting exists

  // Refs
  const flatListRef  = useRef(null);
  const pulseAnim    = useRef(new Animated.Value(1)).current;
  const giftScaleAnim = useRef(new Animated.Value(0)).current;
  const viewersScaleAnim = useRef(new Animated.Value(1)).current;
  const comboRef = useRef({ giftId: null, sender: null, count: 0, lastTime: 0 });
  const giftHideTimerRef = useRef(null);
  const lastTapRef = useRef(0);

  const resolvedHostId = zone?.hostId || zone?.host_id || null;
  const isHost = isHostProp ?? (resolvedHostId && user?.id ? resolvedHostId === user.id : false);

  // ─── Animations ─────────
  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 0.4, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1.0, duration: 800, useNativeDriver: true }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [pulseAnim]);

  // ─── Live Duration Timer ─────────
  useEffect(() => {
    const t = setInterval(() => setElapsedSec(s => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // ─── Viewer count "pop" whenever it changes (skip the very first render) ─────────
  const isFirstViewersRender = useRef(true);
  useEffect(() => {
    if (isFirstViewersRender.current) { isFirstViewersRender.current = false; return; }
    Animated.sequence([
      Animated.timing(viewersScaleAnim, { toValue: 1.3, duration: 120, useNativeDriver: true }),
      Animated.spring(viewersScaleAnim, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
  }, [viewersCount]);

  // ─── Real-Time Socket Connection ─────────
  useEffect(() => {
    if (!socket || !roomId) return;

    // Join Room
    socket.emit('join_live', { roomId, userId: user?.id, username: user?.username, userAvatar: user?.avatarUrl, isHost });

    // Viewers Sync
    socket.on('viewers_update', ({ action }) => {
      setViewersCount(prev => action === 'join' ? prev + 1 : Math.max(0, prev - 1));
    });

    // Chat — smooth slide/fade insert instead of a hard jump
    // 🆕 היסטוריית ההודעות האחרונות, נשלחת מהשרת רק אלינו בזמן ההצטרפות
    socket.on('chat_history', (history) => {
      if (Array.isArray(history) && history.length > 0) {
        animateNextLayout();
        setMessages(history);
      }
    });

    socket.on('live_message', (msg) => { animateNextLayout(); setMessages(prev => [...prev, msg]); });

    // System Join Message
    socket.on('live_user_joined', (data) => {
      animateNextLayout();
      setMessages(prev => [...prev, { id: Date.now().toString(), type: 'system', text: data.message || `${data.username} joined.` }]);
    });

    // 🆕 היסטוריית הלבבות, נשלחת מהשרת רק אלינו בזמן ההצטרפות — פותר את
    // "המונה מתאפס כשנכנסים מחדש" ומאכלס את רשימת "מי הגיב"
    socket.on('heart_history', (hearts) => {
      if (Array.isArray(hearts)) {
        setHeartCount(hearts.length);
        setHeartSenders(hearts);
      }
    });

    // Hype (Floating Hearts) — server now sends the real running total + who sent it
    socket.on('live_hype_received', (data) => {
      const id = Date.now().toString() + Math.random();
      setFloatingHearts(prev => [...prev, { id, emoji: data.emoji }]);
      // Sync from server's total when available (keeps all viewers consistent);
      // fall back to a local bump only if an older server build doesn't send it yet.
      setHeartCount(prev => typeof data.totalHearts === 'number' ? data.totalHearts : prev + 1);
      setHeartSenders(prev => [...prev, data]);
      setTimeout(() => setFloatingHearts(prev => prev.filter(h => h.id !== id)), 2500);
    });

    // 💥 Giant Gift Animation with COMBO multiplier (BIGO/TikTok-style) + Top Gifters + Chat log
    socket.on('live_gift_alert', (data) => {
      const giftDef = GIFTS_CATALOG.find(g => g.id === data.giftId);
      const now = Date.now();
      const prevCombo = comboRef.current;
      const isCombo = prevCombo.giftId === data.giftId && prevCombo.sender === data.senderName && (now - prevCombo.lastTime) < 2500;
      const nextCount = isCombo ? prevCombo.count + 1 : 1;
      comboRef.current = { giftId: data.giftId, sender: data.senderName, count: nextCount, lastTime: now };

      setActiveGiftDisplay({ sender: data.senderName, emoji: giftDef?.emoji || '🎁', name: giftDef?.name, combo: nextCount });

      // Only log the first hit of a combo to the chat feed — repeats update the overlay only, no chat spam
      if (!isCombo) {
        animateNextLayout();
        setMessages(prev => [...prev, {
          id: Date.now().toString() + Math.random(), type: 'gift',
          username: data.senderName, emoji: giftDef?.emoji || '🎁', giftName: giftDef?.name || 'a gift',
        }]);
      }

      // Update local top-gifters leaderboard (client-side aggregation, no backend change needed)
      setTopGifters(prev => {
        const cost = giftDef?.cost || 0;
        const existing = prev.find(g => g.name === data.senderName);
        const next = existing
          ? prev.map(g => g.name === data.senderName ? { ...g, total: g.total + cost } : g)
          : [...prev, { name: data.senderName, total: cost, avatar: data.senderAvatar }];
        return next.sort((a, b) => b.total - a.total).slice(0, 3);
      });

      if (giftHideTimerRef.current) clearTimeout(giftHideTimerRef.current);

      if (isCombo) {
        // Quick "pop" bump instead of a full re-entrance — feels like the combo is stacking
        Animated.sequence([
          Animated.timing(giftScaleAnim, { toValue: 1.15, duration: 110, useNativeDriver: true }),
          Animated.timing(giftScaleAnim, { toValue: 1, duration: 110, useNativeDriver: true }),
        ]).start();
      } else {
        Animated.spring(giftScaleAnim, { toValue: 1, friction: 4, tension: 40, useNativeDriver: true }).start();
      }

      giftHideTimerRef.current = setTimeout(() => {
        Animated.timing(giftScaleAnim, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => setActiveGiftDisplay(null));
      }, 2500);
    });

    // Host ended stream
    socket.on('stream_ended', () => {
      Alert.alert('Stream Ended', 'The broadcast has ended.', [{ text: 'OK', onPress: onClose }]);
    });

    return () => {
      socket.emit('leave_live', { roomId });
      socket.off('viewers_update');
      socket.off('chat_history');
      socket.off('live_message');
      socket.off('live_user_joined');
      socket.off('heart_history');
      socket.off('live_hype_received');
      socket.off('live_gift_alert');
      socket.off('stream_ended');
    };
  }, [socket, roomId, user, isHost]);

  // ─── Agora Engine (Live Video) ─────────
  // Kept as its own effect, independent from the socket one above — if Agora fails,
  // chat/hearts/gifts over the socket keep working, and vice versa.
  const agoraEngineRef = useRef(null);
  const [remoteHostUid, setRemoteHostUid] = useState(null);

  useEffect(() => {
    // Agora's native module doesn't exist on web — same class of gap as the old
    // WebRTC calling bug (silently broken instead of guarded). Skip it there.
    if (Platform.OS === 'web' || !roomId) return;

    let cancelled = false; // guards against setting state after an early unmount (fast nav away)

    const start = async () => {
      try {
        // ⭐️ טוקן אמיתי מהשרת - לא null. השרת גם מחזיר appId, כך שיש מקור אמת
        // אחד (השרת) במקום לסמוך על שני מקומות שיהיו מסונכרנים (client env + server secret).
        const { token, appId } = await fetchAgoraToken(roomId, isHost);
        if (cancelled) return;

        const engine = createAgoraRtcEngine();
        agoraEngineRef.current = engine;

        engine.registerEventHandler({
          // uid here is a real number Agora assigns per participant — this is how a
          // viewer learns WHICH uid to render, it's never safe to assume uid 0 for "the host".
          onUserJoined: (_connection, uid) => setRemoteHostUid(uid),
          onUserOffline: (_connection, uid) => setRemoteHostUid(prev => (prev === uid ? null : prev)),
          onError: (err, msg) => { if (__DEV__) console.warn('[Agora] error:', err, msg); },
          // ⭐️ הטוקן פג אחרי שעה (ראה TOKEN_EXPIRATION_SECONDS בשרת) - בלי handler
          // כאן, שידור ארוך ינותק בשקט. renewToken עם טוקן טרי פותר את זה בלי לצאת מהערוץ.
          onTokenPrivilegeWillExpire: async () => {
            try {
              const fresh = await fetchAgoraToken(roomId, isHost);
              agoraEngineRef.current?.renewToken(fresh.token);
            } catch (e) {
              if (__DEV__) console.warn('[Agora] token renew failed:', e);
            }
          },
        });

        engine.initialize({
          appId: appId || process.env.EXPO_PUBLIC_AGORA_APP_ID,
          channelProfile: ChannelProfileType.ChannelProfileLiveBroadcasting,
        });
        engine.enableVideo();
        engine.setClientRole(isHost ? ClientRoleType.ClientRoleBroadcaster : ClientRoleType.ClientRoleAudience);
        if (isHost) engine.startPreview();

        engine.joinChannel(token, roomId, 0, {
          clientRoleType: isHost ? ClientRoleType.ClientRoleBroadcaster : ClientRoleType.ClientRoleAudience,
        });
      } catch (e) {
        if (__DEV__) console.error('[Agora] init failed:', e);
      }
    };

    start();

    return () => {
      cancelled = true;
      const engine = agoraEngineRef.current;
      if (engine) {
        try { engine.leaveChannel(); } catch (e) {}
        try { engine.release(); } catch (e) {}
      }
      agoraEngineRef.current = null;
      setRemoteHostUid(null);
    };
  }, [roomId, isHost]);

  const hostAvatar = useMemo(() => zone?.img || zone?.image_url || FALLBACK_HOST_AVATAR, [zone]);
  const hostName = useMemo(() => zone?.hostName || 'KliqHost', [zone]);

  // "Who reacted" list — aggregated per user (like PostLikesModal), newest first
  const aggregatedHeartSenders = useMemo(() => {
    const byUser = new Map();
    for (const h of heartSenders) {
      const key = h.userId || h.username;
      const existing = byUser.get(key);
      if (existing) {
        existing.count += 1;
        existing.lastEmoji = h.emoji;
        existing.timestamp = h.timestamp;
      } else {
        byUser.set(key, { userId: h.userId, username: h.username || 'Someone', avatarUrl: h.avatarUrl, count: 1, lastEmoji: h.emoji, timestamp: h.timestamp });
      }
    }
    return Array.from(byUser.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }, [heartSenders]);
  // Real co-hosts only — empty until WebRTC co-hosting is actually wired up.
  // TODO: populate via 'cohost_request_received' / accept flow + webrtc_* signaling events already in live.gateway.ts

  // ─── Actions ─────────────────────────

  // Shared by the text input's Send button AND the quick-emoji bar — both are
  // "send a chat message", they just differ in what text they send.
  const sendChatText = useCallback((text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!socket || !socket.connected) {
      Alert.alert('Not connected', 'Live connection isn\'t active — try reopening the room.');
      return;
    }
    socket.emit('send_live_message', {
      roomId,
      userId: user?.id,
      username: user?.username,
      avatarUrl: user?.avatarUrl,
      text: trimmed,
      isHost,
    });
  }, [socket, roomId, user, isHost]);

  const handleSendMessage = useCallback(() => {
    sendChatText(inputText);
    setInputText('');
  }, [inputText, sendChatText]);

  // 🐛 FIX: quick-emoji taps used to just insert the emoji into the text field,
  // requiring a separate tap on Send — which read as "it doesn't really send".
  // Now each tap sends immediately, and the bar stays open for rapid taps.
  const handleQuickEmoji = useCallback((emoji) => {
    sendChatText(emoji);
  }, [sendChatText]);

  const handleSendHeart = useCallback((emoji = '❤️') => {
    if (!socket || !socket.connected) {
      Alert.alert('Not connected', 'Live connection isn\'t active — try reopening the room.');
      return;
    }
    // A tap always sends the same consistent heart. Long-pressing the rail
    // button opens a small reaction picker (see REACTION_EMOJIS) that calls
    // this same function with a different emoji — variety is opt-in, not random.
    socket.emit('live_hype', { roomId, userId: user?.id, username: user?.username, avatarUrl: user?.avatarUrl, emoji });
  }, [socket, roomId, user]);

  // Double-tap anywhere on the stage to send a heart burst at that exact spot (TikTok/BIGO gesture)
  const handleStageTap = useCallback((evt) => {
    const now = Date.now();
    const { locationX, locationY } = evt.nativeEvent;
    if (now - lastTapRef.current < 300) {
      handleSendHeart();
      const id = now.toString() + Math.random();
      setTapHearts(prev => [...prev, { id, x: locationX, y: locationY }]);
      setTimeout(() => setTapHearts(prev => prev.filter(h => h.id !== id)), 1000);
      lastTapRef.current = 0; // reset so a triple-tap doesn't chain into another double-tap
    } else {
      lastTapRef.current = now;
    }
  }, [handleSendHeart]);

  const handleSendGift = async (gift) => {
    setIsGiftPanelOpen(false);

    if (!resolvedHostId) {
      Alert.alert('Cannot send gift', 'This room has no identified host yet — try again in a moment.');
      return;
    }

    // Check local balance before hitting server
    if (points < gift.cost) {
      Alert.alert('Not Enough Points', `You need ${gift.cost} PTS to send a ${gift.name}.`);
      return;
    }

    // Emit event. The server (LiveGateway) handles the actual PointsService deduction.
    socket.emit('send_live_gift', {
      roomId,
      senderId: user?.id,
      senderName: user?.username,
      hostId: resolvedHostId, // real host id, now persisted server-side via host_id
      giftId: gift.id,
      cost: gift.cost,
    });
  };

  const handleToggleFollow = useCallback(() => {
    // Optimistic UI toggle. TODO: wire to real follow API / socket event once backend endpoint exists.
    setIsFollowing(prev => !prev);
  }, []);

  const handleShare = useCallback(async () => {
    // ✅ REAL implementation now — react-native's built-in Share API, no extra
    // dependency needed. Opens the OS share sheet (WhatsApp/Messages/etc).
    // Deep link uses your app.json "scheme": "kliqtap" — confirm your linking
    // config actually routes kliqtap://live/:roomId to this screen with isHost=false;
    // I don't have your linking/navigation setup so I can't verify that part.
    try {
      await Share.share({
        message: `Come watch ${hostName} live on KliqTap! kliqtap://live/${roomId}`,
      });
    } catch (err) {
      // user dismissed the share sheet — not an error worth surfacing
    }
  }, [hostName, roomId]);

  const handleToggleMic = useCallback(() => {
    setIsMicMuted(prev => !prev);
    // TODO: mute local WebRTC audio track
  }, []);

  const handleToggleVideo = useCallback(() => {
    setIsVideoOff(prev => !prev);
    // TODO: disable local WebRTC video track
  }, []);

  const handleFlipCamera = useCallback(() => {
    setCameraFacing(prev => (prev === 'front' ? 'back' : 'front'));
    // Note: this now really flips the local expo-camera preview.
    // TODO: once WebRTC is wired, also flip the track being sent to viewers.
  }, []);

  const handleEndLive = useCallback(() => {
    Alert.alert('End Live', 'Are you sure you want to end this broadcast?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Live', style: 'destructive', onPress: () => {
          socket?.emit('end_live', { roomId });
          onClose && onClose();
        }
      },
    ]);
  }, [socket, roomId, onClose]);

  // 🐛 FIX: the X button used to just call onClose() directly for EVERYONE,
  // including the host — closing the UI while leaving the room "live" in the
  // DB forever (no one was broadcasting, but it still showed as online).
  // For a host, X now goes through the exact same confirm-and-end flow as the
  // "End" button. (The disconnect-based server fix above also now catches
  // app kills/crashes/network loss — this covers the deliberate in-app tap.)
  const handleClosePress = useCallback(() => {
    if (isHost) {
      handleEndLive();
    } else {
      onClose && onClose();
    }
  }, [isHost, handleEndLive, onClose]);

  const handleReportInRoom = useCallback((userId, userName) => {
    if (!userId) return;
    Alert.alert(`Report ${userName || 'User'}`, 'Why are you reporting this person?', [
      { text: 'Cancel', style: 'cancel' },
      { text: '😤 Harassment / threats', onPress: async () => { await _submitSecurityReport(userId, 'harassment'); Alert.alert('✅ Reported'); } },
      { text: '🔞 Inappropriate content', onPress: async () => { await _submitSecurityReport(userId, 'inappropriate_content'); Alert.alert('✅ Reported'); } },
    ]);
  }, []);

  const handleMoreMenu = useCallback(() => {
    if (isHost) {
      Alert.alert('Live Options', undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Invite Co-Host', onPress: () => {} },
        { text: 'End Live', style: 'destructive', onPress: handleEndLive },
      ]);
    } else {
      Alert.alert('Options', undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: '🚩 Report this Live', onPress: () => handleReportInRoom(zone?.hostId, hostName) },
      ]);
    }
  }, [isHost, handleEndLive, handleReportInRoom, zone, hostName]);

  return (
    <SafeAreaView style={styles.container}>
      {/* Full-bleed stage — OUTSIDE the KeyboardAvoidingView so it never shifts */}
      <StageBackground isVideoOff={isVideoOff} hostAvatar={hostAvatar} isHost={isHost} cameraFacing={cameraFacing} remoteHostUid={remoteHostUid} />

      {/* Invisible full-screen tap layer for double-tap-to-heart. Rendered right after the
          stage and before every other control, so real buttons still win their own taps —
          this layer only ever catches taps on empty video space. */}
      <Pressable style={StyleSheet.absoluteFillObject} onPress={handleStageTap} />
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        {tapHearts.map(h => <TapBurstHeart key={h.id} x={h.x} y={h.y} />)}
      </View>

      {/* ── BOTTOM: CHAT + CONTROLS + INPUT ───────────────
          🐛 FIX: this used to render AFTER the header/rail/close buttons. zIndex
          alone doesn't reliably win on every Android device/RN version — the
          later-rendered sibling can still swallow touches for buttons under it
          even with a lower zIndex. Rendering this block FIRST guarantees the
          header/rail/close/gift buttons below are painted last (topmost) and
          always receive their own taps, regardless of zIndex.
          iOS needs KeyboardAvoidingView (it never auto-resizes the window).
          Android must NOT get extra JS padding here — once app.json has
          softwareKeyboardLayoutMode: "resize" (see top-of-file note) AND the
          app has been rebuilt (not just reloaded — this is a native setting),
          the OS already resizes the window and this View naturally ends up
          sitting right above the keyboard for free. */}
      <KeyboardAvoidingView
        style={styles.bottomKeyboardSection}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.heartOverlay} pointerEvents="none">
          {floatingHearts.map(h => <FloatingHeart key={h.id} emoji={h.emoji} />)}
        </View>

        <View style={styles.chatContainer}>
          <FlatList
            ref={flatListRef} data={messages} keyExtractor={item => item.id}
            showsVerticalScrollIndicator={false} contentContainerStyle={styles.chatListContent}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
            renderItem={({ item }) => <ChatMessage item={item} onReport={handleReportInRoom} />}
          />
        </View>

        {isHost && (
          <HostControlsBar
            isMicMuted={isMicMuted} onToggleMic={handleToggleMic}
            isVideoOff={isVideoOff} onToggleVideo={handleToggleVideo}
            onFlipCamera={handleFlipCamera} onEndLive={handleEndLive}
          />
        )}

        <BottomBar
          inputText={inputText} onChangeText={setInputText} onSend={handleSendMessage}
          isEmojiBarOpen={isEmojiBarOpen} onToggleEmojiBar={() => setIsEmojiBarOpen(p => !p)}
          onPickEmoji={handleQuickEmoji}
        />
      </KeyboardAvoidingView>

      {/* ── HEADER (fixed, always on top) ──────────────── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <LiveBadge pulseAnim={pulseAnim} />
          <ViewersBadge count={viewersCount} scaleAnim={viewersScaleAnim} />
          <DurationBadge seconds={elapsedSec} />
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.iconButton} onPress={handleMoreMenu}>
            <Ionicons name="ellipsis-horizontal" size={20} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton} onPress={handleClosePress}>
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── HOST INFO + CO-HOSTS + TOP GIFTERS (fixed) ──── */}
      <View style={styles.upperInfoStack} pointerEvents="box-none">
        <HostInfoBar
          hostAvatar={hostAvatar} hostName={hostName} isHost={isHost}
          isFollowing={isFollowing} onToggleFollow={handleToggleFollow}
        />
        {coHosts.length > 0 && (
          <View style={styles.coHostRow}>
            {coHosts.map((ch) => <CoHostCircle key={ch.id} coHost={ch} />)}
          </View>
        )}
        <TopGiftersStrip gifters={topGifters} />
      </View>

      {/* ── RIGHT ACTION RAIL (fixed) ───────────────────── */}
      <ActionRail
        heartCount={heartCount} onSendHeart={handleSendHeart} onOpenGift={() => setIsGiftPanelOpen(true)} onShare={handleShare}
        onOpenReactionPicker={() => setIsReactionPickerOpen(true)}
        onOpenHeartsList={() => setIsHeartsListOpen(true)}
      />

      {/* 💥 GIANT GIFT OVERLAY — shows a growing xN combo badge on repeat sends 💥 */}
      {activeGiftDisplay && (
        <Animated.View style={[styles.giantGiftOverlay, { transform: [{ scale: giftScaleAnim }] }]} pointerEvents="none">
          <LinearGradient colors={['rgba(255,0,110,0.85)', 'rgba(131,56,236,0.85)']} style={styles.giantGiftGlow}>
            <Text style={styles.giantGiftEmoji}>{activeGiftDisplay.emoji}</Text>
            <Text style={styles.giantGiftText}>{activeGiftDisplay.sender} sent a {activeGiftDisplay.name}!</Text>
            {activeGiftDisplay.combo > 1 && (
              <View style={styles.comboBadge}>
                <Text style={styles.comboBadgeText}>x{activeGiftDisplay.combo}</Text>
              </View>
            )}
          </LinearGradient>
        </Animated.View>
      )}

      {/* ── GIFT SHOP PANEL ─────────────────── */}
      <Modal visible={isGiftPanelOpen} transparent animationType="slide">
        <TouchableOpacity style={styles.modalBg} activeOpacity={1} onPress={() => setIsGiftPanelOpen(false)}>
          <View style={styles.giftPanel}>
            <View style={styles.giftPanelHandle} />
            <Text style={styles.giftPanelTitle}>Send a Gift</Text>
            <Text style={styles.myPoints}>Your Balance: <Text style={{ color: '#00F5D4' }}>{points.toLocaleString()} PTS</Text></Text>

            <View style={styles.giftsGrid}>
              {GIFTS_CATALOG.map(gift => (
                <TouchableOpacity key={gift.id} onPress={() => handleSendGift(gift)} activeOpacity={0.8} style={styles.giftCardWrap}>
                  <LinearGradient colors={RARITY_GLOW[gift.rarity]} style={styles.giftCard}>
                    <Text style={styles.giftCardEmoji}>{gift.emoji}</Text>
                    <Text style={styles.giftCardName}>{gift.name}</Text>
                    <View style={styles.costRow}>
                      <Ionicons name="flash" size={12} color={gift.color} />
                      <Text style={[styles.giftCardPrice, { color: gift.color }]}>{gift.cost}</Text>
                    </View>
                  </LinearGradient>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* ── REACTION PICKER — opens on long-press of the heart button ── */}
      <Modal visible={isReactionPickerOpen} transparent animationType="fade">
        <TouchableOpacity style={styles.reactionModalBg} activeOpacity={1} onPress={() => setIsReactionPickerOpen(false)}>
          <View style={styles.reactionPicker}>
            {REACTION_EMOJIS.map(emoji => (
              <TouchableOpacity
                key={emoji}
                style={styles.reactionPickerBtn}
                onPress={() => { handleSendHeart(emoji); setIsReactionPickerOpen(false); }}
              >
                <Text style={styles.reactionPickerEmoji}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* ── "WHO REACTED" LIST — tap the heart count, same pattern as PostLikesModal ── */}
      <Modal visible={isHeartsListOpen} transparent animationType="slide" onRequestClose={() => setIsHeartsListOpen(false)}>
        <View style={styles.modalBg}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setIsHeartsListOpen(false)} />
          <View style={styles.heartsListSheet}>
            <View style={styles.giftPanelHandle} />
            <Text style={styles.giftPanelTitle}>Reactions</Text>
            <Text style={styles.myPoints}>{heartCount} total</Text>
            <FlatList
              data={aggregatedHeartSenders}
              keyExtractor={(item, i) => String(item.userId || item.username || i)}
              contentContainerStyle={{ paddingBottom: 30 }}
              ListEmptyComponent={<Text style={styles.emptyHeartsText}>No reactions yet — be the first ❤️</Text>}
              renderItem={({ item }) => (
                <View style={styles.heartsListRow}>
                  <Image source={{ uri: item.avatarUrl || `https://i.pravatar.cc/100?u=${item.username}` }} style={styles.heartsListAvatar} />
                  <Text style={styles.heartsListName} numberOfLines={1}>{item.username}</Text>
                  <Text style={styles.heartsListEmoji}>{item.lastEmoji}</Text>
                  {item.count > 1 && <Text style={styles.heartsListCount}>x{item.count}</Text>}
                </View>
              )}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─────────────────────────────────────────────
// StyleSheet
// ─────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0A0A0A' },

  // ── Full-bleed stage ──
  videoBackground: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%', resizeMode: 'cover' },
  avatarOnlyBg: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#111' },
  avatarOnlyBgImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%', resizeMode: 'cover', opacity: 0.5 },
  avatarGlow: { width: 140, height: 140, borderRadius: 70, borderWidth: 3, borderColor: brand?.blue || '#8338EC', justifyContent: 'center', alignItems: 'center', shadowColor: brand?.blue || '#8338EC', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.9, shadowRadius: 25, elevation: 10 },
  permissionWaitBg: { backgroundColor: '#111', justifyContent: 'center', alignItems: 'center', gap: 12, paddingHorizontal: 40 },
  permissionWaitText: { color: 'rgba(255,255,255,0.7)', fontSize: 13, textAlign: 'center', fontWeight: '600' },
  hostAvatarLarge: { width: 128, height: 128, borderRadius: 64 },
  stageTopGradient: { position: 'absolute', top: 0, left: 0, right: 0, height: 180 },
  stageBottomGradient: { position: 'absolute', bottom: 0, left: 0, right: 0, height: height * 0.5 },

  // ── Header ──
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: Platform.OS === 'android' ? 40 : 10, paddingBottom: 6, zIndex: 10, position: 'absolute', top: 0, width: '100%' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },

  liveBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 15 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff', marginRight: 6 },
  liveText: { color: '#fff', fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  viewersBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 15, gap: 5 },
  viewersText: { color: '#fff', fontWeight: 'bold', fontSize: 12 },

  // ── Host info / co-hosts / top gifters ──
  upperInfoStack: { position: 'absolute', top: Platform.OS === 'android' ? 84 : 54, left: 16, right: 90, zIndex: 8, gap: 10 },
  hostInfoBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.35)', alignSelf: 'flex-start', borderRadius: 22, paddingRight: 10, paddingVertical: 4, paddingLeft: 4, gap: 8 },
  hostAvatarRing: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: '#FF2D78', justifyContent: 'center', alignItems: 'center' },
  hostInfoAvatar: { width: 30, height: 30, borderRadius: 15 },
  hostInfoName: { color: '#fff', fontSize: 13, fontWeight: '700', maxWidth: 120 },
  followBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#00F5D4', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4, gap: 2 },
  followBtnActive: { backgroundColor: 'rgba(255,255,255,0.2)' },
  followBtnText: { color: '#0A0A0A', fontSize: 11, fontWeight: '900' },

  coHostRow: { flexDirection: 'row', gap: 10 },
  coHostCircle: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: 'rgba(255,255,255,0.25)', backgroundColor: '#111', justifyContent: 'center', alignItems: 'center' },
  coHostImg: { width: 42, height: 42, borderRadius: 21 },
  micMutedBadge: { position: 'absolute', bottom: -4, right: -4, backgroundColor: '#FF3B30', width: 18, height: 18, borderRadius: 9, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#0A0A0A' },

  topGiftersStrip: { flexDirection: 'row', gap: 8 },
  topGifterChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 14, paddingHorizontal: 8, paddingVertical: 4, gap: 4, maxWidth: 110 },
  topGifterMedal: { fontSize: 12 },
  topGifterAvatar: { width: 18, height: 18, borderRadius: 9 },
  topGifterName: { color: '#fff', fontSize: 10, fontWeight: '700', flexShrink: 1 },

  // ── Right action rail ──
  actionRail: { position: 'absolute', right: 12, bottom: height * 0.32, zIndex: 8, alignItems: 'center', gap: 18 },
  railBtn: { alignItems: 'center', gap: 4 },
  railBtnGradient: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center' },
  railBtnLabel: { color: '#fff', fontSize: 11, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },

  // ── Chat ──
  chatContainer: { maxHeight: height * 0.28, paddingHorizontal: 15, zIndex: 2 },
  chatListContent: { paddingVertical: 10 },
  chatMessageRow: { flexDirection: 'row', marginBottom: 10, alignItems: 'flex-start', paddingRight: 60 },
  chatAvatar: { width: 28, height: 28, borderRadius: 14, marginRight: 8 },
  chatBubble: { backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderTopLeftRadius: 4, flexShrink: 1 },
  chatUser: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '700', marginBottom: 2 },
  chatText: { color: '#fff', fontSize: 14, lineHeight: 18 },
  systemMessageContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0, 245, 212, 0.1)', alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: 'rgba(0, 245, 212, 0.3)' },
  systemMessageText: { color: '#00F5D4', fontSize: 12, fontWeight: '800' },
  giftMessageContainer: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,0,110,0.15)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: 'rgba(255,0,110,0.3)' },
  giftMessageText: { color: '#FF7EB6', fontSize: 12, fontWeight: '700' },

  // ── Bottom keyboard-aware section ──
  bottomKeyboardSection: { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 6 },

  // ── Bottom bar ──
  bottomBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingTop: 8, paddingBottom: Platform.OS === 'ios' ? 20 : 12, gap: 10 },
  inputContainer: { flex: 1, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 25, height: 44, justifyContent: 'center', paddingHorizontal: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  chatInput: { color: '#fff', fontSize: 14, height: '100%' },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FF006E', justifyContent: 'center', alignItems: 'center' },
  emojiToggleBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
  emojiBar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', backgroundColor: 'rgba(0,0,0,0.4)', paddingVertical: 10, paddingHorizontal: 8, marginHorizontal: 15, borderRadius: 20, marginBottom: 6, maxHeight: 110 },
  emojiBarBtn: { padding: 4 },
  emojiBarEmoji: { fontSize: 26 },

  // ── Host controls ──
  hostControlsBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingTop: 6, gap: 10 },
  hostControlBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
  hostControlBtnMuted: { backgroundColor: 'rgba(255,59,48,0.35)' },
  endLiveBtn: { marginLeft: 'auto', backgroundColor: '#FF3B30', paddingHorizontal: 16, height: 38, borderRadius: 19, justifyContent: 'center', alignItems: 'center' },
  endLiveBtnText: { color: '#fff', fontWeight: '900', fontSize: 13 },

  // ── Hype Overlay ──
  heartOverlay: { position: 'absolute', bottom: 60, right: 65, width: 60, height: 300, justifyContent: 'flex-end', alignItems: 'center' },
  floatingHeartEmoji: { fontSize: 36, position: 'absolute' },
  tapBurstHeart: { position: 'absolute', fontSize: 44 },

  // ── Giant Gift Overlay ──
  giantGiftOverlay: { position: 'absolute', top: '25%', alignSelf: 'center', zIndex: 100 },
  giantGiftGlow: { padding: 36, borderRadius: 30, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  giantGiftEmoji: { fontSize: 110, marginBottom: 10 },
  comboBadge: { position: 'absolute', top: -6, right: -6, backgroundColor: '#FFD700', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 2, borderColor: '#fff' },
  comboBadgeText: { color: '#0A0A0A', fontWeight: '900', fontSize: 14 },
  giantGiftText: { color: '#fff', fontSize: 20, fontWeight: '900', textAlign: 'center', textShadowColor: '#000', textShadowRadius: 10 },

  // ── Gift Panel ──
  modalBg: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  giftPanel: { backgroundColor: '#141118', borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 25, paddingTop: 12, minHeight: 380, borderWidth: 1, borderColor: '#2A2530' },
  giftPanelHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)', alignSelf: 'center', marginBottom: 14 },
  giftPanelTitle: { color: '#fff', fontSize: 20, fontWeight: '900', textAlign: 'center', marginBottom: 4 },
  myPoints: { color: 'rgba(255,255,255,0.6)', textAlign: 'center', fontSize: 13, fontWeight: '700', marginBottom: 20 },
  giftsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },

  // Reaction picker (long-press)
  reactionModalBg: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 220 },
  reactionPicker: { flexDirection: 'row', backgroundColor: 'rgba(20,17,24,0.97)', borderRadius: 30, paddingHorizontal: 10, paddingVertical: 10, gap: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  reactionPickerBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  reactionPickerEmoji: { fontSize: 28 },

  // "Who reacted" list
  heartsListSheet: { backgroundColor: '#141118', borderTopLeftRadius: 30, borderTopRightRadius: 30, padding: 25, paddingTop: 12, height: '55%', borderWidth: 1, borderColor: '#2A2530' },
  heartsListRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 10 },
  heartsListAvatar: { width: 38, height: 38, borderRadius: 19 },
  heartsListName: { flex: 1, color: '#fff', fontSize: 14, fontWeight: '700' },
  heartsListEmoji: { fontSize: 18 },
  heartsListCount: { color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: '800', marginLeft: 4 },
  emptyHeartsText: { color: 'rgba(255,255,255,0.5)', textAlign: 'center', marginTop: 40, fontSize: 14 },
  giftCardWrap: { width: '28%' },
  giftCard: { paddingVertical: 15, borderRadius: 18, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  giftCardEmoji: { fontSize: 38, marginBottom: 8 },
  giftCardName: { color: '#fff', fontSize: 12, fontWeight: '800' },
  costRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 4 },
  giftCardPrice: { fontSize: 12, fontWeight: '900' },
});