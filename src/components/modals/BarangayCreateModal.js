// client/src/components/modals/BarangayCreateModal.js
// 🇵🇭 V2.0 Trust & Safety Edition: Geo-Locked & Vibe Point Economy

import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity,
  ActivityIndicator, KeyboardAvoidingView, Platform,
  ScrollView, StyleSheet, Alert, Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location'; 
import { useAppStore } from '../../store/useAppStore';

const PH_BLUE = '#0038A8';
const PH_RED  = '#CE1126';
const PH_GOLD = '#FCD116';

const NAME_MAX    = 50;
const TAGLINE_MAX = 120;
const BARANGAY_COST = 300; // מחיר הקמת בארנגאי

export function BarangayCreateModal({ visible, onClose }) {
  const createGroup   = useAppStore(state => state.createGroup);
  const userSettings  = useAppStore(state => state.userSettings);
  const userPoints    = useAppStore(state => state.points); // ⭐️ קריאת הנקודות של המשתמש
  const isDark        = userSettings?.darkMode === true;

  const [name,     setName]     = useState('');
  const [tagline,  setTagline]  = useState('');
  const [loading,  setLoading]  = useState(false);
  
  // ⭐️ GPS Lock States ⭐️
  const [lockedCity, setLockedCity] = useState('Detecting Location...');
  const [lockedLat, setLockedLat]   = useState(null);
  const [lockedLng, setLockedLng]   = useState(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;

  // ⭐️ נעילת GPS אוטומטית כשהחלון נפתח ⭐️
  useEffect(() => {
    if (!visible) return;
    
    const lockLocation = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setLockedCity('Location Permission Denied');
          return;
        }
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setLockedLat(loc.coords.latitude);
        setLockedLng(loc.coords.longitude);

        // תרגום ה-GPS לעיר אמיתית
        const geo = await Location.reverseGeocodeAsync(loc.coords);
        if (geo && geo.length > 0) {
          setLockedCity(geo[0].city || geo[0].subregion || geo[0].region || 'Unknown Region');
        } else {
          setLockedCity('Unknown Region');
        }
      } catch (e) {
        setLockedCity('GPS Error');
      }
    };

    lockLocation();

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1,    duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible]);

  const resetForm = useCallback(() => {
    setName('');
    setTagline('');
    setLoading(false);
  }, []);

  const handleClose = useCallback(() => {
    resetForm();
    onClose?.();
  }, [resetForm, onClose]);

  const handleEstablish = useCallback(async () => {
    if (userPoints < BARANGAY_COST) {
      Alert.alert('Not Enough Points', `You need ${BARANGAY_COST} Vibe Points to establish a Barangay.`);
      return;
    }

    const trimName = name.trim();
    if (!trimName || trimName.length < 3) {
      Alert.alert('Name Required', 'Barangay name must be at least 3 characters.');
      return;
    }
    
    if (!lockedLat || !lockedLng || lockedCity === 'Location Permission Denied') {
      Alert.alert('GPS Locked', 'You must be physically present and enable GPS to establish a Barangay.');
      return;
    }

    Alert.alert(
      'Confirm Payment',
      `Establishing this Barangay will cost ${BARANGAY_COST} Vibe Points.\nAre you sure?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Pay & Establish', 
          onPress: async () => {
            setLoading(true);
            try {
              // שליחה לשרת!
              await createGroup({
                name:        trimName,
                description: tagline.trim() || `${trimName} — a community for ${lockedCity} residents.`,
                category:    'BARANGAY',
                privacy:     'Public',
                location:    lockedCity, // העיר המאומתת!
                latitude:    lockedLat,
                longitude:   lockedLng,
              });

              // במידה והשרת החזיר שגיאה (למשל כבר יש לו בארנגאי), ה-Catch יתפוס את זה
              Alert.alert(
                '🏘️ Barangay Established!',
                `Welcome, Captain of ${trimName}!\nYour community in ${lockedCity} is now live.`,
                [{ text: 'Let\'s Go 🇵🇭', onPress: handleClose }]
              );
            } catch (err) {
              // השגיאה שהשרת זורק אם יש לו כבר בארנגאי או אין נקודות
              const errorMsg = err?.response?.data?.message || err?.message || 'Could not establish the Barangay.';
              Alert.alert('Action Blocked', errorMsg);
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  }, [name, tagline, lockedCity, lockedLat, lockedLng, userPoints, createGroup, handleClose]);

  const bg      = isDark ? '#0A0F1E' : '#fff';
  const inputBg = isDark ? '#111827' : '#F8FAFF';
  const textCol = isDark ? '#fff'    : '#0D1B2E';
  const subCol  = isDark ? '#6B7280' : '#9CA3AF';
  const borderC = isDark ? '#1E3A5F' : '#DBEAFE';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { backgroundColor: bg }]}>

            <View style={styles.flagHeader}>
              <View style={styles.stripeBlue} />
              <View style={styles.stripeRed}  />
              <View style={styles.stripeGold} />
            </View>

            <View style={styles.headerRow}>
              <View>
                <Text style={styles.headFlag}>🇵🇭</Text>
                <Text style={[styles.headTitle, { color: textCol }]}>Found a Barangay</Text>
                <Text style={[styles.headSub, { color: subCol }]}>Build your local community</Text>
              </View>
              <TouchableOpacity style={[styles.closeBtn, { backgroundColor: isDark ? '#1F2937' : '#F3F4F6' }]} onPress={handleClose}>
                <Ionicons name="close" size={22} color={isDark ? '#9CA3AF' : '#6B7280'} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              
              <Text style={[styles.label, { color: subCol }]}>BARANGAY NAME</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: textCol, borderColor: borderC }]}
                placeholder="e.g. Lahug, Banilad..."
                placeholderTextColor={subCol}
                value={name}
                onChangeText={setName}
                maxLength={NAME_MAX}
              />
              <Text style={[styles.charHint, { color: subCol }]}>{name.length}/{NAME_MAX}</Text>

              {/* ⭐️ העיר ננעלת אוטומטית לפי ה-GPS ⭐️ */}
              <Text style={[styles.label, { color: subCol }]}>PHYSICAL LOCATION (LOCKED)</Text>
              <View style={[styles.inputRow, { backgroundColor: isDark ? '#1F2937' : '#E5E7EB', borderColor: borderC }]}>
                <Ionicons name="location-sharp" size={18} color="#10B981" style={{ marginRight: 8 }} />
                <Text style={{ flex: 1, fontSize: 15, color: textCol, fontWeight: '600' }}>
                  {lockedCity}
                </Text>
                <Ionicons name="checkmark-circle" size={18} color="#10B981" />
              </View>
              <Text style={[styles.charHint, { color: subCol, textAlign: 'left', marginTop: 4 }]}>
                Barangays can only be founded at your current GPS location.
              </Text>

              <Text style={[styles.label, { color: subCol }]}>TAGLINE (optional)</Text>
              <TextInput
                style={[styles.input, styles.inputMulti, { backgroundColor: inputBg, color: textCol, borderColor: borderC }]}
                placeholder="What makes your Barangay special?"
                placeholderTextColor={subCol}
                value={tagline}
                onChangeText={setTagline}
                maxLength={TAGLINE_MAX}
                multiline
              />

              <Animated.View style={[styles.captainBox, { transform: [{ scale: pulseAnim }] }]}>
                <Text style={styles.captainCrown}>👑</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.captainTitle}>Captain Requirements</Text>
                  <Text style={styles.captainSub}>
                    Cost: <Text style={{fontWeight: 'bold'}}>{BARANGAY_COST} Vibe Points</Text>{'\n'}
                    Rule: One Barangay per Captain.
                  </Text>
                </View>
              </Animated.View>

            </ScrollView>

            <View style={[styles.footer, { borderColor: isDark ? '#1F2937' : '#EFF6FF' }]}>
              <TouchableOpacity
                style={[
                  styles.establishBtn, 
                  (loading || userPoints < BARANGAY_COST) && styles.establishBtnDisabled
                ]}
                onPress={handleEstablish}
                disabled={loading || userPoints < BARANGAY_COST}
                activeOpacity={0.88}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.establishBtnText}>
                    {userPoints >= BARANGAY_COST ? `Pay ${BARANGAY_COST} PTS & Establish` : `Need ${BARANGAY_COST} PTS`}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%', overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.15, shadowRadius: 16, elevation: 12 },
  flagHeader: { flexDirection: 'row', height: 6 },
  stripeBlue: { flex: 1, backgroundColor: PH_BLUE },
  stripeRed:  { flex: 1, backgroundColor: PH_RED  },
  stripeGold: { flex: 1, backgroundColor: PH_GOLD },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 10 },
  headFlag:  { fontSize: 28, marginBottom: 4 },
  headTitle: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  headSub:   { fontSize: 13, marginTop: 2 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  form: { paddingHorizontal: 22, paddingBottom: 16 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginTop: 18, marginBottom: 7 },
  input: { borderWidth: 1.5, borderRadius: 14, padding: 14, fontSize: 15 },
  inputMulti: { height: 80, textAlignVertical: 'top' },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  charHint: { fontSize: 10, textAlign: 'right', marginTop: 3 },
  captainBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FEF9E7', borderWidth: 1.5, borderColor: PH_GOLD, borderRadius: 16, padding: 14, marginTop: 20, gap: 12 },
  captainCrown: { fontSize: 28 },
  captainTitle: { fontSize: 14, fontWeight: '800', color: '#92400E' },
  captainSub: { fontSize: 12, color: '#B45309', marginTop: 3, lineHeight: 17 },
  footer: { padding: 20, borderTopWidth: 1 },
  establishBtn: { backgroundColor: PH_BLUE, borderRadius: 16, paddingVertical: 16, alignItems: 'center', shadowColor: PH_BLUE, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 10, elevation: 6 },
  establishBtnDisabled: { backgroundColor: '#9CA3AF', shadowOpacity: 0 },
  establishBtnText: { color: '#fff', fontSize: 16, fontWeight: '900', letterSpacing: 0.2 },
});