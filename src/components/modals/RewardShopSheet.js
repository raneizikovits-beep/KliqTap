// client/src/components/modals/RewardShopSheet.js
// ⭐️ V2: ICON-TILE REWARD GRID
//   [FIX] isDark now actually works — BaseSheet.js itself ignored the prop
//         entirely until this pass; see BaseSheet.js changelog.
//   [REDESIGN] Replaced the flat text-row list (icon + name + "⚡ cost"
//         pill in a single line) with the same gradient icon-tile grid as
//         GiftPointsSheet — this was the "still looks black and just
//         numbers" feedback. Each reward is now a tile with its own
//         gradient, a big icon, and a cost badge, matching the gifting
//         catalog's visual identity so the whole points system feels like
//         one coherent product instead of two different UIs.

import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import BaseSheet from './BaseSheet';
import { useAppStore } from '../../store/useAppStore';
import { getRewardVisual } from '../../constants/rewardsConfig';

export default function RewardShopSheet({ visible, onClose }) {
  const isDark = useAppStore((s) => s.userSettings?.darkMode === true);
  const points = useAppStore((s) => s.points);
  const rewardCatalog = useAppStore((s) => s.rewardCatalog);
  const isRewardCatalogLoading = useAppStore((s) => s.isRewardCatalogLoading);
  const fetchRewardCatalog = useAppStore((s) => s.fetchRewardCatalog);
  const redeemReward = useAppStore((s) => s.redeemReward);

  const [redeemingKey, setRedeemingKey] = useState(null);
  const [redeemedKey, setRedeemedKey] = useState(null);

  const t = isDark ? DARK : LIGHT;

  useEffect(() => {
    if (visible) { fetchRewardCatalog(); setRedeemedKey(null); }
  }, [visible]);

  if (!visible) return null;

  const handleRedeem = async (reward) => {
    if (points < reward.costPoints || redeemingKey) return;
    setRedeemingKey(reward.key);
    const ok = await redeemReward(reward.key);
    setRedeemingKey(null);
    if (ok) {
      setRedeemedKey(reward.key);
      setTimeout(() => setRedeemedKey(null), 1500);
    }
  };

  return (
    <BaseSheet visible={visible} onClose={onClose} isDark={isDark} title="Reward Shop">
      <View style={[styles.balanceRow, { backgroundColor: t.chipBg, borderColor: t.chipBorder }]}>
        <MaterialCommunityIcons name="treasure-chest" size={20} color="#FFD700" />
        <Text style={[styles.balanceText, { color: t.textPrimary }]}>
          {points.toLocaleString()} PTS available
        </Text>
      </View>

      {isRewardCatalogLoading && rewardCatalog.length === 0 && (
        <ActivityIndicator color={t.accent} style={{ marginTop: 30 }} />
      )}

      {!isRewardCatalogLoading && rewardCatalog.length === 0 && (
        <View style={styles.emptyState}>
          <Ionicons name="gift-outline" size={36} color={t.textMuted} />
          <Text style={[styles.emptyText, { color: t.textMuted }]}>
            No rewards available right now — check back soon.
          </Text>
        </View>
      )}

      <View style={styles.grid}>
        {rewardCatalog.map((reward) => {
          const visual = getRewardVisual(reward);
          const affordable = points >= reward.costPoints;
          const isRedeeming = redeemingKey === reward.key;
          const justRedeemed = redeemedKey === reward.key;

          return (
            <TouchableOpacity
              key={reward.key}
              style={[styles.tile, !affordable && styles.tileDisabled]}
              onPress={() => handleRedeem(reward)}
              disabled={!affordable || !!redeemingKey}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={[visual.color, shade(visual.color)]}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={styles.tileGradient}
              >
                {isRedeeming ? (
                  <ActivityIndicator color="#fff" />
                ) : justRedeemed ? (
                  <Ionicons name="checkmark-circle" size={30} color="#fff" />
                ) : (
                  <>
                    <MaterialCommunityIcons name={visual.icon} size={30} color="#fff" />
                    <Text style={styles.tileLabel} numberOfLines={1}>{visual.label}</Text>
                    <View style={styles.costPill}>
                      <Ionicons name="flash" size={11} color="#FFD700" />
                      <Text style={styles.costPillText}>{reward.costPoints}</Text>
                    </View>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.legal, { color: t.textMuted }]}>
        Points spent here are never refunded or convertible to cash.
      </Text>
    </BaseSheet>
  );
}

// Darkens a hex color a bit for the gradient's second stop, so every tile
// gets its own two-tone gradient from a single color defined in rewardsConfig.
function shade(hex) {
  try {
    const n = parseInt(hex.replace('#', ''), 16);
    const r = Math.max(0, (n >> 16) - 40);
    const g = Math.max(0, ((n >> 8) & 0xff) - 40);
    const b = Math.max(0, (n & 0xff) - 40);
    return `rgb(${r},${g},${b})`;
  } catch {
    return hex;
  }
}

const DARK = {
  textPrimary: '#fff',
  textMuted: 'rgba(255,255,255,0.5)',
  chipBg: 'rgba(255,255,255,0.06)',
  chipBorder: 'rgba(255,255,255,0.08)',
  accent: '#00E5FF',
};
const LIGHT = {
  textPrimary: '#0D1B2E',
  textMuted: '#7B8794',
  chipBg: '#F3F6F9',
  chipBorder: '#E3E9EF',
  accent: '#0091FF',
};

const styles = StyleSheet.create({
  balanceRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10,
    marginBottom: 16,
  },
  balanceText: { fontSize: 14, fontWeight: '800' },

  emptyState: { alignItems: 'center', gap: 10, paddingVertical: 40 },
  emptyText: { fontSize: 13, textAlign: 'center', maxWidth: 220, lineHeight: 19 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '30.5%', aspectRatio: 0.9, borderRadius: 18, overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 3,
  },
  tileDisabled: { opacity: 0.35 },
  tileGradient: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8 },
  tileLabel: { color: '#fff', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  costPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  costPillText: { color: '#FFD700', fontSize: 12, fontWeight: '900' },

  legal: { textAlign: 'center', fontSize: 11, lineHeight: 16, marginTop: 16 },
});