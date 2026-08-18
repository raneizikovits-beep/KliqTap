// client/src/components/modals/RadarModal.js
// ⭐️ ULTIMATE RADAR VISUAL VERSION — Animated Sweep + Global 3D Map + Clustering + Fixes ⭐️

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  View, Text, TouchableOpacity,
  StyleSheet, ActivityIndicator, Image,
  Switch, Platform, Animated, Easing, ScrollView, Alert
} from 'react-native';
import Slider from '@react-native-community/slider';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAppStore } from '../../store/useAppStore';
import { brand } from '../../constants/data';
import { fetchAPI } from '../../store/api';
import { BottomAdBanner } from '../BottomAdBanner';

// ייבוא מפות - Clustering ומפות רגילות
import MapView, { Marker, UrlTile } from './MapWrapper';

// WebView for web-safe global map rendering
let WebView = null;
if (Platform.OS !== 'web') {
  try { WebView = require('react-native-webview').WebView; } catch (_) {}
}

const IS_WEB = Platform.OS === 'web';

// גדלים מאוזנים — נקודות גדולות יותר ומרוחקות מהמרכז
const RADAR_SIZE = 290; 
const RADAR_CENTER = RADAR_SIZE / 2;
const RADAR_RADIUS = RADAR_CENTER - 8;
const DOT_SIZE = 32;   // גדול יותר — ברור וקליק נוח
const MIN_DIST = DOT_SIZE + 6; // מרווח גדול יותר בין נקודות

// ─── Helpers ────────────────────────────────────────────────────────────────

const getFuzzyDistance = (distanceKm) => {
  if (distanceKm < 0.2) return 'Right nearby 📍';
  if (distanceKm < 1.0) return 'A few streets away 🚶';
  if (distanceKm < 3.0) return 'In your neighborhood 🏘️';
  if (distanceKm > 100) return 'In another city ✈️';
  if (distanceKm > 1000) return 'Across the globe 🌍';
  return 'A short drive away 🚗';
};

const calculateDistance = (lat1, lon1, lat2, lon2) => {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
  const R = 6371; // km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
};

const distanceToRadius = (distanceKm, maxRadiusKm) => {
  const capped = Math.min(distanceKm, maxRadiusKm);
  const pct = capped / maxRadiusKm;
  const MIN_PCT = 0.22; // 0.12 היה קרוב מדי למרכז — עכשיו מתחיל ב-22% מהרדיוס
  return (MIN_PCT + pct * (1 - MIN_PCT)) * RADAR_RADIUS;
};

const getBaseAngle = (id) => {
  let hash = 0;
  const str = String(id || Math.random());
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) & 0xffffffff;
  }
  return ((Math.abs(hash) % 360) * Math.PI) / 180;
};

const computeRadarPositions = (items, maxRadiusKm) => {
  if (!items.length) return [];

  const pts = items.map(item => {
    const r = distanceToRadius(item.distance_km || 0, maxRadiusKm);
    const a = getBaseAngle(item.id);
    return {
      id: item.id,
      x: RADAR_CENTER + r * Math.cos(a),
      y: RADAR_CENTER + r * Math.sin(a),
      r,           
    };
  });

  for (let pass = 0; pass < 10; pass++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[j].x - pts[i].x;
        const dy = pts[j].y - pts[i].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < MIN_DIST && dist > 0.01) {
          const overlap = (MIN_DIST - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          pts[i].x -= nx * overlap;
          pts[i].y -= ny * overlap;
          pts[j].x += nx * overlap;
          pts[j].y += ny * overlap;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  const margin = DOT_SIZE / 2 + 4;
  pts.forEach(p => {
    const dx = p.x - RADAR_CENTER;
    const dy = p.y - RADAR_CENTER;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const maxR = RADAR_RADIUS - margin;
    if (dist > maxR) {
      const scale = maxR / dist;
      p.x = RADAR_CENTER + dx * scale;
      p.y = RADAR_CENTER + dy * scale;
    }
  });

  return pts; 
};

// ─── Radar Sweep Animation ───────────────────────────────────────────────────

const RadarSweep = ({ isDark }) => {
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 3000,
        easing: Easing.linear,
        useNativeDriver: false,
      })
    );
    anim.start();
    return () => anim.stop();
  }, []);

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const ACCENT = brand.blue || '#00FFB2';

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { transform: [{ rotate }] },
      ]}
      pointerEvents="none"
    >
      {[...Array(20)].map((_, i) => {
        const angle = (i / 20) * 90;
        const opacity = (1 - i / 20) * 0.35;
        const tx = RADAR_CENTER;
        const ty = RADAR_CENTER;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              width: RADAR_RADIUS,
              height: 2,
              backgroundColor: ACCENT,
              opacity,
              left: 0,
              top: 0,
              transform: [
                { translateX: tx },
                { translateY: ty - 1 },
                { rotate: `${angle}deg` },
              ],
            }}
          />
        );
      })}
      <View
        style={{
          position: 'absolute',
          width: RADAR_RADIUS,
          height: 2,
          left: 0,
          top: 0,
          backgroundColor: ACCENT,
          opacity: 0.9,
          shadowColor: ACCENT,
          shadowOpacity: 0.8,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 0 },
          transform: [
            { translateX: RADAR_CENTER },
            { translateY: RADAR_CENTER - 1 },
          ],
        }}
      />
    </Animated.View>
  );
};

// ─── Avatar Dot on Radar ────────────────────────────────────────────────────

const AvatarDot = ({ item, posX, posY, isDark, onPress, type }) => {
  const scaleAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const isWeb = Platform.OS === 'web';
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 5,
      tension: 80,
      useNativeDriver: !isWeb,
      delay: Math.random() * 400,
    }).start();

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.25, duration: 1000, useNativeDriver: !isWeb, easing: Easing.ease }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: !isWeb }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, []);

  const x = posX - DOT_SIZE / 2;
  const y = posY - DOT_SIZE / 2;

  let ACCENT = brand.blue || '#007AFF';
  if (type === 'group') ACCENT = '#FF9F0A';
  if (type === 'barangay') ACCENT = '#FCD116';

  const initials = type === 'user'
    ? (item.username ? item.username.charAt(0).toUpperCase() : '?')
    : (item.name ? item.name.charAt(0).toUpperCase() : '?');

  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: x,
        top: y,
        transform: [{ scale: scaleAnim }],
        zIndex: 10,
      }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          width: DOT_SIZE,
          height: DOT_SIZE,
          borderRadius: DOT_SIZE / 2,
          borderWidth: 1.5,
          borderColor: ACCENT,
          opacity: 0.4,
          transform: [{ scale: pulseAnim }],
        }}
      />
      <TouchableOpacity
        onPress={() => onPress(item)}
        style={{
          width: DOT_SIZE,
          height: DOT_SIZE,
          borderRadius: DOT_SIZE / 2,
          backgroundColor: isDark ? '#0A0A0A' : '#fff',
          borderWidth: 2,
          borderColor: ACCENT,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          shadowColor: ACCENT,
          shadowOpacity: 0.6,
          shadowRadius: 6,
          elevation: 4,
        }}
      >
        {item.avatarUrl || item.image ? (
          <Image
            source={{ uri: item.avatarUrl || item.image }}
            style={{ width: DOT_SIZE - 4, height: DOT_SIZE - 4, borderRadius: (DOT_SIZE - 4) / 2 }}
            fadeDuration={100}
          />
        ) : (
          <Text style={{ color: ACCENT, fontWeight: '900', fontSize: 14 }}>{initials}</Text>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
};

// ─── Global Map View (Web-safe: iframe on web, MapView on native) ────────────

const GlobalMapView = ({ userLocation, globalMapUsers, communities, barangays, isMapLoading, isDark, ACCENT, onMarkerPress }) => {
  const lat = userLocation?.latitude ?? 20;
  const lng = userLocation?.longitude ?? 10;
  const hasLocation = !!(userLocation?.latitude && userLocation?.longitude);
  const zoomLevel = hasLocation ? 5 : 2;

  // מאחדים את כל הנתונים למפה כדי להציג את כולם (אנשים, קהילות, בארנגאי)
  const allMapItems = useMemo(() => {
    const u = (globalMapUsers || []).map(x => ({ ...x, _type: 'user' }));
    const c = (communities || []).map(x => ({ ...x, _type: 'group' }));
    const b = (barangays || []).map(x => ({ ...x, _type: 'barangay' }));
    return [...u, ...c, ...b];
  }, [globalMapUsers, communities, barangays]);

  // ⭐️ FIX [tap-to-details missing]: receives the postMessage sent by the
  // marker click handler inside the iframe (see htmlContent's <script>
  // above) and opens the same InfoPopup the radar view uses, complete
  // with distance and the Wave-to-message button.
  useEffect(() => {
    if (!IS_WEB) return;
    const handleMapMessage = (event) => {
      if (!event?.data?.kliqMapMarkerClick || !event.data.id) return;
      const found = allMapItems.find(
        (m) => m.id === event.data.id && m._type === event.data.itemType
      );
      if (!found) return;
      const itemLat = found.location?.coordinates?.[1] || found.latitude || found.location?.lat;
      const itemLng = found.location?.coordinates?.[0] || found.longitude || found.location?.lng;
      const distance = calculateDistance(
        userLocation?.latitude,
        userLocation?.longitude,
        itemLat,
        itemLng
      );
      onMarkerPress({ ...found, distance_km: distance });
    };
    window.addEventListener('message', handleMapMessage);
    return () => window.removeEventListener('message', handleMapMessage);
  }, [allMapItems, userLocation, onMarkerPress]);

  if (IS_WEB) {
    const markersJson = JSON.stringify(
      allMapItems.slice(0, 300).map(item => {
        const itemLat = item.location?.coordinates?.[1] || item.latitude || item.location?.lat;
        const itemLng = item.location?.coordinates?.[0] || item.longitude || item.location?.lng;
        return {
          id: item.id,
          lat: itemLat,
          lng: itemLng,
          name: item.username || item.name || '?',
          avatar: item.avatarUrl || item.image || null,
          initial: (item.username?.[0] || item.name?.[0] || '?').toUpperCase(),
          type: item._type
        };
      }).filter(m => m.lat && m.lng)
    );

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body, #map { width:100%; height:100%; }
  body { background: ${isDark ? '#0a1628' : '#e8f4f8'}; }
  .custom-marker { 
    width:36px; height:36px; border-radius:50%; 
    border: 2.5px solid;
    background: ${isDark ? '#1a2a3a' : '#fff'};
    display:flex; align-items:center; justify-content:center;
    font-weight:900; font-size:14px;
    box-shadow: 0 2px 8px rgba(0,0,0,0.35);
    overflow:hidden; cursor:pointer;
    transition: transform 0.15s ease;
  }
  .custom-marker:hover { transform: scale(1.15); }
  .custom-marker img { width:100%; height:100%; object-fit:cover; border-radius:50%; }
  .leaflet-popup-content-wrapper {
    border-radius: 14px;
    background: ${isDark ? '#1c2a3a' : '#fff'};
    color: ${isDark ? '#fff' : '#111'};
    box-shadow: 0 8px 24px rgba(0,0,0,0.25);
    border: 1px solid ${isDark ? '#2a3a4a' : '#e0e8f0'};
  }
  .leaflet-popup-tip { background: ${isDark ? '#1c2a3a' : '#fff'}; }
  .leaflet-popup-content { margin: 10px 14px; font-family: -apple-system, sans-serif; font-size: 13px; font-weight: 700; }
</style>
</head>
<body>
<div id="map"></div>
<script>
var map = L.map('map', {
  zoomControl: false,
  attributionControl: false,
}).setView([${lat}, ${lng}], ${zoomLevel});

// ⭐️ FIX [zoom '+' hidden behind badge]: the app's own "N spots worldwide"
// pill sits at top:14/left:14 with zIndex 20, right on top of Leaflet's
// default top-left zoom control -- the '+' button was fully covered and
// only a sliver of '-' peeked out. Zoom control is disabled above and
// re-added here in the bottom-right corner instead, which nothing else
// on this screen occupies.
L.control.zoom({ position: 'bottomright' }).addTo(map);

L.tileLayer(
  ${isDark
    ? "'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'"
    : "'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'"},
  { maxZoom: 19 }
).addTo(map);

var markers = ${markersJson};
var markerLayers = [];
markers.forEach(function(u) {
  if (!u.lat || !u.lng) return;
  var color = u.type === 'barangay' ? '#FCD116' : (u.type === 'group' ? '#FF9F0A' : '${ACCENT}');
  var el = document.createElement('div');
  el.className = 'custom-marker';
  el.style.borderColor = color;
  el.style.color = color;
  
  if (u.avatar) {
    var img = document.createElement('img');
    img.src = u.avatar;
    img.onerror = function() { el.textContent = u.initial; };
    el.appendChild(img);
  } else {
    el.textContent = u.initial;
  }
  var marker = L.marker([u.lat, u.lng], {
    icon: L.divIcon({ html: el.outerHTML, className: '', iconSize:[36,36], iconAnchor:[18,18] })
  }).addTo(map);
  // ⭐️ FIX [tap-to-details missing]: used to be .bindPopup(name), which
  // only ever showed Leaflet's own bare-text tooltip. The app has a real
  // InfoPopup (name + distance + Wave-to-message button) already built
  // and wired up via the onMarkerPress prop -- it just wasn't reachable
  // from inside this iframe. postMessage bridges the click out to the
  // React side (see the message listener in GlobalMapView) so tapping a
  // marker here now opens the exact same popup the radar view uses.
  marker.on('click', function() {
    window.parent.postMessage({ kliqMapMarkerClick: true, id: u.id, itemType: u.type }, '*');
  });
  markerLayers.push(marker);
});

// ⭐️ FIX [world users invisible]: the map used to always setView() on the
// current user's own location at a fixed zoom, so anyone whose profile
// pins were spread across other continents were simply off-screen unless
// you manually panned/zoomed out. fitBounds() reframes the view to
// actually contain every marker that was returned, so a worldwide spread
// is visible immediately instead of only whatever happens to be near you.
if (markerLayers.length > 0) {
  var group = L.featureGroup(markerLayers);
  map.fitBounds(group.getBounds().pad(0.25), { maxZoom: 6 });
}
</script>
</body>
</html>`;

    return (
      <View style={[globalMapStyles.container, { borderColor: isDark ? '#1a2a3a' : '#c8d8e8' }]}>
        <View style={globalMapStyles.headerOverlay}>
          <View style={globalMapStyles.headerPill}>
            <View style={[globalMapStyles.liveIndicator]} />
            <Text style={globalMapStyles.headerText}>🌍 {allMapItems.length} spots worldwide</Text>
          </View>
        </View>

        {isMapLoading && (
          <View style={globalMapStyles.loadingOverlay}>
            <View style={globalMapStyles.loadingCard}>
              <ActivityIndicator size="large" color={ACCENT} />
              <Text style={[globalMapStyles.loadingText, { color: ACCENT }]}>Loading World...</Text>
            </View>
          </View>
        )}

        <iframe
          srcDoc={htmlContent}
          style={{
            width: '100%',
            height: '100%',
            border: 'none',
            borderRadius: 20,
          }}
          title="KliqTap Global Map"
          sandbox="allow-scripts allow-same-origin"
        />

        <View style={[globalMapStyles.bottomBadge, { backgroundColor: isDark ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.88)' }]}>
          <MaterialCommunityIcons name="earth" size={14} color={ACCENT} />
          <Text style={[globalMapStyles.bottomBadgeText, { color: isDark ? '#fff' : '#111' }]}>
            KliqTap · Global Community
          </Text>
        </View>
      </View>
    );
  }

  // Native: use MapView
  return (
    <View style={[globalMapStyles.container, { borderColor: isDark ? '#1a2a3a' : '#c8d8e8' }]}>
      <View style={globalMapStyles.headerOverlay}>
        <View style={globalMapStyles.headerPill}>
          <View style={globalMapStyles.liveIndicator} />
          <Text style={globalMapStyles.headerText}>🌍 {allMapItems.length} spots worldwide</Text>
        </View>
      </View>

      {isMapLoading && (
        <View style={globalMapStyles.loadingOverlay}>
          <View style={globalMapStyles.loadingCard}>
            <ActivityIndicator size="large" color={ACCENT} />
            <Text style={[globalMapStyles.loadingText, { color: ACCENT }]}>Loading World...</Text>
          </View>
        </View>
      )}

      <MapView
        provider="google" // ⭐️ הוספנו את השורה הזו כדי לכפות שימוש ב-Google Maps
        style={StyleSheet.absoluteFillObject}
        initialRegion={{
          latitude: lat,
          longitude: lng,
          latitudeDelta: hasLocation ? 30 : 120,
          longitudeDelta: hasLocation ? 30 : 120,
        }}
        clusterColor={ACCENT}
        clusterTextColor="#fff"
        userInterfaceStyle={isDark ? 'dark' : 'light'}
        showsUserLocation={true}
        showsMyLocationButton={true}
        pitchEnabled={true}
      >
        {allMapItems.map(u => {
          const itemLat = u.location?.coordinates?.[1] || u.latitude || u.location?.lat;
          const itemLng = u.location?.coordinates?.[0] || u.longitude || u.location?.lng;
          if (!itemLat || !itemLng) return null;

          const markerColor = u._type === 'barangay' ? '#FCD116' : (u._type === 'group' ? '#FF9F0A' : ACCENT);

          return (
            <Marker
              key={u.id || Math.random()}
              coordinate={{ latitude: itemLat, longitude: itemLng }}
              onPress={() => onMarkerPress(u)}
            >
              <View style={[globalMapStyles.nativeMarker, { borderColor: markerColor }]}>
                {u.avatarUrl || u.image ? (
                  <Image source={{ uri: u.avatarUrl || u.image }} style={globalMapStyles.nativeMarkerImg} />
                ) : (
                  <Text style={[globalMapStyles.nativeMarkerInitial, { color: markerColor }]}>
                    {(u.username?.[0] || u.name?.[0] || '?').toUpperCase()}
                  </Text>
                )}
              </View>
            </Marker>
          );
        })}
      </MapView>

      <View style={[globalMapStyles.bottomBadge, { backgroundColor: isDark ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.88)' }]}>
        <MaterialCommunityIcons name="earth" size={14} color={ACCENT} />
        <Text style={[globalMapStyles.bottomBadgeText, { color: isDark ? '#fff' : '#111' }]}>
          KliqTap · Global Community
        </Text>
      </View>
    </View>
  );
};

const globalMapStyles = StyleSheet.create({
  container: {
    flex: 1,
    marginHorizontal: 16,
    marginBottom: 20,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1.5,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 12,
  },
  headerOverlay: {
    position: 'absolute',
    top: 14,
    left: 14,
    right: 14,
    zIndex: 20,
    alignItems: 'flex-start',
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backdropFilter: 'blur(12px)',
  },
  liveIndicator: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#30D158',
    shadowColor: '#30D158',
    shadowRadius: 4,
    shadowOpacity: 1,
  },
  headerText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
    zIndex: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingCard: {
    backgroundColor: 'rgba(20,20,30,0.9)',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  bottomBadge: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    zIndex: 20,
  },
  bottomBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  nativeMarker: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2.5,
    backgroundColor: '#fff',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  nativeMarkerImg: { width: '100%', height: '100%' },
  nativeMarkerInitial: { fontWeight: '900', fontSize: 15 },
});

// ─── Info Popup ─────────────────────────────────────────────────────────────

const InfoPopup = ({ item, type, isDark, onClose, onAction }) => {
  if (!item) return null;
  
  let ACCENT = brand.blue || '#007AFF';
  if (type === 'group') ACCENT = '#FF9F0A';
  if (type === 'barangay') ACCENT = '#FCD116';

  const dist = item.distance_km || 0;
  const distLabel = dist < 1
    ? `${(dist * 1000).toFixed(0)}m`
    : dist > 100 ? `${Math.round(dist)}km` : `${dist.toFixed(1)}km`;

  return (
    <View style={[popupStyles.overlay]}>
      <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
      <View style={[popupStyles.card, { backgroundColor: isDark ? '#1C1C1E' : '#fff' }]}>
        <View style={[popupStyles.avatarRing, { borderColor: ACCENT }]}>
          {item.avatarUrl || item.image ? (
            <Image source={{ uri: item.avatarUrl || item.image }} style={popupStyles.avatarImg} />
          ) : (
            <View style={[popupStyles.avatarFallback, { backgroundColor: ACCENT + '22' }]}>
              <Text style={[popupStyles.avatarInitial, { color: ACCENT }]}>
                {type === 'user'
                  ? (item.username || '?').charAt(0).toUpperCase()
                  : (item.name || '?').charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
        </View>
        <Text style={[popupStyles.name, { color: isDark ? '#fff' : '#111' }]} numberOfLines={1}>
          {type === 'user' ? `@${item.username}` : item.name}
          {/* ⭐️ הוספת העיר לקבוצות רגילות ⭐️ */}
          {type === 'group' && item.location ? <Text style={{fontSize: 14, color: isDark ? '#aaa' : '#888', fontWeight: '500'}}> • {item.location}</Text> : null}
        </Text>
        <View style={[popupStyles.distanceBadge, { backgroundColor: ACCENT + '22', borderColor: ACCENT + '55' }]}>
          <Text style={[popupStyles.distanceText, { color: ACCENT }]}>📍 {distLabel} away</Text>
        </View>
        {item.sharedInterest && (
          <Text style={[popupStyles.interest, { color: isDark ? '#aaa' : '#666' }]}>
            ✨ Both like {item.sharedInterest}
          </Text>
        )}
        <View style={popupStyles.btnRow}>
          <TouchableOpacity style={[popupStyles.actionBtn, { backgroundColor: ACCENT }]} onPress={() => onAction(item)}>
            <Text style={popupStyles.actionBtnText}>
              {type === 'user' ? 'Wave 👋' : 'Explore 🌍'}
            </Text>
          </TouchableOpacity>
          {type === 'user' && (
            <TouchableOpacity
              style={[popupStyles.closeBtn, { borderColor: 'rgba(255,59,48,0.35)', backgroundColor: 'rgba(255,59,48,0.08)' }]}
              onPress={() => _handleReport(item.id, item.name || item.username)}
              accessibilityLabel="Report this user"
            >
              <Ionicons name="flag-outline" size={17} color="#FF3B30" />
            </TouchableOpacity>
          )}
          <TouchableOpacity style={[popupStyles.closeBtn, { borderColor: isDark ? '#444' : '#eee' }]} onPress={onClose}>
            <Ionicons name="close" size={18} color={isDark ? '#888' : '#666'} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const popupStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
  card: {
    width: 260,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 12,
  },
  avatarRing: { width: 72, height: 72, borderRadius: 36, borderWidth: 2.5, overflow: 'hidden', marginBottom: 12 },
  avatarImg: { width: '100%', height: '100%' },
  avatarFallback: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 28, fontWeight: '900' },
  name: { fontSize: 18, fontWeight: '800', marginBottom: 8 },
  distanceBadge: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, borderWidth: 1, marginBottom: 8 },
  distanceText: { fontSize: 13, fontWeight: '700' },
  interest: { fontSize: 12, marginBottom: 16 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  actionBtn: { flex: 1, paddingVertical: 11, borderRadius: 14, alignItems: 'center' },
  actionBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  closeBtn: { width: 44, height: 44, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});

// ─── Trust & Safety: Report Helper ─────────────────────────────────────────
async function _submitSecurityReport(reportedId, reason) {
  if (!reportedId) return false;
  try {
    const token = useAppStore.getState?.()?.token;
    if (!token) return false;
    const resp = await fetch('https://api.kliqtap.com/security/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reportedId: String(reportedId), reason }),
    });
    return resp.ok;
  } catch { return false; }
}

async function _handleReport(userId, userName) {
  if (!userId) return;
  Alert.alert(
    `Report ${userName || 'User'}`,
    'Why are you reporting this person?',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: '🚫 Spam or fake profile', onPress: async () => { const ok = await _submitSecurityReport(userId, 'spam'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this.' : 'Could not submit. Try again.'); } },
      { text: '😤 Harassment',           onPress: async () => { const ok = await _submitSecurityReport(userId, 'harassment'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this.' : 'Could not submit. Try again.'); } },
      { text: '🤖 Suspicious behaviour', onPress: async () => { const ok = await _submitSecurityReport(userId, 'suspicious'); Alert.alert(ok ? '✅ Reported' : 'Error', ok ? 'Thank you. Our team will review this.' : 'Could not submit. Try again.'); } },
    ],
  );
}

// ─── Main RadarModal ─────────────────────────────────────────────────────────

export const RadarModal = ({ onClose, userLocation, setSecondSheet, setGroupModalTab }) => {
  const radarResults = useAppStore(state => state.radarResults);
  const isRadarLoading = useAppStore(state => state.isRadarLoading);
  const fetchRadarData = useAppStore(state => state.fetchRadarData);
  const userSettings = useAppStore(state => state.userSettings);
  const updateSetting = useAppStore(state => state.updateSetting);
  const startDirectChat = useAppStore(state => state.startDirectChat);

  const isDark = userSettings?.darkMode === true;
  const isGhostMode = userSettings?.ghostMode || false;

  const [activeTab, setActiveTab] = useState('vibes');
  const [radiusKm, setRadiusKm] = useState(10);
  const [sliderValue, setSliderValue] = useState(10);
  const [selectedItem, setSelectedItem] = useState(null);
  const [viewMode, setViewMode] = useState('radar'); // 'radar' | 'list' | 'map'
  const [globalMapUsers, setGlobalMapUsers] = useState([]);
  const [isMapLoading, setIsMapLoading] = useState(false);

  const ACCENT = brand.blue || '#007AFF';
  const BG = isDark ? '#000' : '#F0F4FF';
  const CARD_BG = isDark ? '#111' : '#fff';
  const RADAR_BG = isDark ? '#050E1A' : '#EBF0FB';
  const RING_COLOR = isDark ? 'rgba(0,120,255,0.15)' : 'rgba(0,100,255,0.1)';
  const RING_BORDER = isDark ? 'rgba(0,160,255,0.25)' : 'rgba(0,100,255,0.2)';
  const CROSSHAIR = isDark ? 'rgba(0,160,255,0.2)' : 'rgba(0,100,200,0.15)';

  useEffect(() => {
    fetchRadarData(userLocation?.latitude, userLocation?.longitude, radiusKm);
  }, [userLocation?.latitude, userLocation?.longitude, fetchRadarData]);

  useEffect(() => {
    if (viewMode === 'map' && globalMapUsers.length === 0) {
      const loadMapData = async () => {
        setIsMapLoading(true);
        try {
          const res = await fetchAPI('/geo/global-map');
          if (res?.users) setGlobalMapUsers(res.users);
        } catch (e) {
          console.warn('Map Error:', e);
        } finally {
          setIsMapLoading(false);
        }
      };
      loadMapData();
    }
  }, [viewMode]);

  const handleSliderChange = useCallback((v) => setSliderValue(Math.round(v)), []);
  const handleSliderComplete = useCallback((v) => {
    const r = Math.round(v);
    setSliderValue(r);
    setRadiusKm(r);
    fetchRadarData(userLocation?.latitude, userLocation?.longitude, r);
  }, [fetchRadarData, userLocation]);

  const handleTabSwitch = useCallback((tab) => {
    setActiveTab(tab);
    setSelectedItem(null);
  }, []);

  const toggleGhostMode = useCallback((val) => updateSetting('ghostMode', val), [updateSetting]);

  // [FIX LOW — Engineering Audit]: catch was empty — if startDirectChat
  // failed (network error, etc.), the user got zero feedback: the modal
  // might just sit there with no explanation. Now shows an Alert on
  // failure; success path (onClose) is unchanged.
  const handleWave = useCallback(async (item) => {
    if (!item?.id) return;
    try {
      await startDirectChat({ id: item.id, name: item.username, username: item.username, avatarUrl: item.avatarUrl });
      if (onClose) onClose();
    } catch (error) {
      Alert.alert('Could not start chat', 'Please check your connection and try again.');
    }
  }, [startDirectChat, onClose]);

  const handleDotPress = useCallback((item) => {
    setSelectedItem(item);
  }, []);

  const handleMapMarkerPress = useCallback((itemMarker) => {
    const itemLat = itemMarker.location?.coordinates?.[1] || itemMarker.latitude || itemMarker.location?.lat;
    const itemLng = itemMarker.location?.coordinates?.[0] || itemMarker.longitude || itemMarker.location?.lng;
    const distance = calculateDistance(
      userLocation?.latitude, 
      userLocation?.longitude, 
      itemLat, 
      itemLng
    );
    setSelectedItem({ ...itemMarker, distance_km: distance });
  }, [userLocation]);

  const handleAction = useCallback((item) => {
    setSelectedItem(null);
    if (item._type === 'user' || activeTab === 'vibes') {
      handleWave(item);
    } else {
      onClose?.();
      setGroupModalTab?.('posts');
      setSecondSheet?.({ source: 'GroupDetails', group: item });
    }
  }, [activeTab, handleWave, onClose, setSecondSheet, setGroupModalTab]);

  // ⭐️ התיקון: פיצול הקבוצות עם רגישות לאותיות גדולות/קטנות ⭐️
  const { users, communities, barangays } = useMemo(() => {
    const all = radarResults || {};
    const grps = Array.isArray(all) ? all : (all?.groups || []);
    const usrs = !Array.isArray(all) && all?.users ? all.users : [];
    const sort = (arr) => [...arr].sort((a, b) => (a.distance_km || 0) - (b.distance_km || 0));
    
    // מוודאים שגם אם השרת החזיר 'Barangay' או 'barangay' זה יתפוס
    const comms = grps.filter(g => String(g.category || '').toUpperCase() !== 'BARANGAY');
    const bgs = grps.filter(g => String(g.category || '').toUpperCase() === 'BARANGAY');
    
    return { users: sort(usrs), communities: sort(comms), barangays: sort(bgs) };
    }, [radarResults]);

  const activeList = activeTab === 'vibes' ? users : (activeTab === 'communities' ? communities : barangays);
  const rings = [0.25, 0.5, 0.75, 1.0];

  const radarAvatarDots = useMemo(() => {
    const positions = computeRadarPositions(activeList, radiusKm);
    let currentType = 'user';
    if (activeTab === 'communities') currentType = 'group';
    if (activeTab === 'barangays') currentType = 'barangay';

    return activeList.map((item, idx) => {
      const pos = positions[idx];
      if (!pos) return null;
      return (
        <AvatarDot
          key={item.id}
          item={item}
          posX={pos.x}
          posY={pos.y}
          isDark={isDark}
          onPress={handleDotPress}
          type={currentType}
        />
      );
    });
  }, [activeTab, activeList, radiusKm, isDark, handleDotPress]);

  return (
    <View style={[styles.container, { backgroundColor: BG }]}>

      {/* ── Header ── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[styles.radarIcon, { backgroundColor: '#FF2D5522' }]}>
            <MaterialCommunityIcons name={viewMode === 'map' ? 'earth' : 'radar'} size={18} color="#FF2D55" />
          </View>
          <Text style={[styles.title, { color: isDark ? '#fff' : '#0A0A1A' }]}>
            {viewMode === 'map' ? 'Global Map' : 'Live Radar'}
          </Text>
          {isRadarLoading && viewMode !== 'map' && (
            <ActivityIndicator size="small" color={ACCENT} style={{ marginLeft: 8 }} />
          )}
        </View>
        
        <View style={styles.headerRight}>
          <View style={[styles.modeSelector, { backgroundColor: isDark ? '#222' : '#E8EDF5' }]}>
            <TouchableOpacity onPress={() => setViewMode('radar')} style={[styles.modeBtn, viewMode === 'radar' && { backgroundColor: isDark ? '#444' : '#fff' }]}>
              <MaterialCommunityIcons name="radar" size={16} color={viewMode === 'radar' ? (isDark ? '#fff' : '#111') : '#888'} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setViewMode('list')} style={[styles.modeBtn, viewMode === 'list' && { backgroundColor: isDark ? '#444' : '#fff' }]}>
              <Ionicons name="list" size={16} color={viewMode === 'list' ? (isDark ? '#fff' : '#111') : '#888'} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setViewMode('map'); setActiveTab('vibes'); }} style={[styles.modeBtn, viewMode === 'map' && { backgroundColor: isDark ? '#444' : '#fff' }]}>
              <Ionicons name="earth" size={16} color={viewMode === 'map' ? (isDark ? '#fff' : '#111') : '#888'} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.closeBtn, { backgroundColor: isDark ? '#222' : '#E8EDF5' }]}
            onPress={() => onClose?.()}
          >
            <Ionicons name="close" size={18} color={isDark ? '#aaa' : '#555'} />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Ghost Mode ── */}
      <View style={[styles.ghostBar, { backgroundColor: CARD_BG, borderColor: isDark ? '#222' : '#E5E7EB' }]}>
        <Ionicons
          name={isGhostMode ? 'eye-off' : 'eye'}
          size={16}
          color={isGhostMode ? '#888' : ACCENT}
        />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={[styles.ghostTitle, { color: isDark ? '#fff' : '#111' }]}>
            {isGhostMode ? 'Ghost Mode ON' : 'Visible to others'}
          </Text>
          <Text style={[styles.ghostSub, { color: isDark ? '#666' : '#999' }]}>
            {isGhostMode ? 'You\'re hidden from radar & map' : 'Nearby people can see you'}
          </Text>
        </View>
        <Switch
          value={isGhostMode}
          onValueChange={toggleGhostMode}
          trackColor={{ false: isDark ? '#333' : '#D1D1D6', true: ACCENT }}
          thumbColor="#fff"
        />
      </View>

      {/* ── Tabs (Hidden in Map Mode) ── */}
      {viewMode !== 'map' && (
        <View style={[styles.tabs, { backgroundColor: isDark ? '#1A1A1A' : '#E5E7EB' }]}>
          {['vibes', 'communities', 'barangays'].map(tab => (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, activeTab === tab && [styles.activeTab, { backgroundColor: isDark ? '#2C2C2E' : '#fff' }]]}
              onPress={() => handleTabSwitch(tab)}
              activeOpacity={0.8}
            >
              <Text style={[
                styles.tabText, 
                { color: isDark ? '#888' : '#777' }, 
                activeTab === tab && { color: isDark ? '#fff' : '#111', fontWeight: '800' }
              ]} numberOfLines={1}>
                {tab === 'vibes' ? '🔥 Vibes' : tab === 'communities' ? '🌍 Comms' : '🏘️ Brgys'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* ── Radius Slider (Hidden in Map Mode) ── */}
      {viewMode !== 'map' && (
        <View style={[styles.sliderBox, { backgroundColor: CARD_BG, borderColor: isDark ? '#222' : '#E5E7EB' }]}>
          <View style={styles.sliderRow}>
            <Ionicons name="navigate-circle-outline" size={15} color={ACCENT} />
            <Text style={[styles.sliderLabel, { color: isDark ? '#ccc' : '#555' }]}>Search radius</Text>
            <View style={[styles.radiusBadge, { backgroundColor: ACCENT + '22' }]}>
              <Text style={[styles.radiusText, { color: ACCENT }]}>
                {sliderValue < 1 ? `${(sliderValue * 1000).toFixed(0)}m` : `${sliderValue} km`}
              </Text>
            </View>
          </View>
          <Slider
            style={{ width: '100%', height: 32 }}
            minimumValue={0.5}
            maximumValue={100}
            step={0.5}
            value={radiusKm}
            onValueChange={handleSliderChange}
            onSlidingComplete={handleSliderComplete}
            minimumTrackTintColor={ACCENT}
            maximumTrackTintColor={isDark ? '#333' : '#D1D1D6'}
            thumbTintColor={ACCENT}
          />
          <View style={styles.sliderTicks}>
            {['500m', '25km', '50km', '100km'].map(t => (
              <Text key={t} style={[styles.tick, { color: isDark ? '#555' : '#bbb' }]}>{t}</Text>
            ))}
          </View>
        </View>
      )}

      {/* ── Content: Radar, List, or MAP ── */}
      {viewMode === 'map' ? (
        <GlobalMapView
          userLocation={userLocation}
          globalMapUsers={globalMapUsers}
          communities={communities}
          barangays={barangays}
          isMapLoading={isMapLoading}
          isDark={isDark}
          ACCENT={ACCENT}
          onMarkerPress={handleMapMarkerPress}
        />

      ) : viewMode === 'radar' ? (
        <View style={styles.radarWrapper}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statsRow}>
            <View style={[styles.statChip, { backgroundColor: (brand.blue || '#007AFF') + '22' }]}>
              <Text style={[styles.statNum, { color: brand.blue || '#007AFF' }]}>{users.length}</Text>
              <Text style={[styles.statLbl, { color: isDark ? '#888' : '#666' }]}>people</Text>
            </View>
            <View style={[styles.statChip, { backgroundColor: '#FF9F0A22' }]}>
              <Text style={[styles.statNum, { color: '#FF9F0A' }]}>{communities.length}</Text>
              <Text style={[styles.statLbl, { color: isDark ? '#888' : '#666' }]}>communities</Text>
            </View>
            <View style={[styles.statChip, { backgroundColor: '#FCD11622' }]}>
              <Text style={[styles.statNum, { color: '#FCD116' }]}>{barangays.length}</Text>
              <Text style={[styles.statLbl, { color: isDark ? '#888' : '#666' }]}>barangays</Text>
            </View>
            <View style={[styles.statChip, { backgroundColor: '#30D15822' }]}>
              <Text style={[styles.statNum, { color: '#30D158' }]}>{radiusKm < 1 ? `${(radiusKm * 1000).toFixed(0)}m` : `${radiusKm}km`}</Text>
              <Text style={[styles.statLbl, { color: isDark ? '#888' : '#666' }]}>radius</Text>
            </View>
          </ScrollView>

          <View style={[styles.radarOuter, { backgroundColor: RADAR_BG }]}>
            <View style={[styles.crossH, { backgroundColor: CROSSHAIR }]} />
            <View style={[styles.crossV, { backgroundColor: CROSSHAIR }]} />

            {rings.map((pct, i) => (
              <View
                key={i}
                style={{
                  position: 'absolute',
                  width: RADAR_SIZE * pct,
                  height: RADAR_SIZE * pct,
                  borderRadius: (RADAR_SIZE * pct) / 2,
                  backgroundColor: RING_COLOR,
                  borderWidth: 1,
                  borderColor: RING_BORDER,
                  top: (RADAR_SIZE - RADAR_SIZE * pct) / 2,
                  left: (RADAR_SIZE - RADAR_SIZE * pct) / 2,
                }}
              />
            ))}

            <View style={[styles.centerDot, { backgroundColor: '#FF2D55', shadowColor: '#FF2D55' }]}>
              <View style={[styles.centerDotInner, { backgroundColor: '#fff' }]} />
            </View>

            <RadarSweep isDark={isDark} />

            {radarAvatarDots}

            {!isRadarLoading && activeList.length === 0 && (
              <View style={styles.radarEmpty}>
                <MaterialCommunityIcons
                  name={activeTab === 'vibes' ? 'ghost-outline' : 'account-group-outline'}
                  size={32}
                  color={isDark ? '#333' : '#ccc'}
                />
                <Text style={[styles.radarEmptyText, { color: isDark ? '#555' : '#bbb' }]}>
                  {activeTab === 'vibes' ? 'No one nearby' : 'No places nearby'}
                </Text>
              </View>
            )}

            {isRadarLoading && (
              <View style={styles.radarEmpty}>
                <ActivityIndicator size="large" color={ACCENT} />
                <Text style={[styles.radarEmptyText, { color: isDark ? '#666' : '#aaa' }]}>Scanning…</Text>
              </View>
            )}

            <Text style={[styles.compassN, { color: isDark ? '#446' : '#9ab' }]}>N</Text>
            <Text style={[styles.compassS, { color: isDark ? '#446' : '#9ab' }]}>S</Text>
            <Text style={[styles.compassE, { color: isDark ? '#446' : '#9ab' }]}>E</Text>
            <Text style={[styles.compassW, { color: isDark ? '#446' : '#9ab' }]}>W</Text>

            {rings.map((pct, i) => {
              const kmVal = radiusKm * pct;
              const kmLabel = kmVal.toFixed(pct < 0.3 && radiusKm < 10 ? 1 : 0);
              return (
                <Text
                  key={`rl-${i}`}
                  style={[styles.ringLabel, {
                    top: RADAR_SIZE / 2 - 8,
                    left: RADAR_SIZE / 2 + (RADAR_SIZE * pct) / 2 + 2,
                    color: isDark ? '#334' : '#9ab',
                  }]}
                >
                  {kmVal < 1 ? `${(kmVal * 1000).toFixed(0)}m` : `${kmLabel}km`}
                </Text>
              );
            })}
          </View>

          {isGhostMode && (
            <View style={[styles.ghostNotice, { backgroundColor: isDark ? '#1C1C1E' : '#F3F4F6' }]}>
              <MaterialCommunityIcons name="ghost-outline" size={16} color="#888" />
              <Text style={[styles.ghostNoticeText, { color: isDark ? '#666' : '#888' }]}>
                You're hidden — others can't see you
              </Text>
            </View>
          )}

          <Text style={[styles.hint, { color: isDark ? '#333' : '#bbb' }]}>
            Tap a dot to learn more
          </Text>
        </View>

      ) : (
        /* ── List View ── */
        <ScrollView
          style={styles.listScroll}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {isRadarLoading ? (
            <View style={styles.listCenter}>
              <ActivityIndicator size="large" color={ACCENT} />
              <Text style={[styles.loadingText, { color: isDark ? '#888' : '#666' }]}>Scanning your surroundings…</Text>
            </View>
          ) : activeList.length === 0 ? (
            <View style={styles.listCenter}>
              <MaterialCommunityIcons name={activeTab === 'vibes' ? 'ghost-outline' : 'map-marker-off-outline'} size={52} color={isDark ? '#333' : '#ddd'} />
              <Text style={[styles.emptyText, { color: isDark ? '#666' : '#999' }]}>
                {activeTab === 'vibes' ? 'No one nearby right now' : 'Nothing found nearby'}
              </Text>
            </View>
          ) : activeTab === 'vibes' ? (
            users.map(item => (
              <View key={item.id} style={[styles.userCard, { backgroundColor: CARD_BG, borderColor: isDark ? '#222' : '#F0F0F0' }]}>
                <View style={[styles.avatarBox, { borderColor: ACCENT + '66' }]}>
                  {item.avatarUrl ? (
                    <Image source={{ uri: item.avatarUrl }} style={styles.avatarImg} fadeDuration={200} />
                  ) : (
                    <View style={[styles.avatarFallback, { backgroundColor: ACCENT + '22' }]}>
                      <Text style={[styles.avatarInitial, { color: ACCENT }]}>
                        {(item.username || '?').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                  )}
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardName, { color: isDark ? '#fff' : '#111' }]}>@{item.username}</Text>
                  <Text style={[styles.cardDist, { color: isDark ? '#888' : '#888' }]}>{getFuzzyDistance(item.distance_km)}</Text>
                  {item.sharedInterest && (
                    <View style={[styles.interestBadge, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}>
                      <Text style={styles.interestText}>✨ Both like {item.sharedInterest}</Text>
                    </View>
                  )}
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: ACCENT }]}
                    onPress={() => handleWave(item)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.actionBtnText}>Wave 👋</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: 'rgba(255,59,48,0.12)', paddingHorizontal: 12 }]}
                    onPress={() => _handleReport(item.id, item.name || item.username)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="flag-outline" size={16} color="#FF3B30" />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          ) : activeTab === 'communities' ? (
            communities.map(item => (
              <View key={item.id} style={[styles.groupCard, { backgroundColor: CARD_BG, borderColor: isDark ? '#222' : '#eee' }]}>
                <View style={[styles.groupIcon, { backgroundColor: '#FF9F0A22', borderColor: '#FF9F0A66' }]}>
                  <Text style={{ fontSize: 20 }}>🌍</Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardName, { color: isDark ? '#fff' : '#111' }]} numberOfLines={1}>
                    {item.name}
                    {/* ⭐️ תגית עיר עדינה ליד השם ברשימה ⭐️ */}
                    {item.location ? <Text style={{fontSize: 12, color: isDark ? '#aaa' : '#888', fontWeight: '500'}}> • {item.location}</Text> : null}
                  </Text>
                  <Text style={[styles.cardDist, { color: '#FF9F0A' }]}>
                    📍 {item.distance_km < 1
                      ? `${(item.distance_km * 1000).toFixed(0)}m away`
                      : `${item.distance_km.toFixed(1)}km away`}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: '#FF9F0A' }]}
                  onPress={() => {
                  onClose?.();
                  setGroupModalTab?.('posts');
                  setSecondSheet?.({ source: 'GroupDetails', group: item });
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.actionBtnText}>Explore</Text>
                </TouchableOpacity>
              </View>
            ))
          ) : (
            // הלשונית של הבארנגאי (רשימה)
            barangays.map(item => (
              <View key={item.id} style={[styles.groupCard, { backgroundColor: CARD_BG, borderColor: isDark ? '#222' : '#eee' }]}>
                <View style={[styles.groupIcon, { backgroundColor: '#FCD11622', borderColor: '#FCD11666' }]}>
                  <Text style={{ fontSize: 20 }}>🏘️</Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardName, { color: isDark ? '#fff' : '#111' }]} numberOfLines={1}>{item.name}</Text>
                  <Text style={[styles.cardDist, { color: '#FCD116' }]}>
                    📍 {item.distance_km < 1
                      ? `${(item.distance_km * 1000).toFixed(0)}m away`
                      : `${item.distance_km.toFixed(1)}km away`}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: '#FCD116' }]}
                  onPress={() => {
                  onClose?.();
                  setGroupModalTab?.('posts');
                  setSecondSheet?.({ source: 'GroupDetails', group: item });
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.actionBtnText, { color: '#111' }]}>Explore</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
          <View style={{ height: 30 }} />
        </ScrollView>
      )}

      {/* Info Popup */}
      {selectedItem && (
        <InfoPopup
          item={selectedItem}
          type={selectedItem._type || (viewMode === 'map' || activeTab === 'vibes' ? 'user' : (activeTab === 'communities' ? 'group' : 'barangay'))}
          isDark={isDark}
          onClose={() => setSelectedItem(null)}
          onAction={handleAction}
        />
      )}
    </View>
  );
};

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerRight: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  radarIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '900', letterSpacing: -0.6 },
  closeBtn: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },

  modeSelector: { flexDirection: 'row', borderRadius: 12, padding: 3, gap: 2 },
  modeBtn: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },

  ghostBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    padding: 13,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 12,
  },
  ghostTitle: { fontSize: 13, fontWeight: '800' },
  ghostSub: { fontSize: 11, marginTop: 2 },

  tabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 3,
    marginBottom: 10,
  },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 13 },
  activeTab: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  tabText: { fontSize: 12, fontWeight: '600' },

  sliderBox: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 13,
    borderRadius: 18,
    borderWidth: 1,
  },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  sliderLabel: { flex: 1, fontSize: 12, fontWeight: '700' },
  radiusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  radiusText: { fontSize: 12, fontWeight: '800' },
  sliderTicks: { flexDirection: 'row', justifyContent: 'space-between' },
  tick: { fontSize: 10 },

  radarWrapper: {
    alignItems: 'center',
    flex: 1,
    paddingBottom: 12,
  },
  
  statsRow: {
    gap: 8,
    marginBottom: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  statChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
    alignItems: 'center',
  },
  statNum: { fontSize: 14, fontWeight: '900' },
  statLbl: { fontSize: 9, fontWeight: '700', marginTop: 1, letterSpacing: 0.3 },
  
  radarOuter: {
    width: RADAR_SIZE,
    height: RADAR_SIZE,
    borderRadius: RADAR_SIZE / 2,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
  },
  crossH: { position: 'absolute', top: RADAR_CENTER - 0.5, left: 0, right: 0, height: 1 },
  crossV: { position: 'absolute', left: RADAR_CENTER - 0.5, top: 0, bottom: 0, width: 1 },
  centerDot: {
    position: 'absolute',
    width: 16, height: 16, borderRadius: 8,
    top: RADAR_CENTER - 8, left: RADAR_CENTER - 8,
    zIndex: 20, alignItems: 'center', justifyContent: 'center',
    shadowOpacity: 1, shadowRadius: 10, elevation: 8,
  },
  centerDotInner: { width: 7, height: 7, borderRadius: 4 },
  radarEmpty: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 8 },
  radarEmptyText: { fontSize: 13, fontWeight: '600' },
  compassN: { position: 'absolute', top: 5, left: RADAR_CENTER - 5, fontSize: 10, fontWeight: '800' },
  compassS: { position: 'absolute', bottom: 5, left: RADAR_CENTER - 5, fontSize: 10, fontWeight: '800' },
  compassE: { position: 'absolute', right: 7, top: RADAR_CENTER - 7, fontSize: 10, fontWeight: '800' },
  compassW: { position: 'absolute', left: 7, top: RADAR_CENTER - 7, fontSize: 10, fontWeight: '800' },
  ringLabel: { position: 'absolute', fontSize: 8, fontWeight: '600' },
  ghostNotice: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  ghostNoticeText: { fontSize: 12, fontWeight: '700' },
  hint: { marginTop: 8, fontSize: 11, fontWeight: '500' },

  listScroll: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingTop: 4 },
  listCenter: { alignItems: 'center', marginTop: 60, gap: 12 },
  loadingText: { fontSize: 14, fontWeight: '600' },
  emptyText: { fontSize: 14, fontWeight: '600', textAlign: 'center', marginTop: 8 },

  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    marginBottom: 10,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  avatarBox: { width: 52, height: 52, borderRadius: 26, borderWidth: 2.5, overflow: 'hidden' },
  avatarImg: { width: '100%', height: '100%' },
  avatarFallback: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 20, fontWeight: '900' },
  cardInfo: { flex: 1, marginLeft: 13 },
  cardName: { fontSize: 15, fontWeight: '800', letterSpacing: -0.2 },
  cardDist: { fontSize: 12, marginTop: 2 },
  interestBadge: { marginTop: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, alignSelf: 'flex-start', borderWidth: 1 },
  interestText: { fontSize: 10, fontWeight: '700', color: '#D97706' },
  actionBtn: { paddingVertical: 9, paddingHorizontal: 15, borderRadius: 14 },
  actionBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },

  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    marginBottom: 10,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  groupIcon: { width: 52, height: 52, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});