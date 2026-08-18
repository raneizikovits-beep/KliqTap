// client/src/components/KliqPulseBoard.js
// ⭐️ V9.2 KLIQMIND OMEGA: IMAGE SCALING FIX (WEB) ⭐️
// ─────────────────────────────────────────────────────────────────────────────
// AUDIT FIXES vs V9.1:
//   ✅ [UI] Added `imageStyle={{ resizeMode: 'cover', borderRadius: 24 }}` to ImageBackground.
//           This prevents the image from looking awkwardly stretched, zoomed in, or cropped
//           incorrectly on web browsers.

import React, { useEffect, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, Animated, ImageBackground } from 'react-native';
import { useAppStore } from '../store/useAppStore';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

const STANDARD_VIBES = new Set([
  'Happy', 'Sad', 'Neutral', 'Tired', 'Broken', 'Excited', 'Angry', 'Relaxed', 'Bored', 'Sick',
  'Focused', 'Party', 'Work', 'Study', 'Gym', 'Gaming', 'Travel', 'Foodie', 'Driving', 'Coding',
  'Love', 'Cool', 'Normal', 'Chill', 'Lit', 'Vibing', 'Music', 'Nature', 'Art', 'Fashion',
]);

const KliqPulseBoard = () => {
  const { userSettings, pulses = [] } = useAppStore();
  const isDark = userSettings?.darkMode === true;

  const activeAdminPulse = useMemo(
    () => pulses.find((p) => !STANDARD_VIBES.has(p.vibe)),
    [pulses]
  );

  const pulseKey = activeAdminPulse?.id ?? activeAdminPulse?.vibe ?? 'system';

  const fadeAnim   = useRef(new Animated.Value(0)).current;
  const slideAnim  = useRef(new Animated.Value(20)).current;
  const breathAnim = useRef(new Animated.Value(1)).current;
  const barAnim    = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const breathLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathAnim, { toValue: 1.02, duration: 2500, useNativeDriver: true }),
        Animated.timing(breathAnim, { toValue: 1, duration: 2500, useNativeDriver: true }),
      ])
    );
    const barLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(barAnim, { toValue: 1, duration: 3000, useNativeDriver: false }),
        Animated.timing(barAnim, { toValue: 0, duration: 0, useNativeDriver: false }),
      ])
    );

    breathLoop.start();
    barLoop.start();

    return () => {
      breathLoop.stop();
      barLoop.stop();
    };
  }, [breathAnim, barAnim]);

  useEffect(() => {
    fadeAnim.setValue(0);
    slideAnim.setValue(20);
    const entrance = Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, tension: 40, friction: 8, useNativeDriver: true }),
    ]);
    entrance.start();
    return () => entrance.stop();
  }, [pulseKey, fadeAnim, slideAnim]);

  const barWidth = barAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const displayTitle = activeAdminPulse?.vibe || `SYSTEM: ONLINE`;
  const displayMessage = activeAdminPulse?.text || `Neural link synchronized.\nMonitoring KliqTap network...`;
  const imageSource = useMemo(
    () => (activeAdminPulse?.imageUrl ? { uri: activeAdminPulse.imageUrl } : null),
    [activeAdminPulse?.imageUrl]
  );

  return (
    <Animated.View
      style={[
        localStyles.outerWrapper,
        { transform: [{ scale: breathAnim }] }
      ]}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`${displayTitle}. ${displayMessage}`}
    >
      <View style={[localStyles.container, { borderColor: isDark ? '#333' : '#E5E7EB' }]}>
        {imageSource ? (
          <ImageBackground 
            source={imageSource} 
            style={localStyles.fullBgImage}
            imageStyle={{ resizeMode: 'cover', borderRadius: 24 }} // ⭐️ FIX: Proper image scaling for Web
          >
            <LinearGradient
              colors={['transparent', 'rgba(0,0,0,0.8)', 'rgba(0,0,0,0.98)']}
              style={localStyles.overlayGradient}
            >
              <Animated.View style={[localStyles.textContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                <Text style={localStyles.title} numberOfLines={2} adjustsFontSizeToFit>
                  {displayTitle}
                </Text>
                <Text style={localStyles.message}>{displayMessage}</Text>
              </Animated.View>
            </LinearGradient>
          </ImageBackground>
        ) : (
          <LinearGradient
            colors={isDark ? ['#0B0914', '#1A1635', '#2A2359'] : ['#222', '#333', '#111']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={localStyles.fullBgImage}
          >
            <View style={localStyles.fallbackContent}>
              <MaterialCommunityIcons name="shield-check" size={48} color="#00E5FF" style={{ marginBottom: 15 }} />
              <Animated.View style={[localStyles.textContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                <Text style={localStyles.title} numberOfLines={2} adjustsFontSizeToFit>
                  {displayTitle}
                </Text>
                <Text style={localStyles.message}>{displayMessage}</Text>
              </Animated.View>
            </View>
          </LinearGradient>
        )}
        
        <View style={localStyles.powerBar}>
          <Animated.View style={[localStyles.powerFill, { width: barWidth }]} />
        </View>
      </View>
    </Animated.View>
  );
};

const localStyles = StyleSheet.create({
  outerWrapper: {
    marginHorizontal: 15,
    marginBottom: 25,
    borderRadius: 24,
    elevation: 10,
    shadowColor: "#00E5FF",
    shadowOpacity: 0.3,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 8 }
  },
  container: {
    height: 220, 
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#111'
  },
  fullBgImage: {
    width: '100%',
    height: '100%',
    justifyContent: 'flex-end',
  },
  overlayGradient: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 25,
    justifyContent: 'flex-end',
    alignItems: 'center', 
    width: '100%',
  },
  fallbackContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    width: '100%',
  },
  textContainer: {
    alignItems: 'center', 
    justifyContent: 'center',
    width: '100%',
  },
  title: {
    color: '#00E5FF',
    fontWeight: '900',
    fontSize: 22,
    letterSpacing: 1.5,
    marginBottom: 8,
    textTransform: 'uppercase',
    width: '100%',
    textAlign: 'center', 
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6
  },
  message: {
    color: '#E0E7FF',
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 22,
    width: '100%',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4
  },
  powerBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  powerFill: {
    height: '100%',
    backgroundColor: '#00E5FF',
    shadowColor: '#00E5FF',
    shadowOpacity: 1,
    shadowRadius: 8
  }
});

export default KliqPulseBoard;