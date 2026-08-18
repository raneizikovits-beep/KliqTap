// client/src/components/modals/PostCommentsModal.js
// ═══════════════════════════════════════════════════════════════════════════════
//  🏆 KLIQTAP — COMMENTS MODAL v6.1 (PERSIST + EDIT + DELETE + MODERN UI)
//  • Optimistic UI: changes appear instantly, sync to server in background
//  • Full edit/delete: swipe-to-reveal actions on each comment
//  • Persistent: comments survive refresh because they live on the server
//  • Beautiful: glassmorphism bubbles, animated reactions, smooth keyboards
//
//  [V6.1 — Engineering Audit Fixes]:
//  [FIX HIGH] handleSubmit's CREATE branch had a "replace temp comment with
//             real one from store" block that read `currentPost` from a stale
//             closure — `currentPost?.comments` inside that block was captured
//             when handleSubmit was created, BEFORE the new comment existed,
//             not a fresh read after fetchActivePulses() resolved. The result:
//             right after posting (on any post that already had other
//             comments), the user's own just-submitted comment would visibly
//             disappear for a moment before the existing sync useEffect
//             (which correctly reacts to fresh currentPost.comments) caught up
//             and restored it — a real, visible flicker on every comment post.
//             Removed the redundant, buggy block entirely; the EDIT branch
//             right below it never had this problem because it already just
//             trusts the optimistic update + the sync effect, exactly as it
//             should. CREATE now does the same.
//  [FIX MEDIUM] `isDark = userSettings?.darkMode !== false` — inverted vs. the
//             `=== true` convention used consistently everywhere else in this
//             codebase. This meant the modal defaulted to DARK mode whenever
//             userSettings/darkMode was undefined (e.g. brand-new users,
//             settings not yet loaded) — while every other screen in the app
//             would correctly default to light mode in that same scenario.
//  [FIX LOW]  Removed `const { width: W } = Dimensions.get('window');` —
//             confirmed unused anywhere in this file (unlike sibling files
//             where this exact pattern was used in styles/positioning).
//
//  [Architectural note, not auto-fixed]: This is now the THIRD independent
//  comments-modal implementation found across this codebase audit
//  (CommentsSheet.js, CommentsView in SheetViews.js, and this file). This one
//  is the most sophisticated (swipe gestures, haptics, optimistic create/edit/
//  delete). Worth consolidating onto one canonical implementation eventually.
//  [Verification note, not auto-fixed]: createComment/editComment are called
//  here with a 4th "store id" argument, and deleteComment with a 3rd, that
//  other audited files calling the same actions don't pass. Couldn't verify
//  against socialSlice.js (not available in any session) whether these extra
//  arguments are actually used as intended.
// ═══════════════════════════════════════════════════════════════════════════════

import React, {
  useState, useEffect, useCallback, useRef, useMemo,
} from 'react';
import {
  Modal, View, Text, ScrollView, TextInput, TouchableOpacity,
  TouchableWithoutFeedback, StyleSheet, KeyboardAvoidingView, Platform,
  Image, Alert, ActivityIndicator, Animated, PanResponder, RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { brand } from '../../constants/data';
import { useAppStore } from '../../store/useAppStore';
import { trackEvent } from '../../utils/analytics';

// AsyncStorage לשמירת replyToId שהשרת לא תמיד מחזיר
let AsyncStorage;
try {
  AsyncStorage = require('@react-native-async-storage/async-storage').default;
} catch (_) {
  AsyncStorage = null;
}

const IS_IOS = Platform.OS === 'ios';

// ─── Haptics (optional) ───────────────────────────────────────────────────────
let Haptics;
try {
  Haptics = require('expo-haptics');
} catch (_) {
  Haptics = {
    ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
    NotificationFeedbackType: { Success: 'success', Error: 'error' },
    impactAsync: () => Promise.resolve(),
    notificationAsync: () => Promise.resolve(),
    selectionAsync: () => Promise.resolve(),
  };
}
// ─── Trust & Safety helper ─────────────────────────────────────────────────
async function _submitSecurityReport(reportedId, reason) {
  if (!reportedId) return false;
  try {
    const token = (await import('../../store/useAppStore')).useAppStore.getState?.()?.token;
    if (!token) return false;
    const resp = await fetch('https://api.kliqtap.com/security/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reportedId: String(reportedId), reason }),
    });
    return resp.ok;
  } catch { return false; }
}
// ───────────────────────────────────────────────────────────────────────────

const haptic = (k = 'light') => {
  try {
    if (k === 'light')   return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (k === 'medium')  return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (k === 'success') return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (k === 'error')   return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    if (k === 'select')  return Haptics.selectionAsync();
  } catch (_) {}
  return Promise.resolve();
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const formatTimeAgo = (ts) => {
  if (!ts) return 'now';
  try {
    const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (diff < 60)   return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    return `${Math.floor(diff / 86400)}d`;
  } catch {
    return 'now';
  }
};

// ═══════════════════════════════════════════════════════════════════════════════
//  REACTION VIEWERS MODAL (בעיה 4)
//  מציג את רשימת המשתמשים שביצעו reaction מסוים, בסגנון Facebook/Discord
// ═══════════════════════════════════════════════════════════════════════════════
function ReactionViewersModal({ visible, data, isDark, onClose, onUserPress }) {
  if (!visible || !data) return null;
  const BG     = isDark ? '#1C1C1E' : '#FFFFFF';
  const TEXT   = isDark ? '#FFFFFF' : '#111111';
  const SUB    = isDark ? '#888888' : '#999999';
  const BORDER = isDark ? '#2A2A2A' : '#F0F0F0';
  const ACCENT = brand?.blue || '#0A84FF';

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <TouchableWithoutFeedback>
            <View style={{ backgroundColor: BG, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '60%', minHeight: 200 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: BORDER }}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: TEXT }}>
                  {data.emoji}  Reactions
                </Text>
                <TouchableOpacity onPress={onClose} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: isDark ? '#2A2A2A' : '#F0F0F0', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="close" size={16} color={SUB} />
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={{ padding: 12 }}>
                {data.users.length === 0 ? (
                  <Text style={{ color: SUB, textAlign: 'center', paddingVertical: 24 }}>No reactions yet</Text>
                ) : (
                  data.users.map((u, i) => {
                    // ⭐️ תיקון: הבחנה בין משתמש מלא לבין ID בודד
                    const isFullUser = typeof u === 'object' && u !== null;
                    const uid      = isFullUser ? u.id : u;
                    const uname    = isFullUser ? (u.username || u.name) : `User ${String(uid).substring(0, 4)}`;
                    const uavatar  = isFullUser ? (u.avatarUrl || u.avatar) : null;
                    const letter   = (uname || 'U').charAt(0).toUpperCase();

                    return (
                      <TouchableOpacity
                        key={String(uid) + i}
                        onPress={() => { onClose(); onUserPress({ userId: uid, username: uname, avatar: uavatar }); }}
                        style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12, gap: 12 }}
                        activeOpacity={0.7}
                      >
                        {uavatar ? (
                          <Image source={{ uri: uavatar }} style={{ width: 40, height: 40, borderRadius: 20 }} />
                        ) : (
                          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: ACCENT + '33', alignItems: 'center', justifyContent: 'center' }}>
                            <Text style={{ color: ACCENT, fontWeight: '900', fontSize: 16 }}>{letter}</Text>
                          </View>
                        )}
                        <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: TEXT }}>{uname}</Text>
                        <Text style={{ fontSize: 18 }}>{data.emoji}</Text>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
//  SWIPEABLE COMMENT ROW
//  Swipe left → reveals Edit & Delete buttons
// ═══════════════════════════════════════════════════════════════════════════════
const SWIPE_THRESHOLD = 60;
const ACTION_WIDTH    = 130; // total width of the revealed action area

const CommentRow = React.memo(({ comment, currentUserId, isDark, onEdit, onDelete, onUserPress, onReport, onLike, onReply, activeReactionRowId, setActiveReactionRowId, onReactionViewerOpen }) => {
  const translateX = useRef(new Animated.Value(0)).current;
  const isOwner    = String(comment.userId) === String(currentUserId);
  const [isOpen, setIsOpen] = useState(false);
  const isReply    = !!comment.replyToId; 

  // ⭐️ [FIX] reaction-bar open state is now lifted to the parent modal (was
  // local useState before). A single "which row is open" id lives in the
  // parent, so pressing ANY other button anywhere in the modal can close it —
  // that was impossible with purely local per-row state.
  const showEmojis = String(activeReactionRowId) === String(comment.id);
  const customEmojiRef = useRef(null);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dy) < 20,
      onPanResponderMove: (_, g) => {
        if (!isOwner) return;
        const x = Math.max(-ACTION_WIDTH, Math.min(0, g.dx + (isOpen ? -ACTION_WIDTH : 0)));
        translateX.setValue(x);
      },
      onPanResponderRelease: (_, g) => {
        if (!isOwner) return;
        const shouldOpen = g.dx < -SWIPE_THRESHOLD || (isOpen && g.dx < SWIPE_THRESHOLD);
        Animated.spring(translateX, {
          toValue: shouldOpen ? -ACTION_WIDTH : 0,
          useNativeDriver: true, speed: 20, bounciness: 6,
        }).start();
        setIsOpen(shouldOpen);
        if (shouldOpen) {
          haptic('light');
          setActiveReactionRowId(null); // ⭐️ [FIX] close reaction bar — edit/delete swipe is a competing action
        }
      },
    })
  ).current;

  const closeSwipe = useCallback(() => {
    Animated.spring(translateX, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 6 }).start();
    setIsOpen(false);
  }, [translateX]);

  const avatarLetter = (comment.username || 'U').charAt(0).toUpperCase();
  const isTemp = comment.id?.toString().startsWith('temp-');

  return (
    <View style={{ marginBottom: 14, overflow: 'hidden', marginLeft: isReply ? 36 : 0 }}>
      {isOwner && (
        <View style={[styles.swipeActions, { backgroundColor: isDark ? '#1A1A1A' : '#F0F0F0' }]}>
          <TouchableOpacity onPress={() => { closeSwipe(); onEdit(comment); }} style={[styles.swipeBtn, { backgroundColor: brand.blue || '#0A84FF' }]}>
            <Ionicons name="create-outline" size={18} color="#FFF" />
            <Text style={styles.swipeBtnText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { closeSwipe(); onDelete(comment); }} style={[styles.swipeBtn, { backgroundColor: '#FF3B30' }]}>
            <Ionicons name="trash-outline" size={18} color="#FFF" />
            <Text style={styles.swipeBtnText}>Delete</Text>
          </TouchableOpacity>
        </View>
      )}

      <Animated.View {...panResponder.panHandlers} style={{ transform: [{ translateX }], backgroundColor: isDark ? '#121212' : '#fff' }}>
        <View style={styles.commentRow}>
          <TouchableOpacity onPress={() => onUserPress({ ...comment, avatarUrl: comment.avatar || comment.avatarUrl })} activeOpacity={0.8}>
            {comment.avatar ? (
              <Image source={{ uri: comment.avatar }} style={[styles.avatar, { width: isReply ? 28 : 36, height: isReply ? 28 : 36, borderRadius: isReply ? 14 : 18, backgroundColor: isDark ? '#333' : '#eee' }]} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback, { width: isReply ? 28 : 36, height: isReply ? 28 : 36, borderRadius: isReply ? 14 : 18, backgroundColor: (brand.blue || '#0A84FF') + '33' }]}>
                <Text style={{ color: brand.blue || '#0A84FF', fontWeight: '900', fontSize: isReply ? 12 : 14 }}>{avatarLetter}</Text>
              </View>
            )}
          </TouchableOpacity>

          <View style={{ flex: 1 }}>
            <TouchableOpacity
              activeOpacity={0.85}
              onLongPress={() => {
                setActiveReactionRowId(null); // ⭐️ [FIX] close reaction bar — different action on this row
                if (isOwner) {
                  haptic('medium');
                  setIsOpen(!isOpen);
                  Animated.spring(translateX, { toValue: isOpen ? 0 : -ACTION_WIDTH, useNativeDriver: true, speed: 20, bounciness: 6 }).start();
                } else if (onReport) {
                  haptic('light');
                  onReport(comment);
                }
              }}
            >
              <View style={[styles.bubble, { backgroundColor: isDark ? '#1C1C1E' : '#F2F3F5' }, isTemp && { opacity: 0.7 }]}>
                <View style={styles.bubbleHeader}>
                  <TouchableOpacity onPress={() => onUserPress(comment)}>
                    <Text style={[styles.username, { color: isDark ? '#E0E0E0' : '#222' }]}>
                      {comment.username || 'User'}
                      {String(comment.userId) === String(currentUserId) && <Text style={{ color: brand.blue || '#0A84FF', fontWeight: '700', fontSize: 10 }}> · You</Text>}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.time, { color: isDark ? '#666' : '#aaa' }]}>
                    {isTemp ? 'Sending…' : formatTimeAgo(comment.timestamp)}
                  </Text>
                </View>
                <Text style={[styles.commentText, { color: isDark ? '#FFF' : '#111' }]}>{comment.text}</Text>
                {comment.edited && <Text style={{ color: isDark ? '#666' : '#aaa', fontSize: 9, marginTop: 3, fontStyle: 'italic' }}>edited</Text>}
              </View>
            </TouchableOpacity>

            {/* ⭐️ כפתורי לייק והשב ⭐️ */}
            {!isTemp && (
                <View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, marginLeft: 8, gap: 18 }}>
                        {/* לחיצה קצרה — toggle like; לחיצה ארוכה — פתח תפריט */}
                        <TouchableOpacity 
                            onPress={() => onLike(comment, null)} 
                            onLongPress={() => { haptic('light'); setActiveReactionRowId(showEmojis ? null : comment.id); }} 
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} 
                            activeOpacity={0.7}
                        >
                            <Text style={{ fontSize: 12 }}>{comment.myVibe ? comment.myVibe : '🤍'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => onReply(comment)} activeOpacity={0.7}>
                            <Text style={{ fontSize: 11, color: isDark ? '#aaa' : '#666', fontWeight: '700' }}>Reply</Text>
                        </TouchableOpacity>
                    </View>

                    {/* [FIX 4] תצוגת reactions מקובצת עם לחיצה לפתיחת רשימת משתמשים */}
                    {comment.reactions && Object.keys(comment.reactions).length > 0 && (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6, marginLeft: 8, gap: 6 }}>
                        {Object.entries(comment.reactions)
                          .filter(([, data]) => (data?.count || 0) > 0)
                          .map(([emoji, data]) => {
                            const isMyReaction = comment.myVibe === emoji;
                            return (
                              <TouchableOpacity
                                key={emoji}
                                onPress={() => {
                                  // לחיצה קצרה → פתח רשימת משתמשים
                                  if (onReactionViewerOpen) onReactionViewerOpen(comment, emoji);
                                }}
                                onLongPress={() => {
                                  // לחיצה ארוכה → toggle reaction
                                  onLike(comment, emoji);
                                }}
                                style={{
                                  flexDirection: 'row', alignItems: 'center', gap: 3,
                                  backgroundColor: isMyReaction
                                    ? (isDark ? '#1A3A5C' : '#E8F0FE')
                                    : (isDark ? '#2A2A2A' : '#F0F0F0'),
                                  borderWidth: isMyReaction ? 1 : 0,
                                  borderColor: isDark ? '#4A8FD6' : '#0A84FF',
                                  paddingHorizontal: 8, paddingVertical: 4,
                                  borderRadius: 12,
                                }}
                                activeOpacity={0.7}
                              >
                                <Text style={{ fontSize: 13 }}>{emoji}</Text>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: isMyReaction ? (isDark ? '#6AABF7' : '#0A84FF') : (isDark ? '#aaa' : '#666') }}>
                                  {data.count}
                                </Text>
                              </TouchableOpacity>
                            );
                          })
                        }
                      </View>
                    )}

                    {/* ⭐️ תפריט אימוג'י נפתח ⭐️ */}
                    {showEmojis && (
                        <View style={{ 
                            flexDirection: 'row', alignItems: 'center', marginTop: 8, marginLeft: 8, 
                            backgroundColor: isDark ? '#2A2A2A' : '#E8E8E8', 
                            paddingHorizontal: 8, paddingVertical: 6, borderRadius: 20, alignSelf: 'flex-start',
                            maxWidth: 260,
                        }}>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                                {['❤️', '😂', '🔥', '👏', '😢', '😍', '😮', '🙏', '👍', '🎉'].map(emj => (
                                    <TouchableOpacity key={emj} onPress={() => { onLike(comment, emj); setActiveReactionRowId(null); }} style={{ marginHorizontal: 6 }}>
                                        <Text style={{ fontSize: 18 }}>{emj}</Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                            <TextInput
                                ref={customEmojiRef}
                                style={{ position: 'absolute', top: 0, left: 0, width: 1, height: 1, opacity: 0 }}
                                caretHidden
                                onChangeText={(text) => {
                                    if (text) {
                                        onLike(comment, text);
                                        setActiveReactionRowId(null);
                                        customEmojiRef.current?.clear();
                                        customEmojiRef.current?.blur();
                                    }
                                }}
                            />
                            <TouchableOpacity onPress={() => customEmojiRef.current?.focus()} style={{ marginHorizontal: 6, flexShrink: 0 }}>
                                <Ionicons name="add-circle" size={22} color={isDark ? '#888' : '#666'} />
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
            )}
          </View>

          {isOwner && !isOpen && <Ionicons name="chevron-back" size={12} color={isDark ? '#444' : '#ccc'} style={{ marginLeft: 4, marginTop: 10 }} />}
        </View>
      </Animated.View>
    </View>
  );
});

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN MODAL
// ═══════════════════════════════════════════════════════════════════════════════
export function PostCommentsModal({ postId, apiPostId, visible, onClose, setProfilePeek }) {
  // effectiveApiId: the real Post ID to use for server calls.
  // Falls back to postId when apiPostId is not provided (e.g. non-pulse posts).
  const effectiveApiId = apiPostId || postId;

  const {
    user,
    posts,
    pulses,
    createComment,
    deleteComment,
    editComment,
    toggleCommentLike, // 👈 הפונקציה החדשה מהסטור
    userSettings,
    fetchPosts,
    fetchActivePulses,
    refreshAllData,
  } = useAppStore((state) => ({
    user:               state.user,
    posts:              state.posts     || [],
    pulses:             state.pulses    || [],
    createComment:      state.createComment,
    deleteComment:      state.deleteComment,
    editComment:        state.editComment,
    toggleCommentLike:  state.toggleCommentLike, // 👈 מיפוי
    userSettings:       state.userSettings,
    fetchPosts:         state.fetchPosts,
    fetchActivePulses:  state.fetchActivePulses,
    refreshAllData:     state.refreshAllData,
  }));

  const isDark = userSettings?.darkMode === true;

  const [inputText,        setInputText]        = useState('');
  const [isSubmitting,     setIsSubmitting]      = useState(false);
  const [editingComment,   setEditingComment]    = useState(null);
  const [replyingTo,       setReplyingTo]        = useState(null); // 👈 סטייט חדש לזיהוי תגובה-לתגובה
  const [liveComments,     setLiveComments]      = useState([]);
  // ⭐️ [FIX] which row's reaction-emoji bar is open, lifted up from CommentRow
  // so that pressing ANY other button in the modal closes it automatically.
  const [activeReactionRowId, setActiveReactionRowId] = useState(null);
  const [isRefreshing,        setIsRefreshing]        = useState(false);
  // בעיה 4 — modal לרשימת המשתמשים שביצעו reaction
  const [reactionViewers,     setReactionViewers]     = useState(null); // { emoji, users: [] }
  const scrollRef      = useRef(null);
  const inputRef       = useRef(null);
  const rowOffsetsRef  = useRef({});
  // [FIX] cache מקומי של replyToId — השרת לא תמיד מחזיר את השדה הזה,
  // אז אנחנו שומרים אותו ב-AsyncStorage ומשחזרים בכל טעינה
  const replyMapCacheRef = useRef({}); // { commentId: replyToId }
  const REPLY_CACHE_KEY  = `reply_map_${postId}`;
  // ⭐️ [FIX] cache מקומי באותה רוח, אבל בשביל ה-reaction (myVibe) של המשתמש
  // המחובר על כל תגובה — אין לדעת בוודאות אם השרת/ה-store מחזירים את השדה
  // הזה נכון בכל GET (ראו הסבר מפורט ב-sync effect למטה)
  const myVibeCacheRef   = useRef({}); // { commentId: emoji | null }
  const VIBE_CACHE_KEY   = `my_vibe_map_${postId}`;

  // ⭐️ [FIX] הסיבה שהבאדג' של ה-reactions (הריבוע הניתן ללחיצה לפתיחת רשימת
  // המגיבים) נעלם אחרי יציאה-וכניסה, בזמן שהלב הקטן עדיין הציג נכון: היו לנו
  // *שני* מקומות שונים שכותבים ל-liveComments (ה-sync effect וה-postId reset
  // effect), אבל רק אחד מהם בנה מחדש את ה-reactions מתוך ה-cache — השני רק
  // עדכן את myVibe והעביר את ה-reactions גולמי מהשרת. תלוי מי "ניצח" בסדר
  // ההרצה, אחד מהשניים יכול לדרוס את השני בלי ה-reactions הנכונים.
  // התיקון: פונקציית עזר אחת ומשותפת, כדי שכל מי שמעדכן liveComments יפיק
  // תמיד את אותה תוצאה עקבית.
  const applyReactionOverrides = (c, cUserId, existing = null) => {
    const cachedVibe  = myVibeCacheRef.current[String(c.id)];
    const baseVibe    = c.myVibe !== undefined ? c.myVibe : (existing ? existing.myVibe : null);
    const currentVibe = cachedVibe !== undefined ? cachedVibe : baseVibe;

    const serverReactions = c.reactions || {};
    const localReactions  = (existing ? existing.reactions : null) || {};
    const mergedReactions = { ...serverReactions };

    if (cUserId && cUserId !== 'undefined') {
      // 1. מוחקים את המשתמש הנוכחי מכל המידע שהגיע מהשרת (למניעת כפילויות או נתונים ישנים מהשרת)
      Object.keys(mergedReactions).forEach((emoji) => {
        if (mergedReactions[emoji].users?.includes(cUserId)) {
          mergedReactions[emoji] = {
            count: Math.max(0, mergedReactions[emoji].count - 1),
            users: mergedReactions[emoji].users.filter((id) => String(id) !== cUserId),
          };
        }
      });

      // 2. מחזירים את המשתמש בדיוק לאימוג'י שהוא בחר הרגע! זה מבטיח שהמספר תמיד יופיע.
      if (currentVibe) {
        if (!mergedReactions[currentVibe]) {
          mergedReactions[currentVibe] = { count: 0, users: [] };
        }
        if (!mergedReactions[currentVibe].users.includes(cUserId)) {
          mergedReactions[currentVibe] = {
            count: mergedReactions[currentVibe].count + 1,
            users: [...mergedReactions[currentVibe].users, cUserId],
          };
        }
      }
    }

    // 3. הגנת "שרת ריק" - אם השרת שלח אובייקט ריק לגמרי אבל יש לנו נתונים מקומיים
    if (Object.keys(mergedReactions).length === 0 && Object.keys(localReactions).length > 0) {
      Object.assign(mergedReactions, localReactions);
    }

    return { ...c, reactions: mergedReactions, myVibe: currentVibe };
  };

  // ── Resolve current post from store ─────────────────────────────────────────
  const currentPost = useMemo(() =>
    posts.find((p) => String(p.id) === String(postId)) ||
    pulses.find((p) => String(p.id) === String(postId)),
  [posts, pulses, postId]);

  // ── טען את cache ה-replyToId מ-AsyncStorage ─────────────────────────────────
  useEffect(() => {
    if (!postId || !AsyncStorage) return;
    AsyncStorage.getItem(REPLY_CACHE_KEY).then((raw) => {
      if (raw) {
        try { replyMapCacheRef.current = JSON.parse(raw); } catch (_) {}
      }
      // ⭐️ [FIX] עדכון ref לא מפעיל re-render בעצמו — אם ה-state כבר נקבע
      // (ברינדור הראשון, לפני שה-cache נטען) לפני שה-promise הזה נפתר, צריך
      // לדחוף בעצמנו reapply על מה שכבר מוצג, אחרת ה-cache שנטען לא יחול.
      setLiveComments((prev) => prev.map((c) => ({
        ...c,
        replyToId: c.replyToId || replyMapCacheRef.current[String(c.id)],
      })));
    }).catch(() => {});
  }, [postId]);

  // ── טען את cache ה-myVibe מ-AsyncStorage ────────────────────────────────────
  useEffect(() => {
    if (!postId || !AsyncStorage) return;
    AsyncStorage.getItem(VIBE_CACHE_KEY).then((raw) => {
      if (raw) {
        try { myVibeCacheRef.current = JSON.parse(raw); } catch (_) {}
      }
      // ⭐️ [FIX] אותו עניין: אם ה-reactions/myVibe כבר חושבו בלי ה-cache הזה
      // (כי הוא עוד לא נטען), דוחפים reapply ברגע שהוא מוכן — זה בדיוק מה
      // שהיה חסר וגרם לבאדג' ה-reactions "להישאר" שגוי אחרי יציאה-וכניסה.
      setLiveComments((prev) => prev.map((c) => applyReactionOverrides(c, String(user?.id), c)));
    }).catch(() => {});
  }, [postId]);

  // ── Sync live comments when the store updates ────────────────────────────────
  useEffect(() => {
    const incoming = currentPost?.comments || [];
    const cUserId = String(user?.id);

    setLiveComments((prev) => {
      return incoming.map((c) => {
        const existing = prev.find(p => String(p.id) === String(c.id));

        const cachedReplyId = replyMapCacheRef.current[String(c.id)];
        const inferredReplyToId = c.replyToId || (existing ? existing.replyToId : null) || cachedReplyId;

        // ⭐️ [FIX] באג "האימוג'י לא נשמר אחרי רענון / נעלם כשסוגרים את הרשימה":
        // אין דרך אמינה לדעת אם c.myVibe===null מהשרת מגיע מ"המשתמש באמת לא
        // הגיב" או מ"השרת/ה-store לא מחזירים את השדה הזה כראוי". לכן, לגבי
        // ה-reaction *שלי* (המשתמש המחובר) — סומכים תמיד על cache מקומי
        // (myVibeCacheRef) שאני כותב אליו בעצמי ב-handleLike בכל לחיצה, ולא
        // על מה שחוזר מהשרת. תגובות-Reaction של משתמשים אחרים ממשיכות
        // להגיע ולהתעדכן מהשרת כרגיל — זה משפיע רק על ה-reaction שלי.
        // (applyReactionOverrides הוצאה לפונקציית עזר משותפת — ראו למעלה —
        // כדי שגם ה-postId reset effect למטה יפיק תוצאה עקבית בדיוק).
        const withReactions = applyReactionOverrides(c, cUserId, existing);

        return { ...withReactions, replyToId: inferredReplyToId };
      });
    });
  }, [currentPost?.comments, user?.id]);

  // ⭐️ סידור התגובות כך שתגובות-לתגובות יופיעו תמיד מתחת להודעת המקור שלהן ⭐️
  const groupedComments = useMemo(() => {
    const roots = [];
    const repliesMap = new Map();

    liveComments.forEach(c => {
      if (!c.replyToId) {
        roots.push(c);
      } else {
        if (!repliesMap.has(String(c.replyToId))) {
          repliesMap.set(String(c.replyToId), []);
        }
        repliesMap.get(String(c.replyToId)).push(c);
      }
    });

    const sorted = [];
    roots.forEach(root => {
      sorted.push(root); // קודם כל מכניס את ההודעה הראשית
      if (repliesMap.has(String(root.id))) {
        sorted.push(...repliesMap.get(String(root.id))); // ואז את כל התגובות שלה מתחתיה
      }
    });

    // למקרה שיש תגובות יתומות (שההורה שלהן נמחק משום מה)
    liveComments.forEach(c => {
      if (c.replyToId && !roots.find(r => String(r.id) === String(c.replyToId))) {
        sorted.push(c);
      }
    });

    return Array.from(new Set(sorted)); // מחזיר רשימה נקייה ללא כפילויות
  }, [liveComments]);

  // ── Reset when modal closes or postId changes ────────────────────────────────
  useEffect(() => {
    if (!visible) {
      setInputText('');
      setEditingComment(null);
      setReplyingTo(null); // 👈 איפוס
      setIsSubmitting(false);
      setActiveReactionRowId(null); // ⭐️ [FIX]
    }
  }, [visible]);

  useEffect(() => {
    setInputText('');
    setEditingComment(null);
    setReplyingTo(null); // 👈 איפוס
    setActiveReactionRowId(null); // ⭐️ [FIX]
    // ⭐️ [FIX] גם כאן מחזירים ערכים מה-cache המקומי (replyToId + myVibe) —
    // בלי זה, מאונט מחדש של הקומפוננטה (למשל יציאה וכניסה חדשה למסך) היה
    // "משטח" תגובות-לתגובות בחזרה לרמת-שורש, ומאפס את ה-reaction שלי.
    // ⭐️ [FIX] גם כאן מחזירים ערכים מה-cache המקומי (replyToId + myVibe),
    // ועכשיו דרך אותה applyReactionOverrides שמשמשת את ה-sync effect למעלה —
    // קודם זה עדכן רק את myVibe והעביר את ה-reactions גולמי מהשרת, וזה בדיוק
    // מה שגרם לבאדג' של ה-reactions (שמאפשר לפתוח את רשימת המגיבים) להיעלם
    // אחרי יציאה-וכניסה, בזמן שהלב הקטן עדיין הציג נכון: שני ה-effects כתבו
    // ל-liveComments, אבל רק אחד מהם בנה מחדש את ה-reactions.
    setLiveComments((currentPost?.comments || []).map((c) => {
      const cachedReplyId = replyMapCacheRef.current[String(c.id)];
      const withReactions = applyReactionOverrides(c, String(user?.id), null);
      return { ...withReactions, replyToId: c.replyToId || cachedReplyId };
    }));
  }, [postId]);

  // ── Sync from server when modal opens ────────────────────────────────────────
  useEffect(() => {
    if (visible && postId) {
      // גלול לראש הרשימה בכל פתיחה של המודל — מונע מצב שה-scroll נשאר
      // בתחתית מהפעם הקודמת ונראה כאילו תגובות "נפלו" למטה
      setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: false }), 50);
      fetchActivePulses?.().catch(() => {});
      fetchPosts?.().catch(() => {});
    }
  }, [visible, postId]);

  // ── Pull to Refresh ──────────────────────────────────────────────────────────
  // [FIX 1] טעינה מחדש אמיתית מהשרת עם refreshing indicator
  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    setActiveReactionRowId(null);
    try {
      await Promise.all([
        fetchActivePulses?.(),
        fetchPosts?.(),
      ]);
    } catch (_) {}
    setIsRefreshing(false);
  }, [fetchActivePulses, fetchPosts]);

  // ─────────────────────────────────────────────────────────────────────────────
  //  SUBMIT (create or update)
  // ─────────────────────────────────────────────────────────────────────────────
  const handleSubmit = useCallback(async () => {
    const text = inputText.trim();
    if (!text || isSubmitting || !postId) return;

    setIsSubmitting(true);
    setActiveReactionRowId(null); // ⭐️ [FIX] sending is a button press too — close any open reaction bar
    // effectiveApiId → Post ID for server   |   postId → Pulse ID for store update
    const safeApiId   = String(effectiveApiId);
    const safeStoreId = String(postId);

    try {
      if (editingComment) {
        // ── EDIT ──────────────────────────────────────────────────────────────
        const updatedComment = { ...editingComment, text, edited: true };

        // Optimistic
        setLiveComments((prev) =>
          prev.map((c) => String(c.id) === String(editingComment.id) ? updatedComment : c)
        );
        setInputText('');
        setEditingComment(null);

        if (editComment) {
          const result = await editComment(safeApiId, String(editingComment.id), text, safeStoreId);
          if (result !== false) {
            await fetchActivePulses?.();
            haptic('success');
          } else {
            throw new Error('Edit returned false');
          }
        }
      } else {
        // ── CREATE ────────────────────────────────────────────────────────────
        const tempId = `temp-${Date.now()}`;
        // ⭐️ [FIX] `replyingTo` now holds the ACTUAL comment the user tapped
        // "Reply" on (see handleReplyStart below) — but we still file the new
        // comment under the THREAD ROOT for grouping/storage, exactly like
        // before (Instagram-style flat threading, unchanged). This is what
        // was missing for "replying to a specific message": the banner used
        // to show the root's username even when replying to one of its
        // replies, making it impossible to tell who you were actually
        // addressing.
        const replyRootId = replyingTo
          ? (replyingTo.replyToId || replyingTo.id)
          : null;
        const instant = {
          id:        tempId,
          text,
          userId:    user?.id,
          username:  user?.username || user?.name || 'Me',
          avatar:    user?.avatarUrl || null,
          timestamp: new Date().toISOString(),
          replyToId: replyRootId, // 👈 התווסף
          likes: 0 // 👈 התווסף
        };

        setLiveComments((prev) => [...prev, instant]);
        setInputText('');
        setReplyingTo(null); // 👈 איפוס

        // [FIX] scroll timeout מוגדל ל-350ms כדי לתת ל-groupedComments
        // זמן להתסדר לפני ה-scroll — 100ms לא הספיק ו-scroll קפץ
        // לתחתית הרשימה לפני שה-reply הוצג במקומו הנכון.
        setTimeout(() => {
          if (replyRootId) {
            const y = rowOffsetsRef.current[String(replyRootId)];
            if (typeof y === 'number' && scrollRef.current) {
              scrollRef.current.scrollTo({ y: Math.max(0, y - 8), animated: true });
              return;
            }
          }
          scrollRef.current?.scrollToEnd({ animated: true });
        }, 350);

        if (createComment) {
          // Pass safeStoreId so the slice updates the correct pulse in the store
          const result = await createComment(safeApiId, text, null, safeStoreId, replyRootId);
          if (result !== false) {
            // [FIX 2] אנחנו מסתמכים על ה-optimistic update, אז לא קוראים ל-fetchActivePulses
            // ורק מוודאים שה-replyToId נשמר ב-cache אם צריך
            if (replyRootId) {
              // ⭐️ [FIX] באג "התגובה יורדת לסוף התור אחרי רענון" (לסירוגין):
              // הקוד הקודם חיפש את התגובה האמיתית (שחזרה מהשרת) בתוך
              // liveComments המקומי — אבל זה תלוי בתזמון מול ה-sync effect
              // שמסנכרן liveComments מול ה-store: אם ה-effect עוד לא רץ,
              // התגובה האמיתית עדיין לא הייתה ב-prev, החיפוש לא מצא כלום,
              // וה-cache לא נשמר — race condition שגרם לזה "לעבוד לפעמים".
              // התיקון: קוראים ישירות מה-store עם getState(), שמובטח כבר
              // מסונכרן (createComment כתב אליו לפני שה-await הזה התפתר),
              // בלי שום תלות בתזמון ה-render/effect של React.
              const freshState = useAppStore.getState();
              const freshComments =
                freshState.posts?.find((p) => String(p.id) === safeStoreId)?.comments ||
                freshState.pulses?.find((p) => String(p.id) === safeStoreId)?.comments ||
                [];
              const realComment = freshComments.find((c) =>
                !c.replyToId && c.text === text &&
                String(c.userId) === String(user?.id) &&
                !String(c.id).startsWith('temp-')
              );

              if (realComment) {
                const newId = String(realComment.id);
                replyMapCacheRef.current[newId] = replyRootId;
                if (AsyncStorage) {
                  AsyncStorage.setItem(REPLY_CACHE_KEY, JSON.stringify(replyMapCacheRef.current)).catch(() => {});
                }
                // מתקנים את ה-replyToId על התגובה האמיתית, ומסירים את ה-temp
                // הזמנית כדי לא להציג כפילות (temp + אמיתית יחד)
                setLiveComments((prev) => prev
                  .map((c) => (String(c.id) === newId ? { ...c, replyToId: replyRootId } : c))
                  .filter((c) => String(c.id) !== tempId)
                );
              }
            }
            haptic('success');
          }
        }
      }
    } catch (err) {
      haptic('error');
      const msg = String(err?.message || '').toLowerCase();
      const isNet = msg.includes('network') || msg.includes('fetch') || msg.includes('timeout');
      Alert.alert(
        isNet ? 'Connection Error' : "Couldn't Save",
        isNet ? 'Check your connection and try again.' : (err?.message || 'Something went wrong.')
      );
      // Rollback on create failure
      if (!editingComment) {
        setLiveComments((prev) => prev.filter((c) => !String(c.id).startsWith('temp-')));
      }
    } finally {
      setIsSubmitting(false);
    }
  // [FIX HIGH] currentPost removed from deps — its only usage was in the
  // stale-closure block removed above.
  }, [inputText, isSubmitting, postId, effectiveApiId, editingComment, editComment, createComment, fetchActivePulses, user, replyingTo]);

  // ─────────────────────────────────────────────────────────────────────────────
  //  DELETE
  // ─────────────────────────────────────────────────────────────────────────────
  const handleDelete = useCallback((comment) => {
    Alert.alert(
      'Delete Comment?',
      'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            haptic('medium');
            setActiveReactionRowId(null); // ⭐️ [FIX]
            trackEvent('comment_deleted', { postId: postId }); // 👈 הדיווח
            // Optimistic remove
            setLiveComments((prev) => prev.filter((c) => String(c.id) !== String(comment.id)));

            try {
              if (deleteComment) {
                await deleteComment(String(effectiveApiId), String(comment.id), String(postId));
                await fetchActivePulses?.();
                haptic('success');
              }
            } catch (err) {
              haptic('error');
              // Rollback
              setLiveComments((prev) => [...prev, comment].sort((a, b) =>
                new Date(a.timestamp) - new Date(b.timestamp)
              ));
              Alert.alert("Couldn't Delete", err?.message || 'Please try again.');
            }
          },
        },
      ]
    );
  }, [deleteComment, effectiveApiId, postId, fetchActivePulses]);

  // ─────────────────────────────────────────────────────────────────────────────
  //  EDIT INITIATION & ACTIONS
  // ─────────────────────────────────────────────────────────────────────────────
  const handleEditStart = useCallback((comment) => {
    haptic('select');
    setActiveReactionRowId(null); // ⭐️ [FIX]
    setEditingComment(comment);
    setReplyingTo(null); // מניעת התנגשות עם מצב תגובה
    setInputText(comment.text || '');
    setTimeout(() => inputRef.current?.focus(), 100);
  }, []);

  const handleReplyStart = useCallback((comment) => {
    haptic('select');
    setActiveReactionRowId(null); // ⭐️ [FIX]
    // ⭐️ [FIX] previously this resolved straight to the THREAD ROOT, so the
    // "Replying to…" banner always showed the root comment's username even
    // when you tapped "Reply" on one of its replies — you could never tell
    // (or confirm) who you were actually addressing. Now we keep the exact
    // comment that was tapped for display; handleSubmit still resolves it up
    // to the thread root when actually grouping/saving the new comment, so
    // the Instagram-style flat threading itself is unchanged.
    setReplyingTo(comment);
    setEditingComment(null);
    setTimeout(() => inputRef.current?.focus(), 100);
  }, []);

  // ⭐️ עכשיו מקבל אימוג'י דינמי לבחירה מהתפריט
  const handleLike = useCallback((comment, selectedVibe = null) => {
    haptic('light');
    setActiveReactionRowId(null);

    // [FIX 5+6] כל משתמש יכול לבצע reaction אחד בלבד לכל הודעה.
    //   • לחיצה קצרה (selectedVibe=null): אם יש כבר myVibe — מסיר; אחרת מוסיף ❤️
    //   • בחירת אימוג'י (selectedVibe!=null):
    //       - אם זה אותו אימוג'י שכבר הוגדר → מסיר (toggle off)
    //       - אם זה אימוג'י שונה → מחליף (remove old, add new)
    //       - אין myVibe → מוסיף

    const existingVibe = comment.myVibe || null;

    let isRemoving, targetVibe;

    if (!selectedVibe) {
      // לחיצה קצרה
      isRemoving  = !!existingVibe;
      targetVibe  = existingVibe || '❤️';
    } else {
      // בחירה מהתפריט
      isRemoving  = existingVibe === selectedVibe; // אותו אימוג'י → הסרה
      targetVibe  = selectedVibe;
    }

    // Optimistic UI — עדכון מקומי מיידי
    setLiveComments((prev) => prev.map((c) => {
      if (String(c.id) !== String(comment.id)) return c;
      const reactions = { ...(c.reactions || {}) };

      if (existingVibe && existingVibe !== targetVibe) {
        // הסר reaction קודם אחר
        if (reactions[existingVibe]) {
          reactions[existingVibe] = {
            ...reactions[existingVibe],
            count: Math.max(0, (reactions[existingVibe].count || 1) - 1),
            users: (reactions[existingVibe].users || []).filter(
              (uid) => String(uid) !== String(user?.id)
            ),
          };
        }
      }

      if (isRemoving) {
        // הסר reaction
        if (reactions[targetVibe]) {
          reactions[targetVibe] = {
            ...reactions[targetVibe],
            count: Math.max(0, (reactions[targetVibe].count || 1) - 1),
            users: (reactions[targetVibe].users || []).filter(
              (uid) => String(uid) !== String(user?.id)
            ),
          };
        }
        return {
          ...c,
          myVibe: null,
          likes: Math.max(0, (c.likes || 0) - 1),
          reactions,
        };
      } else {
        // הוסף/החלף reaction
        if (!reactions[targetVibe]) {
          reactions[targetVibe] = { count: 0, users: [] };
        }
        reactions[targetVibe] = {
          ...reactions[targetVibe],
          count: (reactions[targetVibe].count || 0) + 1,
          users: [...(reactions[targetVibe].users || []), String(user?.id)],
        };
        return {
          ...c,
          myVibe: targetVibe,
          likes: (c.likes || 0) + (existingVibe ? 0 : 1),
          reactions,
        };
      }
    }));

    // ⭐️ [FIX] שומרים את ה-reaction שלי ב-cache מקומי (AsyncStorage), בדיוק
    // כמו ה-replyToId — כך שמה שאני רואה לא תלוי בכלל במה שהשרת מחזיר ב-GET
    // הבא (ראו הסבר מפורט ב-sync effect למעלה)
    myVibeCacheRef.current[String(comment.id)] = isRemoving ? null : targetVibe;
    if (AsyncStorage) {
      AsyncStorage.setItem(VIBE_CACHE_KEY, JSON.stringify(myVibeCacheRef.current)).catch(() => {});
    }

    if (toggleCommentLike) {
      toggleCommentLike(
        String(effectiveApiId),
        String(comment.id),
        isRemoving,
        isRemoving ? null : targetVibe,
        String(postId),
        existingVibe && existingVibe !== targetVibe ? existingVibe : null, // previousVibe לשרת
      );
    }
  }, [toggleCommentLike, effectiveApiId, postId, user?.id]);

  const handleCancelAction = useCallback(() => {
    setEditingComment(null);
    setReplyingTo(null);
    setInputText('');
    setActiveReactionRowId(null); // ⭐️ [FIX]
  }, []);

  // ─────────────────────────────────────────────────────────────────────────────
  //  USER PRESS
  // ─────────────────────────────────────────────────────────────────────────────
  const handleUserPress = useCallback((comment) => {
    if (!comment?.userId) return;
    setActiveReactionRowId(null);

    // [CORRECTION] Was setSecondSheet({source:'Profile', userId}) — based on a
    // comment claiming that's "the pattern ExploreScreen/ProfileScreen use."
    // Having now read the full SecondSheet router in SheetModals.js, there is
    // NO case for sheet.source === 'Profile' — that call went nowhere.
    // setProfilePeek({userId}) is the mechanism actually wired live (used 4x
    // in SheetModals.js's own navigation handlers), feeding ProfilePeekModal
    // directly.
    setTimeout(() => {
      if (setProfilePeek) {
        setProfilePeek({ userId: comment.userId });
      }
    }, 200);
  }, [setProfilePeek]);

  // ✅ ה-Hook הזה זז למעלה, לפני ה-return null
  const handleReportComment = useCallback((comment) => {
    setActiveReactionRowId(null); // ⭐️ [FIX]
    const reportedId = comment.userId;
    const reportedName = comment.username || 'User';
    if (!reportedId || String(reportedId) === String(user?.id)) return;
    Alert.alert(
      `Report ${reportedName}`,
      'Why are you reporting this person?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: '😤 Harassment or threats',  onPress: async () => { const ok = await _submitSecurityReport(reportedId, 'harassment'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this.' : 'Could not submit.'); } },
        { text: '🚫 Spam or advertising',    onPress: async () => { const ok = await _submitSecurityReport(reportedId, 'spam'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this.' : 'Could not submit.'); } },
        { text: '🔞 Inappropriate content',  onPress: async () => { const ok = await _submitSecurityReport(reportedId, 'inappropriate_content'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this.' : 'Could not submit.'); } },
      ],
    );
  }, [user?.id]);

  // [FIX 4] פתיחת רשימת המשתמשים שביצעו reaction
  const handleReactionViewerOpen = useCallback((comment, emoji) => {
    const currentComment = liveComments.find(c => String(c.id) === String(comment.id)) || comment;
    const reactionData = currentComment.reactions?.[emoji];
    if (!reactionData || !Array.isArray(reactionData.users)) return;

    const usersWithDetails = reactionData.users.map(uid => {
        const userId = typeof uid === 'object' ? uid.id : uid;
        
        // התיקון: קודם כל בודקים אם זה המשתמש הנוכחי (אתה)!
        if (String(userId) === String(user?.id)) {
            return { id: userId, username: user?.username || user?.name || 'Me', avatarUrl: user?.avatarUrl };
        }
        
        // אם לא, מנסים לגנוב מתגובות קיימות בפוסט
        const knownUser = liveComments.find(c => String(c.userId) === String(userId));
        
        if (knownUser) {
            return { id: userId, username: knownUser.username, avatarUrl: knownUser.avatar };
        }
        
        // אם לא מצאנו, נחזיר את ה-ID בלבד
        return { id: userId, username: `User ${String(userId).substring(0, 4)}` };
    });

    setReactionViewers({ emoji, users: usersWithDetails, commentId: currentComment.id });
    setActiveReactionRowId(null);
  }, [liveComments, user]); // הוספנו את user ל-dependencies כדי שהמידע עליך תמיד יהיה מעודכן

  // ─── עכשיו ה-if בסדר, כי כל ה-Hooks כבר הוגדרו ───
  if (!visible) return null;

  const ACCENT = brand?.blue || '#0A84FF';
  const BG     = isDark ? '#0D0D0D' : '#FFFFFF';
  const BORDER = isDark ? '#2A2A2A' : '#F0F0F0';
  
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* [FIX 3] לחיצה מחוץ לתפריט האימוג'ים סוגרת אותו מיד */}
      <TouchableWithoutFeedback onPress={() => setActiveReactionRowId(null)} accessible={false}>
      <KeyboardAvoidingView
        behavior={IS_IOS ? 'padding' : undefined}
        keyboardVerticalOffset={0}
        style={[styles.keyboardView, { backgroundColor: BG }]}
      >
        {/* ── Header ── */}
        <View style={[styles.header, { borderBottomColor: BORDER }]}>
          <View style={styles.dragHandle} />
          <View style={styles.headerContent}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: ACCENT + '22', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="chatbubbles" size={16} color={ACCENT} />
              </View>
              <View>
                <Text style={[styles.headerTitle, { color: isDark ? '#FFF' : '#111' }]}>Comments</Text>
                <Text style={{ color: isDark ? '#666' : '#AAA', fontSize: 11, fontWeight: '600' }}>
                  {liveComments.length} {liveComments.length === 1 ? 'vibe' : 'vibes'}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => { setActiveReactionRowId(null); onClose(); }} style={styles.closeBtn} activeOpacity={0.7}>
              <Ionicons name="close" size={18} color={isDark ? '#AAA' : '#888'} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Comment list ── */}
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.scrollContent, liveComments.length === 0 && { flex: 1 }]}
          keyboardShouldPersistTaps="always"
          showsVerticalScrollIndicator={false}
          refreshControl={
            // [FIX 1] Pull to Refresh אמיתי — טוען מחדש את כל הנתונים מהשרת
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={ACCENT}
              colors={[ACCENT]}
            />
          }
        >
          {liveComments.length === 0 && !isSubmitting ? (
            <View style={styles.emptyState}>
              <Text style={{ fontSize: 44, marginBottom: 12 }}>💬</Text>
              <Text style={{ color: isDark ? '#FFF' : '#111', fontWeight: '800', fontSize: 18, marginBottom: 6 }}>
                No vibes yet
              </Text>
              <Text style={{ color: isDark ? '#666' : '#AAA', fontSize: 14, textAlign: 'center', lineHeight: 20 }}>
                Be the first to drop a comment on this pulse!
              </Text>
            </View>
          ) : (
            <>
              {/* Swipe hint (shown once at top) */}
              {liveComments.some((c) => String(c.userId) === String(user?.id)) && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16, paddingHorizontal: 4, opacity: 0.5 }}>
                  <Ionicons name="swap-horizontal-outline" size={12} color={isDark ? '#666' : '#AAA'} />
                  <Text style={{ color: isDark ? '#666' : '#AAA', fontSize: 10, fontWeight: '600' }}>
                    Swipe your comments left to edit or delete
                  </Text>
                </View>
              )}

              {/* ⭐️ שינוי ל-groupedComments כדי שיוצגו לפי הסדר הנכון ⭐️ */}
              {groupedComments.map((comment, index) => {
                const rowKey = comment.id ? String(comment.id) : `c-${index}`;
                return (
                  // ⭐️ [FIX] onLayout records this row's y-offset so a reply
                  // can be scrolled into view next to its actual thread,
                  // instead of handleSubmit always jumping to the list's end.
                  <View key={rowKey} onLayout={(e) => { rowOffsetsRef.current[rowKey] = e.nativeEvent.layout.y; }}>
                    <CommentRow
                      comment={comment}
                      currentUserId={user?.id}
                      isDark={isDark}
                      onEdit={handleEditStart}
                      onDelete={handleDelete}
                      onUserPress={handleUserPress}
                      onReport={handleReportComment}
                      onLike={handleLike}          // 👈 חיבור הלייק
                      onReply={handleReplyStart}   // 👈 חיבור ההשבה
                      activeReactionRowId={activeReactionRowId}         // ⭐️ [FIX]
                      setActiveReactionRowId={setActiveReactionRowId}   // ⭐️ [FIX]
                      onReactionViewerOpen={handleReactionViewerOpen}   // [FIX 4]
                    />
                  </View>
                );
              })}
            </>
          )}

          {isSubmitting && (
            <ActivityIndicator color={ACCENT} style={{ marginTop: 8, marginBottom: 4 }} />
          )}
        </ScrollView>

        {/* ── Edit banner ── */}
        {editingComment && (
          <View style={[styles.editBanner, { backgroundColor: isDark ? '#1C1C1E' : '#F8F0FF', borderTopColor: ACCENT + '44' }]}>
            <Ionicons name="create-outline" size={14} color={ACCENT} />
            <Text style={{ color: ACCENT, fontSize: 12, fontWeight: '700', flex: 1, marginLeft: 6 }}>
              Editing comment
            </Text>
            <TouchableOpacity onPress={handleCancelAction} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={{ color: '#FF3B30', fontSize: 12, fontWeight: '800' }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Reply banner ── */}
        {replyingTo && (
          <View style={[styles.editBanner, { backgroundColor: isDark ? '#1C1C1E' : '#F0F8FF', borderTopColor: ACCENT + '44' }]}>
            <Ionicons name="arrow-undo-outline" size={14} color={ACCENT} />
            <Text style={{ color: ACCENT, fontSize: 12, fontWeight: '700', flex: 1, marginLeft: 6 }}>
              Replying to {replyingTo.username || 'User'}
            </Text>
            <TouchableOpacity onPress={handleCancelAction} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={{ color: '#FF3B30', fontSize: 12, fontWeight: '800' }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Input bar ── */}
        <View style={[styles.inputContainer, { borderTopColor: BORDER, backgroundColor: BG }]}>
          {/* User avatar */}
          {user?.avatarUrl ? (
            <Image source={{ uri: user.avatarUrl }} style={styles.inputAvatar} />
          ) : (
            <View style={[styles.inputAvatar, styles.avatarFallback, { backgroundColor: ACCENT + '33' }]}>
              <Text style={{ color: ACCENT, fontWeight: '900', fontSize: 13 }}>
                {(user?.username || user?.name || 'M').charAt(0).toUpperCase()}
              </Text>
            </View>
          )}

          {/* Text input */}
          <TextInput
            ref={inputRef}
            style={[
              styles.input,
              {
                backgroundColor: isDark ? '#1C1C1E' : '#F5F5F5',
                color: isDark ? '#FFF' : '#000',
                borderColor: (editingComment || replyingTo) ? ACCENT + '88' : (isDark ? '#2A2A2A' : '#E8E8E8'),
              },
            ]}
            placeholder={editingComment ? 'Update your comment…' : replyingTo ? 'Write a reply…' : 'Share your vibe…'}
            placeholderTextColor={isDark ? '#555' : '#AAA'}
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={500}
            editable={!isSubmitting}
            returnKeyType="default"
            blurOnSubmit={false}
          />

          {/* Send button */}
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={!inputText.trim() || isSubmitting}
            activeOpacity={0.7}
            style={[
              styles.sendBtn,
              {
                backgroundColor: inputText.trim() ? ACCENT : (isDark ? '#2A2A2A' : '#F0F0F0'),
              },
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color={inputText.trim() ? '#FFF' : (isDark ? '#555' : '#CCC')} />
            ) : (
              <Ionicons
                name={editingComment ? 'checkmark' : 'send'}
                size={18}
                color={inputText.trim() ? '#FFF' : (isDark ? '#555' : '#CCC')}
              />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      </TouchableWithoutFeedback>

      {/* [FIX 4] Modal לרשימת המשתמשים שביצעו reaction */}
      <ReactionViewersModal
        visible={!!reactionViewers}
        data={reactionViewers}
        isDark={isDark}
        onClose={() => setReactionViewers(null)}
        onUserPress={handleUserPress}
      />
    </Modal>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
//  STYLES
// ═══════════════════════════════════════════════════════════════════════════════
const styles = StyleSheet.create({
  keyboardView: { flex: 1 },

  header: {
    borderBottomWidth: 1,
    paddingTop: 8,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
  dragHandle: {
    width: 36, height: 4, borderRadius: 2,
    backgroundColor: '#555',
    alignSelf: 'center',
    marginBottom: 14,
  },
  headerContent: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { fontSize: 16, fontWeight: '800', letterSpacing: -0.3 },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(128,128,128,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },

  scrollContent: { padding: 16, paddingBottom: 8 },

  emptyState: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 40, paddingVertical: 60,
  },

  // Comment row
  commentRow: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingHorizontal: 16, paddingVertical: 4,
  },
  avatar: { width: 36, height: 36, borderRadius: 18, marginRight: 10, marginTop: 2 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  bubble: {
    flex: 1, padding: 12,
    borderRadius: 18, borderTopLeftRadius: 4,
  },
  bubbleHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 5,
  },
  username:    { fontWeight: '800', fontSize: 12 },
  time:        { fontSize: 10 },
  commentText: { fontSize: 14, lineHeight: 19 },

  // Swipe actions
  swipeActions: {
    position: 'absolute', right: 0, top: 0, bottom: 0,
    width: ACTION_WIDTH,
    flexDirection: 'row',
    alignItems: 'center', justifyContent: 'flex-end',
    paddingRight: 8,
    gap: 6,
  },
  swipeBtn: {
    width: 58, height: 52, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', gap: 3,
  },
  swipeBtnText: { color: '#FFF', fontSize: 10, fontWeight: '700' },

  // Edit banner
  editBanner: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 10,
    borderTopWidth: 1,
  },

  // Input
  inputContainer: {
    flexDirection: 'row', alignItems: 'center',
    padding: 12,
    paddingBottom: IS_IOS ? 32 : 12,
    borderTopWidth: 1,
    gap: 10,
  },
  inputAvatar: { width: 34, height: 34, borderRadius: 17, flexShrink: 0 },
  input: {
    flex: 1,
    borderRadius: 22, borderWidth: 1.5,
    paddingHorizontal: 14, paddingVertical: 9,
    fontSize: 15, maxHeight: 120,
  },
  sendBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
});