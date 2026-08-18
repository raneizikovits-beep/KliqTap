// client/src/components/modals/PremiumUpgradeSheet.js
//
// ─── HOW TO TRIGGER THIS SHEET ───────────────────────────────────────────────
// Wire it wherever a quota-limited feature is used (KliqMind, AI features, etc).
// In your store action:
//
//   if (usageCount >= FREE_LIMIT) {
//     set({ isPremiumSheetOpen: true, premiumTrigger: { featureName: 'KliqMind Oracle', used: usageCount, max: FREE_LIMIT } });
//     return; // block the action
//   }
//
// In the parent screen/layout:
//
//   const { isPremiumSheetOpen, premiumTrigger, closePremiumSheet } = useAppStore();
//   <PremiumUpgradeSheet
//     visible={isPremiumSheetOpen}
//     onClose={closePremiumSheet}
//     featureName={premiumTrigger?.featureName}
//     quotaUsed={premiumTrigger?.used}
//     quotaMax={premiumTrigger?.max}
//   />
//
// The sheet never auto-opens — it only appears when explicitly triggered,
// so it never annoys users who haven't hit the limit.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Animated, ScrollView, Alert,
} from 'react-native';
import { Ionicons, FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import BaseSheet from './BaseSheet';
import { useAppStore } from '../../store/useAppStore';

// ─── Feature definitions ──────────────────────────────────────────────────────
const FEATURES = [
  {
    icon: 'crown',       lib: 'fa5', color: '#FFD700', bg: 'rgba(255,215,0,0.14)',
    title: 'KliqKing Badge',
    desc: 'Gold crown next to your name — everywhere on the platform.',
  },
  {
    icon: 'sparkles',    lib: 'ion', color: '#8338EC', bg: 'rgba(131,56,236,0.14)',
    title: 'Unlimited KliqMind AI',
    desc: 'Oracle, Vibe Translator, Auto-Wingman — zero daily limits.',
  },
  {
    icon: 'trending-up', lib: 'ion', color: '#06D6A0', bg: 'rgba(6,214,160,0.14)',
    title: 'Feed Priority Boost',
    desc: 'Your posts reach more people, faster. Algorithmic advantage.',
  },
  {
    icon: 'stats-chart', lib: 'ion', color: '#118AB2', bg: 'rgba(17,138,178,0.14)',
    title: 'Profile Analytics',
    desc: 'See exactly who viewed your profile and posts, with timestamps.',
  },
  {
    icon: 'eye-off',     lib: 'ion', color: '#EF476F', bg: 'rgba(239,71,111,0.14)',
    title: 'Ghost Mode Pro',
    desc: 'Browse the entire app invisibly. Leave no trace.',
  },
  {
    icon: 'color-palette', lib: 'ion', color: '#FF9F1C', bg: 'rgba(255,159,28,0.14)',
    title: 'Exclusive Themes & Filters',
    desc: 'Premium Pulse visual filters and profile skins no one else has.',
  },
];

const PLANS = {
  monthly: { price: '₱99',  period: 'per month',   billed: null,           badge: null,       cta: 'Upgrade Now' },
  annual:  { price: '₱69',  period: 'per month',   billed: 'Billed ₱828 / year', badge: '30% OFF', cta: 'Start 7 Days Free' },
};

// ─── Component ────────────────────────────────────────────────────────────────
export default function PremiumUpgradeSheet({
  visible,
  onClose,
  featureName,   // e.g. "KliqMind Oracle"
  quotaUsed,     // e.g. 5
  quotaMax,      // e.g. 5
}) {
  const { userSettings } = useAppStore();

  const [plan, setPlan] = useState('annual');

  // ── Animations ──
  const slideAnim   = useRef(new Animated.Value(50)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim   = useRef(new Animated.Value(1)).current;
  const glowAnim    = useRef(new Animated.Value(0)).current;
  const pulseLoopRef = useRef(null);

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideAnim,   { toValue: 0, friction: 7, tension: 45, useNativeDriver: true }),
        Animated.timing(opacityAnim, { toValue: 1, duration: 260, useNativeDriver: true }),
      ]).start();

      // Crown pulse loop
      pulseLoopRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.12, duration: 900, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1,    duration: 900, useNativeDriver: true }),
        ])
      );
      pulseLoopRef.current.start();

      Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, { toValue: 1, duration: 1400, useNativeDriver: false }),
          Animated.timing(glowAnim, { toValue: 0, duration: 1400, useNativeDriver: false }),
        ])
      ).start();
    } else {
      pulseLoopRef.current?.stop();
      slideAnim.setValue(50);
      opacityAnim.setValue(0);
      pulseAnim.setValue(1);
      glowAnim.setValue(0);
    }
  }, [visible]);

  if (!visible) return null;

  const selectedPlan = PLANS[plan];
  const showQuotaBanner = !!quotaUsed && !!quotaMax;

  const glowColor = glowAnim.interpolate({
    inputRange:  [0, 1],
    outputRange: ['rgba(255,215,0,0.18)', 'rgba(255,215,0,0.55)'],
  });

  const handleUpgrade = () => {
    // TODO: wire expo-in-app-purchases / RevenueCat for Google & Apple Pay
    // [FIX] Was calling the browser-only global `alert(...)` — that doesn't
    // exist in React Native's native JS runtime, so tapping this on iOS/
    // Android would throw instead of showing anything. Alert.alert is the
    // RN-native equivalent, already used elsewhere in the app.
    Alert.alert(
      'Coming soon',
      `${plan === 'annual' ? '7-day free trial' : 'Monthly plan'} — payment gateway pending.`
    );
  };

  return (
    <BaseSheet visible={visible} onClose={onClose} isDark={true}>
      <Animated.View style={{ opacity: opacityAnim, transform: [{ translateY: slideAnim }] }}>

        {/* ── Dark gradient header ──────────────────────────────────────── */}
        <LinearGradient
          colors={['#150026', '#0A0014', '#0D0D1A']}
          start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }}
          style={styles.header}
        >
          {/* Quota banner — only visible when the user hit the limit */}
          {showQuotaBanner && (
            <View style={styles.quotaBanner}>
              <Ionicons name="flash" size={13} color="#FFD700" />
              <Text style={styles.quotaBannerText}>
                You've used {quotaUsed}/{quotaMax} free{featureName ? ` ${featureName}` : ''} uses today
              </Text>
            </View>
          )}

          {/* Animated crown */}
          <Animated.View style={[styles.crownRing, { backgroundColor: glowColor, transform: [{ scale: pulseAnim }] }]}>
            <FontAwesome5 name="crown" size={38} color="#FFD700" />
          </Animated.View>

          {/* Trial pill */}
          <LinearGradient
            colors={['#8338EC', '#FF006E']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            style={styles.trialPill}
          >
            <Text style={styles.trialPillText}>✦  7 DAYS FREE TRIAL</Text>
          </LinearGradient>

          <Text style={styles.headerTitle}>KliqTap Premium</Text>
          <Text style={styles.headerSub}>
            Every feature. No limits. No compromise.
          </Text>
        </LinearGradient>

        {/* ── Scrollable body ───────────────────────────────────────────── */}
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.bodyContent}
          showsVerticalScrollIndicator={false}
        >

          {/* Plan toggle */}
          <View style={styles.planToggleWrap}>
            {Object.entries(PLANS).map(([key, p]) => (
              <TouchableOpacity
                key={key}
                style={[styles.planTab, plan === key && styles.planTabActive]}
                onPress={() => setPlan(key)}
                activeOpacity={0.8}
              >
                {key === 'annual' && p.badge && (
                  <View style={styles.planBadge}>
                    <Text style={styles.planBadgeText}>{p.badge}</Text>
                  </View>
                )}
                <Text style={[styles.planTabLabel, plan === key && styles.planTabLabelActive]}>
                  {key === 'monthly' ? 'Monthly' : 'Annual'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Price */}
          <View style={styles.priceBlock}>
            <Text style={styles.priceMain}>{selectedPlan.price}</Text>
            <View style={styles.priceMeta}>
              <Text style={styles.pricePeriod}>{selectedPlan.period}</Text>
              {plan === 'annual' && (
                <Text style={styles.priceOld}>₱99/mo</Text>
              )}
            </View>
          </View>
          {selectedPlan.billed && (
            <Text style={styles.priceBilled}>{selectedPlan.billed} · cancel anytime</Text>
          )}

          {/* Divider */}
          <View style={styles.divider} />

          {/* Features list */}
          <Text style={styles.sectionLabel}>WHAT YOU GET</Text>
          {FEATURES.map((f, i) => (
            <View key={i} style={styles.featureRow}>
              <View style={[styles.featureIconBox, { backgroundColor: f.bg }]}>
                {f.lib === 'fa5'
                  ? <FontAwesome5 name={f.icon} size={15} color={f.color} />
                  : <Ionicons    name={f.icon} size={17} color={f.color} />
                }
              </View>
              <View style={styles.featureContent}>
                <Text style={styles.featureTitle}>{f.title}</Text>
                <Text style={styles.featureDesc}>{f.desc}</Text>
              </View>
              <Ionicons name="checkmark-circle" size={22} color="#06D6A0" />
            </View>
          ))}

          {/* Divider */}
          <View style={styles.divider} />

          {/* Primary CTA */}
          <TouchableOpacity onPress={handleUpgrade} activeOpacity={0.85} style={styles.ctaShadow}>
            <LinearGradient
              colors={['#8338EC', '#C026D3', '#FF006E']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={styles.ctaBtn}
            >
              <FontAwesome5 name="crown" size={17} color="#FFD700" />
              <Text style={styles.ctaBtnText}>{selectedPlan.cta}</Text>
              <Ionicons name="arrow-forward-circle" size={22} color="rgba(255,255,255,0.7)" />
            </LinearGradient>
          </TouchableOpacity>

          {/* Philippine payment options */}
          <Text style={styles.orLabel}>— or pay with —</Text>
          <View style={styles.phRow}>
            <TouchableOpacity
              style={[styles.phBtn, { backgroundColor: '#0052FE' }]}
              onPress={() => Alert.alert('Coming soon', 'GCash integration pending')}
              activeOpacity={0.8}
            >
              <Text style={styles.phBtnText}>💙  GCash</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.phBtn, { backgroundColor: '#007B40' }]}
              onPress={() => Alert.alert('Coming soon', 'Maya integration pending')}
              activeOpacity={0.8}
            >
              <Text style={styles.phBtnText}>💚  Maya</Text>
            </TouchableOpacity>
          </View>

          {/* Trust row */}
          <View style={styles.trustRow}>
            {['Cancel anytime', 'No hidden fees', 'Secure checkout'].map((t) => (
              <View key={t} style={styles.trustPill}>
                <Ionicons name="shield-checkmark" size={11} color="#06D6A0" />
                <Text style={styles.trustText}>{t}</Text>
              </View>
            ))}
          </View>

          {/* Legal */}
          <Text style={styles.legal}>
            By continuing, you agree to KliqTap's Terms of Service and Privacy Policy.
            Subscription renews automatically until cancelled.
          </Text>

        </ScrollView>
      </Animated.View>
    </BaseSheet>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  // Header
  header: {
    alignItems: 'center',
    paddingTop: 28,
    paddingBottom: 32,
    paddingHorizontal: 24,
    gap: 12,
  },
  quotaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,215,0,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.3)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 4,
  },
  quotaBannerText: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  crownRing: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255,215,0,0.35)',
  },
  trialPill: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  trialPillText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  headerTitle: {
    fontSize: 30,
    fontWeight: '900',
    color: '#fff',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  headerSub: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
    fontWeight: '500',
  },

  // Body
  body: { backgroundColor: '#0D0D1A' },
  bodyContent: { paddingHorizontal: 20, paddingBottom: 44, paddingTop: 20 },

  // Plan toggle
  planToggleWrap: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16,
    padding: 4,
    marginBottom: 24,
  },
  planTab: {
    flex: 1,
    paddingVertical: 11,
    alignItems: 'center',
    borderRadius: 12,
    position: 'relative',
  },
  planTabActive: { backgroundColor: '#8338EC' },
  planTabLabel: { color: 'rgba(255,255,255,0.45)', fontSize: 14, fontWeight: '700' },
  planTabLabelActive: { color: '#fff' },
  planBadge: {
    position: 'absolute',
    top: -10,
    right: 8,
    backgroundColor: '#FFD700',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  planBadgeText: { fontSize: 9, fontWeight: '900', color: '#000', letterSpacing: 0.5 },

  // Price
  priceBlock: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 4,
  },
  priceMain: { fontSize: 52, fontWeight: '900', color: '#fff', letterSpacing: -2, lineHeight: 56 },
  priceMeta: { paddingBottom: 8 },
  pricePeriod: { fontSize: 14, color: 'rgba(255,255,255,0.45)', fontWeight: '600' },
  priceOld: {
    fontSize: 12,
    color: '#EF476F',
    fontWeight: '700',
    textDecorationLine: 'line-through',
    marginTop: 2,
  },
  priceBilled: { textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.35)', marginBottom: 4 },

  // Divider
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.07)', marginVertical: 20 },

  // Features
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.3)',
    letterSpacing: 1.5,
    marginBottom: 14,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  featureIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  featureContent: { flex: 1 },
  featureTitle: { fontSize: 15, fontWeight: '800', color: '#fff', marginBottom: 3 },
  featureDesc: { fontSize: 12, color: 'rgba(255,255,255,0.45)', lineHeight: 16 },

  // CTA
  ctaShadow: {
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#8338EC',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 10,
    marginTop: 8,
  },
  ctaBtn: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  ctaBtnText: { color: '#fff', fontSize: 18, fontWeight: '900', letterSpacing: 0.2 },

  // Philippine payments
  orLabel: {
    textAlign: 'center',
    color: 'rgba(255,255,255,0.25)',
    fontSize: 12,
    fontWeight: '600',
    marginVertical: 16,
  },
  phRow: { flexDirection: 'row', gap: 10, marginBottom: 24 },
  phBtn: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  // Trust
  trustRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    flexWrap: 'wrap',
    marginBottom: 20,
  },
  trustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(6,214,160,0.08)',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(6,214,160,0.15)',
  },
  trustText: { fontSize: 11, color: 'rgba(255,255,255,0.55)', fontWeight: '600' },

  // Legal
  legal: {
    textAlign: 'center',
    fontSize: 11,
    color: 'rgba(255,255,255,0.2)',
    lineHeight: 16,
    paddingHorizontal: 8,
  },
});