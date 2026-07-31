// client/src/components/GroupDetailsSheet.js
// ⭐️ V23.1 — DRY isMember + real member avatars + memoized empty state ⭐️
//
// [V23.1 CHANGES — Engineering Audit Fixes]:
//   [FIX DRY]    isMember now uses isUserMemberOfGroup imported from GroupCard.
//                GroupCard's comment explicitly noted this should be shared here;
//                GroupDetailsSheet was re-implementing the same logic with a weaker
//                guard (no Array.isArray check, no String() wrapping on userId).
//   [FIX DEMO]   Mini-avatars in hero header now render real group member avatars
//                instead of imageFor('Member1/2/3') placeholder callouts.
//   [FIX PERF]   renderEmptyComponent converted to useCallback — plain functions
//                passed to FlatList's ListEmptyComponent cause unnecessary unmount/
//                remount of the empty view on every parent render.
//
// [V23.0 — WEB FIX]: Working Delete Button on Chrome + Full Logic Sync

import React, { useState, useEffect, useCallback, memo, useMemo, useRef } from 'react';
import { 
    View, Text, TouchableOpacity, ActivityIndicator, TextInput, 
    Alert, Image, StyleSheet, ImageBackground, Platform, FlatList,
    ScrollView, KeyboardAvoidingView
} from 'react-native';
import * as ImagePicker from 'expo-image-picker'; 
import { Ionicons } from '@expo/vector-icons'; 
import { LinearGradient } from 'expo-linear-gradient'; 
import { styles as globalStyles } from '../constants/styles';
import { brand, imageFor } from '../constants/data';
import PostCard from './PostCard';
import { isUserMemberOfGroup } from './GroupCard'; // [FIX DRY] shared helper; avoids duplicate logic
import { useAppStore } from '../store/useAppStore'; 
import { GroupSettingsModal } from './modals/GroupSettingsModal'; 
import { trackEvent } from '../utils/analytics'; // 👈 הייבוא החדש שלנו


// ─── Security Report Helper (same as PostCard) ───────────────────────────────
async function _submitSecurityReport(reportedId, reason, token) {
    if (!reportedId || !token) return false;
    try {
        const resp = await fetch('https://api.kliqtap.com/security/report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ reportedId: String(reportedId), reason }),
        });
        return resp.ok;
    } catch { return false; }
}
// ─────────────────────────────────────────────────────────────────────────────

const GroupDetailsSheet = ({ group, setThirdSheet, openVoiceCall, openVideoCall, onClose, onOpenAvatar }) => {
    
    const user = useAppStore(state => state.user);
    const userSettings = useAppStore(state => state.userSettings); 
    const isDark = userSettings?.darkMode === true;

    const currentGroupPosts = useAppStore(state => state.currentGroupPosts) || [];
    const isGroupPostsLoading = useAppStore(state => state.isGroupPostsLoading);
    const fetchGroupFeed = useAppStore(state => state.fetchGroupFeed);
    const createPost = useAppStore(state => state.createPost);
    const updateGroupDetails = useAppStore(state => state.updateGroupDetails);
    const deleteGroup = useAppStore(state => state.deleteGroup);
    const joinGroup = useAppStore(state => state.joinGroup);
    const leaveGroup = useAppStore(state => state.leaveGroup);
    const openChat = useAppStore(state => state.openChat);
    const setProfilePeekUser = useAppStore(state => state.setProfilePeekUser);
    const startDirectChat = useAppStore(state => state.startDirectChat);
    const token = useAppStore(state => state.token);

    const [isReporting, setIsReporting] = useState(false);

    const [currentTab, setCurrentTab] = useState('feed'); 
    const [newPostText, setNewPostText] = useState('');
    const [localPosting, setLocalPosting] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    
    const flatListRef = useRef(null);

    const groupId = String(group?.id || ''); 
    const groupName = group?.name || 'Unknown Community';
    const groupImg = group?.imageUrl || group?.image || imageFor(groupName);

    const currentUserId = String(user?.id || '');
    const groupOwnerId = String(group?.ownerId || '');
    
    // [FIX DRY] Previously duplicated inline logic from GroupCard with a weaker guard.
    // isUserMemberOfGroup uses Array.isArray() and String() on both sides consistently.
    const isMember = useMemo(
        () => isUserMemberOfGroup(group, currentUserId),
        [group, currentUserId]
    );

    const isAdmin = useMemo(() => {
        if (!group) return false;
        return (groupOwnerId === currentUserId) || (group.members?.some(m => String(m.userId) === currentUserId && m.isAdmin));
    }, [groupOwnerId, currentUserId, group]);

    // Barangay detection — drives all UI variations below.
    const isBarangay = group?.category === 'BARANGAY';

    // Tab labels differ for barangay: bulletin board feel instead of generic group.
    const TABS        = isBarangay
        ? ['feed', 'notices', 'kapwa', 'chat', 'members']
        : ['feed', 'events',  'chat',  'members'];

    const TAB_LABELS = isBarangay
        ? { feed: 'BULLETIN', notices: 'NOTICES', kapwa: 'KAPWA', chat: 'CHAT', members: 'RESIDENTS' }
        : { feed: 'FEED',     events:  'EVENTS',  chat:  'CHAT',  members: 'MEMBERS' };

    useEffect(() => {
        if (groupId) fetchGroupFeed(groupId);
    }, [groupId, fetchGroupFeed]);

    const onRefresh = useCallback(async () => {
        if (!groupId) return;
        setRefreshing(true);
        await fetchGroupFeed(groupId);
        setRefreshing(false);
    }, [groupId, fetchGroupFeed]);

    const handleUpdateImage = useCallback(async () => {
        if (!isAdmin) {
            Alert.alert("Permission Denied", "Only admins can change the group image.");
            return;
        }
        const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (permissionResult.granted === false) return;
        
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true, aspect: [16, 9], quality: 0.6,
        });

        if (!result.canceled && result.assets && result.assets.length > 0) {
            try {
                await updateGroupDetails(groupId, { imageUri: result.assets[0].uri });
                Alert.alert("Success", "Community image updated!");
            } catch (error) {
                Alert.alert("Error", "Failed to update image.");
            }
        }
    }, [isAdmin, groupId, updateGroupDetails]);

    const handlePostSubmit = useCallback(async () => {
        if (!newPostText.trim()) return;
        if (!isMember) {
            Alert.alert("Join Community", "You must join to post.");
            return;
        }
        setLocalPosting(true);
        try {
            trackEvent('group_post_created', { groupId: groupId }); // 👈 הדיווח על פוסט בקהילה
            await createPost(newPostText.trim(), groupId);
            setNewPostText('');
            if (flatListRef.current) {
                flatListRef.current.scrollToOffset({ offset: 0, animated: true });
            }
        } catch (error) {
            Alert.alert("Error", "Failed to post.");
        } finally {
            setLocalPosting(false);
        }
    }, [newPostText, isMember, groupId, createPost]);

    const handleMembership = useCallback(async () => {
        try {
            if (isMember) {
                if (Platform.OS === 'web') {
                    if (window.confirm("Leave Community? Are you sure?")) {
                        trackEvent('group_left', { groupId: groupId }); // 👈 מעקב נטישת קהילה
                        leaveGroup(groupId);
                    }
                } else {
                    Alert.alert("Leave Community", "Are you sure?", [
                        { text: "Cancel", style: "cancel" },
                        { text: "Leave", style: 'destructive', onPress: () => {
                            trackEvent('group_left', { groupId: groupId }); // 👈 מעקב נטישת קהילה
                            leaveGroup(groupId);
                        }}
                    ]);
                }
            } else {
                await joinGroup(groupId);
                trackEvent('group_joined', { groupId: groupId }); // 👈 מעקב הצטרפות לקהילה
                Alert.alert("Joined!", "Welcome to the community.");
            }
        } catch (e) { Alert.alert("Error", "Action failed."); }
    }, [isMember, groupId, joinGroup, leaveGroup]);
    
    // ⭐️ התיקון המרכזי עבור כרום: תמיכה במחיקה בדפדפן ⭐️
    const handleDeleteGroupWrapper = useCallback(() => {
        const title = "Delete Community";
        const message = "Are you absolutely sure? This action cannot be undone.";

        if (Platform.OS === 'web') {
            // שימוש בתיבת אישור של הדפדפן
            const confirmed = window.confirm(`${title}\n\n${message}`);
            if (confirmed) {
                deleteGroup(groupId);
                if (onClose) onClose();
            }
        } else {
            // שימוש בהתראה המקורית של הנייטיב
            Alert.alert(title, message, [
                { text: "Cancel", style: "cancel" },
                { text: "Delete", style: "destructive", onPress: async () => {
                    await deleteGroup(groupId);
                    if (onClose) onClose();
                }}
            ]);
        }
    }, [groupId, deleteGroup, onClose]);
    
    const handleOpenProfilePeek = useCallback((userObject) => {
        setProfilePeekUser(userObject);
    }, [setProfilePeekUser]);

    const handleOpenGroupChat = useCallback(() => {
        if (isMember) openChat(groupId);
        else Alert.alert("Join Chat", "You must join to access the chat.");
    }, [isMember, groupId, openChat]);

    // ── Report group / group owner ────────────────────────────────────────
    // [FIX] Reordered below — _doGroupReport must be declared BEFORE
    // handleReportGroup so the latter's dependency array can safely reference
    // it (referencing a `const` before its declaration in the same scope
    // throws "Cannot access before initialization").
    const _doGroupReport = useCallback(async (reason) => {
        if (isReporting) return;
        // Report the group owner / admin as the responsible party
        const reportedId = groupOwnerId || group?.createdBy;
        if (!reportedId) {
            Alert.alert('Error', 'Could not identify the community owner.');
            return;
        }
        setIsReporting(true);
        const ok = await _submitSecurityReport(reportedId, reason, token);
        setIsReporting(false);
        if (ok) {
            Alert.alert('✅ Reported', 'Thank you. Our moderation team will review this community.');
        } else {
            Alert.alert('Error', 'Could not submit report. Please try again.');
        }
    }, [groupOwnerId, group, token, isReporting]);

    // [FIX] Was `useCallback(() => {...}, [])` — an empty dependency array
    // permanently froze this closure to whichever _doGroupReport existed at
    // the FIRST render, even though _doGroupReport itself correctly recomputes
    // whenever groupOwnerId/group/token/isReporting change (e.g. if `group`
    // arrives as a minimal stub and gets enriched by a later fetch while this
    // sheet stays open, or token changes after a re-auth). Tapping a report
    // reason would then call a stale _doGroupReport carrying stale owner/token
    // data. Now correctly depends on _doGroupReport, so it always calls the
    // current, correctly-bound version.
    const handleReportGroup = useCallback(() => {
        Alert.alert(
            'Report Community',
            'Why are you reporting this community?',
            [
                { text: 'Cancel', style: 'cancel' },
                { text: '🚫 Spam or scam',           onPress: () => _doGroupReport('spam') },
                { text: '🔞 Inappropriate content',   onPress: () => _doGroupReport('inappropriate_content') },
                { text: '💊 Illegal activity',        onPress: () => _doGroupReport('illegal_activity') },
                { text: '😤 Harassment or hate',      onPress: () => _doGroupReport('harassment') },
            ],
        );
    }, [_doGroupReport]);
    // ─────────────────────────────────────────────────────────────────────

    const listData = useMemo(() => {
        if (currentTab === 'feed') return currentGroupPosts;
        if (currentTab === 'members') return group?.members || [];
        return [1]; 
    }, [currentTab, currentGroupPosts, group?.members]);

    const listHeader = useMemo(() => {
        return (
            <View>
                {/* 🇵🇭 Philippine flag stripe — barangay only */}
                {isBarangay && (
                    <View style={{ flexDirection: 'row', height: 5 }}>
                        <View style={{ flex: 1, backgroundColor: '#0038A8' }} />
                        <View style={{ flex: 1, backgroundColor: '#CE1126' }} />
                        <View style={{ flex: 1, backgroundColor: '#FCD116' }} />
                    </View>
                )}
                <ImageBackground source={{ uri: groupImg }} style={localStyles.heroHeader}>
                    <LinearGradient colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.8)']} style={localStyles.heroGradient}>
                        <View style={localStyles.topBar}>
                            <TouchableOpacity onPress={onClose} style={localStyles.glassBtn}>
                                <Ionicons name="arrow-back" size={24} color="#fff" />
                            </TouchableOpacity>
                            <View style={localStyles.actionIconsRow}>
                                {isAdmin && (
                                    <TouchableOpacity onPress={handleUpdateImage} style={localStyles.glassBtn}>
                                        <Ionicons name="camera" size={22} color="#fff" />
                                    </TouchableOpacity>
                                )}
                                {isAdmin && (
                                    <TouchableOpacity onPress={() => setIsSettingsOpen(true)} style={localStyles.glassBtn}>
                                        <Ionicons name="settings-outline" size={22} color="#fff" />
                                    </TouchableOpacity>
                                )}
                                {isAdmin && (
                                    <TouchableOpacity onPress={handleDeleteGroupWrapper} style={[localStyles.glassBtn, localStyles.deleteBtn]}>
                                        <Ionicons name="trash-outline" size={22} color="#fff" />
                                    </TouchableOpacity>
                                )}
                                {/* Report button — visible to non-admin logged-in users */}
                                {!isAdmin && !!currentUserId && (
                                    <TouchableOpacity
                                        onPress={handleReportGroup}
                                        disabled={isReporting}
                                        style={[localStyles.glassBtn, { backgroundColor: 'rgba(255,59,48,0.35)' }]}
                                        accessibilityLabel="Report this community"
                                    >
                                        {isReporting
                                            ? <ActivityIndicator size="small" color="#fff" />
                                            : <Ionicons name="flag-outline" size={22} color="#fff" />
                                        }
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>

                        <View style={localStyles.heroContent}>
                            <View style={[
                                localStyles.badge,
                                isBarangay && { backgroundColor: '#0038A8', borderColor: '#FCD116', borderWidth: 1.5 }
                            ]}>
                                <Text style={localStyles.badgeText}>
                                    {isBarangay ? '🏘️  BARANGAY' : (group?.category || 'Community')}
                                </Text>
                            </View>
                            <Text style={localStyles.heroTitle}>{groupName}</Text>
                            <Text style={localStyles.heroDesc}>{group?.description || 'A place for amazing vibes and connections.'}</Text>
                            
                            <View style={localStyles.statsRow}>
                                <View style={localStyles.avatarsRow}>
                                    {/* [FIX DEMO] Show real member avatars instead of imageFor('Member1/2/3') placeholders */}
                                {(group?.members || []).slice(0, 3).map((m, idx) => {
                                    const memberUser = m.user || m;
                                    const avatarUri  = memberUser.avatarUrl || memberUser.profilePic || memberUser.avatar
                                        || imageFor(memberUser.name || memberUser.username || 'User');
                                    const memberId   = String(m.userId || m.id || idx);
                                    return (
                                        <Image
                                            key={memberId}
                                            source={{ uri: avatarUri }}
                                            style={[localStyles.miniAvatar, { left: -10 * idx, zIndex: 3 - idx }]}
                                        />
                                    );
                                })}
                                </View>
                                <Text style={localStyles.membersCount}>
                                    {group?.membersCount || group?.memberCount || 1}{' '}
                                    {isBarangay ? 'Residents' : 'Members'}
                                </Text>
                                <TouchableOpacity
                                    style={[
                                        localStyles.joinBtn,
                                        isMember && localStyles.joinedBtn,
                                        isBarangay && isMember && { borderColor: '#0038A8' },
                                    ]}
                                    onPress={handleMembership}
                                >
                                    <Text style={[
                                        localStyles.joinBtnText,
                                        isMember && localStyles.joinedBtnText,
                                        isBarangay && isMember && { color: '#0038A8' },
                                    ]}>
                                        {isMember
                                            ? (isBarangay ? '✓ Resident' : 'Joined')
                                            : (isBarangay ? 'Become Resident' : 'Join')
                                        }
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </LinearGradient>
                </ImageBackground>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={[localStyles.tabContainer, { backgroundColor: isDark ? '#1C1C1E' : '#fff', borderColor: isDark ? '#333' : '#eee' }]}
                    contentContainerStyle={{ flexGrow: 1 }}
                    keyboardShouldPersistTaps="handled"
                >
                    {TABS.map(tab => (
                        <TouchableOpacity key={tab} style={[localStyles.tab, currentTab === tab && localStyles.activeTab]} onPress={() => setCurrentTab(tab)}>
                            <Text style={[localStyles.tabText, { color: isDark ? '#aaa' : '#888' }, currentTab === tab && localStyles.activeTabText]}>
                                {TAB_LABELS[tab]}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>

                {currentTab === 'members' && (
                    <View style={localStyles.membersHeaderBox}>
                        <TouchableOpacity style={localStyles.voiceBtn} onPress={() => openVoiceCall && openVoiceCall(groupId)}>
                            <View style={localStyles.voiceIconBox}><Text style={localStyles.emojiIcon}>🎤</Text></View>
                            <View style={localStyles.btnTextCol}>
                                <Text style={localStyles.btnTitle}>Join Voice Room</Text>
                                <Text style={localStyles.btnSub}>Hop in and talk instantly</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={24} color="#fff" style={localStyles.chevron} />
                        </TouchableOpacity>

                        <TouchableOpacity style={[localStyles.voiceBtn, localStyles.videoBtnModifier]} onPress={() => openVideoCall && openVideoCall(groupId)}>
                            <View style={localStyles.voiceIconBox}><Ionicons name="videocam" size={20} color="#fff" /></View>
                            <View style={localStyles.btnTextCol}>
                                <Text style={localStyles.btnTitle}>Join Video Room</Text>
                                <Text style={localStyles.btnSub}>Face-to-face community chat</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={24} color="#fff" style={localStyles.chevron} />
                        </TouchableOpacity>
                        
                        <Text style={[globalStyles.h2, localStyles.membersListTitle, { color: isDark ? '#fff' : '#000' }]}>All Members</Text>
                    </View>
                )}
            </View>
        );
    }, [groupImg, groupName, isMember, isAdmin, isBarangay, TABS, TAB_LABELS, currentTab, groupOwnerId, currentUserId, isDark, group, handleDeleteGroupWrapper, handleUpdateImage, onClose, handleMembership]);

    const renderListItem = useCallback(({ item, index }) => {
        if (currentTab === 'feed') return <PostCard post={item} user={user} onOpenProfile={handleOpenProfilePeek} onOpenComments={() => setThirdSheet && setThirdSheet({ source: "Comments", post: item })} isDark={isDark} />; 
        
        if (currentTab === 'members') {
            const memberUser = item.user || item; 
            const memberId = String(memberUser._id || memberUser.id || memberUser.userId || `temp-${index}`);
            const memberName = memberUser.name || memberUser.username || 'User';
            const memberAvatar = memberUser.avatarUrl || memberUser.profilePic || memberUser.profileImage || memberUser.picture || memberUser.photoUrl || memberUser.imageUrl || memberUser.avatar || memberUser.image || `https://ui-avatars.com/api/?name=${memberName}&background=random`;
            const memberRole = item.isAdmin
                ? (isBarangay ? '👑 Captain' : 'Admin')
                : (isBarangay ? 'Resident'  : 'Member');
            const isMe = memberId === currentUserId;

            return (
                <View style={[localStyles.memberRow, { borderBottomColor: isDark ? '#333' : '#eee' }]}>
                    <TouchableOpacity onPress={() => handleOpenProfilePeek(memberUser)}>
                        <Image source={{ uri: memberAvatar }} style={localStyles.memberAvatar} />
                    </TouchableOpacity>
                    
                    <View style={localStyles.memberInfo}>
                        <Text style={[localStyles.memberName, { color: isDark ? '#fff' : '#000' }]}>@{memberName}</Text>
                        <Text style={localStyles.memberRole}>{memberRole}</Text>
                    </View>

                    {!isMe && (
                        <TouchableOpacity 
                            style={[localStyles.memberChatBtn, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)' }]} 
                            onPress={async () => {
                                if (startDirectChat) {
                                    await startDirectChat(memberUser);
                                    if (onClose) onClose(); 
                                } else {
                                    Alert.alert("Error", "Direct chat is currently unavailable.");
                                }
                            }}
                        >
                            <Ionicons name="chatbubble-ellipses-outline" size={20} color={brand.blue} />
                        </TouchableOpacity>
                    )}
                </View>
            );
        }
        
        if (currentTab === 'events') return (
            <View style={localStyles.staticTabContainer}>
                <Text style={[globalStyles.h1, localStyles.marginBottom12, { color: isDark ? '#fff' : '#000' }]}>Community Events</Text>
                {isMember && (
                    <TouchableOpacity style={[globalStyles.primaryBtn, localStyles.createEventBtn]}>
                        <Ionicons name="calendar-outline" size={20} color="#fff" style={localStyles.marginRight8} />
                        <Text style={localStyles.btnFontWhite}>Create New Event</Text>
                    </TouchableOpacity>
                )}
            </View>
        );
        if (currentTab === 'chat') return (
            <View style={localStyles.staticTabContainer}>
                <Text style={[globalStyles.h1, localStyles.marginBottom12, { color: isDark ? '#fff' : '#000' }]}>Community Chat</Text>
                <TouchableOpacity onPress={handleOpenGroupChat} style={[globalStyles.primaryBtn, localStyles.marginTop20]}>
                    <Text style={localStyles.btnFontWhite}>{isMember ? 'Open Chat Room' : 'Join Community to Chat'}</Text>
                </TouchableOpacity>
            </View>
        );

        // ── Barangay-only tabs ────────────────────────────────────────────────
        if (currentTab === 'notices') return (
            <View style={localStyles.staticTabContainer}>
                <View style={localStyles.noticesHeader}>
                    <Text style={localStyles.noticesIcon}>📋</Text>
                    <View>
                        <Text style={[localStyles.noticesTitle, { color: isDark ? '#fff' : '#0D1B2E' }]}>
                            Official Notices
                        </Text>
                        <Text style={[localStyles.noticesSub, { color: isDark ? '#777' : '#999' }]}>
                            Announcements from the Captain
                        </Text>
                    </View>
                </View>
                {isAdmin && (
                    <TouchableOpacity
                        style={localStyles.noticesPostBtn}
                        onPress={() => {}}
                    >
                        <Ionicons name="megaphone-outline" size={18} color="#fff" />
                        <Text style={localStyles.noticesPostBtnText}>Post Announcement</Text>
                    </TouchableOpacity>
                )}
                <View style={localStyles.noticesEmpty}>
                    <Text style={{ fontSize: 36 }}>🔔</Text>
                    <Text style={[localStyles.emptyTitle, { color: isDark ? '#555' : '#bbb', marginTop: 8 }]}>
                        No notices yet
                    </Text>
                    <Text style={[localStyles.emptyDesc, { color: isDark ? '#444' : '#ccc' }]}>
                        {isAdmin ? 'Post your first official announcement.' : 'The Captain hasn\'t posted yet.'}
                    </Text>
                </View>
            </View>
        );

        if (currentTab === 'kapwa') return (
            <View style={localStyles.staticTabContainer}>
                <View style={localStyles.noticesHeader}>
                    <Text style={localStyles.noticesIcon}>🤝</Text>
                    <View>
                        <Text style={[localStyles.noticesTitle, { color: isDark ? '#fff' : '#0D1B2E' }]}>
                            Kapwa — Help Each Other
                        </Text>
                        <Text style={[localStyles.noticesSub, { color: isDark ? '#777' : '#999' }]}>
                            Neighbors helping neighbors
                        </Text>
                    </View>
                </View>
                {isMember && (
                    <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
                        <TouchableOpacity style={[localStyles.kapwaBtn, { backgroundColor: '#0038A8' }]}>
                            <Ionicons name="hand-left-outline" size={16} color="#fff" />
                            <Text style={localStyles.kapwaBtnText}>I Need Help</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[localStyles.kapwaBtn, { backgroundColor: '#16A34A' }]}>
                            <Ionicons name="heart-outline" size={16} color="#fff" />
                            <Text style={localStyles.kapwaBtnText}>I Can Help</Text>
                        </TouchableOpacity>
                    </View>
                )}
                <View style={localStyles.noticesEmpty}>
                    <Text style={{ fontSize: 36 }}>🏘️</Text>
                    <Text style={[localStyles.emptyTitle, { color: isDark ? '#555' : '#bbb', marginTop: 8 }]}>
                        No posts yet
                    </Text>
                    <Text style={[localStyles.emptyDesc, { color: isDark ? '#444' : '#ccc' }]}>
                        {isMember ? 'Be the first to ask or offer help!' : 'Join to participate in community help.'}
                    </Text>
                </View>
            </View>
        );

        return null;
    }, [currentTab, user, handleOpenProfilePeek, setThirdSheet, isMember, handleOpenGroupChat, isDark, currentUserId, startDirectChat, onClose]);

    // [FIX PERF] Plain function reference changes on every render, causing FlatList to
    // unmount and remount the empty view unnecessarily. useCallback stabilises it.
    const renderEmptyComponent = useCallback(() => {
        if (currentTab === 'feed') {
            if (isGroupPostsLoading) return <ActivityIndicator size="large" color={brand.blue} style={localStyles.marginTop20} />;
            return (
                <View style={localStyles.emptyState}>
                    <Ionicons name="planet-outline" size={60} color={isDark ? '#444' : "#ccc"} />
                    <Text style={[localStyles.emptyTitle, { color: isDark ? '#fff' : '#555' }]}>It's quiet here...</Text>
                    <Text style={[localStyles.emptyDesc, { color: isDark ? '#888' : '#888' }]}>Be the first to spark a conversation!</Text>
                </View>
            );
        }
        if (currentTab === 'members') return <Text style={[localStyles.loadingText, { color: isDark ? '#888' : '#888' }]}>Member list is empty...</Text>;
        return null;
    }, [currentTab, isGroupPostsLoading, isDark]);

    if (!group) return null;

    return (
        <KeyboardAvoidingView 
            style={localStyles.keyboardContainer}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 80} 
        >
            <View style={[localStyles.container, { backgroundColor: isDark ? '#000' : '#f9f9f9' }]}> 
                <FlatList
                    ref={flatListRef}
                    data={listData}
                    keyExtractor={(item, index) => String(item.id || item.userId || `static-${index}`)}
                    renderItem={renderListItem}
                    ListHeaderComponent={listHeader}
                    ListEmptyComponent={renderEmptyComponent}
                    contentContainerStyle={localStyles.listContent}
                    refreshing={refreshing}
                    onRefresh={currentTab === 'feed' ? onRefresh : undefined}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    removeClippedSubviews={true}
                    initialNumToRender={10}
                    maxToRenderPerBatch={10}
                    windowSize={5}
                />

                {currentTab === 'feed' && isMember && (
                    <View style={[localStyles.stickyComposeBox, { backgroundColor: isDark ? '#1C1C1E' : '#fff', borderColor: isDark ? '#333' : '#eee' }]}>
                        <Image source={{ uri: user?.avatarUrl || imageFor(user?.username) }} style={localStyles.composeAvatar} />
                        <TextInput 
                            placeholder="Share something with the community..."
                            placeholderTextColor={isDark ? "#888" : "#999"}
                            style={[localStyles.composeInput, { backgroundColor: isDark ? '#333' : '#f5f5f5', color: isDark ? '#fff' : '#000' }]}
                            multiline 
                            value={newPostText} 
                            onChangeText={setNewPostText}
                        />
                        {newPostText.trim().length > 0 && (
                            <TouchableOpacity onPress={handlePostSubmit} disabled={localPosting} style={localStyles.sendBtn}>
                                {localPosting ? <ActivityIndicator size="small" color={brand.blue}/> : <Ionicons name="send" size={24} color={brand.blue} />}
                            </TouchableOpacity>
                        )}
                    </View>
                )}

                <GroupSettingsModal 
                    group={group}
                    isVisible={isSettingsOpen}
                    onClose={() => setIsSettingsOpen(false)}
                    onSave={updateGroupDetails} 
                />
            </View>
        </KeyboardAvoidingView>
    );
};

export default memo(GroupDetailsSheet);

const localStyles = StyleSheet.create({
    keyboardContainer: { flex: 1 },
    container: { flex: 1 },
    listContent: { paddingBottom: 20 },
    heroHeader: { width: '100%', height: 260 },
    heroGradient: { flex: 1, justifyContent: 'space-between', padding: 20 },
    topBar: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Platform.OS === 'ios' ? 30 : 10 },
    actionIconsRow: { flexDirection: 'row', gap: 10 },
    glassBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center', alignItems: 'center' },
    deleteBtn: { backgroundColor: 'rgba(255,0,0,0.4)' },
    badge: { backgroundColor: brand.blue, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, marginBottom: 8 },
    badgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' },
    heroContent: { justifyContent: 'flex-end' },
    heroTitle: { fontSize: 28, fontWeight: '900', color: '#fff', textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: {width: 0, height: 2}, textShadowRadius: 4 },
    heroDesc: { fontSize: 14, color: '#eee', marginTop: 5, marginBottom: 15 },
    statsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    avatarsRow: { flexDirection: 'row', marginLeft: 20 },
    miniAvatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#222', position: 'relative' },
    membersCount: { color: '#ddd', fontSize: 13, marginLeft: 4, flex: 1 },
    joinBtn: { backgroundColor: '#fff', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 25 },
    joinBtnText: { color: '#000', fontWeight: '800' },
    joinedBtn: { backgroundColor: 'rgba(255,255,255,0.2)', borderWidth: 1, borderColor: '#fff' },
    joinedBtnText: { color: '#fff' },
    tabContainer: { flexDirection: 'row', borderBottomWidth: 1 },
    tab: { flex: 1, paddingVertical: 15, alignItems: 'center', borderBottomWidth: 3, borderColor: 'transparent' },
    activeTab: { borderColor: brand.blue },
    tabText: { fontSize: 13, fontWeight: '600' },
    activeTabText: { color: brand.blue, fontWeight: 'bold' },
    
    stickyComposeBox: { 
        flexDirection: 'row', 
        alignItems: 'flex-end', 
        paddingHorizontal: 16, 
        paddingTop: 12,
        paddingBottom: Platform.OS === 'ios' ? 30 : 15, 
        borderTopWidth: 1, 
        shadowColor: "#000",
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.05,
        shadowRadius: 5,
        elevation: 10
    },
    composeAvatar: { width: 36, height: 36, borderRadius: 18, marginRight: 10, marginBottom: 5 },
    composeInput: { 
        flex: 1, 
        fontSize: 15, 
        minHeight: 40,
        maxHeight: 120, 
        borderRadius: 20, 
        paddingHorizontal: 15,
        paddingTop: 10,
        paddingBottom: 10,
        marginBottom: 5
    },
    sendBtn: { padding: 8, marginBottom: 5 },
    
    membersHeaderBox: { padding: 16 },
    voiceBtn: { backgroundColor: brand.green, padding: 12, borderRadius: 16, flexDirection: 'row', alignItems: 'center', elevation: 3 },
    videoBtnModifier: { backgroundColor: brand.blue, marginTop: 12 },
    voiceIconBox: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
    emojiIcon: { fontSize: 20 },
    btnTextCol: { marginLeft: 12 },
    btnTitle: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
    btnSub: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
    chevron: { marginLeft: 'auto' },
    membersListTitle: { marginTop: 20, marginBottom: 10 },

    staticTabContainer: { padding: 16 },
    marginBottom12: { marginBottom: 12 },
    marginRight8: { marginRight: 8 },
    marginTop20: { marginTop: 20 },
    createEventBtn: { marginTop: 20, backgroundColor: brand.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
    btnFontWhite: { color: '#fff', fontWeight: 'bold' },

    emptyState: { alignItems: 'center', marginTop: 60 },
    emptyTitle: { fontSize: 18, fontWeight: 'bold', marginTop: 10 },
    emptyDesc: { marginTop: 5 },
    loadingText: { marginTop: 10, textAlign: 'center' },

    // ── Notices tab (barangay) ───────────────────────
    noticesHeader:  { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
    noticesIcon:    { fontSize: 32 },
    noticesTitle:   { fontSize: 16, fontWeight: '800' },
    noticesSub:     { fontSize: 12, marginTop: 2 },
    noticesPostBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#0038A8', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 20 },
    noticesPostBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
    noticesEmpty:   { alignItems: 'center', paddingVertical: 40 },

    // ── Kapwa tab (barangay) ────────────────────────
    kapwaBtn:       { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, paddingVertical: 12 },
    kapwaBtnText:   { color: '#fff', fontWeight: '800', fontSize: 13 },

    memberRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 20,
        borderBottomWidth: 1,
    },
    memberAvatar: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#eee',
    },
    memberInfo: {
        flex: 1,
        marginLeft: 14,
    },
    memberName: {
        fontSize: 16,
        fontWeight: 'bold',
    },
    memberRole: {
        fontSize: 13,
        color: '#888',
        marginTop: 2,
    },
    memberChatBtn: {
        width: 38,
        height: 38,
        borderRadius: 19,
        justifyContent: 'center',
        alignItems: 'center',
    },
});