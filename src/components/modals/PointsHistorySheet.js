// client/src/components/modals/PointsHistorySheet.js
// ⭐️ V2: LEDGER WITH REAL PEOPLE
//   [FIX] Removed the duplicate "Points Activity" title — BaseSheet already
//         renders it via the `title` prop; V1 also rendered it a second
//         time inside the gradient header, which is what showed up as two
//         stacked headers in the screenshot.
//   [NEW] Each row that has a counterpart (a gift sent/received) now shows
//         their avatar + name instead of a generic icon, and is tappable —
//         taps set viewingUserId in the store, the same navigation
//         mechanism ProfileScreen already uses everywhere else in the app
//         to open someone else's profile. Rows with no counterpart
//         (challenge bonus, Barangay charge, redeem) keep the plain
//         colored icon and are not tappable.
//   Requires: points.service.ts getHistory() to `include: { relatedUser }`
//   (already updated) AND schema.prisma to declare the relation — see the
//   two search/replace edits given alongside this file.

import React, { useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import BaseSheet from './BaseSheet';
import { useAppStore } from '../../store/useAppStore';
import { getTxVisual } from '../../constants/rewardsConfig';

const formatTimeAgo = (dateString) => {
  if (!dateString) return '';
  const diffMs = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diffMs / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(dateString).toLocaleDateString();
};

export default function PointsHistorySheet({ visible, onClose, onOpenProfile }) {
  const isDark = useAppStore((s) => s.userSettings?.darkMode === true);
  const points = useAppStore((s) => s.points);
  const pointsHistory = useAppStore((s) => s.pointsHistory);
  const isPointsHistoryLoading = useAppStore((s) => s.isPointsHistoryLoading);
  const fetchPointsHistory = useAppStore((s) => s.fetchPointsHistory);

  const t = isDark ? DARK : LIGHT;

  useEffect(() => {
    if (visible) fetchPointsHistory();
  }, [visible]);

  const { received7d, spent7d } = useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let received = 0, spent = 0;
    for (const tx of pointsHistory) {
      if (new Date(tx.createdAt).getTime() < cutoff) continue;
      if (tx.amount > 0) received += tx.amount;
      else spent += Math.abs(tx.amount);
    }
    return { received7d: received, spent7d: spent };
  }, [pointsHistory]);

  if (!visible) return null;

  const goToProfile = (userId) => {
    if (!userId || !onOpenProfile) return;
    onClose?.();
    onOpenProfile(userId);
  };

  return (
    <BaseSheet visible={visible} onClose={onClose} isDark={isDark} title="Points Activity">
      <LinearGradient
        colors={t.headerGradient}
        start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }}
        style={styles.header}
      >
        <Text style={[styles.headerBalance, { color: t.accent }]}>{points.toLocaleString()} PTS</Text>

        <View style={styles.summaryRow}>
          <View style={[styles.summaryChip, { backgroundColor: t.chipBg }]}>
            <Ionicons name="arrow-down-circle" size={14} color="#06D6A0" />
            <Text style={[styles.summaryChipText, { color: t.textMuted }]}>+{received7d} this week</Text>
          </View>
          <View style={[styles.summaryChip, { backgroundColor: t.chipBg }]}>
            <Ionicons name="arrow-up-circle" size={14} color="#FF6B6B" />
            <Text style={[styles.summaryChipText, { color: t.textMuted }]}>-{spent7d} this week</Text>
          </View>
        </View>
      </LinearGradient>

      <View style={[styles.body, { backgroundColor: t.bodyBg }]}>
        {isPointsHistoryLoading && pointsHistory.length === 0 && (
          <ActivityIndicator color={t.accent} style={{ marginTop: 30 }} />
        )}

        {!isPointsHistoryLoading && pointsHistory.length === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="receipt-outline" size={36} color={t.textMuted} />
            <Text style={[styles.emptyText, { color: t.textMuted }]}>
              No points activity yet. Gift, earn, and redeem points to see it here.
            </Text>
          </View>
        )}

        {pointsHistory.map((tx) => {
          const visual = getTxVisual(tx);
          const isPositive = tx.amount > 0;
          const person = visual.relatedUser;
          const canNavigate = !!(person && onOpenProfile);
          const Row = canNavigate ? TouchableOpacity : View;

          return (
            <Row
              key={tx.id}
              style={[styles.txRow, { borderBottomColor: t.chipBorder }]}
              activeOpacity={canNavigate ? 0.6 : 1}
              onPress={canNavigate ? () => goToProfile(person.id) : undefined}
            >
              {person ? (
                person.avatarUrl ? (
                  <Image source={{ uri: person.avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatarFallback, { backgroundColor: `${visual.color}22` }]}>
                    <Ionicons name="person" size={16} color={visual.color} />
                  </View>
                )
              ) : (
                <View style={[styles.txIconBox, { backgroundColor: `${visual.color}22` }]}>
                  <Ionicons name={visual.icon} size={18} color={visual.color} />
                </View>
              )}

              <View style={styles.txContent}>
                <Text style={[styles.txLabel, { color: t.textPrimary }]}>{visual.label}</Text>
                <Text style={[styles.txTime, { color: t.textMuted }]}>{formatTimeAgo(tx.createdAt)}</Text>
              </View>

              <Text style={[styles.txAmount, { color: isPositive ? '#06D6A0' : '#FF6B6B' }]}>
                {isPositive ? '+' : ''}{tx.amount}
              </Text>

              {canNavigate && <Ionicons name="chevron-forward" size={14} color={t.textMuted} style={{ marginLeft: 2 }} />}
            </Row>
          );
        })}
      </View>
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
  header: { alignItems: 'center', paddingTop: 18, paddingBottom: 18, paddingHorizontal: 24, gap: 6 },
  headerBalance: { fontSize: 22, fontWeight: '900' },
  summaryRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  summaryChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  summaryChipText: { fontSize: 12, fontWeight: '700' },

  body: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },

  emptyState: { alignItems: 'center', gap: 10, paddingVertical: 40 },
  emptyText: { fontSize: 13, textAlign: 'center', maxWidth: 240, lineHeight: 19 },

  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
  txIconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarFallback: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  txContent: { flex: 1 },
  txLabel: { fontSize: 14, fontWeight: '700' },
  txTime: { fontSize: 11, marginTop: 2 },
  txAmount: { fontSize: 15, fontWeight: '900' },
});