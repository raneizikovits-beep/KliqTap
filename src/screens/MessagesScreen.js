// client/src/screens/MessagesScreen.js
// ⭐️ V14 ENTERPRISE: Refactored Call Handling & Symmetrical Tabs ⭐️

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, FlatList, RefreshControl, StyleSheet, Text, TextInput,
  TouchableOpacity, View, Image, SafeAreaView, Platform, Modal, ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Data from '../constants/data';
import { useAppStore } from '../store/useAppStore';
import { useScrollToTop } from '../hooks/useScrollToTop';

const formatTime = (isoString) => {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1)    return 'Now';
    if (diffMins < 60)   return `${diffMins}m`;
    if (diffDays === 0)  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffDays === 1)  return 'Yesterday';
    if (diffDays < 7)    return date.toLocaleDateString([], { weekday: 'short' });
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch { return ''; }
};

export default function MessagesScreen({ messageTab, setMessageTab, openChat }) {
  const {
    user, refreshAllData, chatHistory, deleteChatConversation, groups,
    userCache = {}, resolveUser, getOtherUserIdInDM, chatMetadata,
    userSettings, startCall,
    // [FIX] Added for the "New Message" picker — searchUsers/startDirectChat
    // already exist and are already proven working (startDirectChat is the
    // same action ProfileScreen.js's "Message" button uses). They just had
    // no UI entry point from this screen until now.
    searchUsers, searchResults = [], isSearchingUsers, startDirectChat,
  } = useAppStore();

  const isDark = userSettings?.darkMode === true;
  const { scrollProps, fab } = useScrollToTop({ isDark });

  // ── New Message picker ────────────────────────────────────────
  const [newMessageOpen, setNewMessageOpen] = useState(false);
  const [newMsgQuery, setNewMsgQuery] = useState('');

  useEffect(() => {
    if (!newMessageOpen) return;
    const t = setTimeout(() => {
      if (searchUsers) searchUsers(newMsgQuery);
    }, 300); // debounced — avoids firing a request on every keystroke
    return () => clearTimeout(t);
  }, [newMsgQuery, newMessageOpen, searchUsers]);

  const closeNewMessage = useCallback(() => {
    setNewMessageOpen(false);
    setNewMsgQuery('');
  }, []);

  const handleSelectNewMessageUser = useCallback((selectedUser) => {
    closeNewMessage();
    if (startDirectChat) startDirectChat(selectedUser);
  }, [closeNewMessage, startDirectChat]);
  const displayName = user?.name || user?.username || 'User';
  const [searchText, setSearchText] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshAllData?.();
    setTimeout(() => setRefreshing(false), 1000);
  }, [refreshAllData]);

  useEffect(() => {
    if (!chatHistory) return;
    Object.keys(chatHistory).forEach(chatId => {
      const otherId = getOtherUserIdInDM?.(chatId);
      if (otherId && resolveUser && !userCache[otherId]) resolveUser(otherId);
    });
  }, [chatHistory, getOtherUserIdInDM]);

  const myId = useMemo(() => user?.id ? String(user.id) : null, [user?.id]);

  // ⭐️ ENTERPRISE FIX: Safe call invocation with try/catch logic.
  const handleCallPress = useCallback(async (targetId, isVideo = false) => {
    if (!targetId) return;
    try {
        if (startCall) {
            await startCall(targetId, isVideo);
        } else {
            Alert.alert("Call Offline", "Call service is currently not connected.");
        }
    } catch (error) {
        Alert.alert("Call Failed", "Could not establish a connection right now.");
    }
  }, [startCall]);

  const conversationList = useMemo(() => {
    if (!chatHistory) return [];
    const convos = [];

    Object.keys(chatHistory).forEach(chatId => {
      const messages = chatHistory[chatId];
      if (!messages || messages.length === 0) return;

      const safeChatId = String(chatId);
      const metadata = chatMetadata?.[safeChatId];

      let displayTitle = null;
      let displayAvatar = null;
      let isGroup;
      let targetUserId = null; 

      if (metadata && typeof metadata.isDM === 'boolean') {
        isGroup = !metadata.isDM;
      } else if (safeChatId.startsWith('dm_')) {
        isGroup = false; 
      } else {
        isGroup = !(safeChatId.length === 36 && safeChatId.split('-').length === 5);
      }

      if (safeChatId.startsWith('post:')) {
        displayTitle = 'Post Comments';
        isGroup = false;
      } else if (!isGroup) {
        let otherId = metadata?.otherUserId || getOtherUserIdInDM?.(chatId);
        if (!otherId && safeChatId.startsWith('dm_')) {
            const parts = safeChatId.split('_');
            if (parts.length >= 3) otherId = parts[1] === myId ? parts[2] : parts[1];
        }
        targetUserId = otherId;

        if (otherId && userCache[otherId]) {
            displayTitle = userCache[otherId].name || userCache[otherId].username || null;
            displayAvatar = userCache[otherId].avatarUrl || null;
        }
        if (!displayTitle && metadata?.name && !metadata.name.startsWith('dm_')) displayTitle = metadata.name;
        if (!displayTitle) {
          const otherUserMsg = messages.find(m => myId && String(m.sender?.id) !== myId);
          if (otherUserMsg?.sender) {
            displayTitle = otherUserMsg.sender.name || otherUserMsg.sender.username || null;
            displayAvatar = otherUserMsg.sender.avatar || otherUserMsg.sender.avatarUrl || displayAvatar;
            targetUserId = otherUserMsg.sender.id;
          }
        }
        if (!displayTitle) displayTitle = 'Private Chat';
      } else {
        const group = groups?.find(g => String(g.id) === safeChatId && g.category !== 'DM');
        if (group) {
          displayTitle = group.name;
          displayAvatar = group.imageUrl || group.image || displayAvatar;
        } else {
          displayTitle = metadata?.name && !metadata.name.startsWith('dm_') ? metadata.name : 'Group Chat';
        }
      }

      const unreadCount = metadata?.unreadCount || 0;
      const lastMsg = messages[messages.length - 1];

      let previewText = lastMsg.body || lastMsg.text || '';
      const type = lastMsg.type?.toLowerCase() || '';
      if (type.includes('video')) previewText = '📹 Video Call';
      else if (type.includes('call') || type === 'voice') previewText = '📞 Voice Call';
      else if (lastMsg.attachmentUrl) previewText = '📷 Image';

      convos.push({
        id: String(lastMsg.id || Date.now()),
        chatId: safeChatId,
        targetUserId: targetUserId, 
        isGroup: isGroup,           
        sender: displayTitle,
        text: previewText,
        time: formatTime(lastMsg.time || lastMsg.createdAt),
        rawTime: lastMsg.time || lastMsg.createdAt || new Date().toISOString(), 
        unread: unreadCount,        
        hasUnread: unreadCount > 0, 
        avatar: displayAvatar || lastMsg.sender?.avatar || lastMsg.sender?.avatarUrl,
      });
    });

    return convos.sort((a, b) => new Date(b.rawTime) - new Date(a.rawTime));
  }, [chatHistory, userCache, groups, getOtherUserIdInDM, chatMetadata, myId]);

  const filteredMessages = useMemo(() => {
    const activeTab = (messageTab === 'messages' || messageTab === 'groups') ? 'groups' : 'direct';
    let items = activeTab === 'groups' ? conversationList.filter(i => i.isGroup) : conversationList.filter(i => !i.isGroup);
    
    if (searchText.trim()) {
      const lower = searchText.toLowerCase();
      items = items.filter(i => i.sender?.toLowerCase().includes(lower) || i.text?.toLowerCase().includes(lower));
    }
    return items;
  }, [conversationList, messageTab, searchText]);

  const handleItemLongPress = useCallback((item) => {
    Alert.alert('Delete Chat', `Are you sure you want to delete the chat with ${item.sender}?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteChatConversation?.(item.chatId) },
    ]);
  }, [deleteChatConversation]);

  // ⭐️ 2 Tabs 50/50 Perfection
  const TABS = [
    { key: 'all', label: 'Direct' },
    { key: 'messages', label: 'Groups' }
  ];

  const renderChatItem = ({ item }) => (
      <TouchableOpacity 
          style={[localStyles.chatRow, { borderBottomColor: isDark ? '#222' : '#F5F6F8' }]}
          activeOpacity={0.7}
          onPress={() => openChat(item.chatId)}
          onLongPress={() => handleItemLongPress(item)}
      >
          <View style={localStyles.avatarContainer}>
              <Image source={{ uri: item.avatar || 'https://via.placeholder.com/150' }} style={localStyles.avatar} />
              {item.hasUnread && <View style={[localStyles.onlineDot, { borderColor: isDark ? '#000' : '#fff' }]} />}
          </View>

          <View style={localStyles.chatDetails}>
              <View style={localStyles.chatHeader}>
                  <Text style={[localStyles.chatName, { color: isDark ? '#fff' : '#111' }, item.hasUnread && localStyles.textBold]} numberOfLines={1}>
                      {item.sender}
                  </Text>
                  <Text style={[localStyles.chatTime, { color: item.hasUnread ? Data.brand.blue : '#999' }, item.hasUnread && localStyles.textBold]}>
                      {item.time}
                  </Text>
              </View>
              
              <View style={localStyles.chatFooter}>
                  <Text style={[localStyles.chatMessagePreview, { color: isDark ? '#aaa' : '#666' }, item.hasUnread && [localStyles.textBold, { color: isDark ? '#fff' : '#111' }]]} numberOfLines={1}>
                      {item.text}
                  </Text>
                  
                  {item.unread > 0 && (
                      <View style={localStyles.unreadBadge}>
                          <Text style={localStyles.unreadBadgeText}>{item.unread}</Text>
                      </View>
                  )}
              </View>
          </View>

          {!item.isGroup && item.targetUserId && (
              <View style={localStyles.elegantCallActions}>
                  <TouchableOpacity style={localStyles.iconBtn} onPress={() => handleCallPress(item.targetUserId, false)}>
                      <Ionicons name="call-outline" size={20} color={isDark ? '#aaa' : '#888'} />
                  </TouchableOpacity>
                  <TouchableOpacity style={localStyles.iconBtn} onPress={() => handleCallPress(item.targetUserId, true)}>
                      <Ionicons name="videocam-outline" size={24} color={isDark ? '#aaa' : '#888'} />
                  </TouchableOpacity>
              </View>
          )}
      </TouchableOpacity>
  );

  const activeTabKey = (messageTab === 'messages' || messageTab === 'groups') ? 'messages' : 'all';

  return (
    <SafeAreaView style={[localStyles.container, { backgroundColor: isDark ? '#000' : '#fff' }]}>
      
      <View style={localStyles.headerArea}>
        <View style={localStyles.headerTopRow}>
          <Text style={[localStyles.headerTitle, { color: isDark ? '#fff' : '#000' }]}>{displayName}</Text>
          <TouchableOpacity
            style={[localStyles.newMsgBtn, { backgroundColor: Data.brand.blue }]}
            onPress={() => setNewMessageOpen(true)}
            accessibilityLabel="New message"
          >
            <Ionicons name="create" size={20} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={[localStyles.searchContainer, { backgroundColor: isDark ? '#1C1C1E' : '#F0F2F5' }]}>
          <Ionicons name="search" size={20} color={isDark ? '#888' : '#999'} />
          <TextInput
            style={[localStyles.searchInput, { color: isDark ? '#fff' : '#000' }]}
            placeholder="Search..."
            placeholderTextColor={isDark ? '#888' : '#999'}
            value={searchText}
            onChangeText={setSearchText}
          />
          {searchText.length > 0 && (
            <TouchableOpacity onPress={() => setSearchText('')}>
              <Ionicons name="close-circle" size={18} color={isDark ? '#888' : '#999'} />
            </TouchableOpacity>
          )}
        </View>

        <View style={[localStyles.tabsContainer, { backgroundColor: isDark ? '#1C1C1E' : '#E5E5EA' }]}>
          {TABS.map(tab => {
              const isActive = activeTabKey === tab.key;
              return (
                  <TouchableOpacity 
                      key={tab.key} 
                      onPress={() => setMessageTab(tab.key)}
                      style={[localStyles.tabBtn, isActive ? [localStyles.tabActive, { backgroundColor: isDark ? '#333' : '#fff' }] : null]}
                  >
                      <Text style={[localStyles.tabText, isActive ? { color: isDark ? '#fff' : '#000', fontWeight: '700' } : { color: '#888' }]}>
                          {tab.label}
                      </Text>
                  </TouchableOpacity>
              )
          })}
        </View>
      </View>

      <FlatList
        {...scrollProps}
        data={filteredMessages}
        keyExtractor={(item, index) => item?.id ? String(item.id) : `chat-${index}`}
        renderItem={renderChatItem}
        ListEmptyComponent={() => (
          <View style={localStyles.emptyState}>
            <Text style={localStyles.emptyIcon}>{activeTabKey === 'messages' ? '👥' : '💬'}</Text>
            <Text style={[localStyles.emptyText, { color: isDark ? '#888' : '#666' }]}>
              {searchText ? 'No results found.' : 'No messages yet. Start a conversation!'}
            </Text>
          </View>
        )}
        contentContainerStyle={localStyles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Data.brand.blue} />}
        showsVerticalScrollIndicator={false}
      />
      {fab}

      {/* [NEW] "New Message" picker — search for a user, tap to start a DM.
          Reuses searchUsers/startDirectChat (already proven in ProfileScreen.js)
          rather than inventing new plumbing. */}
      <Modal visible={newMessageOpen} animationType="slide" transparent onRequestClose={closeNewMessage}>
        <View style={localStyles.newMsgOverlay}>
          <View style={[localStyles.newMsgSheet, { backgroundColor: isDark ? '#121212' : '#fff' }]}>
            <View style={localStyles.newMsgHeader}>
              <Text style={[localStyles.newMsgTitle, { color: isDark ? '#fff' : '#111' }]}>New Message</Text>
              <TouchableOpacity onPress={closeNewMessage} style={localStyles.newMsgCloseBtn} accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={isDark ? '#ccc' : '#666'} />
              </TouchableOpacity>
            </View>

            <View style={[localStyles.newMsgSearchBox, { backgroundColor: isDark ? '#1C1C1E' : '#F1F1F1' }]}>
              <Ionicons name="search" size={18} color={isDark ? '#888' : '#999'} />
              <TextInput
                style={[localStyles.newMsgSearchInput, { color: isDark ? '#fff' : '#111' }]}
                placeholder="Search people..."
                placeholderTextColor={isDark ? '#777' : '#999'}
                value={newMsgQuery}
                onChangeText={setNewMsgQuery}
                autoFocus
                returnKeyType="search"
              />
            </View>

            {isSearchingUsers ? (
              <ActivityIndicator style={{ marginTop: 30 }} color={Data.brand.blue} />
            ) : (
              <FlatList
                data={searchResults}
                keyExtractor={(item) => String(item.id || item._id)}
                keyboardShouldPersistTaps="handled"
                ListEmptyComponent={() => (
                  <Text style={[localStyles.newMsgEmpty, { color: isDark ? '#666' : '#999' }]}>
                    {newMsgQuery.trim().length < 2 ? 'Type at least 2 characters to search.' : 'No people found.'}
                  </Text>
                )}
                renderItem={({ item }) => (
                  <TouchableOpacity style={localStyles.newMsgResultRow} onPress={() => handleSelectNewMessageUser(item)}>
                    <Image
                      source={{ uri: item.avatarUrl || item.avatar || 'https://via.placeholder.com/150' }}
                      style={localStyles.newMsgResultAvatar}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[localStyles.newMsgResultName, { color: isDark ? '#fff' : '#111' }]} numberOfLines={1}>
                        {item.name || item.username || 'User'}
                      </Text>
                      {!!item.username && (
                        <Text style={[localStyles.newMsgResultHandle, { color: isDark ? '#888' : '#999' }]} numberOfLines={1}>
                          @{item.username}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingBottom: 30 }}
              />
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const localStyles = StyleSheet.create({
  newMsgOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  newMsgSheet: { height: '75%', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 16, paddingHorizontal: 16 },
  newMsgHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  newMsgTitle: { fontSize: 18, fontWeight: '800' },
  newMsgCloseBtn: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  newMsgSearchBox: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingHorizontal: 12, height: 42, marginBottom: 14, gap: 8 },
  newMsgSearchInput: { flex: 1, fontSize: 15, height: '100%' },
  newMsgEmpty: { textAlign: 'center', marginTop: 30, fontSize: 14 },
  newMsgResultRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 },
  newMsgResultAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#ccc' },
  newMsgResultName: { fontSize: 15, fontWeight: '700' },
  newMsgResultHandle: { fontSize: 13, marginTop: 2 },
  container: { flex: 1 },
  listContent: { paddingBottom: 100 },
  
  headerArea: { paddingHorizontal: 20, paddingTop: Platform.OS === 'ios' ? 10 : 20, paddingBottom: 10 },
  headerTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  headerTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  newMsgBtn: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 3, elevation: 4 },
  
  searchContainer: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingHorizontal: 15, height: 44, marginBottom: 15 },
  searchInput: { flex: 1, marginLeft: 10, fontSize: 16 },
  
  tabsContainer: { flexDirection: 'row', borderRadius: 10, padding: 4 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  tabActive: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 2, elevation: 2 },
  tabText: { fontSize: 14, fontWeight: '600' },

  chatRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth },
  avatarContainer: { position: 'relative', marginRight: 15 },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#eee' },
  onlineDot: { position: 'absolute', bottom: 2, right: 2, width: 14, height: 14, borderRadius: 7, backgroundColor: '#4CAF50', borderWidth: 2 },
  
  chatDetails: { flex: 1, justifyContent: 'center' },
  chatHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  chatName: { fontSize: 16, fontWeight: '500', flex: 1, marginRight: 10 },
  chatTime: { fontSize: 12 },
  
  chatFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chatMessagePreview: { fontSize: 14, flex: 1, paddingRight: 10 },
  textBold: { fontWeight: '700' },
  
  unreadBadge: { backgroundColor: Data.brand.blue, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, minWidth: 20, alignItems: 'center' },
  unreadBadgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },

  elegantCallActions: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 10 },
  iconBtn: { padding: 4 },

  emptyState: { alignItems: 'center', marginTop: 80 },
  emptyIcon: { fontSize: 50, marginBottom: 15 },
  emptyText: { fontSize: 15, textAlign: 'center' },
});