// client/src/components/modals/ChatModal.js
// ⭐️ V17: Badge inner-wrapper fix · Floating refresh button · Reaction serverId · JSX comment crash fix ⭐️

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
    Modal, View, Text, TextInput, FlatList, Image, TouchableWithoutFeedback,
    TouchableOpacity, KeyboardAvoidingView, Platform, Alert, StyleSheet, SafeAreaView, ActivityIndicator, RefreshControl, Keyboard
} from 'react-native';
import { Ionicons } from '@expo/vector-icons'; 
import * as ImagePicker from 'expo-image-picker'; 
import * as FileSystem from 'expo-file-system'; 
import * as MediaLibrary from 'expo-media-library'; 
import * as Location from 'expo-location'; 
import * as DocumentPicker from 'expo-document-picker'; 
import { useAppStore } from '../../store/useAppStore';
import { chatService } from '../../store/chatService';
import * as Data from '../../constants/data';

const EMOJI_LIST = ['❤️', '😂', '👏', '😢', '😍', '👍', '👎', '🎉', '💯', '🥰', '🙏'];

const MessageBubble = React.memo(({ message, chatId, isMyMessage, isDark, onLongPress, onImagePress, isReactionOpen, onToggleReactions, onUserPress, onOpenNativeKeyboard, localReactions, onAddLocalReaction }) => {
    const attachmentUrl = message.attachmentUrl || message.imageUrl || message.image || message.fileUrl;
    const otherAvatar = message.sender?.avatarUrl || message.sender?.avatar;

    let lastTap = useRef(0);
    let tapTimer = useRef(null);

    // ✅ REACTION FIX: use serverId (DB id) not clientId (UUID pre-confirmation)
    const messageDbId = message.serverId || message.id;

    const handlePress = () => {
        const now = Date.now();
        if (now - lastTap.current < 300) {
            clearTimeout(tapTimer.current);
            onAddLocalReaction('❤️'); 
            chatService.addReaction(messageDbId, '❤️', chatId); 
            if (isReactionOpen) onToggleReactions();
        } else {
            tapTimer.current = setTimeout(() => {
                onToggleReactions();
            }, 300);
        }
        lastTap.current = now;
    };

    // ✅ Guard: reactions can be null/object/undefined — always ensure Array
    const dbReactions = Array.isArray(message.reactions) ? message.reactions : [];
    const allEmojis = [
        ...dbReactions.map(r => r.emoji || r.reaction || (typeof r === 'string' ? r : null)),
        ...localReactions
    ].filter(Boolean);
    const uniqueEmojis = [...new Set(allEmojis)];
    const hasReactions = uniqueEmojis.length > 0;

    const renderReactions = () => {
        if (!hasReactions) return null;

        return (
            <View style={[localStyles.reactionsBadge, isMyMessage ? { right: 10 } : { left: 10 }, { backgroundColor: isDark ? '#333' : '#fff' }]}>
                <Text style={{ fontSize: 12 }}>{uniqueEmojis.slice(0, 3).join('')}</Text>
                {allEmojis.length > 1 && (
                    <Text style={{ fontSize: 11, marginLeft: 3, color: isDark ? '#ccc' : '#666', fontWeight: '800' }}>{allEmojis.length}</Text>
                )}
            </View>
        );
    };

    return (
        <View style={{ marginBottom: 18 }}>
            {isReactionOpen && (
                <View style={[localStyles.floatingReactions, isMyMessage ? { right: 20 } : { left: 45 }, { backgroundColor: isDark ? '#2C2C2E' : '#fff' }]}>
                    {EMOJI_LIST.map(emj => (
                        <TouchableOpacity key={emj} style={localStyles.emojiBtn} onPress={() => { 
                            onAddLocalReaction(emj); 
                            chatService.addReaction(messageDbId, emj, chatId); 
                            onToggleReactions(); 
                        }}>
                            <Text style={{ fontSize: 26 }}>{emj}</Text>
                        </TouchableOpacity>
                    ))}
                    <TouchableOpacity style={localStyles.emojiBtn} onPress={() => {
                        onToggleReactions();
                        onOpenNativeKeyboard(message); 
                    }}>
                        <View style={[localStyles.nativeEmojiPlus, { backgroundColor: isDark ? '#444' : '#E5E5EA' }]}>
                            <Ionicons name="add" size={24} color={isDark ? '#fff' : '#555'} />
                        </View>
                    </TouchableOpacity>
                </View>
            )}

            <View style={[localStyles.chatMessageRow, isMyMessage ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
                {!isMyMessage && (
                    <TouchableOpacity onPress={() => onUserPress && onUserPress(message.sender)}>
                        <Image source={{ uri: otherAvatar || 'https://via.placeholder.com/150' }} style={localStyles.messageAvatar} />
                    </TouchableOpacity>
                )}

                <View style={{ maxWidth: '78%' }}>
                    {/* ✅ BADGE FIX: inner wrapper = badge positions relative to BUBBLE only, not to timestamp row */}
                    <View>
                        <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={handlePress}
                            onLongPress={() => { 
                                if (isReactionOpen) onToggleReactions();
                                onLongPress(message);
                            }}
                            delayLongPress={300}
                            style={[
                                localStyles.chatBubble, 
                                isMyMessage ? localStyles.chatBubbleUser : [localStyles.chatBubbleThem, { backgroundColor: isDark ? '#2C2C2E' : '#F0F2F5' }]
                            ]}
                        >
                            {message.replyTo && (
                                <View style={[localStyles.replyQuote, { borderLeftColor: isMyMessage ? 'rgba(255,255,255,0.7)' : Data.brand.blue }]}>
                                    <Text style={[localStyles.replyQuoteAuthor, { color: isMyMessage ? '#fff' : Data.brand.blue }]} numberOfLines={1}>
                                        {message.replyTo.sender?.name || message.replyTo.sender?.username || 'Message'}
                                    </Text>
                                    <Text style={[localStyles.replyQuoteText, { color: isMyMessage ? 'rgba(255,255,255,0.8)' : '#666' }]} numberOfLines={2}>
                                        {message.replyTo.text || message.replyTo.body || '↩ Original message'}
                                    </Text>
                                </View>
                            )}

                            {attachmentUrl && typeof attachmentUrl === 'string' && (
                                <TouchableOpacity onPress={() => onImagePress(attachmentUrl)} activeOpacity={0.9}>
                                    <Image source={{ uri: attachmentUrl }} style={[localStyles.attachmentImage, { marginBottom: (message.text || message.body) ? 8 : 0 }]} />
                                </TouchableOpacity>
                            )}

                            {(message.text || message.body) ? (
                                <Text style={[isMyMessage ? localStyles.chatBubbleTextUser : [localStyles.chatBubbleTextThem, { color: isDark ? '#fff' : Data.brand.ink }]]}>
                                    {message.text || message.body}
                                </Text>
                            ) : null}
                        </TouchableOpacity>

                        {/* Badge is now absolute relative to bubble wrapper — sits on bubble bottom edge, never on timestamp */}
                        {renderReactions()}
                    </View>

                    {/* ✅ BADGE FIX: marginTop:12 gives 2px gap below the badge (badge overhangs 14px, metaRow.marginTop=4 + text.marginTop=12 = 16px total) */}
                    <View style={[localStyles.metaRow, isMyMessage ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
                        <Text style={{ fontSize: 10, color: '#999', marginTop: hasReactions ? 12 : 4, marginHorizontal: 4, fontWeight: '500' }}>
                            {new Date(message.time || message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {message.edited ? ' · edited' : ''}
                        </Text>
                    </View>
                </View>
            </View>
        </View>
    );
});

const isUUIDv4 = (s) => typeof s === 'string' && s.length === 36 && s.split('-').length === 5;

export default function ChatModal() {
    const { 
      currentChatId, chatHistory, chatMetadata, closeChat, sendChatMessage, 
      deleteChatMessage, editChatMessage, clearChatHistory, user,
      groups, userSettings, userCache, setProfilePeekUser,
      startCall 
    } = useAppStore(state => ({
      currentChatId: state.currentChatId, 
      chatHistory: state.chatHistory[state.currentChatId] || [], 
      chatMetadata: state.chatMetadata,
      closeChat: state.closeChat, 
      sendChatMessage: state.sendChatMessage, 
      deleteChatMessage: state.deleteChatMessage, 
      editChatMessage: state.editChatMessage, 
      clearChatHistory: state.clearChatHistory, 
      user: state.user,
      groups: state.groups, 
      userSettings: state.userSettings,
      userCache: state.userCache,
      setProfilePeekUser: state.setProfilePeekUser,
      startCall: state.startCall
    }));
    
    const isDark = userSettings?.darkMode === true; 
    const [chatInput, setChatInput] = useState("");
    const [inputHeight, setInputHeight] = useState(40); 
    const [editingMessageId, setEditingMessageId] = useState(null);
    const [replyingTo, setReplyingTo] = useState(null); 
    const [attachmentUri, setAttachmentUri] = useState(null); 
    const [viewingImage, setViewingImage] = useState(null); 
    const [isSavingImage, setIsSavingImage] = useState(false);
    
    const [reactionBarId, setReactionBarId] = useState(null);
    const [localReactionsMap, setLocalReactionsMap] = useState({}); // keyed by "chatId:msgId"
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isNearBottom, setIsNearBottom] = useState(true); // ✅ REFRESH UX: floating button control
    const [showActionMenu, setShowActionMenu] = useState(false);
    const [selectedMessage, setSelectedMessage] = useState(null);
    const [showNukeMenu, setShowNukeMenu] = useState(false); 
    const [isFetchingLocation, setIsFetchingLocation] = useState(false);
    const [activeEmojiMessage, setActiveEmojiMessage] = useState(null);

    const flatListRef = useRef();
    const textInputRef = useRef(null); 
    const hiddenGlobalInputRef = useRef(null);

    const safeChatId = useMemo(() => String(currentChatId || ''), [currentChatId]);
    // [FIX] Removed isMikeChat — a leftover debug/demo gate that silently
    // disabled the text input (`editable={!isMikeChat}`) and blocked sending
    // (`if (canSend && !isMikeChat)`) for ANY chat whose ID contained the
    // substring "mike" (case-insensitive). This would have frozen messaging
    // for a real user or group with "mike" anywhere in their id/username —
    // almost certainly leftover from blocking interaction with a demo "Mike"
    // bot account during testing. No legitimate product reason found for
    // this gate anywhere else in the file, so removed entirely.

    // ✅ REFRESH UX: track scroll position to show/hide floating scroll-to-bottom button
    const handleScroll = useCallback((event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        const distanceFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
        setIsNearBottom(distanceFromBottom < 80);
    }, []);

    // ✅ FIX 4: Load full history when opening a chat (fixes "only last message" on entry)
    useEffect(() => {
        if (!safeChatId) return;
        chatService.loadHistory(safeChatId);
    }, [safeChatId]);

    // ✅ FIX 1: Dedicated pull-to-refresh — reloads latest messages, no length guard
    const handleRefresh = useCallback(() => {
        setIsRefreshing(true);
        chatService.loadHistory(safeChatId);
        setTimeout(() => setIsRefreshing(false), 1500);
    }, [safeChatId]);

    // Load-MORE (older messages) — separate from refresh
    const handleLoadMore = useCallback(() => {
        if (isLoadingMore || chatHistory.length < 50) return;
        const oldestMsg = chatHistory[0];
        if (oldestMsg && oldestMsg.id) {
            setIsLoadingMore(true);
            chatService.loadHistory(safeChatId, oldestMsg.id);
            setTimeout(() => setIsLoadingMore(false), 1500);
        }
    }, [isLoadingMore, chatHistory, safeChatId]);

    const closeOverlaysOnly = useCallback(() => {
        setReactionBarId(null);
        setShowActionMenu(false);
        setSelectedMessage(null);
        setShowNukeMenu(false);
    }, []);

    const dismissAll = useCallback(() => {
        closeOverlaysOnly();
        Keyboard.dismiss();
    }, [closeOverlaysOnly]);

    useEffect(() => {
        setChatInput(""); 
        setEditingMessageId(null);
        setReplyingTo(null); 
        setAttachmentUri(null); 
        // ✅ FIX 2: REMOVED setLocalReactionsMap({}) — reactions now keyed by "chatId:msgId"
        // so switching chats doesn't wipe reactions from previous chats
        dismissAll();
    }, [safeChatId, dismissAll]); 

    const chatDetails = useMemo(() => {
        const metadata = chatMetadata?.[safeChatId];
        let title = metadata?.name || metadata?.fallbackName || 'Direct Message';
        let avatar = null;
        let userObj = null;
        let isGroup = metadata && typeof metadata.isDM === 'boolean' ? !metadata.isDM : !isUUIDv4(safeChatId);

        if (isGroup) {
            const group = groups?.find(g => String(g.id) === safeChatId);
            if (group) { title = group.name; avatar = group.imageUrl; }
        } else {
            const parts = safeChatId.split('_');
            const otherPart = parts.find(id => id !== String(user?.id) && id !== user?.username);
            const otherUserObj = userCache?.[otherPart] || userCache?.[metadata?.otherUserId];
            if (otherUserObj) {
                title = otherUserObj.name || otherUserObj.username;
                avatar = otherUserObj.avatarUrl;
                userObj = otherUserObj;
            } else if (otherPart) {
                title = otherPart;
                userObj = { id: otherPart, username: otherPart };
            }
        }
        return { title, avatar, isGroup, userObj };
    }, [safeChatId, chatMetadata, groups, user?.id, user?.username, userCache]);

    // ⭐️ ENTERPRISE FIX: Data-Driven Call handling. No UI mutations here!
    const handleStartCall = async (isVideo) => {
        if (!chatDetails.userObj?.id) return Alert.alert('Error', 'Cannot call this user.');
        try {
            await startCall(chatDetails.userObj.id, isVideo);
        } catch (e) {
            Alert.alert('Call Failed', e.message);
        }
    };

    const handlePickGallery = async () => {
        closeOverlaysOnly();
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') return Alert.alert('Permission Denied', 'Camera roll permissions are required.');
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.8 });
        if (!result.canceled && result.assets) setAttachmentUri(result.assets[0].uri);
    };

    const handleOpenCamera = async () => {
        closeOverlaysOnly();
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') return Alert.alert('Permission Denied', 'Camera permissions are required.');
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
        if (!result.canceled && result.assets) setAttachmentUri(result.assets[0].uri);
    };

    const handleSendLocation = async () => {
        closeOverlaysOnly();
        setIsFetchingLocation(true);
        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                setIsFetchingLocation(false);
                return Alert.alert('Permission Denied', 'Location permissions are required.');
            }
            const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
            const googleMapsLink = `📍 Location Shared: https://www.google.com/maps/search/?api=1&query=${loc.coords.latitude},${loc.coords.longitude}`;
            sendChatMessage(googleMapsLink, { replyToId: null, attachmentUri: null });
        } catch (error) {
            Alert.alert('Error', 'Could not get location. Make sure GPS is enabled.');
        } finally {
            setIsFetchingLocation(false);
        }
    };

    const handlePickDocument = async () => {
        closeOverlaysOnly();
        try {
            const result = await DocumentPicker.getDocumentAsync({ type: '*/*' });
            if (!result.canceled && result.assets) setAttachmentUri(result.assets[0].uri);
        } catch (error) {
            Alert.alert('Error', 'Could not pick document.');
        }
    };

    const handleSend = useCallback(() => {
      const canSend = chatInput.trim() || attachmentUri;
      if (canSend) { 
        if (editingMessageId) {
            editChatMessage(editingMessageId, chatInput.trim());
            setEditingMessageId(null); 
        } else {
            sendChatMessage(chatInput.trim(), { replyToId: replyingTo?.id, attachmentUri });
            setReplyingTo(null);
            setAttachmentUri(null); 
            closeOverlaysOnly();
        }
        setChatInput(""); 
        setInputHeight(40); 
      }
    }, [chatInput, attachmentUri, editingMessageId, editChatMessage, sendChatMessage, replyingTo, closeOverlaysOnly]);
    
    const handleSendLikeMessage = useCallback(() => {
        sendChatMessage('👍', { replyToId: null, attachmentUri: null });
        dismissAll();
    }, [sendChatMessage, dismissAll]);

    const handleSaveImageToGallery = useCallback(async (url) => {
        if (!url) return;
        setIsSavingImage(true);
        try {
            const { status } = await MediaLibrary.requestPermissionsAsync();
            if (status !== 'granted') return Alert.alert('Permission Needed', 'We need access to your gallery to save images.');
            let fileUri = url;
            if (url.startsWith('http')) {
                const filename = url.split('/').pop().split('?')[0] || `kliq_img_${Date.now()}.jpg`;
                const localPath = `${FileSystem.documentDirectory}${filename}`;
                const downloaded = await FileSystem.downloadAsync(url, localPath);
                fileUri = downloaded.uri;
            }
            await MediaLibrary.saveToLibraryAsync(fileUri);
            Alert.alert('Success ✅', 'Image saved to your gallery!');
        } catch (err) {
            Alert.alert('Error', 'Could not save the image. Try again.');
        } finally {
            setIsSavingImage(false);
        }
    }, []);

    const handleGlobalEmojiInput = (text) => {
        const emojiRegex = /[\p{Extended_Pictographic}]/u;
        if (emojiRegex.test(text) && activeEmojiMessage) {
            const onlyEmoji = text.match(emojiRegex)[0];
            setLocalReactionsMap(prev => ({
                ...prev, [activeEmojiMessage.id]: [...(prev[activeEmojiMessage.id] || []), onlyEmoji]
            }));
            chatService.addReaction(activeEmojiMessage.id, onlyEmoji, safeChatId);
        }
        hiddenGlobalInputRef.current?.clear();
        Keyboard.dismiss();
        setActiveEmojiMessage(null);
    };

    if (!currentChatId) return null;
    const isSendDisabled = !chatInput.trim() && !attachmentUri;

    return (
      <Modal visible={!!currentChatId} animationType="slide" onRequestClose={closeChat}>
        <SafeAreaView style={[localStyles.safeArea, { backgroundColor: isDark ? '#000' : '#fff' }]}>
            <KeyboardAvoidingView style={localStyles.keyboardContainer} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                <TouchableWithoutFeedback onPress={dismissAll}>
                    <View style={localStyles.container}> 
                        
                        {/* ⭐️ Header - Geometric Absolute Centering ⭐️ */}
                        <View style={[localStyles.modalHeader, { backgroundColor: isDark ? '#000' : '#fff', borderBottomColor: isDark ? '#222' : '#f0f0f0' }]}>
                            
                            {/* Background Absolute Fill for perfect center isolation */}
                            <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', zIndex: 0 }]} pointerEvents="box-none">
                                <TouchableOpacity 
                                    style={localStyles.headerCenterTouch} 
                                    activeOpacity={0.7}
                                    onPress={() => {
                                        if (!chatDetails.isGroup && chatDetails.userObj) setProfilePeekUser(chatDetails.userObj);
                                    }}
                                >
                                    {chatDetails.avatar && <Image source={{ uri: chatDetails.avatar }} style={localStyles.headerCenterAvatar} />}
                                    <View style={{ alignItems: 'center' }}>
                                        <Text style={[localStyles.headerTitle, { color: isDark ? '#fff' : Data.brand.ink }]} numberOfLines={1}>
                                            {chatDetails.title}
                                        </Text>
                                        <Text style={localStyles.headerSubtitle}>
                                            {chatDetails.isGroup ? 'Group Chat' : 'Double tap to ❤️'}
                                        </Text>
                                    </View>
                                </TouchableOpacity>
                            </View>

                            <View style={{ zIndex: 10 }}>
                                <TouchableOpacity onPress={closeChat} style={localStyles.headerIcon}> 
                                    <Ionicons name="chevron-back" size={24} color={isDark ? '#fff' : Data.brand.ink} /> 
                                </TouchableOpacity>
                            </View>
                            
                            <View style={{ flexDirection: 'row', alignItems: 'center', zIndex: 10 }}>
                                {!chatDetails.isGroup && (
                                    <>
                                        <TouchableOpacity onPress={() => handleStartCall(false)} style={localStyles.headerActionIcon}>
                                            <Ionicons name="call-outline" size={20} color={Data.brand.blue} />
                                        </TouchableOpacity>
                                        <TouchableOpacity onPress={() => handleStartCall(true)} style={localStyles.headerActionIcon}>
                                            <Ionicons name="videocam-outline" size={24} color={Data.brand.blue} />
                                        </TouchableOpacity>
                                    </>
                                )}
                                <TouchableOpacity onPress={() => setShowNukeMenu(true)} style={[localStyles.headerActionIcon, { marginLeft: 8 }]}> 
                                    <Ionicons name="trash-outline" size={22} color={Data.brand.red} /> 
                                </TouchableOpacity>
                            </View>
                        </View>

                        <TextInput 
                            ref={hiddenGlobalInputRef} 
                            style={{ position: 'absolute', top: -1000, left: -1000 }} 
                            onChangeText={handleGlobalEmojiInput}
                            autoCorrect={false}
                            maxLength={2}
                        />

                        {/* Chat content */}
                        <View style={localStyles.chatContentArea}> 
                            <FlatList
                                ref={flatListRef}
                                data={chatHistory}
                                keyExtractor={(item) => String(item.id)}
                                refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} tintColor={Data.brand.blue} />}
                                onScroll={handleScroll}
                                scrollEventThrottle={150}
                                onScrollBeginDrag={dismissAll}
                                renderItem={({ item }) => {
                                    const enriched = (item.replyToId && !item.replyTo) ? { ...item, replyTo: chatHistory.find(m => String(m.id) === String(item.replyToId) || String(m.clientId) === String(item.replyToId)) || null } : item;
                                    const reactionKey = `${safeChatId}:${item.id}`;
                                    return (
                                        <MessageBubble 
                                            message={enriched} 
                                            chatId={safeChatId} 
                                            isMyMessage={String(enriched.sender?.id) === String(user?.id)} 
                                            isDark={isDark} 
                                            localReactions={localReactionsMap[reactionKey] || []} 
                                            onAddLocalReaction={(emj) => setLocalReactionsMap(prev => ({ ...prev, [reactionKey]: [...(prev[reactionKey] || []), emj] }))}
                                            onLongPress={setSelectedMessage} 
                                            onImagePress={setViewingImage}
                                            isReactionOpen={reactionBarId === item.id} 
                                            onToggleReactions={() => {
                                                closeOverlaysOnly();
                                                setReactionBarId(reactionBarId === item.id ? null : item.id);
                                            }} 
                                            onUserPress={setProfilePeekUser} 
                                            onOpenNativeKeyboard={(msg) => {
                                                setActiveEmojiMessage(msg);
                                                hiddenGlobalInputRef.current?.focus();
                                            }}
                                        />
                                    );
                                }}
                                contentContainerStyle={{ paddingVertical: 15 }}
                                keyboardShouldPersistTaps="handled"
                                onContentSizeChange={() => { if (!isLoadingMore && !isRefreshing) flatListRef.current?.scrollToEnd({ animated: true }); }}
                            />

                            {/* ✅ REFRESH UX: Floating button — always reachable, no need to scroll to top */}
                            {!isNearBottom && (
                                <TouchableOpacity
                                    style={[localStyles.scrollToBottomBtn, { backgroundColor: Data.brand.blue }]}
                                    onPress={() => {
                                        flatListRef.current?.scrollToEnd({ animated: true });
                                        handleRefresh();
                                    }}
                                    activeOpacity={0.85}
                                >
                                    <Ionicons name="chevron-down" size={18} color="#fff" />
                                </TouchableOpacity>
                            )}
                        </View>
                        
                        {showActionMenu && (
                            <View style={[localStyles.actionMenu, { backgroundColor: isDark ? '#1C1C1E' : '#fff' }]}>
                                <TouchableOpacity style={localStyles.actionBtn} onPress={handleOpenCamera}>
                                    <View style={[localStyles.actionIconBg, { backgroundColor: '#FF2D55' }]}><Ionicons name="camera" size={24} color="#fff" /></View>
                                    <Text style={[localStyles.actionText, { color: isDark ? '#fff' : '#333' }]}>Camera</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={localStyles.actionBtn} onPress={handlePickGallery}>
                                    <View style={[localStyles.actionIconBg, { backgroundColor: '#5856D6' }]}><Ionicons name="image" size={24} color="#fff" /></View>
                                    <Text style={[localStyles.actionText, { color: isDark ? '#fff' : '#333' }]}>Gallery</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={localStyles.actionBtn} onPress={handlePickDocument}>
                                    <View style={[localStyles.actionIconBg, { backgroundColor: '#007AFF' }]}><Ionicons name="document-text" size={24} color="#fff" /></View>
                                    <Text style={[localStyles.actionText, { color: isDark ? '#fff' : '#333' }]}>File</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={localStyles.actionBtn} onPress={handleSendLocation} disabled={isFetchingLocation}>
                                    <View style={[localStyles.actionIconBg, { backgroundColor: '#34C759' }]}>
                                        {isFetchingLocation ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="location" size={24} color="#fff" />}
                                    </View>
                                    <Text style={[localStyles.actionText, { color: isDark ? '#fff' : '#333' }]}>Location</Text>
                                </TouchableOpacity>
                            </View>
                        )}

                        {replyingTo && (
                            <View style={[localStyles.editingBar, { backgroundColor: isDark ? '#1C1C1E' : '#F0F2F5' }]}>
                                <Text style={[localStyles.editingText, { color: isDark ? '#ccc' : '#444', flex: 1 }]} numberOfLines={1}>
                                    ↩ Replying to {String(replyingTo.sender?.id) === String(user?.id) ? 'yourself' : (replyingTo.sender?.name || replyingTo.sender?.username || 'message')}
                                </Text>
                                <TouchableOpacity onPress={() => setReplyingTo(null)}><Ionicons name="close-circle" size={22} color="#999" /></TouchableOpacity>
                            </View>
                        )}

                        {attachmentUri && (
                            <View style={[localStyles.attachmentPreviewBanner, { backgroundColor: isDark ? '#1C1C1E' : '#F0F2F5' }]}>
                                <Image source={{ uri: attachmentUri }} style={localStyles.previewImage} />
                                <Text style={{ fontSize: 14, fontWeight: '600', color: isDark ? '#fff' : Data.brand.ink, flex: 1 }}>File Attached</Text>
                                <TouchableOpacity onPress={() => setAttachmentUri(null)} style={{ padding: 5 }}>
                                    <Ionicons name="close-circle" size={26} color={Data.brand.red} />
                                </TouchableOpacity>
                            </View>
                        )}

                        <View style={[localStyles.inputAreaContainer, { backgroundColor: isDark ? '#000' : '#fff' }]}>
                            <View style={[localStyles.floatingInputWrapper, { backgroundColor: isDark ? '#1C1C1E' : '#F0F2F5', borderColor: isDark ? '#333' : '#E5E5EA' }]}>
                                
                                <TouchableOpacity onPress={() => { Keyboard.dismiss(); setReactionBarId(null); setShowActionMenu(!showActionMenu); }} style={localStyles.modernAttachBtn}>
                                    <Ionicons name={showActionMenu ? "close" : "add"} size={26} color={showActionMenu ? Data.brand.red : '#888'} />
                                </TouchableOpacity>

                                {/* ⭐️ Fixed: Focus only dismisses overlays, DOES NOT dismiss keyboard! */}
                                <TextInput 
                                    ref={textInputRef} placeholder="Message..." placeholderTextColor="#999" 
                                    style={[localStyles.textInput, { color: isDark ? '#fff' : '#000' }]} 
                                    value={chatInput} onChangeText={setChatInput} multiline={true} 
                                    onContentSizeChange={(e) => setInputHeight(e.nativeEvent.contentSize.height)} 
                                    onFocus={closeOverlaysOnly} 
                                />
                                
                                {chatInput.trim() || attachmentUri ? (
                                    <TouchableOpacity style={localStyles.modernSendBtn} onPress={handleSend} disabled={isSendDisabled}>
                                        <Ionicons name={editingMessageId ? "checkmark" : "arrow-up"} size={20} color="#fff" />
                                    </TouchableOpacity>
                                ) : (
                                    <TouchableOpacity style={localStyles.modernLikeBtn} onPress={handleSendLikeMessage}>
                                        <Ionicons name="thumbs-up" size={26} color={Data.brand.blue} />
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>
                    </View>
                </TouchableWithoutFeedback>
            </KeyboardAvoidingView>
            
            {/* Action Menu overlay - Click outside dismisses perfectly */}
            {selectedMessage && (
                <TouchableOpacity style={localStyles.overlayScreen} activeOpacity={1} onPress={dismissAll}>
                    <TouchableOpacity activeOpacity={1} onPress={(e) => e.stopPropagation()} style={[localStyles.customActionBox, { backgroundColor: isDark ? '#1C1C1E' : '#fff' }]}>
                        <TouchableOpacity style={localStyles.customActionBtn} onPress={() => { setReplyingTo(selectedMessage); dismissAll(); setTimeout(() => textInputRef.current?.focus(), 100); }}>
                            <Ionicons name="return-up-back" size={24} color={isDark ? '#fff' : Data.brand.ink} />
                            <Text style={[localStyles.customActionText, { color: isDark ? '#fff' : Data.brand.ink }]}>Reply</Text>
                        </TouchableOpacity>

                        {String(selectedMessage.sender?.id) === String(user?.id) && (
                            <>
                                <View style={[localStyles.divider, { backgroundColor: isDark ? '#333' : '#F0F0F0' }]} />
                                <TouchableOpacity style={localStyles.customActionBtn} onPress={() => { setChatInput(selectedMessage.text || selectedMessage.body || ''); setEditingMessageId(selectedMessage.id); dismissAll(); setTimeout(() => textInputRef.current?.focus(), 100); }}>
                                    <Ionicons name="pencil" size={24} color={isDark ? '#fff' : Data.brand.ink} />
                                    <Text style={[localStyles.customActionText, { color: isDark ? '#fff' : Data.brand.ink }]}>Edit Message</Text>
                                </TouchableOpacity>
                                
                                <View style={[localStyles.divider, { backgroundColor: isDark ? '#333' : '#F0F0F0' }]} />
                                <TouchableOpacity style={localStyles.customActionBtn} onPress={() => { deleteChatMessage(selectedMessage.id, true); dismissAll(); }}>
                                    <Ionicons name="trash-outline" size={24} color={Data.brand.red} />
                                    <Text style={[localStyles.customActionText, { color: Data.brand.red }]}>Unsend (For Everyone)</Text>
                                </TouchableOpacity>
                            </>
                        )}
                        <View style={[localStyles.divider, { backgroundColor: isDark ? '#333' : '#F0F0F0' }]} />
                        <TouchableOpacity style={localStyles.customActionBtn} onPress={() => { deleteChatMessage(selectedMessage.id, false); dismissAll(); }}>
                            <Ionicons name="trash" size={24} color={Data.brand.red} />
                            <Text style={[localStyles.customActionText, { color: Data.brand.red }]}>Delete (For Me)</Text>
                        </TouchableOpacity>
                    </TouchableOpacity>
                </TouchableOpacity>
            )}

            {showNukeMenu && (
                <TouchableOpacity style={localStyles.overlayScreen} activeOpacity={1} onPress={dismissAll}>
                    <TouchableOpacity activeOpacity={1} onPress={(e) => e.stopPropagation()} style={[localStyles.customActionBox, { backgroundColor: isDark ? '#1C1C1E' : '#fff' }]}>
                        <View style={{ padding: 20, alignItems: 'center' }}>
                            <Ionicons name="trash-bin" size={40} color={Data.brand.red} style={{ marginBottom: 10 }} />
                            <Text style={{ fontSize: 18, fontWeight: 'bold', color: isDark ? '#fff' : Data.brand.ink, marginBottom: 8 }}>Delete Chat</Text>
                            <Text style={{ fontSize: 14, color: '#888', textAlign: 'center', paddingHorizontal: 10 }}>Do you want to clear this chat for you, or nuke it for everyone?</Text>
                        </View>
                        
                        <View style={[localStyles.divider, { backgroundColor: isDark ? '#333' : '#F0F0F0' }]} />
                        <TouchableOpacity style={localStyles.customActionBtn} onPress={() => { clearChatHistory(safeChatId); closeChat(); }}>
                            <Ionicons name="person-outline" size={24} color={isDark ? '#fff' : Data.brand.ink} />
                            <Text style={[localStyles.customActionText, { color: isDark ? '#fff' : Data.brand.ink }]}>Clear For Me</Text>
                        </TouchableOpacity>

                        <View style={[localStyles.divider, { backgroundColor: isDark ? '#333' : '#F0F0F0' }]} />
                        <TouchableOpacity style={localStyles.customActionBtn} onPress={() => { 
                            chatService.emit('deleteChatForEveryone', { chatId: safeChatId });
                            clearChatHistory(safeChatId);
                            closeChat();
                        }}>
                            <Ionicons name="warning" size={24} color={Data.brand.red} />
                            <Text style={[localStyles.customActionText, { color: Data.brand.red, fontWeight: '700' }]}>Nuke For EVERYONE</Text>
                        </TouchableOpacity>
                    </TouchableOpacity>
                </TouchableOpacity>
            )}

            <Modal visible={!!viewingImage} transparent={true} animationType="fade" onRequestClose={() => setViewingImage(null)}>
                <View style={localStyles.fullScreenViewer}>
                    <SafeAreaView style={localStyles.viewerHeader}>
                        <TouchableOpacity onPress={() => setViewingImage(null)} style={localStyles.viewerIconBtn}>
                            <Ionicons name="close" size={30} color="#fff" />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleSaveImageToGallery(viewingImage)} style={localStyles.viewerIconBtn} disabled={isSavingImage}>
                            {isSavingImage ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="download-outline" size={30} color="#fff" />}
                        </TouchableOpacity>
                    </SafeAreaView>
                    {viewingImage && <Image source={{ uri: viewingImage }} style={localStyles.fullScreenImage} />}
                </View>
            </Modal>
        </SafeAreaView>
      </Modal>
    );
}

const localStyles = StyleSheet.create({
    safeArea: { flex: 1 },
    keyboardContainer: { flex: 1 },
    container: { flex: 1, justifyContent: 'flex-end' },
    
    modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingTop: Platform.OS === 'ios' ? 10 : 15, paddingBottom: 10, borderBottomWidth: 1, minHeight: 65, position: 'relative' },
    headerCenterTouch: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
    headerSide: { flexDirection: 'row', alignItems: 'center', zIndex: 10 },
    headerCenterAvatar: { width: 28, height: 28, borderRadius: 14, marginBottom: 2 },
    headerTitle: { fontSize: 14, fontWeight: '800' },
    headerSubtitle: { fontSize: 10, color: '#888', fontWeight: '500' },
    headerIcon: { padding: 8 },
    headerActionIcon: { padding: 8, marginLeft: 2 },

    chatContentArea: { flex: 1 },
    
    chatMessageRow: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12 },
    messageAvatar: { width: 30, height: 30, borderRadius: 15, marginRight: 8, marginBottom: 4 },
    chatBubble: { paddingVertical: 12, paddingHorizontal: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 2, elevation: 2, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
    chatBubbleUser: { backgroundColor: Data.brand.blue, borderBottomLeftRadius: 22, borderBottomRightRadius: 6 },
    chatBubbleThem: { borderBottomRightRadius: 22, borderBottomLeftRadius: 6 },
    chatBubbleTextUser: { color: '#fff', fontSize: 16, lineHeight: 22 },
    chatBubbleTextThem: { fontSize: 16, lineHeight: 22 },
    attachmentImage: { width: 220, height: 280, borderRadius: 18, resizeMode: 'cover' },
    metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    
    reactionsBadge: { position: 'absolute', bottom: -14, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 15, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4, elevation: 4, borderWidth: 1, borderColor: '#eee' },

    // ✅ REFRESH UX: floating scroll-to-bottom + refresh button
    scrollToBottomBtn: { position: 'absolute', right: 16, bottom: 12, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 5, elevation: 6, zIndex: 50 },

    // Reply quote styles
    replyQuote: { borderLeftWidth: 3, paddingLeft: 8, marginBottom: 6, borderRadius: 4 },
    replyQuoteAuthor: { fontSize: 11, fontWeight: '700', marginBottom: 2 },
    replyQuoteText: { fontSize: 12, lineHeight: 16 },

    editingBar: { paddingHorizontal: 20, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
    editingText: { fontSize: 14, fontWeight: '600' },
    attachmentPreviewBanner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
    previewImage: { width: 50, height: 50, borderRadius: 12, marginRight: 15 },
    
    actionMenu: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 25, borderTopLeftRadius: 24, borderTopRightRadius: 24, shadowColor: '#000', shadowOffset: { width: 0, height: -3 }, shadowOpacity: 0.1, shadowRadius: 10, elevation: 15 },
    actionBtn: { alignItems: 'center', justifyContent: 'center' },
    actionIconBg: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.2, shadowRadius: 5, elevation: 5 },
    actionText: { fontSize: 13, fontWeight: '600' },

    inputAreaContainer: { paddingHorizontal: 15, paddingTop: 10, paddingBottom: Platform.OS === 'ios' ? 25 : 15 },
    floatingInputWrapper: { flexDirection: 'row', alignItems: 'flex-end', borderRadius: 30, paddingHorizontal: 8, paddingVertical: 6, borderWidth: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 5, elevation: 2 },
    modernAttachBtn: { padding: 6, justifyContent: 'center', alignItems: 'center' },
    textInput: { flex: 1, fontSize: 16, lineHeight: 22, maxHeight: 100, minHeight: 36, paddingHorizontal: 10, paddingTop: Platform.OS === 'ios' ? 10 : 8 },
    modernSendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: Data.brand.blue, justifyContent: 'center', alignItems: 'center', marginLeft: 5 },
    modernLikeBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center', marginLeft: 5 },
    
    floatingReactions: { position: 'absolute', bottom: '100%', marginBottom: 8, zIndex: 100, borderRadius: 24, padding: 10, width: 260, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.25, shadowRadius: 10, elevation: 8 },
    emojiBtn: { width: 38, height: 38, justifyContent: 'center', alignItems: 'center', margin: 3 },
    nativeEmojiPlus: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },

    overlayScreen: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', zIndex: 999 },
    customActionBox: { width: 300, borderRadius: 24, paddingVertical: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.3, shadowRadius: 20, elevation: 15 },
    customActionBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 25 },
    customActionText: { fontSize: 17, fontWeight: '600', marginLeft: 18 },
    divider: { height: 1, width: '100%' },

    fullScreenViewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center' },
    viewerHeader: { position: 'absolute', top: 0, width: '100%', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: Platform.OS === 'ios' ? 50 : 20, zIndex: 10 },
    viewerIconBtn: { padding: 12, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 30 },
    fullScreenImage: { width: '100%', height: '80%', resizeMode: 'contain' },
});