// client/src/components/Header.js
// ⭐️ PRODUCTION GRADE: Ultra-Clean JSX + Optimized Spacing ⭐️

import React, { memo, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons'; 
import { useNavigation } from '@react-navigation/native';
import { brand } from '../constants/data';
import { useAppStore } from '../store/useAppStore'; 

const Header = ({ openSettings, openSearch, openSupport, openRadar, openLeaderboard, openMatch }) => {
  const settings = useAppStore(state => state.userSettings || {});
  const isDark = settings.darkMode === true;
  const navigation = useNavigation();
  const { width } = useWindowDimensions();

  const timerRef = useRef(null);

  const handlePressIn = () => {
    timerRef.current = setTimeout(() => {
      navigation.navigate('AdminNotice');
    }, 10000); 
  };

  const handlePressOut = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const headerBg = isDark ? '#000' : '#fff';
  const borderColor = isDark ? '#222' : '#f5f5f5';
  const iconBtnBg = isDark ? '#1C1C1E' : '#F5F7FA';
  const iconColor = isDark ? '#fff' : '#333';
  const logoKliqColor = isDark ? '#fff' : brand.blue;

  // צבעים מיוחדים לריבוע של הכתר (רקע צהוב חזק יותר ומסגרת)
  const crownBg = isDark ? 'rgba(255, 215, 0, 0.2)' : 'rgba(255, 215, 0, 0.25)';
  const crownBorder = isDark ? 'rgba(255, 215, 0, 0.4)' : 'rgba(255, 215, 0, 0.6)';

  return (
    <View style={[localStyles.headerContainer, { backgroundColor: headerBg, borderBottomColor: borderColor }]}>
      <View style={localStyles.contentRow}>
        
        <TouchableOpacity 
          style={localStyles.logoSection}
          activeOpacity={1} 
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
        >
          <View style={localStyles.logoIconBg}>
            <Ionicons name="scan-outline" size={16} color="#fff" />
          </View>
          <View style={localStyles.logoTextContainer}>
            <Text style={[localStyles.logoKliq, { color: logoKliqColor }]}>KliQ</Text>
            <Text style={localStyles.logoTap}>Tap</Text>
          </View>
        </TouchableOpacity>

        <View style={localStyles.actionsRow}>
          
          {/* ⚡️ 1. KLIQ SPARKS BUTTON (אש אמיתית ממערכת ההפעלה) ⚡️ */}
          <TouchableOpacity
            onPress={openMatch}
            style={localStyles.matchBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open Kliq Sparks"
          >
            <Text style={localStyles.realFireIcon}>🔥</Text> 
            {width > 395 && <Text style={localStyles.matchText}>Sparks</Text>}
          </TouchableOpacity>

          {/* ⚡️ 2. RADAR / LIVE BUTTON ⚡️ */}
          <TouchableOpacity
            onPress={openRadar}
            style={localStyles.radarBtn}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open Radar"
          >
            <MaterialCommunityIcons name="radar" size={13} color="#fff" />
            {width > 395 && <Text style={localStyles.radarText}>Live</Text>}
          </TouchableOpacity>

          {/* ⚡️ 3. LEADERBOARD / CROWN BUTTON (ריבוע צהוב מודגש עם כתר זהב) ⚡️ */}
          <TouchableOpacity
            onPress={openLeaderboard}
            style={[localStyles.crownBtn, { backgroundColor: crownBg, borderColor: crownBorder, borderWidth: 1 }]}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Open Leaderboard"
          >
            <MaterialCommunityIcons 
              name="crown" 
              size={17} 
              color="#FFD700" 
              style={localStyles.goldCrownGlow} 
            />
          </TouchableOpacity>
          
          {/* שאר הכפתורים נשארו בגודל הרגיל והמקורי */}
          <TouchableOpacity
            onPress={openSupport}
            style={[localStyles.iconBtn, { backgroundColor: iconBtnBg }]}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Open Support"
          >
            <Ionicons name="heart-circle-outline" size={18} color={iconColor} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={openSearch}
            style={[localStyles.iconBtn, { backgroundColor: iconBtnBg }]}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Open Search"
          >
            <Ionicons name="search-outline" size={16} color={iconColor} />
          </TouchableOpacity>
          
          <TouchableOpacity
            onPress={openSettings}
            style={[localStyles.iconBtn, { backgroundColor: iconBtnBg }]}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Open Settings"
          >
            <Ionicons name="settings-outline" size={16} color={iconColor} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

export default memo(Header);

const localStyles = StyleSheet.create({
    headerContainer: {
        paddingTop: Platform.OS === 'android' ? 6 : 0, 
        paddingBottom: 10, 
        paddingHorizontal: 4, 
        borderBottomWidth: 1,
        elevation: 2, 
        zIndex: 100,
    },
    contentRow: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        justifyContent: 'space-between', 
        height: 50 
    },
    logoSection: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        marginLeft: 4 
    },
    logoIconBg: { 
        width: 28, 
        height: 28, 
        borderRadius: 8, 
        backgroundColor: brand.blue, 
        justifyContent: 'center', 
        alignItems: 'center', 
        marginRight: 6 
    },
    logoTextContainer: { 
        flexDirection: 'row', 
        alignItems: 'baseline' 
    },
    logoKliq: { 
        fontSize: 18, 
        fontWeight: '900', 
        letterSpacing: -0.8 
    },
    logoTap: { 
        fontSize: 18, 
        fontWeight: '300', 
        color: brand.orange, 
        letterSpacing: -0.8 
    },
    actionsRow: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        gap: 5, 
        flexShrink: 1, 
        paddingRight: 4 
    },
    iconBtn: { 
        width: 30, 
        height: 36, 
        borderRadius: 8, 
        justifyContent: 'center', 
        alignItems: 'center' 
    },
    // ⚡️ כפתור הכתר מורחב ומוקטן מעט ברוחב
    crownBtn: { 
        width: 34, 
        height: 36, 
        borderRadius: 8, 
        justifyContent: 'center', 
        alignItems: 'center' 
    },
    goldCrownGlow: {
        textShadowColor: 'rgba(255, 215, 0, 0.4)',
        textShadowRadius: 8,
        textShadowOffset: { width: 0, height: 0 }
    },
    // ⚡️ כפתור הסטוצים/Sparks מורחב ומוקטן מעט
    matchBtn: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        backgroundColor: '#1C1C1E', 
        paddingHorizontal: 9, 
        borderRadius: 8, 
        height: 36, 
        justifyContent: 'center'
    },
    realFireIcon: {
        fontSize: 11,
        marginRight: 2,
        textShadowColor: 'rgba(255, 69, 0, 0.5)', 
        textShadowRadius: 6,
        textShadowOffset: { width: 0, height: 1 }
    },
    matchText: {
        color: '#FF9F0A', 
        fontWeight: '800', 
        marginLeft: 2, 
        fontSize: 8 
    },
    // ⚡️ כפתור הרדאר/Live מורחב ומוקטן מעט
    radarBtn: { 
        flexDirection: 'row', 
        alignItems: 'center', 
        backgroundColor: '#FF2D55', 
        paddingHorizontal: 9, 
        borderRadius: 8, 
        height: 36, 
        justifyContent: 'center'
    },
    radarText: { 
        color: '#fff', 
        fontWeight: '800', 
        marginLeft: 4, 
        fontSize: 8 
    }
});