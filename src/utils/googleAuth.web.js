// client/src/utils/googleAuth.web.js
//
// [FIX CRITICAL — Engineering Audit]: this file already existed as
// googleAuth_web.js (underscore) — same no-op content, wrong extension.
// Metro only auto-selects platform files by DOT extension (.web.js,
// .ios.js, .android.js), not by underscore suffix, so `import {
// configureGoogleSignIn } from './googleAuth'` in App.js always resolved
// to googleAuth.js (the native version) on every platform, including web.
//
// googleAuth.js calls GoogleSignin.configure() from
// @react-native-google-signin/google-signin — a library whose free tier
// supports Android and iOS only, no web implementation. App.js calls
// configureGoogleSignIn() unconditionally with no try/catch, so this ran
// on every web page load.
//
// This file's content is unchanged from googleAuth_web.js — the no-op was
// already correct, it just never loaded. Delete (or rename away)
// googleAuth_web.js once this file is in place, so there's no confusion
// about which one is live.
//
// Note: this makes Google Sign-In a no-op on web (button does nothing),
// matching what was clearly already the intended tradeoff when
// googleAuth_web.js was first written. A real web-based Google Sign-In
// flow (Google Identity Services / GSI) is a separate, bigger feature —
// this fix only stops the web build from crashing.

export const configureGoogleSignIn = () => {};