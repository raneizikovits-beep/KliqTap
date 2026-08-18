// client/src/components/AppModals.js

if (typeof __DEV__ === 'undefined') {
    Object.defineProperty(
        typeof globalThis !== 'undefined' ? globalThis : global,
        '__DEV__',
        { value: process.env.NODE_ENV !== 'production', configurable: true }
    );
}

import React, { memo, useCallback, useMemo, useRef, useEffect, useState } from "react";
import { Modal, View, TouchableOpacity, Image, StyleSheet, SafeAreaView } from "react-native";
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message'; 
import { styles as globalStyles } from '../constants/styles';

// --- Imports from /modals directory ---
import AiModal from './modals/AiModal';
import ChatModal from './modals/ChatModal';
import { PostCreateModal } from './modals/PostCreateModal';
import { GroupCreateModal } from './modals/GroupCreateModal';
import { BarangayCreateModal } from './modals/BarangayCreateModal';
import { PulseCreateModal } from './modals/PulseCreateModal';
import { PostCommentsModal } from './modals/PostCommentsModal';
import { ProfilePeekModal } from './modals/PeekModals';
import { SecondSheet, ThirdSheet, FourthSheet, FifthSheet } from './modals/SheetModals';
import { VideoCallModal, VoiceCallModal, IncomingCallModal } from './modals/CallModals';
import { GroupSettingsModal } from './modals/GroupSettingsModal';
import { LeaderboardModal } from './modals/LeaderboardModal';
import { RadarModal } from './modals/RadarModal';
import LocationPicker from './modals/LocationPicker';
import KliqSparksModal from './modals/KliqSparksModal'; 

import CreateEventSheet from './modals/CreateEventSheet';

// --- Screen Imports ---
import SearchScreen from '../screens/SearchScreen';
import SettingsScreen from '../screens/SettingsScreen';
import SupportScreen from '../screens/SupportScreen';
import SupportSheet from './SupportSheet'; 
import VibeCheckCamera from '../screens/VibeCheckCamera';
import LiveRoom from '../screens/LiveRoomScreen';
import ProfileScreen from '../screens/ProfileScreen';
import CreateTicketModal from './modals/CreateTicketModal'; // [FIX] Switched from CreateTicketScreen — same onClose contract, but adds category triage (auto-prefixes subject with [BUG]/[SAFETY]/etc.) so support requests can be sorted at a glance. CreateTicketScreen.js is now unused; safe to remove once confirmed.
import JournalScreen from '../screens/JournalScreen';

const AppModals = memo(function AppModals({
  aiOpen, setAiOpen, aiThread, isAiLoading, aiInput, setAiInput, handleAiSubmit,
  postCreateOpen, setPostCreateOpen, setPostImageUri, postImageUri, handleImagePick, isPosting, handlePostSubmit,
  groupCreateOpen, setGroupCreateOpen, isCreatingGroup, handleGroupSubmit,
  groupName, setGroupName, groupDesc, setGroupDesc, groupCategory, setGroupCategory,
  groupPrivacy, setGroupPrivacy, groupLocation, setGroupLocation,
  secondSheet, setSecondSheet, thirdSheet, setThirdSheet, fourthSheet, setFourthSheet, fifthSheet, setFifthSheet,
  handleDeepLinkAction, getSearchItems, getIconGrid,
  setCurrentCallId, setVoiceModalOpen, setVideoModalOpen, setIsVibeCheckOpen, setFullScreenImage,
  handleAccountDeletionRequest, handleImagePickForGenericUpload,
  profilePeek, setProfilePeek, groupUpdateOpen, setGroupUpdateOpen, groupModalTab, setGroupModalTab,
  videoModalOpen, voiceModalOpen, currentCallId,
  isVibeCheckOpen, vibeCheckKey,
  pulseCreateOpen, pulseImageUri, isPostingPulse, setPulseCreateOpen, setPulseImageUri, handlePulseSubmit,
  fullScreenImage,
  isAiSpeaking,
  incomingCall,
  onAcceptIncomingCall,
  onDeclineIncomingCall,
  matchModalOpen,       
  setMatchModalOpen,    
}) {

  const callTimeoutRef = useRef(null);

  useEffect(() => {
      return () => {
          if (callTimeoutRef.current) {
              clearTimeout(callTimeoutRef.current);
              callTimeoutRef.current = null;
          }
      };
  }, []);

  const [barangayCreateOpen, setBarangayCreateOpen] = useState(false);

  const scheduleModalOpen = useCallback((setterFn, delay = 350) => {
      if (callTimeoutRef.current) clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = setTimeout(() => {
          callTimeoutRef.current = null;
          setterFn(true);
      }, delay);
  }, []);

  const handleSwitchToVideo = useCallback(() => {
      setVoiceModalOpen(false);
      scheduleModalOpen(setVideoModalOpen);
  }, [setVoiceModalOpen, setVideoModalOpen, scheduleModalOpen]);

  const { isCommentsModalVisible, commentsPostId, commentsPost } = useMemo(() => {
      const isVisible = secondSheet?.source === 'PostComments' || thirdSheet?.source === 'Comments';
      const post = secondSheet?.post || thirdSheet?.post;
      const id = post?.id || secondSheet?.postId || thirdSheet?.postId;
      return { isCommentsModalVisible: isVisible, commentsPostId: id, commentsPost: post };
  }, [secondSheet, thirdSheet]);

  const handleCloseSecondSheet = useCallback(() => setSecondSheet(null), [setSecondSheet]);
  const handleThirdSheetTransition = useCallback((data) => { setThirdSheet(data); setSecondSheet(null); }, [setThirdSheet, setSecondSheet]);
  const handleFourthSheetTransition = useCallback((data) => { setFourthSheet(data); setSecondSheet(null); }, [setFourthSheet, setSecondSheet]);
  const handleFifthSheetTransition = useCallback((data) => { setFifthSheet(data); setSecondSheet(null); }, [setFifthSheet, setSecondSheet]);

  useEffect(() => {
    if (secondSheet?.source === 'CreateGroup') {
      if (secondSheet.defaultCategory === 'BARANGAY') {
        setBarangayCreateOpen(true);
      } else {
        if (secondSheet.defaultCategory && setGroupCategory) {
          setGroupCategory(secondSheet.defaultCategory);
        }
        setGroupCreateOpen(true);
      }
      setSecondSheet(null);
    }
  }, [secondSheet?.source]);

  const handleOpenVoiceCall = useCallback((roomId) => {
      setSecondSheet(null);
      setCurrentCallId(roomId);
      scheduleModalOpen(setVoiceModalOpen);
  }, [setSecondSheet, setCurrentCallId, setVoiceModalOpen, scheduleModalOpen]);

  const handleOpenVideoCall = useCallback((roomId) => {
      setSecondSheet(null);
      setCurrentCallId(roomId);
      scheduleModalOpen(setVideoModalOpen);
  }, [setSecondSheet, setCurrentCallId, setVideoModalOpen, scheduleModalOpen]);

  const handleOpenVibeCheck = useCallback(() => {
      setIsVibeCheckOpen(true);
      setSecondSheet(null);
  }, [setIsVibeCheckOpen, setSecondSheet]);

  const handleAcceptIncomingCall = useCallback((callData) => {
      if (onAcceptIncomingCall) {
          onAcceptIncomingCall(callData);
      }
  }, [onAcceptIncomingCall]);

  const handleDeclineIncomingCall = useCallback((callData) => {
      if (onDeclineIncomingCall) {
          onDeclineIncomingCall(callData);
      }
  }, [onDeclineIncomingCall]);

  const renderSecondSheetContent = useMemo(() => {
      if (!secondSheet || secondSheet.source === 'PostComments') return null;

      const { source } = secondSheet;

      const handleSettingsNav = (navData) => {
          if (navData.actionType === 'openVibeCheck') {
              handleOpenVibeCheck();
          }
      };

      if (['Search', 'Settings', 'Support', 'Leaderboard', 'Radar', 'LocationPicker', 'Profile', 'LiveRoom', 'MentalSpace'].includes(source)) {
          return (
              <Modal visible={true} animationType="slide" transparent={true} onRequestClose={handleCloseSecondSheet}>
                  <View style={localStyles.cleanModalWrapper}>

                      {source === 'Profile' && (
                          <TouchableOpacity onPress={handleCloseSecondSheet} style={localStyles.topCloseButton}>
                              <Ionicons name="chevron-down" size={32} color="#fff" />
                          </TouchableOpacity>
                      )}

                      {source === 'Search' && <SearchScreen onClose={handleCloseSecondSheet} onNavigate={handleDeepLinkAction} />}
                      {source === 'Settings' && <SettingsScreen onClose={handleCloseSecondSheet} onNavigate={handleSettingsNav} />}
                      
                      {source === 'Support' && <SupportSheet setSecondSheet={setSecondSheet} setThirdSheet={setThirdSheet} />}
                      
                      {source === 'MentalSpace' && <SupportScreen sheet={secondSheet} setSecondSheet={setSecondSheet} setThirdSheet={setThirdSheet} />}
                      
                      {source === 'Leaderboard' && <LeaderboardModal setSecondSheet={setSecondSheet} />}
                      {source === 'Radar' && (
                      <RadarModal
                      onClose={handleCloseSecondSheet}
                      setSecondSheet={setSecondSheet}
                      setGroupModalTab={setGroupModalTab}
                      />
                      )}
                      {source === 'LocationPicker' && <LocationPicker onClose={handleCloseSecondSheet} />}

                      {source === 'LiveRoom' && (
                          <LiveRoom
                              roomId={secondSheet.roomId}
                              roomName={secondSheet.roomName}
                              zone={secondSheet.zone}
                              onClose={handleCloseSecondSheet}
                          />
                      )}

                      {source === 'Profile' && (
                          <View style={localStyles.profileWrapper}>
                              <ProfileScreen
                                  sheet={secondSheet}
                                  setSecondSheet={setSecondSheet}
                                  openChat={() => console.log('Chat opened')}
                              />
                          </View>
                      )}

                  </View>
              </Modal>
          );
      }

      return (
          <SecondSheet
              sheet={secondSheet}
              onClose={handleCloseSecondSheet}
              onThird={handleThirdSheetTransition}
              onFourth={handleFourthSheetTransition}
              onFifth={handleFifthSheetTransition}
              onDeepLink={handleDeepLinkAction}
              getSearchItems={getSearchItems}
              getIconGrid={getIconGrid}
              openVoiceCall={handleOpenVoiceCall}
              openVideoCall={handleOpenVideoCall}
              openVibeCheck={handleOpenVibeCheck}
              onOpenAvatar={setFullScreenImage}
              openDeletionLink={handleAccountDeletionRequest}
              onStartImageUpload={handleImagePickForGenericUpload}
              setThirdSheet={setThirdSheet}
              setFourthSheet={setFourthSheet}
              setFifthSheet={setFifthSheet}
              setProfilePeek={setProfilePeek}
              setSecondSheet={setSecondSheet}
           />
      );
  }, [
      secondSheet, handleCloseSecondSheet, handleThirdSheetTransition, handleFourthSheetTransition,
      handleFifthSheetTransition, handleDeepLinkAction, getSearchItems, getIconGrid,
      handleOpenVoiceCall, handleOpenVideoCall, handleOpenVibeCheck, setFullScreenImage,
      handleAccountDeletionRequest, handleImagePickForGenericUpload, setThirdSheet, setFourthSheet,
      setFifthSheet, setProfilePeek, setSecondSheet, setGroupModalTab,
  ]);

  return (
    <>
      <AiModal
        visible={aiOpen}
        onClose={() => setAiOpen(false)}
        thread={aiThread}
        isLoading={isAiLoading}
        input={aiInput}
        onInputChange={setAiInput}
        onSubmit={handleAiSubmit}
        isAiSpeaking={isAiSpeaking}
      />

      <PostCreateModal
        visible={postCreateOpen}
        onClose={() => { setPostCreateOpen(false); setPostImageUri(null); }}
        imageUri={postImageUri}
        onImagePick={() => handleImagePick('post')}
        onImageRemove={() => setPostImageUri(null)}
        onSubmit={handlePostSubmit}
        isPosting={isPosting}
      />

      <GroupCreateModal
        visible={groupCreateOpen}
        onClose={() => setGroupCreateOpen(false)}
        isCreating={isCreatingGroup}
        onSubmit={handleGroupSubmit}
        name={groupName}
        onNameChange={setGroupName}
        desc={groupDesc}
        onDescChange={setGroupDesc}
        category={groupCategory}
        onCategoryChange={setGroupCategory}
        privacy={groupPrivacy}
        onPrivacyChange={setGroupPrivacy}
        location={groupLocation}
        onLocationChange={setGroupLocation}
      />

      <BarangayCreateModal
        visible={barangayCreateOpen}
        onClose={() => setBarangayCreateOpen(false)}
      />

      {renderSecondSheetContent}

      {thirdSheet && 
       thirdSheet.source !== 'Comments' && 
       thirdSheet.source !== 'Support' && 
       thirdSheet.source !== 'MentalSpace' && 
       thirdSheet.source !== 'CreateTicket' && 
       thirdSheet.source !== 'CreateEvent' && 
       thirdSheet.source !== 'Journal' && (
          <ThirdSheet sheet={thirdSheet} onClose={() => setThirdSheet(null)} />
      )}

      {thirdSheet && thirdSheet.source === 'Support' && (
          <Modal visible={true} animationType="slide" transparent={true} onRequestClose={() => setThirdSheet(null)}>
              <View style={localStyles.cleanModalWrapper}>
                  <SupportSheet setSecondSheet={() => setThirdSheet(null)} setThirdSheet={setFourthSheet} />
              </View>
          </Modal>
      )}

      {thirdSheet && thirdSheet.source === 'MentalSpace' && (
          <Modal visible={true} animationType="slide" transparent={true} onRequestClose={() => setThirdSheet(null)}>
              <View style={localStyles.cleanModalWrapper}>
                  <SupportScreen sheet={thirdSheet} setSecondSheet={() => setThirdSheet(null)} setThirdSheet={setFourthSheet} />
              </View>
          </Modal>
      )}

      {thirdSheet && thirdSheet.source === 'CreateTicket' && (
          <Modal visible={true} animationType="slide" transparent={true} onRequestClose={() => setThirdSheet(null)}>
              <View style={localStyles.cleanModalWrapper}>
                  <CreateTicketModal onClose={() => setThirdSheet(null)} />
              </View>
          </Modal>
      )}

      {thirdSheet && thirdSheet.source === 'Journal' && (
          <Modal visible={true} animationType="slide" transparent={true} onRequestClose={() => setThirdSheet(null)}>
              <View style={localStyles.cleanModalWrapper}>
                  <JournalScreen onClose={() => setThirdSheet(null)} />
              </View>
          </Modal>
      )}

      {thirdSheet && thirdSheet.source === 'CreateEvent' && (
          <Modal visible={true} animationType="fade" transparent={true} onRequestClose={() => setThirdSheet(null)}>
              <View style={localStyles.cleanModalWrapper}>
                  <CreateEventSheet group={thirdSheet.group} onClose={() => setThirdSheet(null)} />
              </View>
          </Modal>
      )}

      {fourthSheet && <FourthSheet sheet={fourthSheet} onClose={() => setFourthSheet(null)} />}
      {fifthSheet && <FifthSheet sheet={fifthSheet} onClose={() => setFifthSheet(null)} />}

      <ProfilePeekModal profile={profilePeek} onClose={() => setProfilePeek(null)} />

      <GroupSettingsModal
        isVisible={!!groupUpdateOpen}
        group={groupUpdateOpen ? groupUpdateOpen.group : null}
        onClose={() => setGroupUpdateOpen(null)}
        onSave={(id, updates) => {
            if (__DEV__) {
                console.warn(
                    `[AppModals] GroupSettingsModal.onSave called for group ${id} but no ` +
                    `backend mutation is wired yet. Updates were NOT persisted:`, updates
                );
            }
            Toast.show({
                type: 'info',
                text1: 'Coming soon',
                text2: 'Group settings updates are not available yet.',
            });
        }}
      />

      <ChatModal />

      <PostCommentsModal
          visible={isCommentsModalVisible}
          postId={commentsPostId}
          post={commentsPost}
          onClose={() => { setSecondSheet(null); setThirdSheet(null); }}
      />

      <VideoCallModal
          isOpen={videoModalOpen}
          onClose={() => setVideoModalOpen(false)}
          callId={currentCallId}
      />

      <VoiceCallModal
          isOpen={voiceModalOpen}
          onClose={() => setVoiceModalOpen(false)}
          callId={currentCallId}
          onSwitchToVideo={handleSwitchToVideo}
      />

      <IncomingCallModal
          incomingCall={incomingCall}
          onAccept={handleAcceptIncomingCall}
          onDecline={handleDeclineIncomingCall}
      />

      <Modal visible={isVibeCheckOpen} onRequestClose={() => setIsVibeCheckOpen(false)} animationType="slide">
          {isVibeCheckOpen && <VibeCheckCamera key={vibeCheckKey} onClose={() => setIsVibeCheckOpen(false)} />}
      </Modal>

      <PulseCreateModal
          visible={pulseCreateOpen}
          imageUri={pulseImageUri}
          isPosting={isPostingPulse}
          onClose={() => { setPulseCreateOpen(false); setPulseImageUri(null); }}
          onSubmit={handlePulseSubmit}
      />

      <Modal visible={!!fullScreenImage} transparent={true} animationType="fade" onRequestClose={() => setFullScreenImage(null)}>
           <View style={localStyles.fullScreenModalContainer}>
               <SafeAreaView style={{ flex: 1, width: '100%' }}>
                   <TouchableOpacity style={localStyles.fullScreenCloseBtn} onPress={() => setFullScreenImage(null)}>
                       <Ionicons name="close" size={32} color="#fff" />
                   </TouchableOpacity>
                   {fullScreenImage && (
                       <View style={localStyles.imageWrapper}>
                           <Image source={{ uri: fullScreenImage }} style={localStyles.fullScreenImage} />
                       </View>
                   )}
               </SafeAreaView>
           </View>
      </Modal>

      <KliqSparksModal 
          isVisible={matchModalOpen} 
          onClose={() => setMatchModalOpen && setMatchModalOpen(false)} 
      />
    </>
  );
});

export default AppModals;

const localStyles = StyleSheet.create({
  cleanModalWrapper: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    alignItems: 'stretch', // מחזיר הכל למצב נמתח כמו במובייל
  },
  topCloseButton: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 10,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 20,
    padding: 4,
  },
  profileWrapper: {
    flex: 1,
    backgroundColor: '#000',
    marginTop: 40,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  fullScreenModalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
  },
  fullScreenCloseBtn: {
    position: 'absolute',
    top: 20,
    right: 20,
    zIndex: 10,
    padding: 10,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20,
  },
  imageWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  },
});