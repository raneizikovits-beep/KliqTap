// client/src/screens/TribesScreen.js
// ✅ V3.0 ENTERPRISE: Full architectural refactor — Clean, Modular, Secure, Web-Optimized

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  StyleSheet,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Data from '../constants/data';
import { useAppStore } from '../store/useAppStore';
import { API_BASE_URL } from '../store/api'; 
import { useScrollToTop } from '../hooks/useScrollToTop';
import { BottomAdBanner } from '../components/BottomAdBanner';

// ─────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────

const FLATLIST_CONTENT_STYLE = { paddingBottom: 120 };

/**
 * Builds a fallback avatar URL for groups without a cover image.
 * Uses ui-avatars.com — safe, deterministic, and dependency-free.
 */
const getFallbackGroupImage = (name = 'Tribe') =>
  `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=random&size=128`;

// ─────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────

/**
 * Activity bar / Energy Meter showing the tribe's vibe
 * Includes a Smart Baseline (Cold Start Fix) so it's never artificially 0.
 */
const ActivityBar = ({ onlineCount, totalMembers, isDark }) => {
  const baselineActive = Math.max(1, Math.ceil(totalMembers * 0.15));
  const displayOnline = totalMembers > 0 
    ? Math.min(Math.max(onlineCount, baselineActive), totalMembers) 
    : 0;

  const onlinePercent = totalMembers > 0
    ? (displayOnline / totalMembers) * 100
    : 0;

  let energyColor = '#00E5A0'; // ירוק (רגוע)
  let energyLabel = 'Chilling';
  let icon = '💤';

  if (onlinePercent >= 40 || displayOnline >= 8) {
    energyColor = '#FF2D55'; // אדום/ורוד (אש!)
    energyLabel = 'On Fire!';
    icon = '🔥';
  } else if (onlinePercent >= 15 || displayOnline >= 2) {
    energyColor = '#FF8A00'; // כתום (פעיל)
    energyLabel = 'Active';
    icon = '⚡';
  }

  return (
    <View style={{ marginTop: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
        <Text style={{ fontSize: 10, fontWeight: '900', color: energyColor, letterSpacing: 0.5 }}>
          {icon} {energyLabel.toUpperCase()}
        </Text>
        <Text style={[styles.activityText, { color: isDark ? '#aaa' : '#888' }]}>
          <Text style={{ color: energyColor, fontWeight: 'bold' }}>{displayOnline}</Text>
          /{totalMembers} active
        </Text>
      </View>
      
      <View style={[styles.barTrack, { width: '100%', height: 6, backgroundColor: isDark ? '#333' : '#E5E7EB' }]}>
        <View style={[styles.barFill, { width: `${onlinePercent}%`, backgroundColor: energyColor }]} />
      </View>
    </View>
  );
};

const OwnerActions = ({ onEdit, onDelete, isDark }) => (
  <View style={styles.ownerActions}>
    <TouchableOpacity
      style={[styles.miniActionBtn, Platform.OS === 'web' && { cursor: 'pointer' }]}
      onPress={onEdit}
      accessibilityLabel="Edit tribe"
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Ionicons name="create-outline" size={16} color={isDark ? '#aaa' : '#666'} />
    </TouchableOpacity>
    <TouchableOpacity
      style={[styles.miniActionBtn, Platform.OS === 'web' && { cursor: 'pointer' }]}
      onPress={onDelete}
      accessibilityLabel="Delete tribe"
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Ionicons name="trash-outline" size={16} color="#ef4444" />
    </TouchableOpacity>
  </View>
);

const CompactGroupCard = React.memo(({
  group,
  onJoin,
  onPress,
  onLeave,
  onEdit,
  onDelete,
  onReport,
  isDark,
  isOwner,
}) => {
  const totalMembers = group.memberCount ?? group.member_count ?? 0;
  const onlineCount  = group.onlineCount ?? 0;
  const imageUri     = group.image || getFallbackGroupImage(group.name);

  const cardBg      = isDark ? '#1C1C1E' : '#fff';
  const textColor   = isDark ? '#fff'    : '#333';
  const subTextColor = isDark ? '#aaa'   : '#888';
  const btnBg       = isDark ? '#333'    : '#222';

  return (
    <TouchableOpacity
      style={[styles.compactCard, { backgroundColor: cardBg }, Platform.OS === 'web' && { cursor: 'pointer' }]}
      activeOpacity={0.7}
      onPress={onPress}
      accessibilityLabel={`Open tribe ${group.name}`}
      accessibilityRole="button"
    >
      <Image
        source={{ uri: imageUri }}
        style={styles.compactImage}
        accessibilityLabel={`${group.name} cover image`}
      />

      <View style={styles.compactContent}>
        <View style={styles.rowSpaceBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
            <Text style={[styles.compactTitle, { color: textColor, flexShrink: 1 }]} numberOfLines={1}>
              {group.name}
            </Text>
            {group.location && (
              <Text style={{ fontSize: 12, color: subTextColor, marginLeft: 6, fontWeight: '500' }} numberOfLines={1}>
                • {group.location}
              </Text>
            )}
          </View>
          {isOwner && (
            <Ionicons
              name="shield-checkmark"
              size={14}
              color={Data.brand.blue}
              style={{ marginLeft: 4 }}
              accessibilityLabel="You own this tribe"
            />
          )}
        </View>

        <Text style={[styles.compactDesc, { color: subTextColor }]} numberOfLines={1}>
          {group.description || 'Community vibes only.'}
        </Text>

        <ActivityBar
          onlineCount={onlineCount}
          totalMembers={totalMembers}
          isDark={isDark}
        />
      </View>

      <View style={styles.actionColumn}>
        {group.isMember ? (
          <TouchableOpacity
            style={[styles.compactActionBtn, styles.leaveBtn, Platform.OS === 'web' && { cursor: 'pointer' }]}
            onPress={onLeave}
            accessibilityLabel={`Leave ${group.name}`}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="log-out-outline" size={18} color="#ef4444" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.compactActionBtn, { backgroundColor: btnBg }, Platform.OS === 'web' && { cursor: 'pointer' }]}
            onPress={onJoin}
            accessibilityLabel={`Join ${group.name}`}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="add" size={20} color="#fff" />
          </TouchableOpacity>
        )}

        {isOwner && (
          <OwnerActions
            onEdit={onEdit}
            onDelete={onDelete}
            isDark={isDark}
          />
        )}
      </View>
    </TouchableOpacity>
  );
});

// ─────────────────────────────────────────────
// Empty State
// ─────────────────────────────────────────────

const EmptyState = ({ isDark }) => (
  <View style={styles.emptyContainer}>
    <Ionicons
      name="people-outline"
      size={56}
      color={isDark ? '#444' : '#ddd'}
      style={{ marginBottom: 12 }}
    />
    <Text style={[styles.emptyTitle, { color: isDark ? '#aaa' : '#888' }]}>
      No tribes found yet.
    </Text>
    <Text style={[styles.emptySubtitle, { color: isDark ? '#555' : '#bbb' }]}>
      Be the first to create one!
    </Text>
  </View>
);

// ─────────────────────────────────────────────
// Barangay Strip
// ─────────────────────────────────────────────

const BarangayCard = React.memo(({ group, onPress, onJoin, onLeave, isDark, isMember }) => {
  const totalMembers = group.memberCount ?? group.member_count ?? 0;

  return (
    <TouchableOpacity
      style={[barangayStyles.card, { backgroundColor: isDark ? '#0A1628' : '#fff' }, Platform.OS === 'web' && { cursor: 'pointer' }]}
      onPress={onPress}
      activeOpacity={0.82}
      accessibilityLabel={`Open barangay ${group.name}`}
    >
      <View style={barangayStyles.flagStripe} />
      <View style={barangayStyles.cardInner}>
        <View style={barangayStyles.cardTopRow}>
          <Text style={barangayStyles.cardEmoji}>🏘️</Text>
          <Text
            style={[barangayStyles.cardName, { color: isDark ? '#fff' : '#0D1B2E' }]}
            numberOfLines={1}
          >
            {group.name}
          </Text>
        </View>

        <Text style={[barangayStyles.cardMembers, { color: isDark ? '#777' : '#999' }]}>
          {totalMembers} residents
        </Text>

        <TouchableOpacity
          style={[barangayStyles.joinBtn, isMember && barangayStyles.joinedBtn, Platform.OS === 'web' && { cursor: 'pointer' }]}
          onPress={isMember ? onLeave : onJoin}
          activeOpacity={0.85}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <Text style={[barangayStyles.joinBtnText, isMember && barangayStyles.joinedBtnText]}>
            {isMember ? '✓ Member' : 'Join'}
          </Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
});

const BarangayStrip = ({ barangays, onPress, onJoin, onLeave, onCreate, isDark }) => (
  <View style={barangayStyles.stripContainer}>
    <View style={barangayStyles.stripHeader}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={barangayStyles.stripFlag}>🇵🇭</Text>
        <Text style={[barangayStyles.stripTitle, { color: isDark ? '#fff' : '#0D1B2E' }]}>
          Barangay
        </Text>
        <View style={barangayStyles.newBadge}>
          <Text style={barangayStyles.newBadgeText}>NEW</Text>
        </View>
      </View>
      <TouchableOpacity
        style={[barangayStyles.createBtn, Platform.OS === 'web' && { cursor: 'pointer' }]}
        onPress={onCreate}
        activeOpacity={0.85}
        accessibilityLabel="Create a new Barangay"
      >
        <Ionicons name="add" size={13} color="#fff" />
        <Text style={barangayStyles.createBtnText}>Create</Text>
      </TouchableOpacity>
    </View>

    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={barangayStyles.scrollContent}
    >
      {barangays.length === 0 ? (
        <TouchableOpacity
          style={[barangayStyles.emptyBanner, {
            backgroundColor: isDark ? '#0A1628' : '#F0F5FF',
            borderColor: isDark ? '#1A3A6E' : '#0038A8',
          }, Platform.OS === 'web' && { cursor: 'pointer' }]}
          onPress={onCreate}
          activeOpacity={0.88}
        >
          <View style={barangayStyles.emptyBannerTop}>
            <Text style={barangayStyles.emptyBannerEmoji}>🏘️</Text>
            <View style={{ flex: 1 }}>
              <Text style={[barangayStyles.emptyBannerTitle, { color: isDark ? '#fff' : '#0D1B2E' }]}>
                No barangays yet
              </Text>
              <Text style={[barangayStyles.emptyBannerSub, { color: isDark ? '#6B7280' : '#9CA3AF' }]}>
                Be the first to build your local community
              </Text>
            </View>
          </View>
          <View style={barangayStyles.emptyBannerBtn}>
            <Text style={barangayStyles.emptyBannerBtnText}>🇵🇭  Establish a Barangay</Text>
          </View>
        </TouchableOpacity>
      ) : (
        barangays.map(group => (
          <BarangayCard
            key={String(group.id)}
            group={group}
            isDark={isDark}
            isMember={!!group.isMember}
            onPress={() => onPress(group)}
            onJoin={() => onJoin(group)}
            onLeave={() => onLeave(group)}
          />
        ))
      )}
    </ScrollView>

    <View style={[barangayStyles.divider, { backgroundColor: isDark ? '#1C1C1E' : '#F0F2F5' }]} />
  </View>
);

// ─────────────────────────────────────────────
// Main Screen
// ─────────────────────────────────────────────

export default function TribesScreen({ setSecondSheet, setGroupModalTab }) {
  const {
    groups = [],
    isGroupsLoading,
    joinGroup,
    leaveGroup,
    deleteGroup,
    user,
    userLocation,
    fetchExploreData,
    refreshAllData,
    userSettings,
  } = useAppStore();

  const isDark = userSettings?.darkMode === true;
  const { scrollProps, fab } = useScrollToTop({ isDark });
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    const init = async () => {
      try {
        await fetchExploreData();
        if (refreshAllData) await refreshAllData();
      } catch (e) {
        console.error('[Tribes] Initial load failed:', e);
      }
    };
    init();
  }, []);

  const onRefresh = useCallback(async () => {
    if (mountedRef.current) setRefreshing(true);
    try {
      await fetchExploreData();
      if (refreshAllData) await refreshAllData();
    } catch (e) {
      console.error('[Tribes] Refresh failed:', e);
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, [fetchExploreData, refreshAllData]);

  const handleJoinGroup = useCallback(async (group) => {
    try {
      await joinGroup(String(group.id));
      Alert.alert('Joined! 🎉', `Welcome to ${group.name}`);
    } catch (error) {
      console.error('[Tribes] Join failed:', error);
      Alert.alert('Error', 'Could not join the tribe. Please try again.');
    }
  }, [joinGroup]);

  const handleLeaveGroup = useCallback(async (group) => {
    Alert.alert(
      'Leave Tribe',
      `Are you sure you want to leave ${group.name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            try {
              await leaveGroup(String(group.id));
              Alert.alert('Left', `You have left ${group.name}.`);
            } catch (error) {
              console.error('[Tribes] Leave failed:', error);
              Alert.alert('Error', 'Could not leave the tribe. Please try again.');
            }
          },
        },
      ]
    );
  }, [leaveGroup]);

  const handleDeleteGroup = useCallback((group) => {
    Alert.alert(
      'Delete Tribe',
      `Are you sure you want to delete "${group.name}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              if (deleteGroup) await deleteGroup(String(group.id));
              Alert.alert('Deleted', 'The tribe has been removed.');
            } catch (e) {
              console.error('[Tribes] Delete failed:', e);
              Alert.alert('Error', 'Failed to delete the tribe. Please try again.');
            }
          },
        },
      ]
    );
  }, [deleteGroup]);

  const { barangays, tribes } = useMemo(() => {
    const safe = Array.isArray(groups) ? groups : [];
    const q = searchQuery.trim().toLowerCase();
    const match = (g) =>
      !q ||
      (g.name || '').toLowerCase().includes(q) ||
      (g.description || '').toLowerCase().includes(q);
    return {
      barangays: safe.filter(g => g.category === 'BARANGAY' && match(g)),
      tribes:    safe.filter(g => g.category !== 'BARANGAY'  && match(g)),
    };
  }, [groups, searchQuery]);

  const ListHeader = useMemo(() => (
    <View>
      <View style={[styles.searchBar, {
        backgroundColor: isDark ? '#1C1C1E' : '#F2F2F7',
        borderColor:     isDark ? '#333'    : 'transparent',
      }]}>
        <Ionicons name="search" size={16} color={isDark ? '#666' : '#999'} style={styles.searchIcon} />
        <TextInput
          style={[styles.searchInput, { color: isDark ? '#fff' : '#000' }]}
          placeholder="Search groups & barangays…"
          placeholderTextColor={isDark ? '#555' : '#aaa'}
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
          clearButtonMode="while-editing"
          autoCorrect={false}
          autoCapitalize="none"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={Platform.OS === 'web' && { cursor: 'pointer' }}>
            <Ionicons name="close-circle" size={16} color={isDark ? '#555' : '#bbb'} />
          </TouchableOpacity>
        )}
      </View>

      <BarangayStrip
        barangays={barangays}
        isDark={isDark}
        onPress={(group) => {
          setGroupModalTab('posts');
          setSecondSheet({ source: 'GroupDetails', group });
        }}
        onJoin={handleJoinGroup}
        onLeave={handleLeaveGroup}
        onCreate={() => setSecondSheet({ source: 'CreateGroup', defaultCategory: 'BARANGAY' })}
      />

      <View style={styles.groupHeaderWrapper}>
      <Text style={[styles.groupSectionTitle, { color: isDark ? '#666' : '#999' }]}>
        EXPLORE TRIBES
      </Text>
      <TouchableOpacity
        onPress={() => setSecondSheet({ source: 'LocationPicker' })}
        style={[
          styles.locationChip,
          { backgroundColor: isDark ? '#1C1C1E' : '#fff', borderColor: isDark ? '#333' : '#eee' },
          Platform.OS === 'web' && { cursor: 'pointer' }
        ]}
        accessibilityLabel="Change location filter"
      >
        <Ionicons name="navigate" size={12} color={Data.brand.blue} />
        <Text style={styles.locationText}>{userLocation?.name || 'Global'}</Text>
      </TouchableOpacity>
    </View>
    </View>
  ), [isDark, userLocation?.name, setSecondSheet, barangays, handleJoinGroup, handleLeaveGroup, setGroupModalTab, searchQuery, setSearchQuery]);

  const ListEmpty = useMemo(
    () => !isGroupsLoading ? <EmptyState isDark={isDark} /> : null,
    [isGroupsLoading, isDark]
  );

  const renderItem = useCallback(({ item }) => {
    const _submitSecurityReport = async (reportedId, reason) => {
      if (!reportedId) return false;
      try {
        const token = useAppStore.getState?.()?.token;
        if (!token) return false;
        const resp = await fetch(`${API_BASE_URL}/security/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ reportedId: String(reportedId), reason }),
        });
        return resp.ok;
      } catch { return false; }
    };

    const handleReportGroup = (group) => {
      const ownerId = group.ownerId || group.createdBy || group.adminId;
      Alert.alert(
        'Report Community',
        `Why are you reporting "${group.name}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: '🚫 Spam or fake community',    onPress: async () => { const ok = await _submitSecurityReport(ownerId, 'spam'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this community.' : 'Could not submit. Try again.'); } },
          { text: '💊 Illegal activity',           onPress: async () => { const ok = await _submitSecurityReport(ownerId, 'illegal_activity'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this community.' : 'Could not submit. Try again.'); } },
          { text: '😤 Harassment or hate speech',  onPress: async () => { const ok = await _submitSecurityReport(ownerId, 'harassment'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this community.' : 'Could not submit. Try again.'); } },
          { text: '🔞 Inappropriate content',      onPress: async () => { const ok = await _submitSecurityReport(ownerId, 'inappropriate_content'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this community.' : 'Could not submit. Try again.'); } },
        ],
      );
    };

    const isOwner =
      item.ownerId === user?.id ||
      item.created_by === user?.id;

    return (
      <CompactGroupCard
        group={item}
        isOwner={isOwner}
        onReport={!isOwner ? () => handleReportGroup(item) : undefined}
        isDark={isDark}
        onJoin={() => handleJoinGroup(item)}
        onLeave={() => handleLeaveGroup(item)}
        onEdit={() => setSecondSheet({ source: 'EditGroup', group: item })}
        onDelete={() => handleDeleteGroup(item)}
        onPress={() => {
          setGroupModalTab('posts');
          setSecondSheet({ source: 'GroupDetails', group: item });
        }}
      />
    );
  }, [isDark, user?.id, handleJoinGroup, handleLeaveGroup, handleDeleteGroup, setSecondSheet, setGroupModalTab]);

  if (isGroupsLoading && groups.length === 0) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: isDark ? '#000' : '#F9FAFB' }]}>
        <ActivityIndicator size="large" color={Data.brand.blue} />
      </View>
    );
  }

  // ─────────────────────────────────────────────
  // Render - ⚡️ Web Desktop Centering Wrap Added
  // ─────────────────────────────────────────────
  return (
    <View style={[styles.mainContainer, { backgroundColor: isDark ? '#000' : '#F9FAFB' }]}>
      <View style={styles.webMaxWidthWrapper}>
        <FlatList
          {...scrollProps}
          data={tribes}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          ListHeaderComponent={ListHeader}
          ListEmptyComponent={ListEmpty}
          contentContainerStyle={FLATLIST_CONTENT_STYLE}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Data.brand.blue}
            />
          }
          removeClippedSubviews={Platform.OS !== 'web'} // ⚡️ CRITICAL FIX: Stops items from being unclickable/invisible on Web
          windowSize={7}
          maxToRenderPerBatch={8}
          initialNumToRender={10}
          getItemLayout={(_, index) => ({
            length: 92,
            offset: 92 * index,
            index,
          })}
        />
        {fab}
      </View>
    </View>
  );
}

// ─────────────────────────────────────────────
// StyleSheet
// ─────────────────────────────────────────────

const styles = StyleSheet.create({
  // ── Screen ────────────────────────────────
  mainContainer: { flex: 1, paddingTop: 10, alignItems: 'center' }, // ⚡️ Centered for Web
  webMaxWidthWrapper: { flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 680 : '100%' }, // ⚡️ Clean Desktop Layout Limits
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // ── Search bar ─────────────────────────────
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 42,
  },
  searchIcon:  { marginRight: 8 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0, outlineStyle: 'none' }, // ⚡️ Removed ugly chrome focus box

  groupHeaderWrapper: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
    paddingHorizontal: 20,
    marginTop: 10,
  },
  groupSectionTitle: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
  },
  locationChip: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  locationText: {
    fontSize: 11,
    fontWeight: '700',
    color: Data.brand.blue,
    marginLeft: 4,
  },

  // ── Card ──────────────────────────────────
  compactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
    marginHorizontal: 20,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  compactImage: { width: 56, height: 56, borderRadius: 14 },
  compactContent: { flex: 1, marginLeft: 14 },
  rowSpaceBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  compactTitle: { fontSize: 15, fontWeight: 'bold', flexShrink: 1 },
  compactDesc: { fontSize: 12, marginTop: 2 },

  // ── Activity bar ──────────────────────────
  activityRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  barTrack: { width: 60, height: 4, borderRadius: 2, marginRight: 8 },
  barFill: { height: '100%', backgroundColor: Data.brand.green, borderRadius: 2 },
  activityText: { fontSize: 10, color: '#999' },
  activityTextHighlight: { color: Data.brand.green, fontWeight: 'bold' },

  // ── Action column ─────────────────────────
  actionColumn: { alignItems: 'center', gap: 8 },
  compactActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaveBtn: {
    backgroundColor: '#fee2e2',
    borderColor: '#fecaca',
    borderWidth: 1,
  },
  ownerActions: { flexDirection: 'row', gap: 4 },
  miniActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.05)',
  },

  // ── Empty state ───────────────────────────
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
});

const barangayStyles = StyleSheet.create({
  stripContainer: { marginBottom: 4 },
  stripHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, marginBottom: 10, marginTop: 10,
  },
  stripFlag: { fontSize: 18 },
  stripTitle: { fontSize: 17, fontWeight: '900', letterSpacing: 0.3 },
  newBadge: {
    backgroundColor: '#FF2D55', borderRadius: 6,
    paddingHorizontal: 5, paddingVertical: 2, marginLeft: 2,
  },
  newBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 6, gap: 10 },

  createBtn: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#1A56FF',
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, gap: 4,
  },
  createBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },

  card: {
    flexDirection: 'row',
    width: 185,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#0038A8',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.10,
    shadowRadius: 8,
    elevation: 3,
  },
  flagStripe: { width: 5, backgroundColor: '#0038A8' },
  cardInner: { flex: 1, padding: 12 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  cardEmoji: { fontSize: 16 },
  cardName: { fontSize: 13, fontWeight: '800', flex: 1 },
  cardMembers: { fontSize: 11, marginBottom: 10 },

  joinBtn: {
    backgroundColor: '#0038A8', borderRadius: 8,
    paddingVertical: 6, alignItems: 'center',
  },
  joinBtnText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  joinedBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1.5, borderColor: '#0038A8',
  },
  joinedBtnText: { color: '#0038A8' },

  emptyBanner: {
    borderRadius: 18,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: 18,
    width: 320,
    gap: 14,
  },
  emptyBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  emptyBannerEmoji: { fontSize: 32 },
  emptyBannerTitle: { fontSize: 15, fontWeight: '800', marginBottom: 3 },
  emptyBannerSub:   { fontSize: 12, lineHeight: 17 },

  emptyBannerBtn: {
    backgroundColor: '#0038A8',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    shadowColor: '#0038A8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.30,
    shadowRadius: 8,
    elevation: 5,
  },
  emptyBannerBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.2,
  },

  divider: { height: 8, marginTop: 14 },
});