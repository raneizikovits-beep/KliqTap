// client/src/screens/LiveDiscoveryScreen.js
// 🔴 Browse everyone currently live — no camera, no "Go Live", just scroll and tap to watch.
// Reuses GET /live/zones (same endpoint HomeScreen's circles use) but as a full,
// scrollable, addictive discovery grid instead of a 3-avatar strip.
//
// Self-contained like GoLiveScreen.js — wire it in wherever makes sense (a "See all"
// link at the end of HomeScreen's LIVE NOW row, an Explore tab, etc.):
//
//   {liveDiscoveryOpen && (
//     <LiveDiscoveryScreen
//       onClose={() => setLiveDiscoveryOpen(false)}
//       onSelectZone={(zone) => {
//         setLiveDiscoveryOpen(false);
//         setCurrentLiveZone(zone);
//         setIsHostLive(false);       // always a viewer from here — never the owner
//         setLiveModalOpen(true);
//       }}
//     />
//   )}

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList, Image,
  SafeAreaView, RefreshControl, Animated, Dimensions, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { fetchAPI } from '../store/api';
import { chatService } from '../store/chatService';
import { useAppStore } from '../store/useAppStore';

const { width } = Dimensions.get('window');
const GAP = 12;
const CARD_W = (width - GAP * 3) / 2;

// Two card heights alternating in a light zig-zag — reads as more alive/scannable
// than a rigid uniform grid, without going full unpredictable-masonry.
const CARD_H_TALL = CARD_W * 1.35;
const CARD_H_SHORT = CARD_W * 1.1;

const PulseDot = () => {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);
  return <Animated.View style={[styles.liveDot, { opacity: pulse }]} />;
};

const LiveCard = React.memo(({ zone, index, onPress }) => {
  const scaleAnim = useRef(new Animated.Value(0.9)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 320, delay: (index % 8) * 40, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, friction: 7, delay: (index % 8) * 40, useNativeDriver: true }),
    ]).start();
  }, []);

  const tall = index % 3 === 0; // every 3rd card is the taller variant → gentle rhythm, not chaos
  const hostName = zone.hostName || zone.name || 'KliqHost';
  const thumbnail = zone.image_url || zone.img || `https://i.pravatar.cc/300?u=${zone.id}`;

  return (
    <Animated.View style={{ opacity: fadeAnim, transform: [{ scale: scaleAnim }], width: CARD_W, marginBottom: GAP }}>
      <TouchableOpacity activeOpacity={0.85} onPress={() => onPress(zone)}>
        <View style={[styles.card, { height: tall ? CARD_H_TALL : CARD_H_SHORT }]}>
          <Image source={{ uri: thumbnail }} style={StyleSheet.absoluteFillObject} />
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.85)']} style={StyleSheet.absoluteFillObject} />

          <View style={styles.cardTopRow}>
            <View style={styles.liveBadge}>
              <PulseDot />
              <Text style={styles.liveBadgeText}>LIVE</Text>
            </View>
            <View style={styles.viewersPill}>
              <Ionicons name="eye" size={11} color="#fff" />
              <Text style={styles.viewersPillText}>{zone.viewers ?? 1}</Text>
            </View>
          </View>

          <View style={styles.cardBottom}>
            <Text style={styles.cardHostName} numberOfLines={1}>@{hostName}</Text>
            {!!zone.name && zone.name !== hostName && (
              <Text style={styles.cardTitle} numberOfLines={1}>{zone.name}</Text>
            )}
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
});

const EmptyState = () => (
  <View style={styles.emptyState}>
    <Text style={styles.emptyEmoji}>🌙</Text>
    <Text style={styles.emptyTitle}>No one's live right now</Text>
    <Text style={styles.emptySub}>Check back soon, or be the first to go live.</Text>
  </View>
);

export default function LiveDiscoveryScreen({ onClose, onSelectZone }) {
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadZones = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const data = await fetchAPI('/live/zones');
      if (Array.isArray(data)) setZones(data);
    } catch (error) {
      console.warn('[LiveDiscoveryScreen] Failed to load live zones:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { loadZones(); }, [loadZones]);

  // Real-time: new lives appear / ended lives vanish without needing a manual pull-to-refresh
  useEffect(() => {
    const socket = chatService.socket;
    if (!socket) return;
    const refresh = () => loadZones();
    socket.on('live_zone_ended', refresh);
    return () => socket.off('live_zone_ended', refresh);
  }, [loadZones]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onClose}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Live Now</Text>
          <Text style={styles.headerSub}>{zones.length} broadcasting</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <FlatList
        data={zones}
        numColumns={2}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={{ justifyContent: 'space-between' }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadZones(true)} tintColor="#fff" />}
        ListEmptyComponent={!loading ? <EmptyState /> : null}
        renderItem={({ item, index }) => <LiveCard zone={item} index={index} onPress={onSelectZone} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0A0A0A' },

  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: Platform.OS === 'android' ? 10 : 4, paddingBottom: 14 },
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900', textAlign: 'center' },
  headerSub: { color: 'rgba(255,255,255,0.5)', fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 1 },

  gridContent: { paddingHorizontal: GAP, paddingBottom: 30 },

  card: { width: '100%', borderRadius: 18, overflow: 'hidden', backgroundColor: '#1A1A1A', justifyContent: 'space-between' },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 8 },

  liveBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FF2D55', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 4, gap: 4 },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#fff' },
  liveBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },

  viewersPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 4, gap: 4 },
  viewersPillText: { color: '#fff', fontSize: 10, fontWeight: '800' },

  cardBottom: { padding: 10 },
  cardHostName: { color: '#fff', fontSize: 14, fontWeight: '800' },
  cardTitle: { color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: '600', marginTop: 2 },

  emptyState: { alignItems: 'center', justifyContent: 'center', paddingTop: 100, gap: 8 },
  emptyEmoji: { fontSize: 48, marginBottom: 8 },
  emptyTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  emptySub: { color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: '500' },
});