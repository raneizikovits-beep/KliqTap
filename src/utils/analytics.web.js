// client/src/utils/analytics.web.js
// 🌐 Web-only mock for Firebase Analytics
// מונע את קריסת ה-Metro Bundler בזמן בנייה ל-Web, כי @react-native-firebase לא נתמך בדפדפן.
// שים לב: EVENTS ו-MARKET_STATS מסונכרנים ידנית מול analytics.js (v2.0) — כל שינוי שם חייב להתעדכן גם כאן.
//
// [FIX CRITICAL — Engineering Audit, corrected]: same root cause as before
// (Metro needs the .web.js dot-extension, not an underscore, to auto-select
// this file over analytics.js on web builds) — but THIS version carries the
// real, current content (all EVENTS keys + MARKET_STATS), not the smaller
// stub an earlier pass in this conversation mistakenly worked from. Nothing
// below is new — it's copied as-is from the file you just confirmed is the
// real one, just saved under the extension Metro actually resolves.

export const EVENTS = Object.freeze({
    // Auth
    LOGIN:              'user_login',
    LOGOUT:             'user_logout',
    REGISTER:           'user_register',

    // Social
    FOLLOW_USER:        'follow_user',
    UNFOLLOW_USER:      'unfollow_user',
    LIKE_POST:          'like_post',
    UNLIKE_POST:        'unlike_post',
    COMMENT_POST:       'comment_post',
    CREATE_POST:        'create_post',
    CREATE_PULSE:       'create_pulse',

    // Navigation / Discovery
    VIEW_PROFILE:       'view_profile',
    VIEW_POST:          'view_post',
    OPEN_RADAR:         'open_radar',
    OPEN_EXPLORE:       'open_explore',
    SEARCH_PERFORMED:   'search_performed',
    SEARCH_RESULT_TAP:  'search_result_tap',

    // Trends
    TREND_TAPPED:       'trend_tapped',
    TREND_ROUTED:       'trend_routed',

    // Live / Streams
    JOIN_LIVE_ROOM:     'join_live_room',
    LEAVE_LIVE_ROOM:    'leave_live_room',
    ROULETTE_MATCH:     'roulette_match',

    // Wellness
    LOG_MOOD:           'log_mood',
    CREATE_JOURNAL:     'create_journal',
    LOG_ACTIVITY:       'log_activity',

    // Support
    CREATE_TICKET:      'create_support_ticket',
    REPLY_TICKET:       'reply_support_ticket',

    // Gamification
    AWARD_POINTS:       'award_points',
    STREAK_MILESTONE:   'streak_milestone',

    // Landing Page / Web (tracked via web app shell or injected script)
    LANDING_PAGE_VIEW:  'landing_page_view',
    LANDING_CTA_WEB:    'landing_cta_web_app',
    LANDING_CTA_APK:    'landing_cta_apk',
    LANDING_CTA_IOS:    'landing_cta_ios',
    LANDING_SECTION:    'landing_section_view',
    LANDING_STORE_TAP:  'landing_store_tap',

    // Errors / Diagnostics
    SCREEN_ERROR:       'screen_error',
});

// זהה ל-MARKET_STATS ב-analytics.js. אלו נתונים סטטיים לתצוגה (Value Architecture
// section וכו'), לא קריאות Firebase — לכן מיוצאים כאן במלואם ולא כ-no-op.
// מקורות מלאים נמצאים ב-analytics.js.
export const MARKET_STATS = Object.freeze({
    CHRONIC_LONELINESS_GLOBAL_PCT:      33,
    YOUTH_ISOLATION_PCT:                49,
    LONELINESS_INCREASE_POST_COVID_PCT: 15,
    EU_LONELINESS_PCT:                  13,
    LONELINESS_ECONOMY_USD_BILLION:     7.2,
    WELLNESS_MARKET_CAGR_PCT_MIN:       15,
    WELLNESS_MARKET_CAGR_PCT_MAX:       20,
    DATA_SOLD_ANNUALLY_USD_BILLION:    250,
    GEN_Z_TOXIC_SCREEN_TIME_HR:        2.4,
    USER_CONTROL_ON_PLATFORMS_PCT:       0,
});

// פונקציות דמה שלא עושות כלום ב-Web
export const trackScreen        = async (screenName, screenClass = screenName) => {};
export const trackEvent         = async (eventName, params = {}) => {};
export const identify           = async (userId) => {};
export const setUserId          = async (userId) => {};   // alias ל-identify, לתאימות לאחור
export const setUserProperties  = async (properties) => {};
export const trackLandingEvent  = async (eventName, params = {}) => {};