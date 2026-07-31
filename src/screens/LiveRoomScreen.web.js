import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function LiveRoomScreen({ onClose }) {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>שידורי לייב זמינים רק באפליקציית המובייל שלנו! 📱</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000' },
  text: { color: '#fff', fontSize: 18, fontWeight: 'bold' }
});