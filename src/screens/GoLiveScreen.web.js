import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// שים לב שכאן הפרופ לסגירה נקרא onCancel ולא onClose
export default function GoLiveScreen({ onCancel }) { 
  return (
    <View style={styles.container}>
      <TouchableOpacity style={styles.closeBtn} onPress={onCancel}>
        <Ionicons name="close" size={28} color="#fff" />
      </TouchableOpacity>

      <View style={styles.card}>
        <Ionicons name="videocam-outline" size={64} color="#FF2D55" />
        <Text style={styles.title}>Broadcasting is Mobile Only 📱</Text>
        <Text style={styles.sub}>
          Starting a live stream requires camera access and is currently available exclusively on our mobile application.
        </Text>
        <TouchableOpacity style={styles.btn} onPress={onCancel}>
          <Text style={styles.btnText}>Back to App</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0A',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  closeBtn: {
    position: 'absolute',
    top: 20,
    right: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  card: {
    backgroundColor: '#1C1C1E',
    padding: 30,
    borderRadius: 24,
    alignItems: 'center',
    maxWidth: 400,
    width: '100%',
    borderWidth: 1,
    borderColor: '#2C2C2E',
    gap: 16,
  },
  title: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  sub: {
    color: '#aaa',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  btn: {
    backgroundColor: '#FF2D55',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 20,
    marginTop: 10,
  },
  btnText: {
    color: '#fff',
    fontWeight: '900',
    fontSize: 14,
  },
});