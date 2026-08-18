// client/src/components/modals/PostCreateModal.js
// 🏆 KliqTap V55.0 — BULLETPROOF WEB FILE PICKER (Native HTML5 Bypass) + Edit Flow + Expo Video Upgrade

import React, { useState, useEffect, useRef, memo } from 'react';
import { 
    Modal, View, Text, TextInput, TouchableOpacity, ActivityIndicator, 
    KeyboardAvoidingView, Platform, StyleSheet, useWindowDimensions, 
    Alert, Image, Animated, PanResponder, ScrollView, Keyboard 
} from 'react-native';
import ViewShot from 'react-native-view-shot';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker'; 
import { VideoView, useVideoPlayer } from 'expo-video'; // 👈 עודכן ל-expo-video
import Toast from 'react-native-toast-message';

import * as Data from '../../constants/data';
import { useAppStore } from '../../store/useAppStore'; 
import { trackEvent } from '../../utils/analytics'; 

const COLORS = [
    '#ffffff', '#000000', '#FFD700', '#FF4500', '#00FFFF', 
    '#FF69B4', '#32CD32', '#8A2BE2', '#1E90FF', '#FF0000', 
    '#808080', '#FFDAB9'
];

const TEXT_ONLY_BACKGROUNDS = [
    '#18181b', '#007AFF', '#FF3B30', '#FF9500', '#32CD32',
    '#5856D6', '#FF2D55', '#008080', '#8B4513', '#2E8B57',
];

const FONTS = [
    Platform.OS === 'ios' ? 'System' : 'Roboto',
    'serif', 'monospace', 'sans-serif', 'cursive'
];

/**
 * 🆕 PostVideoPreview Component (expo-video integration)
 * רכיב עזר להצגת הווידאו המצורף לפוסט בבטחה
 */
const PostVideoPreview = memo(({ uri, style }) => {
    const player = useVideoPlayer(uri, (p) => {
        p.loop = true;
    });

    return (
        <VideoView
            style={style}
            player={player}
            allowsFullscreen
            allowsPictureInPicture
            contentFit="contain"
        />
    );
});

export function PostCreateModal({ visible, onClose, postToEdit = null, preSelectedImageUri = null, postImageUri = null, imageUri = null }) {
  // [FIX] Was `const { width, height: screenHeight } = Dimensions.get('window')`
  // captured once at module load — same rotation/resize bug already fixed in
  // 6 sibling files (TopicChat, VideoLab, VoiceClip, StoryCreateModal,
  // PhotoStudio, PostCommentsModal). useWindowDimensions() re-renders this
  // component on rotation/resize instead of freezing the canvas size at
  // whatever orientation the app happened to launch in.
  const { width } = useWindowDimensions();

  const { createPost, editPost, userSettings } = useAppStore(state => ({
    createPost: state.createPost,
    editPost: state.editPost,
    userSettings: state.userSettings
  }));

  const isDark = userSettings?.darkMode === true;

  const [caption, setCaption] = useState(''); 
  const [overlayText, setOverlayText] = useState(''); 
  const [localImageUri, setLocalImageUri] = useState(null);
  const [isVideo, setIsVideo] = useState(false);
  const [isEditingOverlay, setIsEditingOverlay] = useState(false); 
  const [isPosting, setIsPosting] = useState(false);
  const [isDragging, setIsDragging] = useState(false); 
  const [isCaptionFocused, setIsCaptionFocused] = useState(false); 

  const [mediaAssets, setMediaAssets] = useState([]);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);

  const [textColor, setTextColor] = useState(COLORS[0]);
  const [textSize, setTextSize] = useState(32);
  const [textBgStyle, setTextBgStyle] = useState(0); 
  const [fontIndex, setFontIndex] = useState(0);
  const [canvasBgIndex, setCanvasBgIndex] = useState(0);
  
  const [imageAspectRatio, setImageAspectRatio] = useState(1);
  
  const viewShotRef = useRef(null); 
  const pan = useRef(new Animated.ValueXY()).current; 
  const scrollRef = useRef(null); 
  
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        return Math.abs(gestureState.dx) > 2 || Math.abs(gestureState.dy) > 2;
      },
      onPanResponderGrant: () => {
        setIsDragging(true); 
        pan.extractOffset();
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
      onPanResponderRelease: (evt, gestureState) => {
        setIsDragging(false); 
        pan.flattenOffset();
        if (Math.abs(gestureState.dx) < 5 && Math.abs(gestureState.dy) < 5) {
            setIsEditingOverlay(true);
        }
      },
      onPanResponderTerminate: () => {
        setIsDragging(false);
        pan.flattenOffset();
      }
    })
  ).current;

  useEffect(() => {
    if (isEditingOverlay) {
        setTimeout(() => {
            scrollRef.current?.scrollToEnd({ animated: true });
        }, 150);
    }
  }, [isEditingOverlay]);

  useEffect(() => {
     if (visible) {
          const existingPostImg = postToEdit ? (postToEdit.imageUrl || postToEdit.image) : null;
          const incomingUri = postImageUri || imageUri || preSelectedImageUri || existingPostImg || null;
          
          setLocalImageUri(incomingUri);
          setMediaAssets(incomingUri ? [{ uri: incomingUri, type: 'image' }] : []);
          setActiveMediaIndex(0);
          setCaption(postToEdit ? postToEdit.text : '');
          setOverlayText('');
          setTextColor(COLORS[0]);
          setTextSize(32);
          setTextBgStyle(0);
          setFontIndex(0);
          setCanvasBgIndex(0);
          setIsVideo(incomingUri ? (incomingUri.endsWith('.mp4') || incomingUri.endsWith('.mov')) : false);
          setIsCaptionFocused(false);
          pan.setValue({ x: 0, y: 0 });
          setIsPosting(false);

          if (incomingUri && !incomingUri.endsWith('.mp4') && !incomingUri.endsWith('.mov')) {
            Image.getSize(incomingUri, (w, h) => {
              const ratio = w / h;
              if (ratio > 0 && ratio < Infinity) {
                setImageAspectRatio(ratio);
              }
            }, () => {
              setImageAspectRatio(1); 
            });
          } else {
            setImageAspectRatio(1); 
          }
      }
  }, [visible, postToEdit, preSelectedImageUri, postImageUri, imageUri, pan]);

  const handleSubmit = async () => {
    if (isPosting) return;
    Keyboard.dismiss();

    if (!caption.trim() && !overlayText.trim() && !localImageUri) {
        Alert.alert("Empty Post", "Write something or add media!");
        return;
    }
    
    setIsPosting(true);
    try {
        let finalMediaUri = localImageUri;
        
        if (Platform.OS !== 'web' && !isVideo && overlayText.trim().length > 0) {
             if (viewShotRef.current) {
                 try {
                     finalMediaUri = await viewShotRef.current.capture();
                 } catch (err) {
                     console.warn("[PostCreateModal] ViewShot capture failed:", err?.message);
                 }
             }
        }

        let finalCaption = caption.trim();
        const overlayTrimmed = overlayText.trim();
        
        const postType = isVideo ? 'video'
            : finalMediaUri ? 'image'
            : overlayTrimmed ? 'text_canvas'
            : 'text';
        trackEvent('content_published', { postType, isVideo, hasTextOverlay: !!overlayTrimmed, mediaCount: mediaAssets.length });

        if (Platform.OS === 'web' && overlayTrimmed && !localImageUri) {
            finalCaption = finalCaption ? `${finalCaption}\n\n${overlayTrimmed}` : overlayTrimmed;
        }
        
        if (finalCaption === '' && finalMediaUri) {
            finalCaption = ' '; 
        }

        if (!finalCaption.trim() && !finalMediaUri) {
            Alert.alert("Empty Post", "You can't publish an empty post!");
            setIsPosting(false);
            return;
        }

        if (postToEdit) {
            const originalImage = postToEdit.imageUrl || postToEdit.image;
            const isUnchangedImage = (originalImage === localImageUri);
            const actuallyNewImageUri = (!isUnchangedImage && localImageUri) ? finalMediaUri : null;
            const shouldDeleteImage = (!!originalImage && !localImageUri && !actuallyNewImageUri);

            await editPost(postToEdit.id, finalCaption, actuallyNewImageUri, shouldDeleteImage);
            Toast.show({ type: 'success', text1: 'Updated!', text2: 'Post saved successfully.' });
        } else {
            await createPost(finalCaption, null, finalMediaUri);
            Toast.show({ type: 'success', text1: '📝 +3 PTS!', text2: 'Vibe published on the Feed!' });
        }
        
        onClose();
    } catch (e) {
        Alert.alert("Error", "Failed to process post. Please try again.");
    } finally {
        setIsPosting(false);
    }
  };

  const handleOpenCamera = async () => {
    if (Platform.OS === 'web') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*;capture=camera';
        input.onchange = (e) => {
            const file = e.target.files[0];
            if (file) {
                const uri = URL.createObjectURL(file);
                setLocalImageUri(uri);
                setIsVideo(file.type.startsWith('video'));
                setOverlayText('');
            }
        };
        input.click();
        return;
    }

    try {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert("Permission needed", "Camera access is required.");
            return;
        }
        let result = await ImagePicker.launchCameraAsync({
           mediaTypes: ['images'], 
           allowsEditing: false, 
           quality: 0.8,
        });
        if (!result.canceled && result.assets?.length > 0) {
            const asset = result.assets[0];
            setLocalImageUri(asset.uri);
            setIsVideo(asset.type === 'video' || asset.uri.endsWith('.mp4') || asset.uri.endsWith('.mov'));
            setOverlayText(''); 
            if (asset.type === 'image' && asset.width > 0 && asset.height > 0) setImageAspectRatio(asset.width / asset.height);
        }
    } catch (error) { console.error("[PostCreateModal] Camera Error:", error); }
  };

  const handlePickMedia = async () => {
       if (Platform.OS === 'web') {
           const input = document.createElement('input');
           input.type = 'file';
           input.accept = 'image/*,video/mp4,video/quicktime';
           input.onchange = (e) => {
               const file = e.target.files[0];
               if (file) {
                   const uri = URL.createObjectURL(file);
                   setMediaAssets([{ uri, type: file.type.startsWith('video') ? 'video' : 'image' }]);
                   setActiveMediaIndex(0);
                   setLocalImageUri(uri);
                   setIsVideo(file.type.startsWith('video'));
                   setOverlayText('');
               }
           };
           input.click();
           return;
       }

       try {
           const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
           if (status !== 'granted') {
               Alert.alert("Permission needed", "Gallery access is required.");
               return;
           }
           let result = await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images', 'videos'],
              allowsMultipleSelection: false,
              allowsEditing: true, 
              quality: 0.8,
           });
           if (!result.canceled && result.assets?.length > 0) {
               const first = result.assets[0];
               setMediaAssets([first]); 
               setActiveMediaIndex(0);
               setLocalImageUri(first.uri);
               setIsVideo(first.type === 'video' || first.uri.endsWith('.mp4') || first.uri.endsWith('.mov'));
               setOverlayText('');
               if (first.type === 'image' && first.width > 0 && first.height > 0) setImageAspectRatio(first.width / first.height);
           }
       } catch (error) { console.error("[PostCreateModal] Media Picker Error:", error); }
  };

  const toggleTextBg = () => setTextBgStyle((prev) => (prev + 1) % 3);
  const toggleFont = () => setFontIndex((prev) => (prev + 1) % FONTS.length);
  const cycleCanvasBackground = () => setCanvasBgIndex((prev) => (prev + 1) % TEXT_ONLY_BACKGROUNDS.length);

  const getBgColor = () => {
      if (textBgStyle === 1) return 'rgba(0,0,0,0.6)';
      if (textBgStyle === 2) return 'rgba(255,255,255,0.8)';
      return 'transparent';
  };

  const Wrapper = Platform.OS === 'web' ? View : KeyboardAvoidingView;
  const wrapperProps = Platform.OS === 'web' ? { style: { flex: 1 } } : { behavior: Platform.OS === "ios" ? "padding" : "height", style: { flex: 1 } };

  return (
    <Modal visible={visible} transparent={true} animationType="slide" onRequestClose={onClose}>
      <Wrapper {...wrapperProps}>
        <View style={localStyles.overlay}>
          <View style={[
              localStyles.mainContainer,
              { backgroundColor: isDark ? '#1C1C1E' : '#F9FAFB' },
              { width: Platform.OS === 'web' ? Math.min(width * 0.9, 500) : '100%' },
          ]}>
              
              {!isEditingOverlay && (
                  <View style={[localStyles.headerTop, { backgroundColor: isDark ? '#1C1C1E' : '#fff', borderBottomColor: isDark ? '#333' : '#eee' }]}>
                      <View style={localStyles.headerTitleRow}>
                          <Ionicons name="create" size={26} color={Data.brand.blue || '#007AFF'} />
                          <Text style={[localStyles.title, { color: isDark ? '#fff' : '#111' }]}>{postToEdit ? "Edit Kliq Feed" : "Kliq Feed 🤍"}</Text>
                      </View>
                      <TouchableOpacity onPress={onClose} style={[localStyles.closeBtn, { backgroundColor: isDark ? '#333' : '#eee', zIndex: 10 }]}>
                          <Ionicons name="close" size={24} color={isDark ? '#ccc' : "#666"} />
                      </TouchableOpacity>
                  </View>
              )}

              <ScrollView 
                ref={scrollRef} 
                style={localStyles.scrollContainer} 
                keyboardShouldPersistTaps="handled"
                scrollEnabled={!isDragging} 
              >
                  <TextInput
                      style={[
                          localStyles.captionInput, 
                          { color: isDark ? '#fff' : '#222' },
                          isEditingOverlay && [localStyles.captionInputShrunk, { color: isDark ? '#888' : '#888' }]
                      ]}
                      placeholder="Write something..."
                      placeholderTextColor={isDark ? "#888" : "#888"}
                      multiline
                      value={caption}
                      onChangeText={setCaption}
                      onFocus={() => setIsCaptionFocused(true)}  
                      onBlur={() => setIsCaptionFocused(false)}  
                  />

                  {(localImageUri || isEditingOverlay || overlayText.length > 0) && !isCaptionFocused && (
                      <TouchableOpacity activeOpacity={1} style={localStyles.mediaContainer} onPress={() => setIsEditingOverlay(false)}>
                          {isVideo ? (
                              Platform.OS === 'web' ? (
                                  <video src={localImageUri} style={{ width: '100%', height: '100%', objectFit: 'contain' }} controls playsInline />
                              ) : (
                                  <View style={[localStyles.viewShotContainerVideo, { width, height: width }]}>
                                      <PostVideoPreview uri={localImageUri} style={localStyles.imageCanvas} />
                                  </View>
                              )
                          ) : (
                              <ViewShot 
                                  ref={viewShotRef} 
                                  options={{ format: "png", quality: 1.0 }} 
                                  style={[localStyles.viewShotContainerDynamic, { width, aspectRatio: imageAspectRatio }, !localImageUri && { backgroundColor: TEXT_ONLY_BACKGROUNDS[canvasBgIndex] }]}
                              >
                                  {localImageUri && (
                                      <Image source={{ uri: localImageUri }} style={localStyles.imageCanvas} resizeMode="contain" />
                                  )}
                                  
                                  {isEditingOverlay && <View style={localStyles.editingOverlayDarken} />}
                                  
                                  {(isEditingOverlay || overlayText.length > 0) && (
                                      <Animated.View 
                                          {...panResponder.panHandlers} 
                                          style={[
                                              localStyles.draggableWrapper,
                                              { top: width / 3 },
                                              { transform: pan.getTranslateTransform() },
                                              Platform.OS === 'web' && { touchAction: 'none' } 
                                          ]}
                                      >
                                          {isEditingOverlay ? (
                                              <TextInput
                                                  style={[localStyles.overlayInput, { color: textColor, fontSize: textSize, backgroundColor: getBgColor(), fontFamily: FONTS[fontIndex] }]}
                                                  placeholder="Type on media..."
                                                  placeholderTextColor="rgba(255,255,255,0.7)"
                                                  multiline autoFocus
                                                  value={overlayText}
                                                  onChangeText={setOverlayText}
                                                  textAlignVertical="center" 
                                              />
                                          ) : (
                                              <Text style={[localStyles.overlayInput, { color: textColor, fontSize: textSize, backgroundColor: getBgColor(), fontFamily: FONTS[fontIndex] }]}>
                                                  {overlayText}
                                              </Text>
                                          )}
                                      </Animated.View>
                                  )}
                              </ViewShot>
                          )}
                          
                          {!isEditingOverlay && (
                              <TouchableOpacity style={localStyles.removeMediaBtn} onPress={() => { 
                                  setLocalImageUri(null); 
                                  setMediaAssets([]); 
                                  setActiveMediaIndex(0);
                                  setOverlayText(''); 
                                  setIsVideo(false);
                              }}>
                                  <Ionicons name="trash" size={20} color="#fff" />
                              </TouchableOpacity>
                          )}
                      </TouchableOpacity>
                  )}
              </ScrollView>

              {isCaptionFocused ? (
                  <View style={[localStyles.captionDoneBar, { backgroundColor: isDark ? '#1C1C1E' : '#f9f9f9', borderTopColor: isDark ? '#333' : '#eee' }]}>
                      <TouchableOpacity style={localStyles.inlineDoneBtn} onPress={() => Keyboard.dismiss()}>
                          <Text style={localStyles.inlineDoneBtnText}>Done</Text>
                      </TouchableOpacity>
                  </View>
              ) : (
                  <View style={[localStyles.bottomSheet, { backgroundColor: isDark ? '#1C1C1E' : '#f9f9f9', borderTopColor: isDark ? '#333' : '#eee', zIndex: 200 }]}>
                    {isEditingOverlay ? (
                        <View style={localStyles.textToolsContainer}>
                            {!localImageUri && (
                                <TouchableOpacity onPress={cycleCanvasBackground} style={localStyles.toolBtn}>
                                    <Ionicons name="color-fill" size={24} color={isDark ? '#fff' : (Data.brand.ink || '#222')} />
                                    <Text style={[localStyles.toolText, { color: isDark ? '#fff' : (Data.brand.ink || '#222') }]}>Bg Color</Text>
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity style={localStyles.toolBtn} onPress={toggleFont}>
                                <Ionicons name="text-outline" size={24} color={isDark ? '#fff' : (Data.brand.ink || '#222')} />
                                <Text style={[localStyles.toolText, { color: isDark ? '#fff' : (Data.brand.ink || '#222') }]}>Font</Text>
                            </TouchableOpacity>

                            <TouchableOpacity style={localStyles.toolBtn} onPress={toggleTextBg}>
                                <Ionicons name="color-wand" size={24} color={isDark ? '#fff' : (Data.brand.ink || '#222')} />
                                <Text style={[localStyles.toolText, { color: isDark ? '#fff' : (Data.brand.ink || '#222') }]}>Style</Text>
                            </TouchableOpacity>
                            
                            <View style={[localStyles.sizeControls, { backgroundColor: isDark ? '#333' : '#e0e0e0' }]}>
                                <TouchableOpacity onPress={() => setTextSize(prev => Math.max(16, prev - 4))} style={localStyles.sizeBtn}>
                                    <Ionicons name="remove" size={24} color={isDark ? '#fff' : (Data.brand.ink || '#222')} />
                                </TouchableOpacity>
                                <Text style={[localStyles.sizeLabel, { color: isDark ? '#fff' : (Data.brand.ink || '#222') }]}>{textSize}</Text>
                                <TouchableOpacity onPress={() => setTextSize(prev => Math.min(80, prev + 4))} style={localStyles.sizeBtn}>
                                    <Ionicons name="add" size={24} color={isDark ? '#fff' : (Data.brand.ink || '#222')} />
                                </TouchableOpacity>
                            </View>

                            <TouchableOpacity style={localStyles.inlineDoneBtn} onPress={() => setIsEditingOverlay(false)}>
                                <Text style={localStyles.inlineDoneBtnText}>Done</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={localStyles.mainTools}>

                            {!localImageUri && !isEditingOverlay ? (
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={localStyles.colorPicker}>
                                    {TEXT_ONLY_BACKGROUNDS.map((bg, i) => (
                                        <TouchableOpacity 
                                            key={`bg-${i}`} 
                                            style={[localStyles.colorDot, { backgroundColor: bg, borderColor: canvasBgIndex === i ? '#ccc' : 'transparent' }]} 
                                            onPress={() => {
                                                setCanvasBgIndex(i);
                                                setIsEditingOverlay(true); 
                                            }}
                                        />
                                    ))}
                                </ScrollView>
                            ) : (
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={localStyles.colorPicker}>
                                    {COLORS.map((c, i) => (
                                        <TouchableOpacity 
                                            key={`color-${i}`} 
                                            style={[localStyles.colorDot, { backgroundColor: c, borderColor: textColor === c ? '#fff' : (isDark ? '#333' : '#ccc') }]} 
                                            onPress={() => {
                                                setTextColor(c);
                                                if(overlayText.length === 0) setIsEditingOverlay(true);
                                            }}
                                        />
                                    ))}
                                </ScrollView>
                            )}

                            <View style={[localStyles.dock, { borderTopColor: isDark ? '#333' : '#e0e0e0' }]}>
                                <TouchableOpacity style={localStyles.dockItem} onPress={() => setIsEditingOverlay(true)}>
                                    <View style={[localStyles.dockIconCircle, localStyles.dockBorder, { backgroundColor: isDark ? '#444' : '#333', borderColor: isDark ? '#555' : '#ccc' }]}><Text style={{color: '#fff', fontWeight: 'bold', fontSize: 18}}>Aa</Text></View>
                                    <Text style={[localStyles.dockLabel, { color: isDark ? '#aaa' : (Data.brand.soft || '#666') }]}>Text</Text>
                                </TouchableOpacity>

                                {!localImageUri && (
                                    <TouchableOpacity style={localStyles.dockItem} onPress={cycleCanvasBackground}>
                                        <View style={[localStyles.dockIconCircle, localStyles.dockBorder, { backgroundColor: isDark ? '#333' : '#fff', borderColor: isDark ? '#555' : '#ccc' }]}><Ionicons name="color-fill" size={24} color={isDark ? '#fff' : (Data.brand.ink || '#222')} /></View>
                                        <Text style={[localStyles.dockLabel, { color: isDark ? '#aaa' : (Data.brand.soft || '#666') }]}>Bg Color</Text>
                                    </TouchableOpacity>
                                )}

                                <TouchableOpacity style={localStyles.dockItem} onPress={handleOpenCamera}>
                                    <View style={[localStyles.dockIconCircle, localStyles.dockBorder, { backgroundColor: isDark ? '#333' : '#fff', borderColor: isDark ? '#555' : '#ccc' }]}><Ionicons name="camera" size={24} color={isDark ? '#fff' : (Data.brand.ink || '#222')} /></View>
                                    <Text style={[localStyles.dockLabel, { color: isDark ? '#aaa' : (Data.brand.soft || '#666') }]}>Camera</Text>
                                </TouchableOpacity>

                                <TouchableOpacity style={localStyles.dockItem} onPress={handlePickMedia}>
                                    <View style={[localStyles.dockIconCircle, localStyles.dockBorder, { backgroundColor: isDark ? '#333' : '#fff', borderColor: isDark ? '#555' : '#ccc' }]}><Ionicons name="images" size={24} color={isDark ? '#fff' : (Data.brand.ink || '#222')} /></View>
                                    <Text style={[localStyles.dockLabel, { color: isDark ? '#aaa' : (Data.brand.soft || '#666') }]}>Gallery</Text>
                                </TouchableOpacity>
                                
                                <TouchableOpacity onPress={handleSubmit} disabled={isPosting} style={[localStyles.submitActionBtn, isPosting && { opacity: 0.6 }]}>
                                    {isPosting ? <ActivityIndicator color="#fff" size="small" /> : <Text style={localStyles.submitActionText}>{postToEdit ? "Save Changes" : "Share 🤍"}</Text>}
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                  </View>
              )}
          </View>
        </View>
      </Wrapper>
    </Modal>
  );
}

const localStyles = StyleSheet.create({
    splashContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
    backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 5, backgroundColor: "transparent" },
    statusPopup: { position: "absolute", bottom: 170, right: 16, padding: 10, borderRadius: 12, zIndex: 11, flexDirection: "row", alignItems: "center", shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 4, elevation: 3 },

    overlay: { 
        flex: 1, 
        backgroundColor: 'rgba(0,0,0,0.5)', 
        justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', 
        paddingTop: Platform.OS === 'web' ? 20 : 0, 
    },
    mainContainer: { 
        borderTopLeftRadius: 30, 
        borderTopRightRadius: 30,
        borderRadius: Platform.OS === 'web' ? 30 : 0,
        maxHeight: '95%',
        alignSelf: 'center',
        shadowColor: '#000', shadowOffset: { width: 0, height: -5 }, shadowOpacity: 0.1, shadowRadius: 10, elevation: 10,
        overflow: 'hidden',
        flex: 1
    },
    headerTop: { 
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', 
        paddingHorizontal: 20, paddingTop: 20, paddingBottom: 15,
        borderBottomWidth: 1
    },
    headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { fontSize: 24, fontWeight: '900', letterSpacing: -0.5 },
    closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
    
    scrollContainer: { flex: 1, zIndex: 1 },
    
    captionInput: { fontSize: 18, padding: 20, minHeight: 120, textAlignVertical: 'top' },
    captionInputShrunk: { minHeight: 40, paddingVertical: 10, fontSize: 14 }, 
    
    captionDoneBar: { padding: 10, borderTopWidth: 1, alignItems: 'flex-end', zIndex: 50 },
    
    mediaContainer: { width: '100%', alignItems: 'center', position: 'relative', paddingBottom: 20, zIndex: 2 },
    
    viewShotContainerDynamic: { backgroundColor: 'transparent', overflow: 'hidden', justifyContent: 'center' },
    
    viewShotContainerVideo: { backgroundColor: 'transparent', overflow: 'hidden', justifyContent: 'center' },
    
    imageCanvas: { width: '100%', height: '100%' },
    
    editingOverlayDarken: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10 },
    
    overlayInput: { fontWeight: '900', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3, paddingHorizontal: 15, paddingVertical: 5, borderRadius: 10, overflow: 'hidden', alignSelf: 'center' },
    draggableWrapper: { position: 'absolute', alignSelf: 'center', zIndex: 100, elevation: 100, padding: 30, justifyContent: 'center', alignItems: 'center' },
    
    removeMediaBtn: { position: 'absolute', top: 15, right: 15, backgroundColor: 'rgba(255,50,50,0.8)', padding: 10, borderRadius: 20, zIndex: 110 },

    bottomSheet: { paddingVertical: 15, borderTopWidth: 1, minHeight: 70, zIndex: 200 },
    
    textToolsContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 10, paddingBottom: Platform.OS === 'android' ? 20 : 0 },
    toolBtn: { alignItems: 'center', justifyContent: 'center' },
    toolText: { fontSize: 10, marginTop: 4, fontWeight: 'bold' },
    sizeControls: { flexDirection: 'row', alignItems: 'center', borderRadius: 25, paddingHorizontal: 5 },
    sizeBtn: { padding: 8 },
    sizeLabel: { fontSize: 16, fontWeight: 'bold', marginHorizontal: 5, minWidth: 24, textAlign: 'center' },
    inlineDoneBtn: { backgroundColor: Data.brand.blue || '#007AFF', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, zIndex: 250 },
    inlineDoneBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

    mainTools: { paddingTop: 5, zIndex: 210 },
    colorPicker: { marginBottom: 15, paddingHorizontal: 15 },
    colorDot: { width: 34, height: 34, borderRadius: 17, marginRight: 10, borderWidth: 2 },

    dock: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingTop: 10, borderTopWidth: 1, zIndex: 220 },
    dockItem: { alignItems: 'center', width: 60 },
    dockIconCircle: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
    dockBorder: { borderWidth: 1, elevation: 2 },
    dockLabel: { fontSize: 10, fontWeight: '600' },
    
    submitActionBtn: { backgroundColor: Data.brand.blue || '#007AFF', marginLeft: 'auto', paddingHorizontal: 16, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', zIndex: 300, cursor: 'pointer' },
    submitActionText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
});