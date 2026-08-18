// client/src/components/modals/CreateEventSheet.js
// ⭐️ V1.0 ENTERPRISE: Community Event Creator (Web & Mobile Parity) ⭐️

import React, { useState, useCallback } from 'react';
import { 
    View, Text, TextInput, TouchableOpacity, StyleSheet, 
    ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Image
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAppStore } from '../../store/useAppStore';
import { brand } from '../../constants/data';
import { trackEvent } from '../../utils/analytics';

export default function CreateEventSheet({ group, onClose }) {
    const { userSettings, createGroupEvent } = useAppStore();
    const isDark = userSettings?.darkMode === true;

    const [title, setTitle] = useState('');
    const [date, setDate] = useState(''); // יכול להיות מוחלף ב-Date Picker אמיתי בהמשך
    const [location, setLocation] = useState('');
    const [description, setDescription] = useState('');
    const [imageUri, setImageUri] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // ── פונקציית בחירת תמונת קאבר לאירוע ──
    const handlePickImage = useCallback(async () => {
        if (Platform.OS === 'web') {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/*';
            input.onchange = (e) => {
                const file = e.target.files?.[0];
                if (file) setImageUri(URL.createObjectURL(file));
            };
            input.click();
            return;
        }

        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert("Permission Required", "Gallery access is required for the event cover.");
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [16, 9],
            quality: 0.8,
        });

        if (!result.canceled && result.assets?.length > 0) {
            setImageUri(result.assets[0].uri);
        }
    }, []);

    // ── פונקציית יצירת האירוע ──
    const handleSubmit = async () => {
        if (!title.trim() || !date.trim() || !location.trim()) {
            Alert.alert('Missing Details', 'Please provide a title, date, and location for the event.');
            return;
        }

        setIsSubmitting(true);
        try {
            trackEvent('community_event_created', { groupId: group?.id });

            // [FIX] createGroupEvent doesn't exist anywhere in the store —
            // this fallback always ran, simulating a 1.5s delay and then
            // showing "Event Created! Your community event is now live."
            // even though nothing was ever created. Same pattern already
            // fixed in SettingsScreen.js / AdminNoticeScreen.js: honest
            // "not available yet" instead of a fake success message.
            if (createGroupEvent) {
                await createGroupEvent(group?.id, {
                    title: title.trim(),
                    date: date.trim(),
                    location: location.trim(),
                    description: description.trim(),
                    imageUri
                });
                Alert.alert('Event Created! 🎉', 'Your community event is now live.', [{ text: 'Awesome', onPress: onClose }]);
            } else {
                Alert.alert('Not available yet', 'Community events aren\u2019t wired up on the backend yet \u2014 this event was NOT created.');
            }
        } catch (error) {
            Alert.alert('Error', 'Failed to create the event. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <KeyboardAvoidingView 
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
            style={[styles.modalOverlay, { backgroundColor: isDark ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.5)' }]}
        >
            <View style={[styles.container, { backgroundColor: isDark ? '#121212' : '#F9FAFB' }]}>
                
                {/* ── Header ── */}
                <View style={[styles.header, { borderBottomColor: isDark ? '#222' : '#E2E8F0' }]}>
                    <Text style={[styles.title, { color: isDark ? '#fff' : '#111' }]}>Create Community Event</Text>
                    <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: isDark ? '#2A2A2A' : '#E2E8F0' }, Platform.OS === 'web' && { cursor: 'pointer' }]}>
                        <Ionicons name="close" size={20} color={isDark ? '#ccc' : "#555"} />
                    </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
                    
                    {/* ── Cover Image Picker ── */}
                    <TouchableOpacity 
                        style={[styles.imagePicker, { backgroundColor: isDark ? '#1C1C1E' : '#E2E8F0', borderColor: isDark ? '#333' : '#CBD5E1' }, Platform.OS === 'web' && { cursor: 'pointer' }]} 
                        onPress={handlePickImage}
                        activeOpacity={0.8}
                    >
                        {imageUri ? (
                            <Image source={{ uri: imageUri }} style={styles.coverImage} />
                        ) : (
                            <View style={styles.imagePlaceholder}>
                                <Ionicons name="image-outline" size={32} color={brand.green} />
                                <Text style={[styles.imagePlaceholderText, { color: isDark ? '#aaa' : '#64748B' }]}>Add Event Cover Photo</Text>
                            </View>
                        )}
                        {imageUri && (
                            <View style={styles.editImageBadge}>
                                <Ionicons name="pencil" size={14} color="#fff" />
                            </View>
                        )}
                    </TouchableOpacity>

                    {/* ── Form Fields ── */}
                    <Text style={[styles.label, { color: isDark ? '#aaa' : '#475569' }]}>Event Title</Text>
                    <TextInput
                        style={[styles.input, { backgroundColor: isDark ? '#1C1C1E' : '#fff', color: isDark ? '#fff' : '#000', borderColor: isDark ? '#333' : '#CBD5E1' }]}
                        placeholder="e.g., Weekend Beach Cleanup"
                        placeholderTextColor={isDark ? '#666' : '#94A3B8'}
                        value={title}
                        onChangeText={setTitle}
                    />

                    <View style={styles.row}>
                        <View style={{ flex: 1, marginRight: 10 }}>
                            <Text style={[styles.label, { color: isDark ? '#aaa' : '#475569' }]}>Date & Time</Text>
                            <TextInput
                                style={[styles.input, { backgroundColor: isDark ? '#1C1C1E' : '#fff', color: isDark ? '#fff' : '#000', borderColor: isDark ? '#333' : '#CBD5E1' }]}
                                placeholder="e.g., Friday, 4:00 PM"
                                placeholderTextColor={isDark ? '#666' : '#94A3B8'}
                                value={date}
                                onChangeText={setDate}
                            />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.label, { color: isDark ? '#aaa' : '#475569' }]}>Location</Text>
                            <TextInput
                                style={[styles.input, { backgroundColor: isDark ? '#1C1C1E' : '#fff', color: isDark ? '#fff' : '#000', borderColor: isDark ? '#333' : '#CBD5E1' }]}
                                placeholder="e.g., IT Park, Cebu"
                                placeholderTextColor={isDark ? '#666' : '#94A3B8'}
                                value={location}
                                onChangeText={setLocation}
                            />
                        </View>
                    </View>

                    <Text style={[styles.label, { color: isDark ? '#aaa' : '#475569' }]}>Details / Description</Text>
                    <TextInput
                        style={[styles.textArea, { backgroundColor: isDark ? '#1C1C1E' : '#fff', color: isDark ? '#fff' : '#000', borderColor: isDark ? '#333' : '#CBD5E1' }]}
                        placeholder="What should residents know? What to bring?"
                        placeholderTextColor={isDark ? '#666' : '#94A3B8'}
                        value={description}
                        onChangeText={setDescription}
                        multiline
                        textAlignVertical="top"
                    />

                </ScrollView>

                {/* ── Footer / Submit ── */}
                <View style={[styles.footer, { borderTopColor: isDark ? '#222' : '#E2E8F0', backgroundColor: isDark ? '#121212' : '#fff' }]}>
                    <TouchableOpacity
                        style={[styles.submitBtn, { opacity: (!title.trim() || !date.trim() || isSubmitting) ? 0.5 : 1 }, Platform.OS === 'web' && { cursor: 'pointer' }]}
                        onPress={handleSubmit}
                        disabled={!title.trim() || !date.trim() || isSubmitting}
                        activeOpacity={0.8}
                    >
                        {isSubmitting ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <>
                                <Ionicons name="calendar" size={18} color="#fff" style={{ marginRight: 8 }} />
                                <Text style={styles.submitText}>Publish Event</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>

            </View>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    modalOverlay: { 
        flex: 1, 
        justifyContent: 'center', 
        alignItems: 'center',
        padding: Platform.OS === 'web' ? 20 : 0, 
    },
    // ⚡️ Web Desktop Limit: Maximum width 600px so it doesn't stretch out
    container: { 
        width: '100%', 
        maxWidth: Platform.OS === 'web' ? 600 : '100%', 
        flex: Platform.OS === 'web' ? undefined : 1,
        height: Platform.OS === 'web' ? '90%' : '100%',
        maxHeight: 850,
        borderRadius: Platform.OS === 'web' ? 24 : 0, 
        borderTopLeftRadius: 24, 
        borderTopRightRadius: 24, 
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        elevation: 15,
    },
    header: { 
        flexDirection: 'row', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        paddingHorizontal: 20, 
        paddingVertical: 18,
        borderBottomWidth: 1,
    },
    title: { fontSize: 18, fontWeight: '900' },
    closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    content: { padding: 20, paddingBottom: 40 },
    
    imagePicker: {
        width: '100%',
        height: 160,
        borderRadius: 16,
        borderWidth: 2,
        borderStyle: 'dashed',
        overflow: 'hidden',
        marginBottom: 20,
        justifyContent: 'center',
        alignItems: 'center',
        position: 'relative'
    },
    coverImage: {
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    imagePlaceholder: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    imagePlaceholderText: {
        marginTop: 8,
        fontSize: 14,
        fontWeight: '600'
    },
    editImageBadge: {
        position: 'absolute',
        top: 10,
        right: 10,
        backgroundColor: 'rgba(0,0,0,0.6)',
        padding: 8,
        borderRadius: 20,
    },

    row: { flexDirection: 'row', justifyContent: 'space-between' },
    label: { fontSize: 13, fontWeight: '800', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
    input: { 
        borderWidth: 1, 
        borderRadius: 12, 
        paddingHorizontal: 16, 
        paddingVertical: 14, 
        fontSize: 15, 
        marginBottom: 20,
        ...(Platform.OS === 'web' && { outlineStyle: 'none' }) 
    },
    textArea: { 
        borderWidth: 1, 
        borderRadius: 12, 
        paddingHorizontal: 16, 
        paddingTop: 16,
        paddingBottom: 16,
        fontSize: 15, 
        height: 120,
        ...(Platform.OS === 'web' && { outlineStyle: 'none' }) 
    },

    footer: {
        padding: 20,
        borderTopWidth: 1,
        paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    },
    submitBtn: { 
        backgroundColor: brand.green, // 👈 צבע ירוק תואם לכפתור בקהילה
        paddingVertical: 16, 
        borderRadius: 16, 
        flexDirection: 'row',
        alignItems: 'center', 
        justifyContent: 'center',
        shadowColor: brand.green,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 5,
    },
    submitText: { color: '#fff', fontSize: 16, fontWeight: '900', letterSpacing: 0.5 }
});