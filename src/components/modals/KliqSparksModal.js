// client/src/components/modals/KliqSparksModal.js
// ⚡️ KLIQ SPARKS: Premium Dating & Networking Architecture
// V5.3 ENTERPRISE - Pointer Events Fix for Mobile Chrome, UGC Safety, 18+ Verification & Ad Integration

import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { 
    Modal, 
    View, 
    Text, 
    TouchableOpacity, 
    StyleSheet, 
    SafeAreaView, 
    ActivityIndicator,
    FlatList,
    Image,
    Platform,
    Animated,
    TextInput,
    KeyboardAvoidingView,
    ScrollView,
    Switch,
    Easing,
    Pressable,
    useWindowDimensions,
    Alert
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useAppStore } from '../../store/useAppStore';
import * as api from '../../store/api';
import { BottomAdBanner } from '../BottomAdBanner';

const PADDING = 12;
const GAP = 10;

// --- PSYCHOLOGICAL INTENT ENGINE ---
const INTENT_OPTIONS = [
    { id: 'casual', label: 'Casual / Fun', icon: 'flame', color: '#FF9F0A' }, 
    { id: 'date', label: 'Dating', icon: 'heart', color: '#FF2D55' }, 
    { id: 'dinner', label: 'Dinner & Drinks 🥩', icon: 'silverware-fork-knife', family: 'MaterialCommunityIcons', color: '#BF5AF2' }, 
    { id: 'coffee', label: 'Coffee & Chat', icon: 'cafe', color: '#30D158' }, 
    { id: 'network', label: 'Networking', icon: 'briefcase', color: '#00F0FF' }, 
];

const INTENT_COLORS = {
    casual:  '#FF9F0A',
    date:    '#FF2D55',
    dinner:  '#BF5AF2',
    coffee:  '#30D158',
    network: '#00F0FF',
};

const EMBER_PARTICLES = Array.from({ length: 8 }, (_, i) => {
    const angle = (i / 8) * Math.PI * 2;
    const distance = 75 + (i % 2) * 25;
    return { dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance };
});

export default function KliqSparksModal({ isVisible, onClose, onOpenChat }) {
    const settings = useAppStore(state => state.userSettings || {});
    const updateSetting = useAppStore(state => state.updateSetting);
    const hasOptedIn = settings.sparksOptIn === true;

    const fetchMatchData = useAppStore(state => state.fetchMatchData);
    const matchResults = useAppStore(state => state.matchResults);
    const isMatchLoading = useAppStore(state => state.isMatchLoading);
    const sendSpark = useAppStore(state => state.sendSpark);
    const addSparkPhoto = useAppStore(state => state.addSparkPhoto);
    const removeSparkPhoto = useAppStore(state => state.removeSparkPhoto);

    // ⚡️ RESPONSIVE GRID ENGINE
    const { width } = useWindowDimensions();
    const COLUMNS = useMemo(() => {
        if (Platform.OS === 'web') {
            if (width >= 1600) return 7;
            if (width >= 1200) return 6;
            if (width >= 900) return 5;
            if (width >= 600) return 4;
        }
        return 3; 
    }, [width]);

    const itemWidth = (width - (PADDING * 2) - (GAP * (COLUMNS - 1))) / COLUMNS;
    const itemHeight = itemWidth * 1.55;

    // --- State ---
    const [currentView, setCurrentView] = useState(0); 
    const [activeFilter, setActiveFilter] = useState('all');
    
    // --- Profile Draft State ---
    const [draftPrivacy, setDraftPrivacy] = useState(settings.sparksPrivacyMode || 'mysterious');
    const [draftIntent, setDraftIntent] = useState(settings.sparksIntent || 'casual');
    const [draftBio, setDraftBio] = useState(settings.sparksBio || '');
    
    // --- Command Center State ---
    const [sparksPhotos, setSparksPhotos] = useState([]);   
    const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
    const [isSavingProfile, setIsSavingProfile] = useState(false);
    const [activePhotoIndex, setActivePhotoIndex] = useState(0); 

    // --- Profile Detail / Send-a-Spark state ---
    const [selectedSpark, setSelectedSpark] = useState(null);
    const [isSendingSpark, setIsSendingSpark] = useState(false);
    const [sentIds, setSentIds] = useState({});
    const [matchCelebration, setMatchCelebration] = useState(null); 

    // [FIX] Views 2 (Privacy) and 3 (Intent/Bio) are reused both for the
    // first-time onboarding flow (1→2→3→4) AND for editing individual
    // settings from Command Center (5→2, or 5→3 directly, skipping 2).
    // Their back buttons used to be hardcoded to setCurrentView(1) /
    // setCurrentView(2) — correct for onboarding, but for an already
    // opted-in user editing from Command Center, "back" silently routed
    // them through the onboarding pledge screen instead of back to where
    // they actually came from. A single "editing from settings" flag isn't
    // enough here: view 2's "Next Step" always leads to view 3 regardless
    // of how view 2 was reached, so back-from-3 must retrace to view 2 in
    // that case, not jump straight to Command Center. Tracking each
    // screen's actual entry point handles every path correctly.
    const [view2Origin, setView2Origin] = useState(1);
    const [view3Origin, setView3Origin] = useState(2);

    // --- Animations ---
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const pulseAnim = useRef(new Animated.Value(1)).current;
    const detailSlideAnim = useRef(new Animated.Value(0)).current;
    const sparkBurstAnim = useRef(new Animated.Value(0)).current;
    const fireBlastAnim = useRef(new Animated.Value(0)).current; 
    const chargeAnim = useRef(new Animated.Value(0)).current;      
    const chargeAnimHandle = useRef(null);                          

    useEffect(() => {
        if (isVisible) {
            Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
            setDraftPrivacy(settings.sparksPrivacyMode || 'mysterious');
            setDraftIntent(settings.sparksIntent || 'casual');
            setDraftBio(settings.sparksBio || '');
            setSparksPhotos(settings.sparksPhotos || (settings.sparksAvatarUrl ? [settings.sparksAvatarUrl] : []));
            setView2Origin(1);
            setView3Origin(2);
            if (hasOptedIn) {
                setCurrentView(4); 
                fetchMatchData();
            } else {
                setCurrentView(1); 
            }
        } else {
            fadeAnim.setValue(0);
            setSelectedSpark(null);
        }
    }, [isVisible, hasOptedIn, fetchMatchData, fadeAnim]);

    useEffect(() => {
        if (currentView === 4 && isMatchLoading) {
            Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 1.35, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true })
                ])
            ).start();
        } else {
            pulseAnim.setValue(1);
        }
    }, [currentView, isMatchLoading, pulseAnim]);

    const handleSaveProfile = async () => {
        if (isSavingProfile) return; 
        setIsSavingProfile(true);
        try {
            await Promise.all([
                updateSetting('sparksPrivacyMode', draftPrivacy),
                updateSetting('sparksIntent', draftIntent),
                updateSetting('sparksBio', draftBio),
                updateSetting('sparksOptIn', true),
            ]);
            setCurrentView(4);
            fetchMatchData();
        } catch (e) {
            if (__DEV__) console.warn('[KliqSparksModal] Failed to save Sparks profile:', e);
            Alert.alert('Something went wrong', "We couldn't save your Sparks profile. Please try again.");
        } finally {
            setIsSavingProfile(false);
        }
    };

    // ⚡️ מזהה האם הופעל גיבוי החירום בשרת
    const isEmergencyFallback = matchResults?.searchContext?.isEmergencyFallback;

    const filteredUsers = useMemo(() => {
        const all = matchResults?.users || [];
        
        // ⚡️ אם גיבוי חירום הופעל, אל תסנן החוצה משתמשים בצד הלקוח
        if (isEmergencyFallback) return all;

        if (activeFilter === 'all') return all;
        if (activeFilter === 'online') return all.filter(u => u.isOnline);
        const intentMap = { casual: 'casual', dates: 'date', dinner: 'dinner' };
        const intentId = intentMap[activeFilter];
        return intentId ? all.filter(u => u.intent === intentId) : all;
    }, [matchResults, activeFilter, isEmergencyFallback]);

    const openProfileDetail = useCallback((item) => {
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        
        fireBlastAnim.setValue(0);
        Animated.timing(fireBlastAnim, {
            toValue: 1,
            duration: 400,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true
        }).start();

        setSelectedSpark(item);
        setActivePhotoIndex(0);
        detailSlideAnim.setValue(0);
        Animated.spring(detailSlideAnim, { toValue: 1, useNativeDriver: true, friction: 8, tension: 65 }).start();
    }, [detailSlideAnim, fireBlastAnim]);

    const closeProfileDetail = useCallback(() => {
        Animated.timing(detailSlideAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => {
            setSelectedSpark(null);
        });
    }, [detailSlideAnim]);

    const handleSendSpark = useCallback(async () => {
        if (!selectedSpark || isSendingSpark || sentIds[selectedSpark.id]) return;
        if (typeof sendSpark !== 'function') {
            if (__DEV__) console.warn('[KliqSparksModal] No sendSpark action on the store.');
            Alert.alert('Not wired up yet', "Sending a Spark needs a sendSpark store action.");
            return;
        }
        setIsSendingSpark(true);
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        
        Animated.sequence([
            Animated.spring(sparkBurstAnim, { toValue: 1, useNativeDriver: true, friction: 4 }),
            Animated.timing(sparkBurstAnim, { toValue: 0, duration: 250, useNativeDriver: true }),
        ]).start();
        
        try {
            const result = await sendSpark(selectedSpark.id);
            setSentIds(prev => ({ ...prev, [selectedSpark.id]: true }));
            if (result?.matched && result?.groupId) {
                setMatchCelebration({ user: selectedSpark, groupId: result.groupId });
            }
        } catch (e) {
            if (__DEV__) console.warn('[KliqSparksModal] Failed to send spark:', e);
            Alert.alert("Couldn't send", 'Something went wrong sending your Spark. Try again.');
        } finally {
            setIsSendingSpark(false);
        }
    }, [selectedSpark, isSendingSpark, sentIds, sparkBurstAnim, sendSpark]);

    const CHARGE_DURATION_MS = 850;

    const handleSparkPressIn = useCallback(() => {
        if (isSendingSpark || sentIds[selectedSpark?.id]) return;
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        chargeAnim.setValue(0);
        chargeAnimHandle.current = Animated.timing(chargeAnim, {
            toValue: 1,
            duration: CHARGE_DURATION_MS,
            easing: Easing.linear,
            useNativeDriver: false,
        });
        chargeAnimHandle.current.start(({ finished }) => {
            if (finished) {
                if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                handleSendSpark();
            }
        });
    }, [isSendingSpark, sentIds, selectedSpark, chargeAnim, handleSendSpark]);

    const handleSparkPressOut = useCallback(() => {
        chargeAnimHandle.current?.stop();
        Animated.timing(chargeAnim, { toValue: 0, duration: 150, useNativeDriver: false }).start();
    }, [chargeAnim]);

    const handleGoToChat = useCallback(() => {
        const groupId = matchCelebration?.groupId;
        setMatchCelebration(null);
        setSelectedSpark(null);
        if (typeof onOpenChat === 'function' && groupId) {
            onOpenChat(groupId);
        } else {
            onClose();
        }
    }, [matchCelebration, onOpenChat, onClose]);

    const MAX_SPARKS_PHOTOS = 6; 

    const handlePickSparksPhoto = useCallback(async () => {
        if (sparksPhotos.length >= MAX_SPARKS_PHOTOS) {
            Alert.alert('Limit reached', `You can only have up to ${MAX_SPARKS_PHOTOS} Sparks photos.`);
            return;
        }
        if (typeof addSparkPhoto !== 'function') {
            if (__DEV__) console.warn('[KliqSparksModal] No addSparkPhoto action on the store.');
            Alert.alert('Not wired up yet', 'Adding Sparks photos needs an addSparkPhoto store action.');
            return;
        }
        try {
            const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (!permission.granted) {
                Alert.alert('Permission needed', 'Allow photo library access to add a Sparks photo.');
                return;
            }
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [1, 1],
                quality: 0.8,
            });
            if (result.canceled || !result.assets?.[0]?.uri) return;

            const asset = result.assets[0];
            setIsUploadingPhoto(true);

            const formData = new FormData();
            formData.append('file', {
                uri: asset.uri,
                name: asset.fileName || `sparks-photo-${Date.now()}.jpg`,
                type: asset.mimeType || 'image/jpeg',
            });

            const uploadResult = await api.fetchAPI('/upload/single', {
                method: 'POST',
                body: formData,
            });

            const addResult = await addSparkPhoto(uploadResult.url);
            setSparksPhotos(addResult?.sparksPhotos || []);
        } catch (e) {
            if (__DEV__) console.warn('[KliqSparksModal] Photo upload failed:', e);
            Alert.alert("Couldn't add photo", 'Something went wrong. Try again.');
        } finally {
            setIsUploadingPhoto(false);
        }
    }, [sparksPhotos, addSparkPhoto]);

    const handleRemoveSparksPhoto = useCallback(async (url) => {
        if (typeof removeSparkPhoto !== 'function') {
            if (__DEV__) console.warn('[KliqSparksModal] No removeSparkPhoto action on the store.');
            return;
        }
        const previous = sparksPhotos;
        setSparksPhotos(prev => prev.filter(p => p !== url)); 
        try {
            const removeResult = await removeSparkPhoto(url);
            setSparksPhotos(removeResult?.sparksPhotos || []);
        } catch (e) {
            if (__DEV__) console.warn('[KliqSparksModal] Failed to remove photo, rolling back:', e);
            setSparksPhotos(previous);
            Alert.alert("Couldn't remove photo", 'Something went wrong. Try again.');
        }
    }, [sparksPhotos, removeSparkPhoto]);

    const renderIcon = (item, size = 16, color = '#fff') => {
        if (item.family === 'MaterialCommunityIcons') {
            return <MaterialCommunityIcons name={item.icon} size={size} color={color} />;
        }
        return <Ionicons name={item.icon} size={size} color={color} />;
    };

    const FallbackAvatar = ({ name, privacy }) => {
        const initial = name ? name.charAt(0).toUpperCase() : '?';
        if (privacy === 'incognito') {
            return (
                <View style={[localStyles.gridImage, localStyles.incognitoBg]}>
                    <Ionicons name="eye-off" size={36} color="#444" />
                </View>
            );
        }
        return (
            <View style={[localStyles.gridImage, localStyles.fallbackBg]}>
                <Text style={localStyles.fallbackText}>{initial}</Text>
            </View>
        );
    };

    // --- GRID USER CARD ---
    const renderGridUser = useCallback(({ item }) => {
        const isBlurred = item.privacyMode === 'mysterious' || item.isAnonymous;
        const noPhoto = item.privacyMode === 'incognito';
        const hasValidAvatar = item.avatar && item.avatar.includes('http');
        const intentObj = INTENT_OPTIONS.find(i => i.id === item.intent);
        const cardColor = INTENT_COLORS[item.intent] || '#FF9F0A';

        return (
            <TouchableOpacity
                style={[localStyles.gridItem, { width: itemWidth, height: itemHeight, borderColor: cardColor }]}
                activeOpacity={0.88}
                onPress={() => openProfileDetail(item)}
                accessibilityRole="button"
                accessibilityLabel={`View profile: ${item.name || 'Anonymous'}`}
            >
                {noPhoto || !hasValidAvatar ? (
                    <FallbackAvatar name={item.name} privacy={item.privacyMode} />
                ) : (
                    <Image source={{ uri: item.avatar }} style={localStyles.gridImage} blurRadius={isBlurred ? 28 : 0} />
                )}

                {intentObj && (
                    <View style={[localStyles.intentBadge, { borderColor: cardColor }]}>
                        {renderIcon(intentObj, 11, cardColor)}
                    </View>
                )}

                {item.sameBarangay && (
                    <View style={localStyles.barangayBadge}>
                        <Ionicons name="home" size={10} color="#FFD700" />
                    </View>
                )}

                <View style={localStyles.imageOverlay}>
                    {item.isOnline ? (
                        <View style={localStyles.onlineIndicator}>
                            <View style={localStyles.onlineDot} />
                            <Text style={localStyles.onlineText}>NOW</Text>
                        </View>
                    ) : null}
                    
                    <View style={localStyles.gridTextContainer}>
                        <Text style={localStyles.gridName} numberOfLines={1}>
                            {item.name || 'Anonymous'}{item.age ? `, ${item.age}` : ''}
                        </Text>
                        
                        <View style={localStyles.distanceRow}>
                            <Ionicons name="location" size={10} color={cardColor} /> 
                            <Text style={[localStyles.gridDistance, { color: cardColor }]}>
                                {item.distance ? `${item.distance}m` : 'Nearby'}
                            </Text>
                        </View>
                    </View>
                </View>
            </TouchableOpacity>
        );
    }, [itemWidth, itemHeight, openProfileDetail]);

    // -------------------------------------------------------------
    // VIEW 1: THE PLEDGE
    // -------------------------------------------------------------
    const renderPledge = () => (
        <View style={localStyles.darkOverlay}>
            <View style={localStyles.premiumCard}>
                <View style={localStyles.cardHeader}>
                    <View style={{ width: 32 }} /> 
                    <View style={localStyles.iconGlow}>
                        <Ionicons name="flame" size={38} color="#FF9F0A" />
                    </View>
                    <TouchableOpacity style={localStyles.closeIcon} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
                        <Ionicons name="close" size={24} color="#888" />
                    </TouchableOpacity>
                </View>

                <Text style={localStyles.premiumTitle}>Kliq Sparks ⚡️</Text>
                <Text style={localStyles.premiumSubtitle}>A private space for genuine, location-based connections. Please review the rules.</Text>

                <View style={localStyles.rulesList}>
                    <View style={localStyles.ruleRow}>
                        <View style={localStyles.ruleIconBg}>
                            <Ionicons name="location" size={20} color="#FF9F0A" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={localStyles.ruleTitle}>Local & Live</Text>
                            <Text style={localStyles.ruleDesc}>
                                Discover people nearby looking for dating, drinks, or networking right now.
                            </Text>
                        </View>
                    </View>

                    <View style={localStyles.ruleRow}>
                        <View style={localStyles.ruleIconBg}>
                            <Ionicons name="eye-off" size={20} color="#FF9F0A" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={localStyles.ruleTitle}>The Shadow Profile</Text>
                            <Text style={localStyles.ruleDesc}>
                                What happens in Sparks, stays in Sparks. Your main KliqTap posts and groups are completely hidden here.
                            </Text>
                        </View>
                    </View>

                    <View style={localStyles.ruleRow}>
                        <View style={localStyles.ruleIconBg}>
                            <Ionicons name="shield-checkmark" size={20} color="#FF9F0A" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={localStyles.ruleTitle}>18+ & Respect the Vibe</Text>
                            <Text style={localStyles.ruleDesc}>
                                Adults only. KliqTap has zero tolerance for harassment, hate speech, or unsolicited explicit content.
                            </Text>
                        </View>
                    </View>
                </View>

                <Text style={localStyles.disclaimerText}>
                    By clicking "I Accept & Continue", you confirm you are at least 18 years old and agree to our Terms of Service & Privacy Policy.
                </Text>

                <TouchableOpacity style={localStyles.primaryBtn} onPress={() => { setView2Origin(1); setCurrentView(2); }} activeOpacity={0.8}>
                    <Text style={localStyles.primaryBtnText}>I Accept & Continue</Text>
                </TouchableOpacity>
            </View>
        </View>
    );

    // -------------------------------------------------------------
    // VIEW 2: PRIVACY IDENTITY
    // -------------------------------------------------------------
    const renderPrivacySetup = () => (
        <View style={localStyles.darkOverlay}>
            <View style={localStyles.premiumCard}>
                <View style={localStyles.cardHeader}>
                    <TouchableOpacity style={localStyles.backIcon} onPress={() => setCurrentView(view2Origin)} accessibilityRole="button" accessibilityLabel="Go back">
                        <Ionicons name="arrow-back" size={24} color="#888" />
                    </TouchableOpacity>
                    <Text style={localStyles.headerStep}>STEP 1 OF 2</Text>
                    <View style={{ width: 32 }} />
                </View>
                
                <Text style={localStyles.premiumTitle}>Your Exposure</Text>
                <Text style={localStyles.premiumSubtitle}>How do you want to appear on the local radar?</Text>

                <View style={localStyles.privacyOptionsContainer}>
                    <TouchableOpacity
                        style={[localStyles.privacyOption, draftPrivacy === 'public' && localStyles.privacySelected]}
                        onPress={() => setDraftPrivacy('public')}
                    >
                        <View style={[localStyles.privacyIconWrap, draftPrivacy === 'public' && localStyles.privacyIconWrapActive]}>
                            <Ionicons name="camera" size={22} color={draftPrivacy === 'public' ? '#FF9F0A' : '#666'} />
                        </View>
                        <View style={localStyles.privacyTextWrapper}>
                            <Text style={[localStyles.privacyTitle, draftPrivacy === 'public' && { color: '#fff' }]}>Loud & Clear</Text>
                            <Text style={localStyles.privacyDesc}>Unblurred photo, maximum attraction.</Text>
                        </View>
                        {draftPrivacy === 'public' && <Ionicons name="checkmark-circle" size={22} color="#FF9F0A" />}
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[localStyles.privacyOption, draftPrivacy === 'mysterious' && localStyles.privacySelected]}
                        onPress={() => setDraftPrivacy('mysterious')}
                    >
                        <View style={[localStyles.privacyIconWrap, draftPrivacy === 'mysterious' && localStyles.privacyIconWrapActive]}>
                            <Ionicons name="water" size={22} color={draftPrivacy === 'mysterious' ? '#FF9F0A' : '#666'} />
                        </View>
                        <View style={localStyles.privacyTextWrapper}>
                            <Text style={[localStyles.privacyTitle, draftPrivacy === 'mysterious' && { color: '#fff' }]}>Mysterious</Text>
                            <Text style={localStyles.privacyDesc}>Photo is blurred until you match.</Text>
                        </View>
                        {draftPrivacy === 'mysterious' && <Ionicons name="checkmark-circle" size={22} color="#FF9F0A" />}
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[localStyles.privacyOption, draftPrivacy === 'incognito' && localStyles.privacySelected]}
                        onPress={() => setDraftPrivacy('incognito')}
                    >
                        <View style={[localStyles.privacyIconWrap, draftPrivacy === 'incognito' && localStyles.privacyIconWrapActive]}>
                            <MaterialCommunityIcons name="ghost" size={22} color={draftPrivacy === 'incognito' ? '#FF9F0A' : '#666'} />
                        </View>
                        <View style={localStyles.privacyTextWrapper}>
                            <Text style={[localStyles.privacyTitle, draftPrivacy === 'incognito' && { color: '#fff' }]}>Incognito</Text>
                            <Text style={localStyles.privacyDesc}>No photo. Lurk in the shadows.</Text>
                        </View>
                        {draftPrivacy === 'incognito' && <Ionicons name="checkmark-circle" size={22} color="#FF9F0A" />}
                    </TouchableOpacity>
                </View>

                <TouchableOpacity style={localStyles.primaryBtn} onPress={() => { setView3Origin(2); setCurrentView(3); }}>
                    <Text style={localStyles.primaryBtnText}>Next Step</Text>
                    <Ionicons name="arrow-forward" size={18} color="#000" style={{marginLeft: 4}} />
                </TouchableOpacity>
            </View>
        </View>
    );

    // -------------------------------------------------------------
    // VIEW 3: INTENT & BIO SETUP
    // -------------------------------------------------------------
    const renderIntentSetup = () => {
        const charsLeft = 600 - draftBio.length; 
        const countColor = charsLeft <= 20 ? '#FF2D55' : charsLeft <= 50 ? '#FF9F0A' : '#555';

        return (
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={localStyles.darkOverlay}>
                <View style={localStyles.premiumCard}>
                    <View style={localStyles.cardHeader}>
                        <TouchableOpacity style={localStyles.backIcon} onPress={() => setCurrentView(view3Origin)}>
                            <Ionicons name="arrow-back" size={24} color="#888" />
                        </TouchableOpacity>
                        <Text style={localStyles.headerStep}>STEP 2 OF 2</Text>
                        <View style={{ width: 32 }} />
                    </View>
                    
                    <Text style={localStyles.premiumTitle}>Set Your Vibe</Text>
                    <Text style={localStyles.premiumSubtitle}>What brings you to Sparks tonight?</Text>
                    
                    <View style={localStyles.intentGrid}>
                        {INTENT_OPTIONS.map(intent => (
                            <TouchableOpacity 
                                key={intent.id} 
                                style={[localStyles.intentPill, draftIntent === intent.id && localStyles.intentPillActive]}
                                onPress={() => setDraftIntent(intent.id)}
                            >
                                {renderIcon(intent, 16, draftIntent === intent.id ? '#000' : '#888')}
                                <Text style={[localStyles.intentPillText, draftIntent === intent.id && { color: '#000' }]}>{intent.label}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    <Text style={localStyles.sectionLabel}>Sparks Bio (Optional)</Text>
                    <TextInput
                        style={[localStyles.bioInput, { minHeight: 80 }]}
                        placeholder="E.g., Drinks in IT Park tonight?"
                        placeholderTextColor="#555"
                        value={draftBio}
                        onChangeText={setDraftBio}
                        maxLength={600}
                        multiline={true}
                    />
                    <Text style={[localStyles.charCount, { color: countColor }]}>{draftBio.length}/600</Text>

                    <TouchableOpacity
                        style={[localStyles.primaryBtn, isSavingProfile && localStyles.primaryBtnDisabled]}
                        onPress={handleSaveProfile}
                        disabled={isSavingProfile}
                    >
                        {isSavingProfile ? (
                            <ActivityIndicator color="#000" />
                        ) : (
                            <>
                                <Ionicons name="flash" size={18} color="#000" style={{marginRight: 4}} />
                                <Text style={localStyles.primaryBtnText}>Ignite The Radar</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>
        );
    };

    // -------------------------------------------------------------
    // VIEW 4: THE RADAR
    // -------------------------------------------------------------
    const renderRadar = () => (
        <View style={localStyles.radarBackground}>
            <SafeAreaView style={localStyles.safeArea}>
                <View style={localStyles.radarHeader}>
                    <TouchableOpacity onPress={onClose} style={localStyles.headerIconBtn}>
                        <Ionicons name="chevron-down" size={32} color="#888" />
                    </TouchableOpacity>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="flame" size={24} color="#FF9F0A" />
                        <Text style={localStyles.radarHeaderTitle}>Kliq Sparks</Text>
                    </View>
                    <TouchableOpacity style={localStyles.headerIconBtn} onPress={() => setCurrentView(5)}>
                        <Ionicons name="options" size={28} color="#fff" />
                    </TouchableOpacity>
                </View>

                <View style={localStyles.filterScrollContainer}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={localStyles.filterScroll}>
                        {['all', 'online', 'casual', 'dates', 'dinner'].map(filter => (
                            <TouchableOpacity 
                                key={filter}
                                style={[localStyles.filterBtn, activeFilter === filter && localStyles.filterBtnActive]}
                                onPress={() => setActiveFilter(filter)}
                            >
                                <Text style={[localStyles.filterText, activeFilter === filter && localStyles.filterTextActive]}>
                                    {filter.charAt(0).toUpperCase() + filter.slice(1)}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                </View>

                <Animated.View style={[localStyles.content, { opacity: fadeAnim }]}>
                    {isMatchLoading ? (
                        <View style={localStyles.emptyContainer}>
                            <Animated.View style={[localStyles.pulsingCircle, { transform: [{ scale: pulseAnim }] }]}>
                                <Ionicons name="flame" size={40} color="#FF9F0A" />
                            </Animated.View>
                            <Text style={localStyles.loadingText}>Scanning immediate area...</Text>
                        </View>
                    ) : filteredUsers.length === 0 ? (
                        <View style={localStyles.emptyContainer}>
                            <Ionicons name="planet-outline" size={80} color="#222" />
                            <Text style={localStyles.emptyText}>
                                {matchResults?.users?.length > 0 ? 'No one matches this filter.' : 'The grid is quiet.'}
                            </Text>
                            <Text style={localStyles.emptySubtext}>
                                {matchResults?.users?.length > 0 ? 'Try a different filter above.' : 'Expand your radius in the command center.'}
                            </Text>
                            {(!matchResults?.users || matchResults.users.length === 0) && (
                                <TouchableOpacity style={localStyles.retryBtn} onPress={fetchMatchData}>
                                    <Ionicons name="refresh" size={16} color="#FF9F0A" />
                                    <Text style={localStyles.retryBtnText}>Try Again</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    ) : (
                        <>
                            {/* ⚡️ הודעה למשתמש אם הופעל גיבוי חירום (התעלמות מהפילטרים) */}
                            {isEmergencyFallback && (
                                <View style={localStyles.emergencyBanner}>
                                    <Text style={localStyles.emergencyBannerText}>
                                        No one matched your exact filters. Showing other active Sparks users.
                                    </Text>
                                </View>
                            )}
                            <FlatList
                                key={`grid-${COLUMNS}`} 
                                data={filteredUsers}
                                keyExtractor={(item, index) => item.id ? String(item.id) : `spark-${index}`}
                                renderItem={renderGridUser}
                                numColumns={COLUMNS}
                                contentContainerStyle={localStyles.gridContainer}
                                showsVerticalScrollIndicator={false}
                                columnWrapperStyle={{ gap: GAP }}
                            />
                        </>
                    )}
                </Animated.View>

                {/* Ad Banner Anchored at Bottom */}
                <View style={localStyles.adContainer}>
                    <BottomAdBanner />
                </View>
            </SafeAreaView>
        </View>
    );

    // -------------------------------------------------------------
    // VIEW 5: COMMAND CENTER
    // -------------------------------------------------------------
    const renderSettings = () => (
        <View style={localStyles.radarBackground}>
            <SafeAreaView style={localStyles.safeArea}>
                <View style={localStyles.radarHeader}>
                    <TouchableOpacity onPress={() => setCurrentView(4)} style={localStyles.headerIconBtn}>
                        <Ionicons name="arrow-back" size={28} color="#fff" />
                    </TouchableOpacity>
                    <Text style={localStyles.radarHeaderTitle}>Command Center</Text>
                    <View style={{ width: 30 }} /> 
                </View>

                <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
                    
                    <View style={localStyles.settingsProfileCard}>
                        <Text style={localStyles.premiumTitle}>Sparks Photos</Text>
                        <Text style={localStyles.helperText}>Up to {MAX_SPARKS_PHOTOS} — separate from your main profile picture. The first one is what shows on the grid.</Text>
                        <View style={localStyles.photoGrid}>
                            {sparksPhotos.map((url, index) => (
                                <View key={url} style={localStyles.photoGridTile}>
                                    <Image source={{ uri: url }} style={localStyles.photoGridImage} />
                                    {index === 0 && (
                                        <View style={localStyles.photoGridPrimaryBadge}>
                                            <Text style={localStyles.photoGridPrimaryText}>MAIN</Text>
                                        </View>
                                    )}
                                    <TouchableOpacity style={localStyles.photoGridRemoveBtn} onPress={() => handleRemoveSparksPhoto(url)}>
                                        <Ionicons name="close" size={14} color="#fff" />
                                    </TouchableOpacity>
                                </View>
                            ))}
                            {sparksPhotos.length < MAX_SPARKS_PHOTOS && (
                                <TouchableOpacity
                                    style={[localStyles.photoGridTile, localStyles.photoGridAddTile]}
                                    onPress={handlePickSparksPhoto}
                                    disabled={isUploadingPhoto}
                                >
                                    {isUploadingPhoto ? (
                                        <ActivityIndicator color="#FF9F0A" />
                                    ) : (
                                        <Ionicons name="add" size={28} color="#666" />
                                    )}
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>

                    <Text style={localStyles.sectionLabel}>Privacy Engine</Text>
                    <View style={localStyles.settingsBlock}>
                        <View style={localStyles.settingRow}>
                            <View>
                                <Text style={localStyles.settingLabel}>Ghost Mode</Text>
                                <Text style={localStyles.settingSubLabel}>Hide me from the grid</Text>
                            </View>
                            <Switch 
                                value={settings.ghostMode === true} 
                                onValueChange={(val) => {
                                    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                    updateSetting('ghostMode', val);
                                }} 
                                trackColor={{ false: "#222", true: "#FF9F0A" }}
                                thumbColor={"#fff"}
                            />
                        </View>
                        <View style={localStyles.divider} />
                        <TouchableOpacity style={localStyles.settingRow} onPress={() => { setView2Origin(5); setCurrentView(2); }}>
                            <Text style={localStyles.settingLabel}>Exposure Level</Text>
                            <View style={localStyles.settingValueBtn}>
                                <Text style={localStyles.settingValueText}>{draftPrivacy.toUpperCase()}</Text>
                                <Ionicons name="chevron-forward" size={16} color="#555" />
                            </View>
                        </TouchableOpacity>
                    </View>

                    <Text style={localStyles.sectionLabel}>Current Intent</Text>
                    <View style={localStyles.settingsBlock}>
                        <TouchableOpacity style={localStyles.settingRow} onPress={() => { setView3Origin(5); setCurrentView(3); }}>
                            <Text style={localStyles.settingLabel}>I'm Looking For...</Text>
                            <View style={localStyles.settingValueBtn}>
                                <Text style={localStyles.settingValueText}>{draftIntent.toUpperCase()}</Text>
                                <Ionicons name="chevron-forward" size={16} color="#555" />
                            </View>
                        </TouchableOpacity>
                        <View style={localStyles.divider} />
                        <TouchableOpacity style={localStyles.settingRow} onPress={() => { setView3Origin(5); setCurrentView(3); }}>
                            <Text style={localStyles.settingLabel}>Edit Kliq Sparks Bio</Text>
                            <Ionicons name="pencil" size={16} color="#555" />
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                        style={localStyles.dangerBtn}
                        onPress={async () => {
                            await updateSetting('sparksOptIn', false);
                            onClose();
                        }}
                    >
                        <Text style={localStyles.dangerBtnText}>Delete Kliq Sparks Profile</Text>
                    </TouchableOpacity>
                </ScrollView>
            </SafeAreaView>
        </View>
    );

    // -------------------------------------------------------------
    // PROFILE DETAIL OVERLAY (UPDATED WITH WEB POINTER EVENTS FIX)
    // -------------------------------------------------------------
    const renderProfileDetail = () => {
        const item = selectedSpark;
        if (!item) return null;
        const isBlurred = item.privacyMode === 'mysterious' || item.isAnonymous;
        const noPhoto = item.privacyMode === 'incognito';
        const hasValidAvatar = item.avatar && item.avatar.includes('http');
        const photos = (item.photos && item.photos.length > 0) ? item.photos : (hasValidAvatar ? [item.avatar] : []);
        const showGallery = !noPhoto && photos.length > 0;
        const intentObj = INTENT_OPTIONS.find(i => i.id === item.intent);
        const alreadySent = !!sentIds[item.id];
        const intentColor = INTENT_COLORS[item.intent] || '#FF9F0A';

        const translateY = detailSlideAnim.interpolate({ inputRange: [0, 1], outputRange: [90, 0] });
        const scale = detailSlideAnim.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });

        return (
            <View style={localStyles.detailBackdrop}>
                <TouchableOpacity
                    style={StyleSheet.absoluteFill}
                    activeOpacity={1}
                    onPress={closeProfileDetail}
                />

                <Animated.View 
                    style={[
                        localStyles.fireShockwave, 
                        {
                            transform: [{
                                scale: fireBlastAnim.interpolate({ inputRange: [0, 1], outputRange: [0.1, 4.5] })
                            }],
                            opacity: fireBlastAnim.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.8, 0.4, 0] }),
                            borderColor: intentColor
                        }
                    ]} 
                    pointerEvents="none" 
                />

                <View style={localStyles.emberBurstWrap} pointerEvents="none">
                    {EMBER_PARTICLES.map((p, i) => (
                        <Animated.View
                            key={i}
                            style={[
                                localStyles.emberParticle,
                                {
                                    backgroundColor: intentColor,
                                    shadowColor: intentColor,
                                    opacity: detailSlideAnim.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 0] }),
                                    transform: [
                                        { translateX: detailSlideAnim.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
                                        { translateY: detailSlideAnim.interpolate({ inputRange: [0, 1], outputRange: [0, p.dy] }) },
                                        { scale: detailSlideAnim.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1, 0.2] }) },
                                    ],
                                },
                            ]}
                        />
                    ))}
                </View>

                <Animated.View style={[localStyles.detailSheet, { opacity: detailSlideAnim, transform: [{ translateY }, { scale }] }]}>
                    <View style={localStyles.detailPhotoWrap}>
                        {showGallery ? (
                            <>
                                <ScrollView
                                    horizontal
                                    pagingEnabled
                                    showsHorizontalScrollIndicator={false}
                                    onMomentumScrollEnd={(e) => {
                                        const idx = Math.round(e.nativeEvent.contentOffset.x / e.nativeEvent.layoutMeasurement.width);
                                        setActivePhotoIndex(idx);
                                    }}
                                >
                                    {photos.map((uri, idx) => (
                                        <Image key={`${uri}-${idx}`} source={{ uri }} style={localStyles.detailPhoto} blurRadius={isBlurred ? 28 : 0} />
                                    ))}
                                </ScrollView>
                                {photos.length > 1 && (
                                    <View style={localStyles.detailDotsRow} pointerEvents="none">
                                        {photos.map((_, idx) => (
                                            <View key={idx} style={[localStyles.detailDot, idx === activePhotoIndex && { backgroundColor: intentColor, width: 16 }]} />
                                        ))}
                                    </View>
                                )}
                            </>
                        ) : (
                            <FallbackAvatar name={item.name} privacy={item.privacyMode} />
                        )}
                        <TouchableOpacity style={localStyles.detailCloseBtn} onPress={closeProfileDetail}>
                            <Ionicons name="close" size={20} color="#fff" />
                        </TouchableOpacity>
                    </View>

                    <ScrollView contentContainerStyle={localStyles.detailContent}>
                        <View style={localStyles.detailHeaderRow}>
                            <Text style={localStyles.detailName}>
                                {item.name || 'Anonymous'}{item.age ? <Text style={localStyles.detailAge}>, {item.age}</Text> : null}
                            </Text>
                            {intentObj && (
                                <View style={[localStyles.detailIntentBadge, { backgroundColor: `${intentColor}22` }]}>
                                    {renderIcon(intentObj, 13, intentColor)}
                                    <Text style={[localStyles.detailIntentText, { color: intentColor }]}>{intentObj.label}</Text>
                                </View>
                            )}
                        </View>
                        <View style={localStyles.distanceRow}>
                            <Ionicons name="location" size={12} color={intentColor} />
                            <Text style={localStyles.detailDistance}>{item.distance ? `${item.distance}m away` : 'Nearby'}</Text>
                        </View>
                        {item.bio ? <Text style={localStyles.detailBio}>{item.bio}</Text> : null}
                    </ScrollView>

                    <View style={localStyles.detailActions}>
                        <Animated.View style={{ transform: [{ scale: sparkBurstAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] }) }] }}>
                            <Pressable
                                style={[
                                    localStyles.sparkBtn, 
                                    { backgroundColor: intentColor }, 
                                    alreadySent && localStyles.sparkBtnSent,
                                    Platform.OS === 'web' && { 
                                        touchAction: 'none', 
                                        userSelect: 'none', 
                                        WebkitUserSelect: 'none', 
                                        WebkitTouchCallout: 'none' 
                                    } 
                                ]}
                                {...(Platform.OS === 'web' ? {
                                    onPointerDown: (e) => {
                                        e.preventDefault();
                                        handleSparkPressIn();
                                    },
                                    onPointerUp: (e) => {
                                        e.preventDefault();
                                        handleSparkPressOut();
                                    },
                                    onPointerLeave: (e) => {
                                        e.preventDefault();
                                        handleSparkPressOut();
                                    },
                                    onContextMenu: (e) => {
                                        e.preventDefault();
                                    }
                                } : {
                                    onPressIn: handleSparkPressIn,
                                    onPressOut: handleSparkPressOut,
                                })}
                                disabled={isSendingSpark || alreadySent}
                            >
                                {!alreadySent && !isSendingSpark && (
                                    <Animated.View
                                        pointerEvents="none"
                                        style={[
                                            localStyles.sparkChargeFill,
                                            { width: chargeAnim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
                                        ]}
                                    />
                                )}
                                {isSendingSpark ? (
                                    <ActivityIndicator color="#000" />
                                ) : (
                                    <>
                                        <Ionicons name={alreadySent ? 'checkmark' : 'flash'} size={20} color="#000" style={{ marginRight: 8 }} />
                                        <Text style={localStyles.sparkBtnText}>{alreadySent ? 'Spark Sent' : 'Hold to Ignite'}</Text>
                                    </>
                                )}
                            </Pressable>
                        </Animated.View>
                        {!alreadySent && (
                            <Text style={localStyles.sparkHoldHint}>Press and hold to ignite</Text>
                        )}
                    </View>
                </Animated.View>
            </View>
        );
    };

    const renderMatchCelebration = () => {
        if (!matchCelebration) return null;
        const { user } = matchCelebration;
        const hasValidAvatar = user.avatar && user.avatar.includes('http');

        return (
            <View style={localStyles.matchBackdrop}>
                <View style={localStyles.matchContent}>
                    <Text style={localStyles.matchEmoji}>🔥</Text>
                    <Text style={localStyles.matchTitle}>It's a Spark!</Text>
                    <Text style={localStyles.matchSubtitle}>
                        You and {user.name || 'they'} both ignited a Spark.
                    </Text>
                    <View style={localStyles.matchAvatarWrap}>
                        {hasValidAvatar ? (
                            <Image source={{ uri: user.avatar }} style={localStyles.matchAvatar} />
                        ) : (
                            <FallbackAvatar name={user.name} privacy={user.privacyMode} />
                        )}
                    </View>
                    <TouchableOpacity style={localStyles.matchChatBtn} onPress={handleGoToChat}>
                        <Ionicons name="chatbubble" size={18} color="#000" style={{ marginRight: 8 }} />
                        <Text style={localStyles.matchChatBtnText}>Say Hi</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => { setMatchCelebration(null); setSelectedSpark(null); }}>
                        <Text style={localStyles.matchDismissText}>Keep Browsing</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    };

    return (
        <Modal visible={isVisible} animationType="slide" transparent={true} onRequestClose={onClose}>
            {currentView === 1 && renderPledge()}
            {currentView === 2 && renderPrivacySetup()}
            {currentView === 3 && renderIntentSetup()}
            {currentView === 4 && renderRadar()}
            {currentView === 5 && renderSettings()}
            {selectedSpark && !matchCelebration && renderProfileDetail()}
            {matchCelebration && renderMatchCelebration()}
        </Modal>
    );
}

const localStyles = StyleSheet.create({
    safeArea: { flex: 1 },
    darkOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.92)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 16,
    },
    premiumCard: {
        width: '100%',
        backgroundColor: '#0F0F12',
        borderRadius: 24,
        padding: 24,
        paddingTop: 16, 
        borderWidth: 1,
        borderColor: '#222',
        maxWidth: 600,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        width: '100%',
        marginBottom: 16,
    },
    closeIcon: {
        padding: 8,
        backgroundColor: '#1A1A20',
        borderRadius: 20,
    },
    backIcon: {
        padding: 8,
        backgroundColor: '#1A1A20',
        borderRadius: 20,
    },
    headerStep: {
        color: '#666',
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 1,
    },
    iconGlow: {
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: 'rgba(255, 159, 10, 0.08)',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 159, 10, 0.25)',
    },
    premiumTitle: {
        fontSize: 26,
        fontWeight: '900',
        color: '#fff',
        marginBottom: 8,
        textAlign: 'center',
    },
    premiumSubtitle: {
        fontSize: 14,
        color: '#888',
        textAlign: 'center',
        marginBottom: 20,
        lineHeight: 20,
    },
    rulesList: {
        width: '100%',
        gap: 16,
        marginBottom: 18,
        backgroundColor: '#141418',
        padding: 18,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: '#222',
    },
    ruleRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 14,
    },
    ruleIconBg: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: 'rgba(255, 159, 10, 0.12)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    ruleTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#fff',
        marginBottom: 2,
    },
    ruleDesc: {
        fontSize: 12,
        color: '#777',
        lineHeight: 18,
    },
    disclaimerText: {
        color: '#555',
        fontSize: 11,
        textAlign: 'center',
        marginBottom: 16,
        lineHeight: 16,
    },
    privacyOptionsContainer: {
        width: '100%',
        gap: 10,
        marginBottom: 26,
    },
    privacyOption: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#141418',
        padding: 14,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#222',
    },
    privacySelected: {
        borderColor: '#FF9F0A',
        backgroundColor: 'rgba(255, 159, 10, 0.08)',
    },
    privacyIconWrap: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#1F1F26',
        justifyContent: 'center',
        alignItems: 'center',
    },
    privacyIconWrapActive: {
        backgroundColor: 'rgba(255, 159, 10, 0.15)',
    },
    privacyTextWrapper: {
        flex: 1,
        marginLeft: 12,
    },
    privacyTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#aaa',
    },
    privacyDesc: {
        fontSize: 12,
        color: '#666',
        marginTop: 1,
    },
    sectionLabel: {
        color: '#666',
        fontSize: 11,
        fontWeight: '800',
        textTransform: 'uppercase',
        alignSelf: 'flex-start',
        marginBottom: 10,
        letterSpacing: 1,
    },
    intentGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: 20,
    },
    intentPill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#141418',
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 20,
        gap: 6,
        borderWidth: 1,
        borderColor: '#222',
    },
    intentPillActive: {
        backgroundColor: '#FF9F0A',
        borderColor: '#FF9F0A',
    },
    intentPillText: {
        color: '#888',
        fontSize: 13,
        fontWeight: '700',
    },
    bioInput: {
        width: '100%',
        backgroundColor: '#141418',
        color: '#fff',
        padding: 14,
        borderRadius: 16,
        fontSize: 14,
        borderWidth: 1,
        borderColor: '#222',
    },
    charCount: {
        fontSize: 11,
        alignSelf: 'flex-end',
        marginTop: 6,
        marginBottom: 20,
        fontWeight: '600',
    },
    primaryBtn: {
        flexDirection: 'row',
        width: '100%',
        backgroundColor: '#FF9F0A', 
        paddingVertical: 16,
        borderRadius: 16, 
        justifyContent: 'center',
        alignItems: 'center',
    },
    primaryBtnText: {
        color: '#000',
        fontSize: 15,
        fontWeight: '900',
    },
    radarBackground: {
        flex: 1,
        backgroundColor: '#060608', 
    },
    radarHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: Platform.OS === 'android' ? 16 : 8,
        paddingBottom: 10,
    },
    radarHeaderTitle: {
        color: '#fff',
        fontSize: 20,
        fontWeight: '900',
    },
    headerIconBtn: {
        padding: 6,
    },
    filterScrollContainer: {
        paddingBottom: 10,
    },
    filterScroll: {
        paddingHorizontal: 16,
        gap: 8,
    },
    filterBtn: {
        paddingVertical: 7,
        paddingHorizontal: 14,
        borderRadius: 18,
        backgroundColor: '#121216',
        borderWidth: 1,
        borderColor: '#222',
    },
    filterBtnActive: {
        backgroundColor: 'rgba(255, 159, 10, 0.15)',
        borderColor: '#FF9F0A',
    },
    filterText: {
        color: '#888',
        fontSize: 12,
        fontWeight: '700',
    },
    filterTextActive: {
        color: '#FF9F0A',
    },
    content: {
        flex: 1,
    },
    emptyContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 40,
    },
    pulsingCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(255, 159, 10, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 159, 10, 0.3)',
    },
    loadingText: {
        color: '#FF9F0A',
        marginTop: 20,
        fontSize: 13,
        fontWeight: '800',
        letterSpacing: 1,
        textTransform: 'uppercase',
    },
    emptyText: {
        color: '#fff',
        fontSize: 20,
        fontWeight: '900',
        marginTop: 16,
    },
    emptySubtext: {
        color: '#666',
        fontSize: 14,
        marginTop: 6,
        textAlign: 'center',
    },
    emergencyBanner: {
        backgroundColor: 'rgba(255, 159, 10, 0.1)',
        paddingVertical: 10,
        paddingHorizontal: 16,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 10,
        marginHorizontal: 16,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(255, 159, 10, 0.3)'
    },
    emergencyBannerText: {
        color: '#FF9F0A',
        fontSize: 12,
        fontWeight: '700',
        textAlign: 'center'
    },
    gridContainer: {
        padding: PADDING,
        paddingTop: PADDING,
        gap: GAP,
        paddingBottom: 20,
    },
    adContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#060608',
        paddingBottom: 4,
    },
    gridItem: {
        borderRadius: 18,
        backgroundColor: '#0F0F14',
        overflow: 'hidden',
        position: 'relative',
        borderWidth: 1.5,
    },
    gridImage: {
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    incognitoBg: {
        backgroundColor: '#0A0A0E',
        justifyContent: 'center',
        alignItems: 'center',
    },
    fallbackBg: {
        backgroundColor: '#14141A',
        justifyContent: 'center',
        alignItems: 'center',
    },
    fallbackText: {
        color: '#2A2A35',
        fontSize: 44,
        fontWeight: '900',
    },
    intentBadge: {
        position: 'absolute',
        top: 6,
        left: 6,
        backgroundColor: 'rgba(5, 5, 8, 0.85)',
        padding: 5,
        borderRadius: 12,
        borderWidth: 1,
    },
    barangayBadge: {
        position: 'absolute',
        top: 6,
        right: 6,
        backgroundColor: 'rgba(5, 5, 8, 0.85)',
        padding: 5,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#FFD700',
    },
    imageOverlay: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        padding: 8,
        backgroundColor: 'rgba(5, 5, 8, 0.65)',
        borderBottomLeftRadius: 16,
        borderBottomRightRadius: 16,
    },
    onlineIndicator: {
        position: 'absolute',
        top: -24,
        right: 6,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(5,5,8,0.85)',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 8,
        gap: 3,
    },
    onlineDot: {
        width: 5,
        height: 5,
        borderRadius: 2.5,
        backgroundColor: '#30D158', 
    },
    onlineText: {
        color: '#fff',
        fontSize: 8,
        fontWeight: '800',
    },
    gridTextContainer: {
        gap: 1,
    },
    gridName: {
        color: '#fff',
        fontSize: 13,
        fontWeight: '900',
    },
    distanceRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
    },
    gridDistance: {
        fontSize: 10,
        fontWeight: '800',
    },

    settingsProfileCard: {
        alignItems: 'center',
        marginBottom: 24,
    },
    photoGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        marginTop: 14,
    },
    photoGridTile: {
        width: 84,
        height: 88,
        borderRadius: 14,
        overflow: 'hidden',
        backgroundColor: '#141418',
        borderWidth: 1,
        borderColor: '#222',
        position: 'relative',
    },
    photoGridImage: {
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    photoGridPrimaryBadge: {
        position: 'absolute',
        bottom: 4,
        left: 4,
        backgroundColor: 'rgba(0,0,0,0.8)',
        paddingHorizontal: 5,
        paddingVertical: 2,
        borderRadius: 5,
    },
    photoGridPrimaryText: {
        color: '#FF9F0A',
        fontSize: 8,
        fontWeight: '800',
    },
    photoGridRemoveBtn: {
        position: 'absolute',
        top: 4,
        right: 4,
        width: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: 'rgba(0,0,0,0.7)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    photoGridAddTile: {
        justifyContent: 'center',
        alignItems: 'center',
        borderStyle: 'dashed',
        borderWidth: 1,
        borderColor: '#444',
    },
    detailDotsRow: {
        position: 'absolute',
        top: 12,
        left: 0,
        right: 0,
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 4,
    },
    detailDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: 'rgba(255,255,255,0.3)',
    },
    detailAge: {
        color: '#aaa',
        fontWeight: '600',
        fontSize: 18,
    },
    helperText: {
        color: '#666',
        fontSize: 12,
        textAlign: 'center',
        marginTop: 4,
    },
    settingsBlock: {
        backgroundColor: '#0F0F12',
        borderRadius: 16,
        marginBottom: 20,
        borderWidth: 1,
        borderColor: '#222',
        overflow: 'hidden',
        maxWidth: 600,
        alignSelf: 'center',
        width: '100%',
    },
    settingRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 14,
    },
    divider: {
        height: 1,
        backgroundColor: '#222',
        marginLeft: 16,
    },
    settingLabel: {
        color: '#fff',
        fontSize: 14,
        fontWeight: '600',
    },
    settingSubLabel: {
        color: '#666',
        fontSize: 11,
        marginTop: 2,
    },
    settingValueBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    settingValueText: {
        color: '#FF9F0A',
        fontSize: 14,
        fontWeight: '700',
    },
    dangerBtn: {
        backgroundColor: 'rgba(255, 45, 85, 0.08)',
        paddingVertical: 14,
        borderRadius: 16,
        alignItems: 'center',
        marginTop: 16,
        borderWidth: 1,
        borderColor: 'rgba(255, 45, 85, 0.2)',
        maxWidth: 600,
        alignSelf: 'center',
        width: '100%',
    },
    dangerBtnText: {
        color: '#FF2D55',
        fontSize: 14,
        fontWeight: '800',
    },
    primaryBtnDisabled: {
        opacity: 0.6,
    },
    retryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 16,
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: 18,
        backgroundColor: 'rgba(255, 159, 10, 0.1)',
        borderWidth: 1,
        borderColor: 'rgba(255, 159, 10, 0.3)',
    },
    retryBtnText: {
        color: '#FF9F0A',
        fontSize: 12,
        fontWeight: '800',
    },
    detailBackdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0,0,0,0.82)',
        justifyContent: 'flex-end',
        alignItems: 'center',
    },
    fireShockwave: {
        position: 'absolute',
        width: 140,
        height: 140,
        borderRadius: 70,
        borderWidth: 2,
        top: '40%',
    },
    emberBurstWrap: {
        position: 'absolute',
        top: '40%',
        left: '50%',
        width: 1,
        height: 1,
    },
    emberParticle: {
        position: 'absolute',
        width: 8,
        height: 8,
        borderRadius: 4,
    },
    detailSheet: {
        width: '100%',
        backgroundColor: '#0A0A0E',
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        maxHeight: '85%',
        borderWidth: 1,
        borderColor: '#222',
        overflow: 'hidden',
        maxWidth: 800,
    },
    detailPhotoWrap: {
        width: '100%',
        height: 310,
        backgroundColor: '#121216',
    },
    detailPhoto: {
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    detailCloseBtn: {
        position: 'absolute',
        top: 14,
        right: 14,
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    detailContent: {
        padding: 18,
        paddingBottom: 10,
    },
    detailHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 6,
    },
    detailName: {
        color: '#fff',
        fontSize: 22,
        fontWeight: '900',
    },
    detailIntentBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 12,
        gap: 4,
    },
    detailIntentText: {
        fontSize: 11,
        fontWeight: '800',
    },
    detailDistance: {
        color: '#888',
        fontSize: 12,
        fontWeight: '600',
    },
    detailBio: {
        color: '#ccc',
        fontSize: 14,
        lineHeight: 20,
        marginTop: 12,
    },
    detailActions: {
        padding: 18,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: '#1A1A20',
    },
    sparkBtn: {
        flexDirection: 'row',
        width: '100%',
        paddingVertical: 16,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        position: 'relative',
        overflow: 'hidden',
    },
    sparkChargeFill: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        backgroundColor: 'rgba(0,0,0,0.22)',
    },
    sparkHoldHint: {
        color: '#666',
        fontSize: 11,
        fontWeight: '600',
        textAlign: 'center',
        marginTop: 8,
    },
    sparkBtnSent: {
        backgroundColor: '#222228',
    },
    sparkBtnText: {
        color: '#000',
        fontSize: 15,
        fontWeight: '900',
    },
    matchBackdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0,0,0,0.92)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    matchContent: {
        alignItems: 'center',
        paddingHorizontal: 32,
    },
    matchEmoji: {
        fontSize: 44,
        marginBottom: 6,
    },
    matchTitle: {
        color: '#fff',
        fontSize: 28,
        fontWeight: '900',
        marginBottom: 6,
    },
    matchSubtitle: {
        color: '#aaa',
        fontSize: 14,
        textAlign: 'center',
        marginBottom: 24,
    },
    matchAvatarWrap: {
        width: 110,
        height: 110,
        borderRadius: 55,
        overflow: 'hidden',
        borderWidth: 3,
        borderColor: '#FF9F0A',
        marginBottom: 28,
    },
    matchAvatar: {
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    matchChatBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FF9F0A',
        paddingVertical: 15,
        paddingHorizontal: 36,
        borderRadius: 16,
        marginBottom: 16,
    },
    matchChatBtnText: {
        color: '#000',
        fontSize: 15,
        fontWeight: '900',
    },
    matchDismissText: {
        color: '#888',
        fontSize: 13,
        fontWeight: '600',
    }
});