// client/src/screens/GoLiveScreen.js
// 🎥 The missing piece: lets ANY user actually start their own live channel.
// Shows a real camera preview, lets them pick a title, calls POST /live/start,
// then hands the created room off to the parent so it can render LiveRoomScreen
// with isHost={true}.
//
// This does NOT auto-plug into your navigation — I don't have your
// HomeScreen/navigator file, so I don't know how you switch screens. Wire it
// in wherever you currently manage which screen is showing, e.g.:
//
//   const [liveRoom, setLiveRoom] = useState(null); // { roomId, isHost, zone } | null
//   const [isGoLiveOpen, setIsGoLiveOpen] = useState(false);
//
//   {isGoLiveOpen && (
//     <GoLiveScreen
//       onCancel={() => setIsGoLiveOpen(false)}
//       onGoLive={(room) => { setIsGoLiveOpen(false); setLiveRoom(room); }}
//     />
//   )}
//   {liveRoom && (
//     <LiveRoomScreen
//       roomId={liveRoom.roomId} isHost={liveRoom.isHost} zone={liveRoom.zone}
//       onClose={() => setLiveRoom(null)}
//     />
//   )}
//
// API_BASE_URL is imported from ../store/api — the same single source of
// truth used elsewhere in the app (e.g. chatSlice.js). No local override needed.

import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, Platform,
  SafeAreaView, Alert, ActivityIndicator, KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useAppStore } from '../store/useAppStore';
import { API_BASE_URL } from '../store/api'; // [FIX] was a locally-hardcoded 'https://api.kliqtap.com' — now uses the single real source of truth already used elsewhere (e.g. chatSlice.js)

export default function GoLiveScreen({ onGoLive, onCancel }) {
  const { user } = useAppStore();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState('front');
  const [title, setTitle] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    if (!permission?.granted) requestPermission();
  }, [permission?.granted]);

  const handleStartLive = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      Alert.alert('Add a title', 'Give your live a title so people know what it\'s about.');
      return;
    }
    setIsStarting(true);
    try {
      const token = useAppStore.getState?.()?.token;
      const resp = await fetch(`${API_BASE_URL}/live/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: trimmed, image_url: user?.avatarUrl || null }),
      });

      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody?.message || `Server responded ${resp.status}`);
      }

      const room = await resp.json(); // { id, name, image_url, viewers, host_id, ... }

      onGoLive?.({
        roomId: room.id,
        isHost: true,
        zone: {
          ...room,
          hostId: room.host_id || user?.id,
          hostName: user?.username,
          img: room.image_url || user?.avatarUrl,
        },
      });
    } catch (err) {
      Alert.alert('Could not start live', err?.message || 'Please try again.');
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {!permission?.granted ? (
        <View style={styles.permissionScreen}>
          <Ionicons name="camera-outline" size={48} color="rgba(255,255,255,0.6)" />
          <Text style={styles.permissionText}>
            {permission?.canAskAgain === false
              ? 'Camera permission was denied — enable it in Settings to go live.'
              : 'We need camera access so people can see you live.'}
          </Text>
          <TouchableOpacity style={styles.permissionBtn} onPress={requestPermission}>
            <Text style={styles.permissionBtnText}>Allow Camera</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onCancel} style={{ marginTop: 20 }}>
            <Text style={styles.cancelLink}>Cancel</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <CameraView style={StyleSheet.absoluteFillObject} facing={facing} />
          <LinearGradient colors={['rgba(0,0,0,0.7)', 'transparent']} style={styles.topGradient} />
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.85)']} style={styles.bottomGradient} />

          <View style={styles.header}>
            <TouchableOpacity style={styles.iconBtn} onPress={onCancel}>
              <Ionicons name="close" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Go Live</Text>
            <TouchableOpacity style={styles.iconBtn} onPress={() => setFacing(p => (p === 'front' ? 'back' : 'front'))}>
              <Ionicons name="camera-reverse" size={22} color="#fff" />
            </TouchableOpacity>
          </View>

          <KeyboardAvoidingView
            style={styles.bottomSection}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <TextInput
              style={styles.titleInput}
              placeholder="What's your live about?"
              placeholderTextColor="rgba(255,255,255,0.5)"
              value={title}
              onChangeText={setTitle}
              maxLength={60}
            />
            <TouchableOpacity style={styles.goLiveBtn} onPress={handleStartLive} disabled={isStarting} activeOpacity={0.85}>
              <LinearGradient colors={['#FF2D55', '#FF6B35']} style={styles.goLiveBtnGradient}>
                {isStarting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <View style={styles.liveDot} />
                    <Text style={styles.goLiveBtnText}>Go Live</Text>
                  </>
                )}
              </LinearGradient>
            </TouchableOpacity>
          </KeyboardAvoidingView>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0A0A0A' },

  permissionScreen: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 40, gap: 14 },
  permissionText: { color: 'rgba(255,255,255,0.75)', textAlign: 'center', fontSize: 14, lineHeight: 20 },
  permissionBtn: { backgroundColor: '#FF2D55', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 24, marginTop: 8 },
  permissionBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  cancelLink: { color: 'rgba(255,255,255,0.5)', fontSize: 13, fontWeight: '600' },

  topGradient: { position: 'absolute', top: 0, left: 0, right: 0, height: 140 },
  bottomGradient: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 220 },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: Platform.OS === 'android' ? 40 : 10 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.15)', justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: '#fff', fontWeight: '900', fontSize: 16 },

  bottomSection: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 20, paddingBottom: Platform.OS === 'ios' ? 30 : 20, gap: 12 },
  titleInput: { backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 16, paddingHorizontal: 16, height: 48, color: '#fff', fontSize: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  goLiveBtn: { borderRadius: 26, overflow: 'hidden' },
  goLiveBtnGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 52, gap: 8 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  goLiveBtnText: { color: '#fff', fontWeight: '900', fontSize: 16, letterSpacing: 0.5 },
});