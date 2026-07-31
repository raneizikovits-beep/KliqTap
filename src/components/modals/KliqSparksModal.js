// client/src/components/modals/KliqSparksModal.js
// ⚡️ KLIQ SPARKS: Premium Dating & Networking Architecture
// V3.4 - Full Restored Styles & Strict Text-Wrapper Compliance

import React, { useEffect, useState, useCallback, useRef } from 'react';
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
    Dimensions,
    Platform,
    Animated,
    TextInput,
    KeyboardAvoidingView,
    ScrollView,
    Switch,
    Easing
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useAppStore } from '../../store/useAppStore';
import { brand } from '../../constants/data';

const { width } = Dimensions.get('window');

// --- GRID MATH ---
const PADDING = 12;
const GAP = 10;
const COLUMNS = 3;
const ITEM_WIDTH = (width - (PADDING * 2) - (GAP * (COLUMNS - 1))) / COLUMNS;
const ITEM_HEIGHT = ITEM_WIDTH * 1.5; 

// --- INTENT ENGINE ---
const INTENT_OPTIONS = [
    { id: 'casual', label: 'Casual / Fun', icon: 'flame' }, // תוקן מ-fire ל-flame
    { id: 'date', label: 'Dating', icon: 'heart' },
    { id: 'dinner', label: 'Dinner & Drinks 🥩', icon: 'silverware-fork-knife', family: 'MaterialCommunityIcons' },
    { id: 'coffee', label: 'Coffee & Chat', icon: 'cafe' },
    { id: 'network', label: 'Networking', icon: 'briefcase' },
];

export default function KliqSparksModal({ isVisible, onClose }) {
    const settings = useAppStore(state => state.userSettings || {});
    const updateSetting = useAppStore(state => state.updateSetting);
    const hasOptedIn = settings.matchOptIn === true;

    const fetchMatchData = useAppStore(state => state.fetchMatchData);
    const matchResults = useAppStore(state => state.matchResults);
    const isMatchLoading = useAppStore(state => state.isMatchLoading);

    // --- Core State Machine ---
    const [currentView, setCurrentView] = useState(0); 
    const [activeFilter, setActiveFilter] = useState('all');
    
    // --- Profile Draft State ---
    const [draftPrivacy, setDraftPrivacy] = useState(settings.sparksPrivacyMode || 'mysterious');
    const [draftIntent, setDraftIntent] = useState(settings.sparksIntent || 'casual');
    const [draftBio, setDraftBio] = useState(settings.sparksBio || '');
    
    // --- Command Center State ---
    const [ghostMode, setGhostMode] = useState(false);
    const [sparksPhoto, setSparksPhoto] = useState(null);

    // --- Animations ---
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const pulseAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (isVisible) {
            Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
            if (hasOptedIn) {
                setCurrentView(4); 
                fetchMatchData();
            } else {
                setCurrentView(1); 
            }
        } else {
            fadeAnim.setValue(0);
        }
    }, [isVisible, hasOptedIn, fetchMatchData, fadeAnim]);

    useEffect(() => {
        if (currentView === 4 && isMatchLoading) {
            Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 1.5, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true })
                ])
            ).start();
        } else {
            pulseAnim.setValue(1);
        }
    }, [currentView, isMatchLoading, pulseAnim]);

    const handleSaveProfile = async () => {
        await updateSetting('sparksPrivacyMode', draftPrivacy);
        await updateSetting('sparksIntent', draftIntent);
        await updateSetting('sparksBio', draftBio);
        await updateSetting('matchOptIn', true);
        setCurrentView(4);
        fetchMatchData();
    };

    // --- COMPONENT: Icon Helper ---
    const renderIcon = (item, size = 16, color = '#fff') => {
        if (item.family === 'MaterialCommunityIcons') {
            return <MaterialCommunityIcons name={item.icon} size={size} color={color} />;
        }
        return <Ionicons name={item.icon} size={size} color={color} />;
    };

    // --- COMPONENT: Smart Avatar Fallback ---
    const FallbackAvatar = ({ name, privacy }) => {
        const initial = name ? name.charAt(0).toUpperCase() : '?';
        if (privacy === 'incognito') {
            return (
                <View style={[localStyles.gridImage, localStyles.incognitoBg]}>
                    <Ionicons name="eye-off" size={40} color="#333" />
                </View>
            );
        }
        return (
            <View style={[localStyles.gridImage, localStyles.fallbackBg]}>
                <Text style={localStyles.fallbackText}>{initial}</Text>
            </View>
        );
    };

    // --- COMPONENT: Grid Item (The User Card) ---
    const renderGridUser = useCallback(({ item }) => {
        const isBlurred = item.privacyMode === 'mysterious' || item.isAnonymous;
        const noPhoto = item.privacyMode === 'incognito';
        const hasValidAvatar = item.avatar && item.avatar.includes('http');
        const intentObj = INTENT_OPTIONS.find(i => i.id === item.intent);

        return (
            <TouchableOpacity style={localStyles.gridItem} activeOpacity={0.85}>
                {noPhoto || !hasValidAvatar ? (
                    <FallbackAvatar name={item.name} privacy={item.privacyMode} />
                ) : (
                    <Image source={{ uri: item.avatar }} style={localStyles.gridImage} blurRadius={isBlurred ? 25 : 0} />
                )}
                
                {intentObj && (
                    <View style={localStyles.intentBadge}>
                        {renderIcon(intentObj, 12, '#FF9F0A')}
                    </View>
                )}

                <View style={localStyles.imageOverlay}>
                    <View style={localStyles.onlineIndicator}>
                        <View style={localStyles.onlineDot} />
                        <Text style={localStyles.onlineText}>NOW</Text>
                    </View>
                    <View style={localStyles.gridTextContainer}>
                        <Text style={localStyles.gridName} numberOfLines={1}>{item.name || 'Anonymous'}</Text>
                        {item.bio ? <Text style={localStyles.gridBio} numberOfLines={1}>{item.bio}</Text> : null}
                        <View style={localStyles.distanceRow}>
                            <Ionicons name="location" size={10} color="#FF9F0A" /> 
                            <Text style={localStyles.gridDistance}>{item.distance ? `${item.distance}m away` : 'Nearby'}</Text>
                        </View>
                    </View>
                </View>
            </TouchableOpacity>
        );
    }, []);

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
                    <TouchableOpacity style={localStyles.closeIcon} onPress={onClose}>
                        <Ionicons name="close" size={24} color="#888" />
                    </TouchableOpacity>
                </View>

                <Text style={localStyles.premiumTitle}>Kliq Sparks ⚡️</Text>
                <Text style={localStyles.premiumSubtitle}>You are entering a discreet, location-based connection layer. Please review the rules.</Text>

                <View style={localStyles.rulesList}>
                    <View style={localStyles.ruleRow}>
                        <View style={localStyles.ruleIconBg}><Ionicons name="shield-checkmark" size={20} color="#FF9F0A" /></View>
                        <View style={{ flex: 1 }}>
                            <Text style={localStyles.ruleTitle}>Absolute Discretion</Text>
                            <Text style={localStyles.ruleDesc}>We embrace all genuine desires. However, unsolicited explicit content or harassment leads to a permanent ban.</Text>
                        </View>
                    </View>
                    <View style={localStyles.ruleRow}>
                        <View style={localStyles.ruleIconBg}><Ionicons name="eye-off" size={20} color="#FF9F0A" /></View>
                        <View style={{ flex: 1 }}>
                            <Text style={localStyles.ruleTitle}>The Shadow Profile</Text>
                            <Text style={localStyles.ruleDesc}>What happens in Sparks, stays in Sparks. Your main KliqTap posts and groups are completely hidden here.</Text>
                        </View>
                    </View>
                </View>

                <TouchableOpacity style={localStyles.primaryBtn} onPress={() => setCurrentView(2)} activeOpacity={0.8}>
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
                    <TouchableOpacity style={localStyles.backIcon} onPress={() => setCurrentView(1)}>
                        <Ionicons name="arrow-back" size={24} color="#888" />
                    </TouchableOpacity>
                    <Text style={localStyles.headerStep}>STEP 1 OF 2</Text>
                    <View style={{ width: 32 }} />
                </View>
                
                <Text style={localStyles.premiumTitle}>Your Exposure</Text>
                <Text style={localStyles.premiumSubtitle}>How do you want to appear on the local radar?</Text>

                <View style={localStyles.privacyOptionsContainer}>
                    <TouchableOpacity style={[localStyles.privacyOption, draftPrivacy === 'public' && localStyles.privacySelected]} onPress={() => setDraftPrivacy('public')}>
                        <View style={[localStyles.privacyIconWrap, draftPrivacy === 'public' && localStyles.privacyIconWrapActive]}>
                            <Ionicons name="camera" size={22} color={draftPrivacy === 'public' ? '#FF9F0A' : '#666'} />
                        </View>
                        <View style={localStyles.privacyTextWrapper}>
                            <Text style={[localStyles.privacyTitle, draftPrivacy === 'public' && { color: '#fff' }]}>Loud & Clear</Text>
                            <Text style={localStyles.privacyDesc}>Unblurred photo, maximum attraction.</Text>
                        </View>
                    </TouchableOpacity>

                    <TouchableOpacity style={[localStyles.privacyOption, draftPrivacy === 'mysterious' && localStyles.privacySelected]} onPress={() => setDraftPrivacy('mysterious')}>
                        <View style={[localStyles.privacyIconWrap, draftPrivacy === 'mysterious' && localStyles.privacyIconWrapActive]}>
                            <Ionicons name="water" size={22} color={draftPrivacy === 'mysterious' ? '#FF9F0A' : '#666'} />
                        </View>
                        <View style={localStyles.privacyTextWrapper}>
                            <Text style={[localStyles.privacyTitle, draftPrivacy === 'mysterious' && { color: '#fff' }]}>Mysterious</Text>
                            <Text style={localStyles.privacyDesc}>Photo is blurred until you match.</Text>
                        </View>
                    </TouchableOpacity>

                    <TouchableOpacity style={[localStyles.privacyOption, draftPrivacy === 'incognito' && localStyles.privacySelected]} onPress={() => setDraftPrivacy('incognito')}>
                        <View style={[localStyles.privacyIconWrap, draftPrivacy === 'incognito' && localStyles.privacyIconWrapActive]}>
                            {/* תוקן מ-Ionicons ל-MaterialCommunityIcons עבור האייקון ghost */}
                            <MaterialCommunityIcons name="ghost" size={22} color={draftPrivacy === 'incognito' ? '#FF9F0A' : '#666'} />
                        </View>
                        <View style={localStyles.privacyTextWrapper}>
                            <Text style={[localStyles.privacyTitle, draftPrivacy === 'incognito' && { color: '#fff' }]}>Incognito</Text>
                            <Text style={localStyles.privacyDesc}>No photo. Lurk in the shadows.</Text>
                        </View>
                    </TouchableOpacity>
                </View>

                <TouchableOpacity style={localStyles.primaryBtn} onPress={() => setCurrentView(3)}>
                    <Text style={localStyles.primaryBtnText}>Next Step</Text>
                    <Ionicons name="arrow-forward" size={18} color="#000" style={{marginLeft: 4}} />
                </TouchableOpacity>
            </View>
        </View>
    );

    // -------------------------------------------------------------
    // VIEW 3: INTENT & BIO SETUP
    // -------------------------------------------------------------
    const renderIntentSetup = () => (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={localStyles.darkOverlay}>
            <View style={localStyles.premiumCard}>
                <View style={localStyles.cardHeader}>
                    <TouchableOpacity style={localStyles.backIcon} onPress={() => setCurrentView(2)}>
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
                    style={localStyles.bioInput}
                    placeholder="E.g., Drinks in IT Park tonight?"
                    placeholderTextColor="#555"
                    value={draftBio}
                    onChangeText={setDraftBio}
                    maxLength={50}
                    multiline={false}
                />
                <Text style={localStyles.charCount}>{draftBio.length}/50</Text>

                <TouchableOpacity style={localStyles.primaryBtn} onPress={handleSaveProfile}>
                    <Ionicons name="flash" size={18} color="#000" style={{marginRight: 4}} />
                    <Text style={localStyles.primaryBtnText}>Ignite The Radar</Text>
                </TouchableOpacity>
            </View>
        </KeyboardAvoidingView>
    );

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
                    ) : matchResults?.users?.length === 0 ? (
                        <View style={localStyles.emptyContainer}>
                            <Ionicons name="planet-outline" size={80} color="#222" />
                            <Text style={localStyles.emptyText}>The grid is quiet.</Text>
                            <Text style={localStyles.emptySubtext}>Expand your radius in the command center.</Text>
                        </View>
                    ) : (
                        <FlatList
                            data={matchResults?.users || []}
                            keyExtractor={(item, index) => item.id ? String(item.id) : `spark-${index}`}
                            renderItem={renderGridUser}
                            numColumns={COLUMNS}
                            contentContainerStyle={localStyles.gridContainer}
                            showsVerticalScrollIndicator={false}
                            columnWrapperStyle={{ gap: GAP }}
                        />
                    )}
                </Animated.View>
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
                        <View style={localStyles.settingsAvatarPlaceholder}>
                            {sparksPhoto ? (
                                <Image source={{uri: sparksPhoto}} style={{width: 100, height: 100, borderRadius: 50}} />
                            ) : (
                                <Ionicons name="camera" size={36} color="#444" />
                            )}
                            <TouchableOpacity style={localStyles.addPhotoBadge} onPress={() => {}}>
                                <Ionicons name="pencil" size={16} color="#000" />
                            </TouchableOpacity>
                        </View>
                        <Text style={localStyles.premiumTitle}>Secret Avatar</Text>
                        <Text style={localStyles.helperText}>This photo will override your main KliqTap profile picture inside Sparks.</Text>
                    </View>

                    <Text style={localStyles.sectionLabel}>Privacy Engine</Text>
                    <View style={localStyles.settingsBlock}>
                        <View style={localStyles.settingRow}>
                            <View>
                                <Text style={localStyles.settingLabel}>Ghost Mode</Text>
                                <Text style={localStyles.settingSubLabel}>Hide me from the grid</Text>
                            </View>
                            <Switch 
                                value={ghostMode} 
                                onValueChange={setGhostMode} 
                                trackColor={{ false: "#222", true: "#FF9F0A" }}
                                thumbColor={"#fff"}
                            />
                        </View>
                        <View style={localStyles.divider} />
                        <TouchableOpacity style={localStyles.settingRow} onPress={() => setCurrentView(2)}>
                            <Text style={localStyles.settingLabel}>Exposure Level</Text>
                            <View style={localStyles.settingValueBtn}>
                                <Text style={localStyles.settingValueText}>{draftPrivacy.toUpperCase()}</Text>
                                <Ionicons name="chevron-forward" size={16} color="#555" />
                            </View>
                        </TouchableOpacity>
                    </View>

                    <Text style={localStyles.sectionLabel}>Current Intent</Text>
                    <View style={localStyles.settingsBlock}>
                        <TouchableOpacity style={localStyles.settingRow} onPress={() => setCurrentView(3)}>
                            <Text style={localStyles.settingLabel}>I'm Looking For...</Text>
                            <View style={localStyles.settingValueBtn}>
                                <Text style={localStyles.settingValueText}>{draftIntent.toUpperCase()}</Text>
                                <Ionicons name="chevron-forward" size={16} color="#555" />
                            </View>
                        </TouchableOpacity>
                        <View style={localStyles.divider} />
                        <TouchableOpacity style={localStyles.settingRow} onPress={() => setCurrentView(3)}>
                            <Text style={localStyles.settingLabel}>Edit Kliq Sparks Bio</Text>
                            <Ionicons name="pencil" size={16} color="#555" />
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity style={localStyles.dangerBtn} onPress={async () => {
                        await updateSetting('matchOptIn', false);
                        onClose();
                    }}>
                        <Text style={localStyles.dangerBtnText}>Delete Kliq Sparks Profile</Text>
                    </TouchableOpacity>
                </ScrollView>
            </SafeAreaView>
        </View>
    );

    return (
        <Modal visible={isVisible} animationType="slide" transparent={true} onRequestClose={onClose}>
            {currentView === 1 && renderPledge()}
            {currentView === 2 && renderPrivacySetup()}
            {currentView === 3 && renderIntentSetup()}
            {currentView === 4 && renderRadar()}
            {currentView === 5 && renderSettings()}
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
        backgroundColor: '#111',
        borderRadius: 24,
        padding: 24,
        paddingTop: 16, 
        borderWidth: 1,
        borderColor: '#222',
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
        backgroundColor: '#1A1A1A',
        borderRadius: 20,
    },
    backIcon: {
        padding: 8,
        backgroundColor: '#1A1A1A',
        borderRadius: 20,
    },
    headerStep: {
        color: '#666',
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 1,
    },
    iconGlow: {
        width: 70,
        height: 70,
        borderRadius: 35,
        backgroundColor: 'rgba(255, 159, 10, 0.08)',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 159, 10, 0.2)',
    },
    premiumTitle: {
        fontSize: 28,
        fontWeight: '900',
        color: '#fff',
        marginBottom: 8,
        textAlign: 'center',
        letterSpacing: 0.5,
    },
    premiumSubtitle: {
        fontSize: 15,
        color: '#888',
        textAlign: 'center',
        marginBottom: 30,
        lineHeight: 22,
    },
    rulesList: {
        width: '100%',
        gap: 20,
        marginBottom: 30,
        backgroundColor: '#161616',
        padding: 20,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#222',
    },
    ruleRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 16,
    },
    ruleIconBg: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255, 159, 10, 0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    ruleTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: '#fff',
        marginBottom: 4,
    },
    ruleDesc: {
        fontSize: 13,
        color: '#777',
        lineHeight: 20,
    },
    privacyOptionsContainer: {
        width: '100%',
        gap: 12,
        marginBottom: 30,
    },
    privacyOption: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#161616',
        padding: 16,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#222',
    },
    privacySelected: {
        borderColor: '#FF9F0A',
        backgroundColor: 'rgba(255, 159, 10, 0.08)',
    },
    privacyIconWrap: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#222',
        justifyContent: 'center',
        alignItems: 'center',
    },
    privacyIconWrapActive: {
        backgroundColor: 'rgba(255, 159, 10, 0.15)',
    },
    privacyTextWrapper: {
        flex: 1,
        marginLeft: 14,
    },
    privacyTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: '#aaa',
    },
    privacyDesc: {
        fontSize: 13,
        color: '#666',
        marginTop: 2,
    },
    sectionLabel: {
        color: '#666',
        fontSize: 12,
        fontWeight: '800',
        textTransform: 'uppercase',
        alignSelf: 'flex-start',
        marginBottom: 12,
        letterSpacing: 1,
    },
    intentGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        marginBottom: 24,
    },
    intentPill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#161616',
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: 24,
        gap: 8,
        borderWidth: 1,
        borderColor: '#2A2A2A',
    },
    intentPillActive: {
        backgroundColor: '#FF9F0A',
        borderColor: '#FF9F0A',
    },
    intentPillText: {
        color: '#888',
        fontSize: 14,
        fontWeight: '700',
    },
    bioInput: {
        width: '100%',
        backgroundColor: '#161616',
        color: '#fff',
        padding: 16,
        borderRadius: 16,
        fontSize: 15,
        borderWidth: 1,
        borderColor: '#2A2A2A',
    },
    charCount: {
        color: '#555',
        fontSize: 11,
        alignSelf: 'flex-end',
        marginTop: 8,
        marginBottom: 24,
        fontWeight: '600',
    },
    primaryBtn: {
        flexDirection: 'row',
        width: '100%',
        backgroundColor: '#FF9F0A', 
        paddingVertical: 18,
        borderRadius: 16, 
        justifyContent: 'center',
        alignItems: 'center',
    },
    primaryBtnText: {
        color: '#000',
        fontSize: 16,
        fontWeight: '900',
        letterSpacing: 0.5,
    },
    radarBackground: {
        flex: 1,
        backgroundColor: '#050505', 
    },
    radarHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: Platform.OS === 'android' ? 16 : 8,
        paddingBottom: 12,
    },
    radarHeaderTitle: {
        color: '#fff',
        fontSize: 22,
        fontWeight: '900',
        letterSpacing: 0.5,
    },
    headerIconBtn: {
        padding: 6,
    },
    filterScrollContainer: {
        paddingBottom: 12,
    },
    filterScroll: {
        paddingHorizontal: 16,
        gap: 8,
    },
    filterBtn: {
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: 20,
        backgroundColor: '#161616',
        borderWidth: 1,
        borderColor: '#222',
    },
    filterBtnActive: {
        backgroundColor: 'rgba(255, 159, 10, 0.15)',
        borderColor: '#FF9F0A',
    },
    filterText: {
        color: '#888',
        fontSize: 13,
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
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: 'rgba(255, 159, 10, 0.05)',
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255, 159, 10, 0.3)',
    },
    loadingText: {
        color: '#FF9F0A',
        marginTop: 24,
        fontSize: 14,
        fontWeight: '800',
        letterSpacing: 1,
        textTransform: 'uppercase',
    },
    emptyText: {
        color: '#fff',
        fontSize: 22,
        fontWeight: '900',
        marginTop: 20,
    },
    emptySubtext: {
        color: '#666',
        fontSize: 15,
        marginTop: 8,
        textAlign: 'center',
        lineHeight: 22,
    },
    gridContainer: {
        padding: PADDING,
        paddingTop: PADDING,
        gap: GAP,
        paddingBottom: 40,
    },
    gridItem: {
        width: ITEM_WIDTH,
        height: ITEM_HEIGHT,
        borderRadius: 14,
        backgroundColor: '#111',
        overflow: 'hidden',
        position: 'relative',
        borderWidth: 1,
        borderColor: '#1A1A1A',
    },
    gridImage: {
        width: '100%',
        height: '100%',
        resizeMode: 'cover',
    },
    incognitoBg: {
        backgroundColor: '#0A0A0A',
        justifyContent: 'center',
        alignItems: 'center',
    },
    fallbackBg: {
        backgroundColor: '#161616',
        justifyContent: 'center',
        alignItems: 'center',
    },
    fallbackText: {
        color: '#333',
        fontSize: 48,
        fontWeight: '900',
    },
    intentBadge: {
        position: 'absolute',
        top: 6,
        left: 6,
        backgroundColor: 'rgba(0,0,0,0.8)',
        padding: 6,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(255, 159, 10, 0.3)',
    },
    imageOverlay: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '60%',
        justifyContent: 'flex-end',
        padding: 8,
        backgroundColor: 'rgba(0,0,0,0.6)', 
    },
    onlineIndicator: {
        position: 'absolute',
        top: 8,
        right: 8,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.7)',
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: 10,
        gap: 4,
    },
    onlineDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: '#34C759', 
    },
    onlineText: {
        color: '#fff',
        fontSize: 8,
        fontWeight: '800',
        letterSpacing: 0.5,
    },
    gridTextContainer: {
        gap: 2,
    },
    gridName: {
        color: '#fff',
        fontSize: 15,
        fontWeight: '900',
        textShadowColor: 'rgba(0,0,0,0.9)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
    },
    gridBio: {
        color: '#ccc',
        fontSize: 11,
        fontWeight: '500',
        marginBottom: 2,
    },
    distanceRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
    },
    gridDistance: {
        color: '#FF9F0A',
        fontSize: 10,
        fontWeight: '800',
    },
    settingsProfileCard: {
        alignItems: 'center',
        marginBottom: 30,
        marginTop: 10,
    },
    settingsAvatarPlaceholder: {
        width: 100,
        height: 100,
        borderRadius: 50,
        backgroundColor: '#1A1A1A',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 16,
        borderWidth: 1,
        borderColor: '#333',
    },
    addPhotoBadge: {
        position: 'absolute',
        bottom: 0,
        right: 0,
        backgroundColor: '#FF9F0A',
        width: 32,
        height: 32,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 3,
        borderColor: '#050505',
    },
    helperText: {
        color: '#666',
        fontSize: 13,
        textAlign: 'center',
        marginTop: 4,
    },
    settingsBlock: {
        backgroundColor: '#111',
        borderRadius: 16,
        marginBottom: 24,
        borderWidth: 1,
        borderColor: '#222',
        overflow: 'hidden',
    },
    settingRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
    },
    divider: {
        height: 1,
        backgroundColor: '#222',
        marginLeft: 16,
    },
    settingLabel: {
        color: '#fff',
        fontSize: 15,
        fontWeight: '600',
    },
    settingSubLabel: {
        color: '#666',
        fontSize: 12,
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
        backgroundColor: 'rgba(255, 45, 85, 0.1)',
        paddingVertical: 16,
        borderRadius: 16,
        alignItems: 'center',
        marginTop: 20,
        borderWidth: 1,
        borderColor: 'rgba(255, 45, 85, 0.2)',
    },
    dangerBtnText: {
        color: '#FF2D55',
        fontSize: 15,
        fontWeight: '800',
    }
});