// client/src/hooks/useAppUpdate.js
// ⭐️ KLIQTAP — Enterprise OTA Update Handler ⭐️
//
// [V1.2 CHANGES — Engineering Audit Fixes, round 2]:
//   • [FIX MEDIUM] Added Platform.OS === 'web' guard. App.js calls
//                  useAppUpdate() unconditionally at the top level, and
//                  App.js is confirmed to also run on Web (it has its own
//                  Platform.OS === 'web' branches for a DOM polyfill and for
//                  isDesktopWeb layout). expo-updates' own docs list
//                  Android/iOS/tvOS support for every constant, method, and
//                  the useUpdates() hook — Web is never listed. Without this
//                  guard, checkForUpdateAsync() runs on every Web pageload
//                  against a platform the library doesn't support.
//
// [V1.1 CHANGES — Engineering Audit Fixes]:
//   • [FIX MEDIUM] Added an in-flight guard (`isChecking`) — checkForUpdates()
//                  runs on mount AND on every AppState 'active' transition.
//                  Without a guard, fast background/foreground cycling fires
//                  overlapping async chains: duplicate checkForUpdateAsync /
//                  fetchUpdateAsync network calls, and on iOS a second
//                  Alert.alert() while one is already presented is dropped
//                  with a console warning instead of showing. The guard is a
//                  closure-local flag scoped to this effect instance — no
//                  other behavior changes.
//   • [FIX LOW]    Header said "KLIQMIND V9.0" while every user-facing and
//                  log string says "KliqTap" (and this hook imports
//                  react-native + expo-updates, which has no place in a
//                  Python/FastAPI backend). Corrected to match the product
//                  this hook actually ships in — comment-only change, please
//                  confirm this wasn't intentionally shared/copied code.
//
// Everything else — the check → fetch → alert → reload flow, the __DEV__
// skip, the AppState subscription and its cleanup — is unchanged from the
// original and is already aligned with Expo's own documented pattern.

import { useEffect } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import * as Updates from 'expo-updates';

/**
 * Custom hook to handle Over-The-Air (OTA) updates.
 * Optimized for production environments to ensure seamless user experience.
 */
export const useAppUpdate = () => {
    useEffect(() => {
        // OTA updates are designed for production builds (EAS Update).
        // Skip in development to prevent interference with Metro bundler.
        // [FIX MEDIUM] Also skip on Web — expo-updates has no Web platform
        // support (see changelog above).
        if (__DEV__ || Platform.OS === 'web') return;

        // [FIX MEDIUM] Guards against overlapping checkForUpdates() calls —
        // see note above. Reset in `finally` so a later AppState 'active'
        // event can always trigger a fresh check once the current one ends.
        let isChecking = false;

        const checkForUpdates = async () => {
            if (isChecking) return;
            isChecking = true;

            try {
                // 1. Check for available updates on the server
                const update = await Updates.checkForUpdateAsync();

                if (update.isAvailable) {
                    // 2. Download the update in the background
                    await Updates.fetchUpdateAsync();

                    // 3. Prompt the user to apply the update
                    Alert.alert(
                        "Update Available 🚀",
                        "We've released a new and improved version of KliqTap! To enjoy the latest features and improvements, the app will refresh now.",
                        [
                            { 
                                text: "Maybe later", 
                                style: "cancel" 
                            },
                            {
                                text: "Update now",
                                onPress: async () => {
                                    // 4. Reload the app to apply the new bundle
                                    await Updates.reloadAsync();
                                }
                            }
                        ],
                        { cancelable: false }
                    );
                }
            } catch (error) {
                // Silently log error to avoid disrupting user experience
                console.error("KliqTap [OTA Update] Check failed:", error);
            } finally {
                isChecking = false;
            }
        };

        // Initial check on app startup
        checkForUpdates();

        // Listen for app state changes to re-check when user returns to the app
        const subscription = AppState.addEventListener("change", (nextAppState) => {
            if (nextAppState === "active") {
                checkForUpdates();
            }
        });

        // Cleanup listener on unmount
        return () => subscription.remove();
    }, []);
};