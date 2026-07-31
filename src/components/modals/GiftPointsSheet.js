// client/src/components/modals/GiftPointsSheet.js
// ⭐️ V2: ICON-BASED GIFT CATALOG
//   [FIX] V1 hardcoded isDark={true} on BaseSheet — ignored the user's real
//         Settings > Dark Mode toggle, always rendered dark regardless.
//         Now resolves isDark from userSettings.darkMode, same as every
//         other themed screen (ProfileScreen, BarangayCreateModal).
//   [REDESIGN] Replaced the flat "10 / 50 / 100 / 250" number picker with an
//         icon-tile grid (🌹 Rose, 🍻 Cheers, ⭐ Star, 👑 Crown, 🔥 Fire...),
//         matching the visual language already used in the Live-room
//         gifting sheet — same layout (3 + 2 grid), same "⚡ cost" pill.
//         Tap a tile to send instantly; tap "+ More" to reveal the full
//         11-item catalog. Every tile still calls the same
//         PointsService.gift() under the hood — `cost` is the amount,
//         `key` (e.g. 'CROWN') is passed as relatedEntity so the ledger and
//         notification read "sent a Crown" instead of a bare number.
//   [NEW] "View activity" link opens PointsHistorySheet.

import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Animated, Image, TextInput, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import BaseSheet from './BaseSheet';
import PointsHistorySheet from './PointsHistorySheet';
import { useAppStore } from '../../store/useAppStore';
import { GIFT_CATALOG, GIFT_QUICK_KEYS } from '../../constants/rewardsConfig';

export default function GiftPointsSheet({ visible, onClose, targetUser, relatedEntity, onOpenProfile }) {
  const points = useAppStore((s) => s.points);
  const giftPoints = useAppStore((s) => s.giftPoints);
  const isDark = useAppStore((s) => s.userSettings?.darkMode === true);

  const [showAll, setShowAll] = useState(false);
  const [customAmount, setCustomAmount] = useState('');
  const [sendingKey, setSendingKey] = useState(null);
  const [sentGift, setSentGift] = useState(null);
  const [showHistory, setShowHistory] = useState(false);

  const t = isDark ? DARK : LIGHT;

  const ringAnim  = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const ringLoopRef = useRef(null);

  useEffect(() => {
    if (visible) {
      setSentGift(null);
      setShowAll(false);
      setCustomAmount('');

      Animated.spring(scaleAnim, { toValue: 1, friction: 7, tension: 50, useNativeDriver: true }).start();

      ringLoopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(ringAnim, { toValue: 1, duration: 1600, useNativeDriver: true }),
          Animated.timing(ringAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
        ])
      );
      ringLoopRef.current.start();
    } else {
      ringLoopRef.current?.stop();
      scaleAnim.setValue(0.9);
      ringAnim.setValue(0);
    }
    return () => ringLoopRef.current?.stop();
  }, [visible]);

  if (!visible) return null;

  const ringScale = ringAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] });
  const ringOpacity = ringAnim.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] });

  const visibleGifts = showAll
    ? GIFT_CATALOG
    : GIFT_CATALOG.filter((g) => GIFT_QUICK_KEYS.includes(g.key));

  const handleTapGift = async (gift) => {
    if (sendingKey || !targetUser?.id) return;
    if (gift.cost > points) return;
    setSendingKey(gift.key);
    const ok = await giftPoints(targetUser.id, gift.cost, gift.key);
    setSendingKey(null);
    if (ok) {
      setSentGift(gift);
      setTimeout(() => onClose?.(), 1200);
    }
  };

  const customValue = parseInt(customAmount, 10) || 0;
  const canSendCustom = customValue > 0 && customValue <= points && !sendingKey;

  const handleSendCustom = async () => {
    if (!canSendCustom || !targetUser?.id) return;
    setSendingKey('CUSTOM');
    const ok = await giftPoints(targetUser.id, customValue, 'CUSTOM');
    setSendingKey(null);
    if (ok) {
      setSentGift({ emoji: '🎁', label: `${customValue} PTS`, cost: customValue });
      setTimeout(() => onClose?.(), 1200);
    }
  };

  return (
    <BaseSheet visible={visible} onClose={onClose} isDark={isDark} title="Send a Gift">
      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>

        <LinearGradient
          colors={t.headerGradient}
          start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }}
          style={styles.header}
        >
          <View style={styles.avatarWrap}>
            <Animated.View style={[styles.ring, { borderColor: t.accent, transform: [{ scale: ringScale }], opacity: ringOpacity }]} />
            {targetUser?.avatarUrl ? (
              <Image source={{ uri: targetUser.avatarUrl }} style={[styles.avatar, { borderColor: t.accent }]} />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: `${t.accent}26`, borderColor: `${t.accent}80` }]}>
                <Ionicons name="person" size={30} color={t.accent} />
              </View>
            )}
          </View>

          <Text style={[styles.title, { color: t.textPrimary }]}>
            Send a gift to {targetUser?.username ? `@${targetUser.username}` : 'this user'}
          </Text>
          <View style={styles.balancePill}>
            <Ionicons name="flash" size={12} color={t.accent} />
            <Text style={[styles.balance, { color: t.textMuted }]}>Balance: {points.toLocaleString()} PTS</Text>
          </View>
        </LinearGradient>

        <View style={[styles.body, { backgroundColor: t.bodyBg }]}>
          {sentGift ? (
            <View style={styles.sentState}>
              <Text style={styles.sentEmoji}>{sentGift.emoji}</Text>
              <Text style={[styles.sentText, { color: t.accent }]}>{sentGift.label} sent!</Text>
            </View>
          ) : (
            <>
              <View style={styles.grid}>
                {visibleGifts.map((gift) => {
                  const affordable = gift.cost <= points;
                  const isSendingThis = sendingKey === gift.key;
                  return (
                    <TouchableOpacity
                      key={gift.key}
                      style={[styles.giftTile, !affordable && styles.giftTileDisabled]}
                      onPress={() => handleTapGift(gift)}
                      disabled={!affordable || !!sendingKey}
                      activeOpacity={0.85}
                    >
                      <LinearGradient
                        colors={gift.colors}
                        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                        style={styles.giftTileGradient}
                      >
                        {isSendingThis ? (
                          <ActivityIndicator color="#fff" />
                        ) : (
                          <>
                            <Text style={styles.giftEmoji}>{gift.emoji}</Text>
                            <Text style={styles.giftLabel}>{gift.label}</Text>
                            <View style={styles.costPill}>
                              <Ionicons name="flash" size={11} color="#FFD700" />
                              <Text style={styles.costPillText}>{gift.cost}</Text>
                            </View>
                          </>
                        )}
                      </LinearGradient>
                    </TouchableOpacity>
                  );
                })}

                {!showAll && (
                  <TouchableOpacity
                    style={styles.giftTile}
                    onPress={() => setShowAll(true)}
                    activeOpacity={0.85}
                  >
                    <View style={[styles.giftTileGradient, styles.moreTile, { borderColor: t.chipBorder, backgroundColor: t.chipBg }]}>
                      <Ionicons name="add-circle" size={30} color={t.accent} />
                      <Text style={[styles.giftLabel, { color: t.textPrimary }]}>More</Text>
                    </View>
                  </TouchableOpacity>
                )}
              </View>

              {showAll && (
                <TouchableOpacity onPress={() => setShowAll(false)} style={styles.collapseLink} activeOpacity={0.7}>
                  <Ionicons name="chevron-up" size={14} color={t.textMuted} />
                  <Text style={[styles.collapseLinkText, { color: t.textMuted }]}>Show fewer</Text>
                </TouchableOpacity>
              )}

              <View style={[styles.customRow, { borderTopColor: t.chipBorder }]}>
                <TextInput
                  style={[styles.customInput, { backgroundColor: t.chipBg, borderColor: t.chipBorder, color: t.textPrimary }]}
                  placeholder="Or enter a custom amount"
                  placeholderTextColor={t.textMuted}
                  keyboardType="number-pad"
                  value={customAmount}
                  onChangeText={setCustomAmount}
                />
                <TouchableOpacity
                  style={[styles.customSendBtn, { backgroundColor: canSendCustom ? t.accent : t.chipBg }]}
                  onPress={handleSendCustom}
                  disabled={!canSendCustom}
                  activeOpacity={0.85}
                >
                  {sendingKey === 'CUSTOM'
                    ? <ActivityIndicator size="small" color="#fff" />
                    : <Ionicons name="send" size={16} color={canSendCustom ? '#fff' : t.textMuted} />
                  }
                </TouchableOpacity>
              </View>

              <Text style={[styles.limitHint, { color: t.textMuted }]}>Up to 500 PTS total per day.</Text>

              <TouchableOpacity style={styles.historyLink} onPress={() => setShowHistory(true)} activeOpacity={0.7}>
                <Ionicons name="receipt-outline" size={14} color={t.textMuted} />
                <Text style={[styles.historyLinkText, { color: t.textMuted }]}>View points activity</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </Animated.View>

      <PointsHistorySheet visible={showHistory} onClose={() => setShowHistory(false)} onOpenProfile={onOpenProfile} />
    </BaseSheet>
  );
}

const DARK = {
  headerGradient: ['#0B0914', '#1A1635', '#0D0D1A'],
  bodyBg: '#0D0D1A',
  textPrimary: '#fff',
  textMuted: 'rgba(255,255,255,0.5)',
  chipBg: 'rgba(255,255,255,0.06)',
  chipBorder: 'rgba(255,255,255,0.08)',
  accent: '#00E5FF',
};
const LIGHT = {
  headerGradient: ['#EAFBFF', '#F3FBFF', '#FFFFFF'],
  bodyBg: '#FFFFFF',
  textPrimary: '#0D1B2E',
  textMuted: '#7B8794',
  chipBg: '#F3F6F9',
  chipBorder: '#E3E9EF',
  accent: '#0091FF',
};

const styles = StyleSheet.create({
  header: { alignItems: 'center', paddingTop: 28, paddingBottom: 22, paddingHorizontal: 24, gap: 8 },
  avatarWrap: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  ring: { position: 'absolute', width: 76, height: 76, borderRadius: 38, borderWidth: 2 },
  avatar: { width: 68, height: 68, borderRadius: 34, borderWidth: 2 },
  avatarFallback: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  title: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  balancePill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  balance: { fontSize: 12, fontWeight: '600' },

  body: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 20 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-start' },
  giftTile: {
    width: '30.5%', aspectRatio: 0.85, borderRadius: 18, overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 3,
  },
  giftTileDisabled: { opacity: 0.35 },
  giftTileGradient: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8 },
  moreTile: { borderWidth: 1.5, borderStyle: 'dashed' },
  giftEmoji: { fontSize: 30 },
  giftLabel: { color: '#fff', fontSize: 12, fontWeight: '800' },
  costPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 3, marginTop: 2,
  },
  costPillText: { color: '#FFD700', fontSize: 12, fontWeight: '900' },

  collapseLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 10 },
  collapseLinkText: { fontSize: 12, fontWeight: '600' },

  customRow: { flexDirection: 'row', gap: 8, marginTop: 18, paddingTop: 16, borderTopWidth: 1 },
  customInput: { flex: 1, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, fontWeight: '600' },
  customSendBtn: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  limitHint: { fontSize: 11, fontWeight: '500', marginTop: 8, textAlign: 'center' },

  historyLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14, paddingVertical: 4 },
  historyLinkText: { fontSize: 12, fontWeight: '600' },

  sentState: { alignItems: 'center', paddingVertical: 34, gap: 10 },
  sentEmoji: { fontSize: 56 },
  sentText: { fontSize: 17, fontWeight: '800' },
});