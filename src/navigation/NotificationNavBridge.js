// src/navigation/NotificationNavBridge.js
//
// WHY THIS FILE EXISTS
// ────────────────────
// KliqTap's tab navigation is prop-based (AppRoot.useState → MainNavigator),
// NOT React Navigation based. This means `navigationRef.navigate('Messages')`
// does nothing — Messages is not a Stack screen, it's a prop-controlled tab.
//
// This bridge lets notificationSetup.js (and anyone else) switch tabs without
// importing AppRoot directly (which would create a circular dependency).
//
// FLOW
// ────
//   1. Notification tapped (any app state)
//   2. notificationSetup.js calls handleNotificationNavigation(data)
//   3a. AppRoot is mounted  → _navCallback fires immediately (via setTimeout 0
//       so AppRoot's render cycle is complete before setTab is called)
//   3b. AppRoot not yet mounted (killed-state) → stored in _pendingNav
//   4. AppRoot.useEffect calls registerNavCallback → bridge drains _pendingNav

// [FIX] Was hardcoding tab strings ('Messages', 'Home', 'Explore', 'Profile',
// 'Alerts', 'BotStudio') below — MainNavigator.js exports VALID_TABS
// specifically "so callers don't hardcode magic strings" (its own comment),
// but this caller, the one other file in the app that dispatches tab names,
// did exactly that. Importing MainNavigator only for a constant does not
// create a cycle — MainNavigator never imports this file.
import { VALID_TABS } from './MainNavigator';

let _navCallback = null;
let _pendingNav  = null;

// ── Registration (called by AppRoot) ───────────────────────────────────────

/**
 * AppRoot calls this in a useEffect to receive navigation instructions.
 * If a notification was tapped before AppRoot mounted (killed state), the
 * pending navigation fires immediately via setTimeout(0).
 */
export function registerNavCallback(callback) {
  _navCallback = callback;

  if (_pendingNav && callback) {
    const nav = _pendingNav;
    _pendingNav = null;
    // Defer one frame so AppRoot's initial render is committed before setTab fires.
    setTimeout(() => callback(nav), 0);
  }
}

/** AppRoot calls this in its useEffect cleanup (unmount / logout). */
export function unregisterNavCallback() {
  _navCallback = null;
  // [FIX] Was not clearing _pendingNav here. A notification arriving in the
  // gap between logout (unregister) and the next login (register) would set
  // _pendingNav, then fire on the NEXT session's first registerNavCallback —
  // navigating a different login session to a destination meant for the
  // previous one. Clearing it here scopes any pending nav to the session
  // that's actually still running.
  _pendingNav = null;
}

// ── Dispatch (called by notificationSetup.js) ──────────────────────────────

/**
 * Converts raw FCM data into a { tab, chatId?, postId?, ... } destination
 * and either fires the registered AppRoot callback immediately, or queues
 * it for when AppRoot mounts (killed-state timing gap).
 *
 * FCM data fields (from notifications.fcm.service.ts):
 *   type     — 'MESSAGE' | 'LIKE' | 'COMMENT' | 'FOLLOW' | 'MENTION' |
 *              'INVITE' | 'GROUP_REQUEST' | 'AI_INSIGHT' |
 *              'INCOMING_CALL' | 'SYSTEM_ALERT' | 'NEW_POST'
 *   chatId   — populated for MESSAGE
 *   postId   — populated for LIKE / COMMENT
 *   actorId  — user who triggered the notification
 *   entityId — generic fallback ID
 *
 * @param {Record<string, string>} data — FCM notification.request.content.data
 */
export function handleNotificationNavigation(data) {
  if (!data?.type) return;

  const nav = _buildNav(data);
  if (!nav) return;

  if (_navCallback) {
    _navCallback(nav);
  } else {
    // AppRoot not yet mounted — store and fire when it registers.
    _pendingNav = nav;
  }
}

// ── Private ────────────────────────────────────────────────────────────────

function _buildNav(data) {
  const { type, chatId, entityId, postId, actorId } = data;

  switch (type) {
    case 'MESSAGE':
      return {
        tab: VALID_TABS.MESSAGES,
        chatId: chatId || entityId || null,
      };

    case 'LIKE':
    case 'COMMENT':
    case 'MENTION':
      return {
        tab: VALID_TABS.HOME,
        postId: postId || entityId || null,
      };

    case 'NEW_POST':
      return { tab: VALID_TABS.EXPLORE };

    case 'FOLLOW':
      return {
        tab: VALID_TABS.PROFILE,
        actorId: actorId || null,
      };

    case 'INVITE':
    case 'GROUP_REQUEST':
      // Land on Alerts so the user sees the accept / decline card.
      return { tab: VALID_TABS.ALERTS };

    case 'AI_INSIGHT':
      return { tab: VALID_TABS.BOT_STUDIO };

    case 'SYSTEM_ALERT':
      return { tab: VALID_TABS.ALERTS };

    // INCOMING_CALL is handled directly by triggerIncomingCallModal in
    // notificationSetup.js (Zustand setState — no tab switch needed).
    case 'INCOMING_CALL':
    default:
      return null;
  }
}