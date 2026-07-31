// client/src/components/ScrollToTopFab.js
//
// כפתור "חזור לראש" צף — מופיע כשגוללים מעבר ל-SHOW_AFTER_OFFSET פיקסלים.
//
// שימוש בתוך מסך ה-Feed שלך:
//
//   import ScrollToTopFab from '../components/ScrollToTopFab';
//
//   const listRef     = useRef(null);
//   const [yOffset, setYOffset] = useState(0);
//
//   <FlatList
//     ref={listRef}
//     onScroll={(e) => setYOffset(e.nativeEvent.contentOffset.y)}
//     scrollEventThrottle={100}
//     ...
//   />
//
//   <ScrollToTopFab scrollY={yOffset} listRef={listRef} isDark={isDark} />
//
// הכפתור עצמו כבר מטפל בהצגה/הסתרה — לא צריך שום if/state נוסף בהורה.

import React, { useEffect, useRef, useCallback } from 'react';
import {
  TouchableOpacity, Animated, StyleSheet, Platform, Text,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// ── הגדרות ───────────────────────────────────────────────────────────────────
const SHOW_AFTER_OFFSET = 400; // פיקסלים לפני שמופיע
const BOTTOM_OFFSET     = 90;  // ריווח מהתחתית (מעל ה-tab bar)

export default function ScrollToTopFab({ scrollY, listRef, isDark }) {
  const insets  = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;
  const scale   = useRef(new Animated.Value(0.7)).current;
  const isShown = useRef(false);

  useEffect(() => {
    const shouldShow = scrollY > SHOW_AFTER_OFFSET;
    if (shouldShow === isShown.current) return;
    isShown.current = shouldShow;

    Animated.parallel([
      Animated.spring(scale, {
        toValue: shouldShow ? 1 : 0.7,
        friction: 5,
        tension: 80,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: shouldShow ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scrollY, opacity, scale]);

  const handlePress = useCallback(() => {
    if (listRef?.current) {
      // FlatList / SectionList
      if (listRef.current.scrollToOffset) {
        listRef.current.scrollToOffset({ offset: 0, animated: true });
      }
      // ScrollView
      else if (listRef.current.scrollTo) {
        listRef.current.scrollTo({ y: 0, animated: true });
      }
    }
  }, [listRef]);

  const bottom = BOTTOM_OFFSET + (insets?.bottom ?? 0);

  return (
    <Animated.View
      style={[
        styles.fab,
        {
          bottom,
          left: 16,           // 🔄 שמאל במקום ימין
          opacity,
          transform: [{ scale }],
          backgroundColor: isDark ? '#1C1C1E' : '#fff',
          shadowColor: isDark ? '#000' : '#555',
        },
      ]}
      pointerEvents={scrollY > SHOW_AFTER_OFFSET ? 'auto' : 'none'}
    >
      <TouchableOpacity
        onPress={handlePress}
        activeOpacity={0.8}
        style={styles.inner}
        accessibilityLabel="Scroll to top"
        accessibilityRole="button"
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="arrow-up" size={20} color={isDark ? '#fff' : '#111'} />
        <Text style={[styles.label, { color: isDark ? '#aaa' : '#555' }]}>Top</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    borderRadius: 28,
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    // Shadow iOS
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    // Shadow Android
    elevation: 8,
    zIndex: 99,
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
  },
});