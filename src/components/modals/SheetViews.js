// client/src/components/modals/SheetViews.js
// ⭐️ V3.1 PRODUCTION: CommentsView now connects to real store when postId is provided.
//
// [V3.1 — Engineering Audit Fix]:
// [BUG]   TrendOptionsView's handleAction default ('photo') branch — used by 6
//         of the 10 TREND_ACTIONS (task, ootd, food, pet, gym, travel) — showed
//         "Opening gallery for X..." but never actually opened anything. This
//         claimed an action that didn't happen. There's no onStartImageUpload
//         (or equivalent) wired into this component to make it real, and
//         inventing that wiring without a confirmed call signature risked
//         introducing a different bug. Reworded to be honest about the
//         current state instead of implying false functionality.
//
// CRITICAL FIX IN THIS VERSION:
// [FIX-COMMENTS] CommentsView used to ignore its postId prop and always render
//                hardcoded DEMO_COMMENTS. Any comment typed there was lost.
//                Now:
//                  - If postId is provided → fully connected to store
//                    (createComment, editComment, deleteComment, profile peek, real avatars)
//                  - If no postId          → legacy demo behavior (backward compatible)
//                  - Long-press own comment → Edit / Delete (real mode only)
//                  - Comment shape is normalized so the SAME render path handles
//                    both the demo shape ({user, time, ...}) and the server shape
//                    ({username, timestamp, userId, ...})
//
// All other views (PulseCreationOptionsView, LocationPickerView,
// GroupInfoPeekView) and ALL styles are preserved 100%.
//
// [FIX] TOP_CREATORS and its 8 associated styles (leaderboardHeader,
// creatorsScroll, creatorItem, creatorCircle, firstPlace, rankBadge,
// rankText, creatorName) removed — confirmed dead (never rendered anywhere
// in this file) AND confirmed superseded: SheetModals.js already imports
// and wires up the real ./LeaderboardModal component for
// sheet.source === 'Leaderboard'. This inline mini-leaderboard was the
// orphaned other half of that old broken reference.
// [FIX] The changelog below once claimed the `Dimensions.get('window')`
// module-load snapshot was removed as unused — it wasn't; `width` was still
// driving `trendHero` and `actionCard`'s static styles. Now actually removed:
// TrendOptionsView gets its width from useWindowDimensions() instead, applied
// inline at the trendHero render site.

import React, { useState, useMemo, useCallback } from 'react';
import { 
  View, Text, TouchableOpacity, Image, TextInput, Alert, ActivityIndicator, StyleSheet, ImageBackground, useWindowDimensions
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler'; // 👈 התיקון הקריטי לגלילה באקספו 52
import { styles as globalStyles } from '../../constants/styles';
import { brand } from '../../constants/data';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '../../store/useAppStore'; 
import GroupDetailsSheet from '../GroupDetailsSheet'; 

const DEMO_COMMENTS = [
    { id: 'c1', user: 'Sarah J.', text: 'This is amazing! 🔥', avatar: 'https://i.pravatar.cc/150?img=5', time: '2m' },
    { id: 'c2', user: 'Mike T.', text: 'Totally agree, great vibes.', avatar: 'https://i.pravatar.cc/150?img=3', time: '5m' },
    { id: 'c3', user: 'Jessica', text: 'When is the next meetup?', avatar: 'https://i.pravatar.cc/150?img=9', time: '10m' },
    { id: 'c4', user: 'David B.', text: 'Can I join the group?', avatar: 'https://i.pravatar.cc/150?img=11', time: '15m' },
    { id: 'c5', user: 'Emily', text: 'Love this!', avatar: 'https://i.pravatar.cc/150?img=12', time: '20m' },
];

const POPULAR_CITIES = [
    { name: "New York, USA", img: "https://images.unsplash.com/photo-1496442226314-436b83deb23f?w=400&q=80", lat: 40.7128, lng: -74.0060 },
    { name: "Tokyo, Japan", img: "https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?w=400&q=80", lat: 35.6762, lng: 139.6503 },
    { name: "Paris, France", img: "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?w=400&q=80", lat: 48.8566, lng: 2.3522 },
    { name: "Bali, Indonesia", img: "https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=400&q=80", lat: -8.4095, lng: 115.1889 },
    { name: "Dubai, UAE", img: "https://images.unsplash.com/photo-1512453979798-5ea936a7fe5b?w=400&q=80", lat: 25.2048, lng: 55.2708 },
    { name: "London, UK", img: "https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?w=400&q=80", lat: 51.5074, lng: -0.1278 },
];

const TREND_ACTIONS = [
    { id: 'karaoke', title: 'Karaoke', sub: 'Sing it loud 🎤', icon: 'mic', color: '#E91E63', bg: '#FCE4EC', action: 'vibe' },
    { id: 'dance', title: 'Dance Off', sub: 'Show moves 💃', icon: 'musical-notes', color: '#9C27B0', bg: '#F3E5F5', action: 'vibe' },
    { id: 'task', title: 'Daily Task', sub: 'Challenge ✅', icon: 'checkmark-circle', color: '#4CAF50', bg: '#E8F5E9', action: 'photo' },
    { id: 'ootd', title: 'Fit Check', sub: 'Your Style 👗', icon: 'shirt', color: '#3F51B5', bg: '#E8EAF6', action: 'photo' },
    { id: 'food', title: 'Foodie', sub: 'Tasty eats 🍔', icon: 'fast-food', color: '#FF9800', bg: '#FFF3E0', action: 'photo' },
    { id: 'pet', title: 'Pet Love', sub: 'Cute pets 🐶', icon: 'paw', color: '#795548', bg: '#EFEBE9', action: 'photo' },
    { id: 'gym', title: 'Gym Flex', sub: 'Workout 💪', icon: 'barbell', color: '#607D8B', bg: '#ECEFF1', action: 'photo' },
    { id: 'gaming', title: 'Gaming', sub: 'Epic clips 🎮', icon: 'game-controller', color: '#2196F3', bg: '#E3F2FD', action: 'live' },
    { id: 'travel', title: 'Travel', sub: 'Dream spots ✈️', icon: 'airplane', color: '#00BCD4', bg: '#E0F7FA', action: 'photo' },
    { id: 'debate', title: 'Hot Take', sub: 'Debate it 🗣️', icon: 'chatbubbles', color: '#FF5722', bg: '#FBE9E7', action: 'live' },
];

// ════════════════════════════════════════════════════════════════
// PRESERVED — PulseCreationOptionsView (unchanged from V2.0)
// ════════════════════════════════════════════════════════════════
export const PulseCreationOptionsView = ({ onClose, openVibeCheck, onStartImageUpload }) => {
    const { userSettings } = useAppStore();
    const isDark = userSettings?.darkMode === true;

    const handleSelection = (type) => {
        onClose(); 
        setTimeout(() => {
            if (type === 'vibeCheck') {
                if (openVibeCheck) openVibeCheck(); 
            } else if (type === 'uploadPhoto') {
                if (onStartImageUpload) onStartImageUpload('story'); 
            } else if (type === 'writePost') {
                Alert.alert("Write Story Text", "Text-only story creation coming soon!");
            }
        }, 300);
    };

    const OptionCard = ({ icon, title, subtitle, color, type }) => (
        <TouchableOpacity 
            onPress={() => handleSelection(type)}
            style={[localStyles.optionCard, { 
                backgroundColor: isDark ? '#222' : color + '10', 
                borderColor: isDark ? '#333' : color 
            }]}
        >
            <Text style={localStyles.optionEmoji}>{icon}</Text>
            <Text style={[localStyles.cardTitle, { color: isDark ? '#fff' : brand.ink }]}>{title}</Text>
            <Text style={[localStyles.cardSubtitle, { color: isDark ? '#aaa' : brand.soft }]}>{subtitle}</Text>
        </TouchableOpacity>
    );

    return (
        <View style={[localStyles.genericPadding, { backgroundColor: isDark ? '#1C1C1E' : '#fff' }]}>
            <Text style={[globalStyles.h2, localStyles.pulseTitle, { color: isDark ? '#fff' : '#111' }]}>Share Your Vibe</Text>
            <Text style={[globalStyles.p, localStyles.pulseSub, { color: isDark ? '#aaa' : '#666' }]}>How do you want to update your story?</Text>
            <View style={localStyles.gridContainer}>
                <OptionCard type="vibeCheck" icon="✨" title="Live Vibe Check" subtitle="Record a video/photo with Vibe AI" color={brand.green} />
                <OptionCard type="uploadPhoto" icon="🖼️" title="Upload Photo/Post" subtitle="Select an image from your gallery" color={brand.blue} />
                <OptionCard type="writePost" icon="✍️" title="Write a Text Pulse" subtitle="Share a quick thought" color={brand.yellow} />
            </View>
        </View>
    );
};

// ════════════════════════════════════════════════════════════════
// PRESERVED — TrendOptionsView (unchanged from V2.0)
// ════════════════════════════════════════════════════════════════
export const TrendOptionsView = ({ trendName, onClose, openVibeCheck, openVoiceCall }) => {
    const { userSettings } = useAppStore();
    const isDark = userSettings?.darkMode === true;
    // [FIX] The file header claims the module-level `Dimensions.get('window')`
    // snapshot below was removed as unused — it wasn't. `trendHero`'s width
    // (used here, uncropped by any inline override) still reads the stale
    // module-load value, same rotation bug already fixed in 8+ sibling files.
    const { width: winWidth } = useWindowDimensions();

    const displayTrend = trendName || "#DailyVibe";

    const handleAction = (item) => {
        onClose();
        setTimeout(() => {
            if (item.action === 'vibe' && openVibeCheck) {
                openVibeCheck();
            } else if (item.action === 'live' && openVoiceCall) {
                openVoiceCall(`trend_${item.id}_${Date.now()}`);
            } else {
                // [FIX] Was "Opening gallery for X..." which implied a gallery
                // would open — it never did. This covers 6 of the 10 TREND_ACTIONS
                // (task, ootd, food, pet, gym, travel). Honest wording until a real
                // onStartImageUpload-style flow is wired in for these actions.
                Alert.alert(item.title, `${item.title} is coming soon!`);
            }
        }, 300);
    };

    return (
        <View style={[localStyles.flexBgWhite, { backgroundColor: isDark ? '#1C1C1E' : '#fff', paddingBottom: 10 }]}>
            <View style={{ flex: 1, justifyContent: 'space-between' }}>
                
                <View>
                    {/* כותרת מוקטנת (גובה 110 במקום 180) כדי לחסוך מקום במסך */}
                    <View style={[localStyles.heroContainer, { marginTop: 5, marginBottom: 10 }]}>
                        <ImageBackground 
                            source={{ uri: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=800&q=80' }} 
                            style={[localStyles.trendHero, { width: winWidth - 40, height: 110 }]} 
                            imageStyle={localStyles.heroImageStyle}
                            resizeMode="cover"
                        >
                            <View style={localStyles.heroOverlay}>
                                <Text style={[localStyles.heroTitle, { fontSize: 22 }]}>{displayTrend}</Text>
                                <Text style={localStyles.heroSub}>Join 15.4k people participating today.</Text>
                            </View>
                        </ImageBackground>
                    </View>

                    {/* גריד קבוע המוגבל ל-6 אפשרויות מובילות בלבד ללא גלילה */}
                    <View style={localStyles.horizontalPad}>
                        <Text style={[globalStyles.h3, localStyles.stageTitle, { color: isDark ? '#fff' : '#111', marginBottom: 10 }]}>
                            Choose Your Stage
                        </Text>
                        <View style={localStyles.gridContainer}>
                            {TREND_ACTIONS.slice(0, 6).map((item) => (
                                <TouchableOpacity 
                                    key={item.id}
                                    onPress={() => handleAction(item)} 
                                    style={[
                                        localStyles.actionCard, 
                                        { 
                                            width: '48%', 
                                            padding: 12, 
                                            marginBottom: 12, 
                                            backgroundColor: isDark ? '#2C2C2E' : item.bg 
                                        }
                                    ]}
                                    activeOpacity={0.8}
                                >
                                    <View style={[localStyles.iconCircle, { width: 38, height: 38, borderRadius: 19, marginBottom: 6, backgroundColor: isDark ? '#3A3A3C' : '#fff' }]}>
                                        <Ionicons name={item.icon} size={20} color={item.color} />
                                    </View>
                                    <Text style={[localStyles.actionTitle, { color: isDark ? '#fff' : '#333', fontSize: 14 }]} numberOfLines={1}>
                                        {item.title}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>
                </View>

                {/* כפתור אתגר קבוע בתחתית המסך */}
                <View style={[localStyles.mysteryWrap, { marginBottom: 10, marginTop: 0 }]}>
                    <TouchableOpacity 
                        style={[localStyles.mysteryButton, { padding: 12 }]}
                        onPress={() => {
                            const randomAction = TREND_ACTIONS[Math.floor(Math.random() * TREND_ACTIONS.length)];
                            Alert.alert("🎲 Mystery Vibe", `Fate chose: ${randomAction.title}! Ready?`, [
                                { text: "Reroll" },
                                { text: "Let's Go!", onPress: () => handleAction(randomAction) }
                            ]);
                        }}
                    >
                        <Ionicons name="dice" size={20} color="#fff" style={localStyles.mysteryIcon} />
                        <Text style={[localStyles.mysteryText, { fontSize: 14 }]}>Spin the Wheel Challenge</Text>
                    </TouchableOpacity>
                </View>

            </View>
        </View>
    );
};
// ════════════════════════════════════════════════════════════════
// PRESERVED — LocationPickerView (unchanged from V2.0)
// ════════════════════════════════════════════════════════════════
export const LocationPickerView = ({ onClose }) => {
    const { detectLocation, setManualLocation, searchLocation, searchResults, isSearchLoading, userSettings } = useAppStore(state => ({
        detectLocation: state.detectLocation,
        setManualLocation: state.setManualLocation,
        searchLocation: state.searchLocation,
        searchResults: state.searchResults || [], 
        isSearchLoading: state.isSearchLoading,
        userSettings: state.userSettings
    }));
    
    const isDark = userSettings?.darkMode === true;
    const [searchText, setSearchText] = useState('');

    const handleGPS = async () => {
        try { await detectLocation(); onClose(); } catch (e) { Alert.alert("GPS Error", "Could not find you."); }
    };

    const handleSearch = () => {
        if (searchText.trim().length > 2) searchLocation(searchText); 
    };

    const handleSelect = (name, lat, lng) => {
        setManualLocation(name, lat, lng);
        onClose();
    };

    return (
        <View style={[localStyles.flexBgWhite, { backgroundColor: isDark ? '#1C1C1E' : '#fff' }]}>
            <View style={localStyles.locHeader}>
                <Text style={[globalStyles.h2, localStyles.locTitle, { color: isDark ? '#fff' : '#111' }]}>Change Location 🌍</Text>
                <Text style={[localStyles.locSub, { color: isDark ? '#aaa' : '#666' }]}>Find vibes anywhere in the world.</Text>
                
                <View style={[localStyles.searchRow, { backgroundColor: isDark ? '#2C2C2E' : '#F5F7FA', borderColor: isDark ? '#444' : '#eee' }]}>
                    <Ionicons name="search" size={20} color="#999" style={localStyles.searchIcon} />
                    <TextInput 
                        style={[localStyles.searchInput, { color: isDark ? '#fff' : '#333' }]}
                        placeholder="Search city, neighborhood..."
                        placeholderTextColor={isDark ? '#aaa' : '#999'}
                        value={searchText}
                        onChangeText={setSearchText}
                        onSubmitEditing={handleSearch}
                        returnKeyType="search"
                    />
                    {isSearchLoading && <ActivityIndicator color={brand.blue} style={localStyles.loader} />}
                </View>
                
                <TouchableOpacity onPress={handleGPS} style={[localStyles.gpsBtn, { backgroundColor: isDark ? 'rgba(0,122,255,0.15)' : '#E3F2FD' }]}>
                    <Ionicons name="navigate-circle" size={24} color={brand.blue} />
                    <Text style={localStyles.gpsText}>Use Current Location</Text>
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={localStyles.locScroll}>
                {!!searchResults.length && (
                    <View style={localStyles.searchResultWrap}>
                        <Text style={[localStyles.sectionTitle, { color: isDark ? '#ddd' : '#333' }]}>Search Results</Text>
                        {searchResults.map((item, i) => (
                            <TouchableOpacity key={i} onPress={() => handleSelect(item.name, item.lat, item.lng)} style={[localStyles.resultRow, { borderColor: isDark ? '#333' : '#eee' }]}>
                                <Ionicons name="location-sharp" size={20} color={isDark ? '#aaa' : '#666'} />
                                <Text style={[localStyles.resultText, { color: isDark ? '#fff' : '#333' }]}>{item.name}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                )}

                <Text style={[localStyles.sectionTitle, { color: isDark ? '#ddd' : '#333' }]}>Top Destinations ✨</Text>
                <View style={localStyles.destGrid}>
                    {POPULAR_CITIES.map((city, i) => (
                        <TouchableOpacity key={i} onPress={() => handleSelect(city.name, city.lat, city.lng)} style={localStyles.destCard}>
                            <Image source={{ uri: city.img }} style={localStyles.fullImg} />
                            <View style={localStyles.destOverlay}>
                                <Text style={localStyles.destName}>{city.name.split(',')[0]}</Text>
                            </View>
                        </TouchableOpacity>
                    ))}
                </View>
            </ScrollView>
        </View>
    );
};

// ════════════════════════════════════════════════════════════════
// [FIX-COMMENTS] CommentsView — now accepts postId and connects to real store
// ════════════════════════════════════════════════════════════════

/**
 * Normalize a comment from either the demo shape or the server shape
 * into a single canonical shape used by the render path.
 *
 * Demo shape:   { id, user, text, avatar, time }
 * Server shape: { id, username, text, avatar, timestamp, userId }
 */
const normalizeComment = (c) => {
    const timeDisplay =
        c.time ||
        (c.timestamp
            ? new Date(c.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : 'Now');

    return {
        id: c.id,
        username: c.username || c.user || 'User',
        text: c.text || '',
        avatar: c.avatar || 'https://i.pravatar.cc/150?img=12',
        timeDisplay,
        userId: c.userId, // undefined for demo comments — that's fine
    };
};

export const CommentsView = ({ postId, setProfilePeek } = {}) => {
    // [FIX-COMMENTS] Store wiring — selective subscriptions only (no full re-render storms)
    const {
        user,
        posts,
        createComment,
        deleteComment,
        editComment,
        userSettings,
        fetchPosts,
    } = useAppStore((state) => ({
        user: state.user,
        posts: state.posts || [],
        createComment: state.createComment,
        deleteComment: state.deleteComment,
        editComment: state.editComment,
        userSettings: state.userSettings,
        fetchPosts: state.fetchPosts,
    }));

    const isDark = userSettings?.darkMode === true;

    // Mode detection
    const safePostId = postId != null ? String(postId) : null;
    const isRealMode = !!safePostId;

    // Demo state (only used when no postId)
    const [demoComments, setDemoComments] = useState(DEMO_COMMENTS);

    // Real-mode resolved comments
    const realPost = useMemo(
        () => (isRealMode ? posts.find((p) => String(p.id) === safePostId) : null),
        [isRealMode, posts, safePostId]
    );
    const realComments = realPost?.comments || [];

    // Normalize for rendering
    const displayComments = useMemo(
        () => (isRealMode ? realComments : demoComments).map(normalizeComment),
        [isRealMode, realComments, demoComments]
    );

    // Input state
    const [text, setText] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [editingCommentId, setEditingCommentId] = useState(null);

    // ── Handlers ──────────────────────────────────────────────────
    const handleSend = useCallback(async () => {
        const textToSubmit = text.trim();
        if (!textToSubmit || isSubmitting) return;

        // ── Demo mode: local-only ──
        if (!isRealMode) {
            const newComment = {
                id: Date.now().toString(),
                user: 'You',
                text: textToSubmit,
                avatar: 'https://i.pravatar.cc/150?img=12',
                time: 'Just now',
            };
            setDemoComments((prev) => [newComment, ...prev]);
            setText('');
            return;
        }

        // ── Real mode: connect to store ──
        setIsSubmitting(true);
        try {
            if (editingCommentId) {
                if (!editComment) {
                    Alert.alert('Edit unavailable', 'Editing isn\'t ready. Please refresh and try again.');
                    return;
                }
                await editComment(safePostId, String(editingCommentId), textToSubmit);
                setText('');
                setEditingCommentId(null);
                if (fetchPosts) await fetchPosts(true);
            } else {
                if (!createComment) {
                    Alert.alert('Comment unavailable', 'Comment posting isn\'t ready. Please refresh and try again.');
                    return;
                }
                const result = await createComment(safePostId, textToSubmit);
                // Treat anything not explicitly === false as success
                if (result !== false) {
                    setText('');
                    if (fetchPosts) await fetchPosts(true);
                }
            }
        } catch (error) {
            console.error('[CommentsView] Comment error:', error);
            Alert.alert('Connection Error', 'Could not save your comment. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    }, [text, isSubmitting, isRealMode, editingCommentId, editComment, createComment, fetchPosts, safePostId]);

    const handleLongPress = useCallback(
        (comment) => {
            if (!isRealMode) return; // demo doesn't support edit/delete
            const isMyComment = String(comment.userId) === String(user?.id);
            if (!isMyComment) return;

            Alert.alert('Comment Options', 'Choose an action:', [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Edit',
                    onPress: () => {
                        setEditingCommentId(comment.id);
                        setText(comment.text);
                    },
                },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => deleteComment && deleteComment(safePostId, String(comment.id)),
                },
            ]);
        },
        [isRealMode, user?.id, deleteComment, safePostId]
    );

    const handleUserPress = useCallback(
        (comment) => {
            if (!isRealMode) return;
            // [CORRECTION] Was setSecondSheet({source:'Profile', userId}), based on
            // a comment claiming this is "the same proven pattern used elsewhere
            // (ExploreScreen, ProfileScreen, PostLikesModal)." Having now read the
            // full SecondSheet router in SheetModals.js, there is NO case for
            // sheet.source === 'Profile' — that call went nowhere, same as the
            // dead setProfilePeekUser() call it replaced. setProfilePeek({userId})
            // is the mechanism actually wired live (used 4x in SheetModals.js's
            // own navigation handlers), feeding ProfilePeekModal directly.
            if (setProfilePeek && comment.userId) {
                setProfilePeek({ userId: comment.userId });
            }
        },
        [isRealMode, setProfilePeek]
    );

    // [FIX-COMMENTS] Early-return state when in real mode but post isn't loaded yet
    if (isRealMode && !realPost) {
        return (
            <View style={[localStyles.flexOne, { backgroundColor: isDark ? '#1C1C1E' : '#fff', justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator size="large" color={brand.blue} />
                <Text style={{ color: isDark ? '#aaa' : '#666', marginTop: 12 }}>Loading comments...</Text>
            </View>
        );
    }

    return (
        <View style={[localStyles.flexOne, { backgroundColor: isDark ? '#1C1C1E' : '#fff' }]}>
            <ScrollView style={localStyles.commentsScroll}>
                {displayComments.length === 0 && (
                    <View style={{ alignItems: 'center', marginTop: 40, opacity: 0.5 }}>
                        <Text style={{ fontSize: 40, marginBottom: 8 }}>💬</Text>
                        <Text style={{ color: isDark ? '#aaa' : '#888', fontWeight: '600' }}>No comments yet. Be the first!</Text>
                    </View>
                )}

                {displayComments.map((c) => (
                    <TouchableOpacity
                        key={c.id}
                        onLongPress={() => handleLongPress(c)}
                        activeOpacity={isRealMode ? 0.8 : 1}
                        style={localStyles.commentItem}
                    >
                        <TouchableOpacity onPress={() => handleUserPress(c)} disabled={!isRealMode}>
                            <Image source={{ uri: c.avatar }} style={localStyles.commentAvatar} />
                        </TouchableOpacity>

                        <View style={[localStyles.commentBubble, { backgroundColor: isDark ? '#2C2C2E' : '#fff', borderColor: isDark ? '#333' : '#eee' }]}>
                            <View style={localStyles.commentHeader}>
                                <Text style={[localStyles.commentUser, { color: isDark ? '#fff' : '#111' }]}>{c.username}</Text>
                                <Text style={localStyles.commentTime}>{c.timeDisplay}</Text>
                            </View>
                            <Text style={[localStyles.commentText, { color: isDark ? '#ddd' : brand.ink }]}>{c.text}</Text>
                        </View>
                    </TouchableOpacity>
                ))}

                {isSubmitting && <ActivityIndicator color={brand.blue} style={{ marginTop: 10 }} />}
            </ScrollView>

            <View style={[localStyles.inputContainer, { backgroundColor: isDark ? '#1C1C1E' : '#fff', borderTopColor: isDark ? '#333' : '#eee' }]}>
                {editingCommentId && (
                    <View style={{ position: 'absolute', top: -28, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 4, backgroundColor: isDark ? '#332b00' : '#fffbe6', borderTopLeftRadius: 10, borderTopRightRadius: 10 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: isDark ? '#FFD700' : '#856404' }}>Editing comment...</Text>
                        <TouchableOpacity onPress={() => { setEditingCommentId(null); setText(''); }}>
                            <Text style={{ color: brand.red, fontSize: 11, fontWeight: 'bold' }}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                )}
                <TextInput
                    style={[localStyles.commentInput, { backgroundColor: isDark ? '#2C2C2E' : '#f5f5f5', color: isDark ? '#fff' : '#111' }]}
                    placeholder="Add a comment..."
                    placeholderTextColor={isDark ? '#aaa' : '#999'}
                    value={text}
                    onChangeText={setText}
                    onSubmitEditing={handleSend}
                    editable={!isSubmitting}
                />
                <TouchableOpacity onPress={handleSend} disabled={!text.trim() || isSubmitting}>
                    {isSubmitting ? (
                        <ActivityIndicator size="small" color={brand.blue} />
                    ) : (
                        <Ionicons name="send" size={24} color={text.trim() ? brand.blue : (isDark ? '#555' : brand.soft)} />
                    )}
                </TouchableOpacity>
            </View>
        </View>
    );
};

// ════════════════════════════════════════════════════════════════
// PRESERVED — GroupInfoPeekView (unchanged)
// ════════════════════════════════════════════════════════════════
export const GroupInfoPeekView = ({ group, onClose, onThird, onOpenAvatar }) => {
    if (!group) return null;
    return <GroupDetailsSheet group={group} setThirdSheet={onThird} onClose={onClose} onOpenAvatar={onOpenAvatar} />;
};

const localStyles = StyleSheet.create({
    flexBgWhite: { flex: 1, backgroundColor: '#fff' },
    flexOne: { flex: 1 },
    genericPadding: { padding: 20 },
    horizontalPad: { paddingHorizontal: 20 },
    fullImg: { width: '100%', height: '100%' },
    
    // Pulse
    pulseTitle: { textAlign: 'center', marginBottom: 10, fontSize: 22 },
    pulseSub: { textAlign: 'center', marginBottom: 30 },
    optionCard: { width: '48%', padding: 20, borderRadius: 20, marginBottom: 15, borderWidth: 1, alignItems: 'center', elevation: 2, shadowOpacity: 0.1, shadowRadius: 3 },
    optionEmoji: { fontSize: 40, marginBottom: 10 },
    cardTitle: { fontSize: 18, fontWeight: 'bold', color: brand.ink, marginBottom: 4 },
    cardSubtitle: { fontSize: 12, color: brand.soft, textAlign: 'center' },
    
    // Trend
    trendScroll: { paddingBottom: 80 },
    heroContainer: { width: '100%', alignItems: 'center', marginTop: 10, marginBottom: 15 },
    trendHero: { height: 180, justifyContent: 'flex-end', overflow: 'hidden', borderRadius: 20 },
    heroImageStyle: { borderRadius: 20 },
    heroOverlay: { backgroundColor: 'rgba(0,0,0,0.4)', padding: 15, width: '100%' },
    heroTitle: { color: '#fff', fontSize: 26, fontWeight: 'bold', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 10 },
    heroSub: { color: '#f0f0f0', fontSize: 13, marginTop: 4, fontWeight: '500' },
    liveBadge: { position: 'absolute', top: -120, right: 15, backgroundColor: '#FF3D00', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
    liveText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
    tagsWrapper: { marginBottom: 20 },
    trendTag: { backgroundColor: '#f5f5f5', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 15, marginRight: 8, borderWidth: 1, borderColor: '#eee' },
    trendTagText: { color: '#555', fontWeight: '600', fontSize: 13 },
    stageTitle: { marginBottom: 15 },
    gridContainer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
    actionCard: { width: '48%', padding: 15, borderRadius: 16, marginBottom: 15, alignItems: 'center', elevation: 1, shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2 },
    iconCircle: { width: 46, height: 46, borderRadius: 23, justifyContent: 'center', alignItems: 'center', marginBottom: 10, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 3, elevation: 2, backgroundColor: '#fff' },
    actionTitle: { fontWeight: 'bold', fontSize: 15, color: '#333', textAlign: 'center' },
    actionSub: { fontSize: 11, color: '#555', marginTop: 2, textAlign: 'center' },
    sectionContainer: { marginTop: 25 },
    seeAllBtn: { color: brand.blue, fontWeight: 'bold' },
    mysteryWrap: { paddingHorizontal: 20, marginTop: 25 },
    mysteryButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#6200EE', padding: 15, borderRadius: 16, shadowColor: "#6200EE", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 5, elevation: 5 },
    mysteryIcon: { marginRight: 10 },
    mysteryText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },

    // Location
    locHeader: { padding: 20, paddingBottom: 10 },
    locTitle: { textAlign: 'center', marginBottom: 5 },
    locSub: { textAlign: 'center', color: '#666', marginBottom: 20 },
    searchRow: { flexDirection: 'row', marginBottom: 20, alignItems: 'center', backgroundColor: '#F5F7FA', borderRadius: 12, height: 50, borderWidth: 1, borderColor: '#eee' },
    searchIcon: { marginLeft: 10 },
    searchInput: { flex: 1, paddingHorizontal: 10, fontSize: 16, color: '#333' },
    loader: { marginRight: 10 },
    gpsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 12, borderRadius: 12, backgroundColor: '#E3F2FD', marginBottom: 20 },
    gpsText: { color: brand.blue, fontWeight: 'bold', marginLeft: 8 },
    locScroll: { paddingHorizontal: 20, paddingBottom: 50 },
    searchResultWrap: { marginBottom: 20 },
    sectionTitle: { fontSize: 16, fontWeight: 'bold', marginBottom: 10, marginTop: 10, color: '#333' },
    resultRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15, borderBottomWidth: 1, borderColor: '#eee' },
    resultText: { marginLeft: 10, fontSize: 16, color: '#333' },
    destGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
    destCard: { width: '48%', height: 120, borderRadius: 16, marginBottom: 15, overflow: 'hidden' },
    destOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', alignItems: 'center' },
    destName: { color: '#fff', fontWeight: 'bold', fontSize: 18, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 5 },

    // Comments
    commentsScroll: { flex: 1, padding: 16 },
    commentItem: { flexDirection: 'row', marginBottom: 16 },
    commentAvatar: { width: 40, height: 40, borderRadius: 20, marginRight: 12 },
    commentBubble: { flex: 1, backgroundColor: '#fff', padding: 12, borderRadius: 12, borderTopLeftRadius: 4, borderWidth: 1, borderColor: '#eee' },
    commentHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
    commentUser: { fontWeight: 'bold', fontSize: 13 },
    commentTime: { color: brand.soft, fontSize: 11 },
    commentText: { color: brand.ink, lineHeight: 18 },
    inputContainer: { padding: 12, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#eee', flexDirection: 'row', alignItems: 'center' },
    commentInput: { flex: 1, height: 44, backgroundColor: '#f5f5f5', borderRadius: 22, paddingHorizontal: 16, marginRight: 8 }
});