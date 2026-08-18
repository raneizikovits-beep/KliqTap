// client/src/components/GroupUpdatesBar.js
// ⭐️ V2.2 — Removed fake DEMO_GROUP_UPDATES from the real story bar ⭐️
//
// [V2.2 CHANGES — Engineering Audit Fix]:
//   [FIX CRITICAL] displayUpdates was merging DEMO_GROUP_UPDATES (hardcoded fake
//                  group names/images from constants/data.js — "AI Developers",
//                  "Students", etc. with Unsplash stock photos) into the real
//                  story bar shown to every user in production, alongside their
//                  actual pulse. Confirmed via pulse.service.js that `pulses` in
//                  the store is already real data (GET /pulse/feed via
//                  fetchActivePulses()) — replaced the demo merge with real
//                  other-users'-pulses mapping. No fallback to demo content.
//
// [Previous V2.1]:
//   [FIX LOW]  onLongPress handler: `item.text?.substring(0, 30) + '...'` produced
//              the literal string "undefined..." when item.text was null or absent.
//              Fixed to `item.text ? item.text.substring(0, 30) + '...' : ''`.
//
// [Previous V2.0]:
//   [FIX-G]  Removed DEMO_GROUP_UPDATES from useMemo deps (it's a module constant).
//   [FIX-S1] Added dark mode awareness via userSettings.darkMode.
//   [DRY]    Add Update item as module-level constant builder.

import React, { memo, useMemo } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { brand, imageFor } from '../constants/data';
import { styles } from '../constants/styles';
import { useAppStore } from '../store/useAppStore';

// --- GroupUpdateBubble component ---
const GroupUpdateBubble = memo(({ item, onPress, onLongPress, onAddStory, isDark }) => {
  const isAddButton = item.isSelf || item.id === 'u1';
  const imageSource = item.img ? { uri: item.img } : null;

  const getBorderColor = () => {
    if (isAddButton) return brand.blue;
    if (item.isNew) return brand.yellow;
    return brand.soft;
  };

  const handlePress = () => {
    if (isAddButton) onAddStory();
    else onPress(item);
  };

  return (
    <TouchableOpacity onPress={handlePress} onLongPress={onLongPress} style={styles.intentionBubble}>
      <View style={[styles.intentionAvatarRing, { borderColor: getBorderColor() }]}>
        {isAddButton ? (
          <View style={[styles.intentionAddBtn, isDark && localStyles.intentionAddBtnDark]}>
            <Text style={{ color: brand.blue, fontSize: 18, fontWeight: '700' }}>+</Text>
          </View>
        ) : (
          <Image source={imageSource} style={styles.intentionAvatar} />
        )}
        {item.isLive && !isAddButton && (
          <View style={styles.liveIndicator} />
        )}
      </View>
      <Text
        style={[styles.intentionLabel, isDark && localStyles.intentionLabelDark]}
        numberOfLines={1}
      >
        {item.name}
      </Text>
    </TouchableOpacity>
  );
});

// --- GroupUpdatesBar component ---
const GroupUpdatesBar = ({ onOpenStory, onOpenProfile, onAddStory }) => {
  const { user, pulses, isDark } = useAppStore(
    useShallow((state) => ({
      user: state.user,
      pulses: state.pulses || [],
      isDark: state.userSettings?.darkMode === true,
    }))
  );

  // [FIX CRITICAL] Was merging DEMO_GROUP_UPDATES (hardcoded fake group names/images
  // from constants/data.js) into the real story bar shown to every user in production.
  // `pulses` here is the real, live list from the store (populated via
  // pulse.service.js's fetchActivePulses() -> GET /pulse/feed) — it already contains
  // every other user's active pulse, so there is no need for placeholder content.
  // Root-cause fix: build the bar entirely from real pulses; no demo fallback merge.
  const displayUpdates = useMemo(() => {
    const myUserId = String(user?.id || '');
    const myPulse = pulses.find(p => String(p.author?.id || '') === myUserId);

    const addUpdateItem = {
      id: 'u1',
      name: 'Add Update',
      img: user?.avatarUrl,
      isSelf: true,
      text: 'Share an update...',
      isNew: false,
      isLive: false,
    };

    const updates = [];

    if (myPulse) {
      updates.push({
        id: myPulse.id,
        name: user?.name || 'My Vibe',
        img: user?.avatarUrl,
        isSelf: false,
        isNew: true,
        isLive: true,
        text: myPulse.text,
      });
    } else {
      updates.push(addUpdateItem);
    }

    // Real active pulses from other users — replaces the old DEMO_GROUP_UPDATES merge.
    // NOTE: `isNew` is left false here — there's no "seen/unseen" tracking field coming
    // back from the API in what I've reviewed so far. If the backend adds one (e.g.
    // `pulse.seenByMe`), wire it in here instead of guessing at a highlight ring.
    pulses
      .filter(p => String(p.author?.id || '') !== myUserId)
      .forEach(p => {
        const authorName = p.author?.name || p.author?.username || 'User';
        updates.push({
          id: p.id,
          name: authorName,
          img: p.author?.avatarUrl || imageFor(authorName),
          isSelf: false,
          isNew: false,
          isLive: true,
          text: p.text,
        });
      });

    return updates;
  }, [pulses, user]);

  return (
    <View style={[styles.pulseBarContainer, isDark && localStyles.barContainerDark]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.intentionsContainer}
      >
        {displayUpdates.map(item => (
          <GroupUpdateBubble
            key={item.id}
            item={item}
            isDark={isDark}
            onAddStory={onAddStory}
            onPress={(pressedItem) => {
              onOpenProfile(null);
              onOpenStory(pressedItem);
            }}
            onLongPress={() => {
              onOpenStory(null);
              onOpenProfile({
                name: item.name,
                img:  item.img,
                // [FIX LOW] item.text can be null/undefined; `?.substring` returns undefined,
                // and `undefined + '...'` = `'undefined...'`. Guard explicitly.
                intent: item.text ? item.text.substring(0, 30) + '...' : '',
              });
            }}
          />
        ))}
      </ScrollView>
    </View>
  );
};

export default memo(GroupUpdatesBar);

const localStyles = StyleSheet.create({
  barContainerDark: { backgroundColor: '#0a0a0a' },
  intentionAddBtnDark: { backgroundColor: '#1C1C1E' },
  intentionLabelDark: { color: '#ddd' },
});