// client/src/constants/rewardsConfig.js
// ⭐️ מיפוי לוקאלי בין reward.key (מגיע מ-GET /points/catalog) לבין אייקון/צבע/טקסט תצוגה.
// אותה מוסכמה כמו STANDARD_VIBES (KliqPulseBoard.js) ו-KIND_EMOJIS (weekly-challenge.service.ts):
// ה-DB מחזיק רק key + costPoints + kind; המשמעות הוויזואלית חיה כאן בקליינט,
// כדי שלא נצטרך round-trip לתמונות או migration בשביל לשנות צבע/אייקון.
//
// חשוב: אם reward.key מגיע מהשרת בלי entry כאן, DEFAULT_REWARD_VISUAL משמש
// כ-fallback — כך שתגמול חדש שנוסף ב-RewardCatalog לא "נעלם" מה-UI עד שתעדכן
// את הקובץ הזה, רק נראה גנרי.

export const REWARD_KINDS = Object.freeze({
  BADGE:        'BADGE',
  PREMIUM_DAYS: 'PREMIUM_DAYS',
  THEME:        'THEME',
  FLAIR:        'FLAIR',
});

// key -> { icon (MaterialCommunityIcons name), color, label, description }
export const REWARDS_VISUAL_MAP = Object.freeze({
  GOLD_BADGE: {
    icon:        'medal',
    color:       '#FFD700',
    label:       'Gold Badge',
    description: 'A shiny gold badge on your profile.',
  },
  PREMIUM_WEEK: {
    icon:        'crown',
    color:       '#00E5FF',
    label:       '1 Week Premium',
    description: 'Unlocks KliqKing perks for 7 days.',
  },
  PROFILE_THEME_NEON: {
    icon:        'palette',
    color:       '#A855F7',
    label:       'Neon Theme',
    description: 'A neon profile theme unlock.',
  },
});

export const DEFAULT_REWARD_VISUAL = Object.freeze({
  icon:        'gift',
  color:       '#00E5FF',
  label:       'Reward',
  description: '',
});

/**
 * Resolve display info for a reward returned by the API.
 * @param {{ key: string, kind?: string, costPoints?: number }} reward
 */
export const getRewardVisual = (reward) => {
  if (!reward?.key) return DEFAULT_REWARD_VISUAL;
  return REWARDS_VISUAL_MAP[reward.key] || DEFAULT_REWARD_VISUAL;
};

// Preset gift amounts for GiftPointsSheet — mirrors DAILY_GIFT_LIMIT (500) on
// the server (points.service.ts). Keep the max preset below that ceiling so a
// single tap can never exceed the daily cap on its own.
export const GIFT_PRESET_AMOUNTS = Object.freeze([10, 50, 100, 250]);

// Mirrors PointsService.DAILY_GIFT_LIMIT on the server — used only to render
// the "remaining today" meter client-side. The server is still the source of
// truth and re-validates on every /points/gift call; this is display-only.
export const DAILY_GIFT_LIMIT = 500;

// ─────────────────────────────────────────────────────────────
// PointTransaction.type -> icon/color/label, for the ledger view
// (PointsHistorySheet). Every `type` string PointsService writes on the
// server MUST have an entry here or it falls back to DEFAULT_TX_VISUAL.
// Keep this list in sync with points.service.ts / weekly-challenge.service.ts
// / groups.service.ts whenever a new transaction `type` is introduced.
// ─────────────────────────────────────────────────────────────
export const TX_VISUAL_MAP = Object.freeze({
  GIFT_SENT: {
    icon: 'arrow-up-circle', color: '#FF6B6B',
    label: (tx) => tx?.relatedUser?.username ? `Sent to @${tx.relatedUser.username}` : 'Sent to a friend',
  },
  GIFT_RECEIVED: {
    icon: 'arrow-down-circle', color: '#06D6A0',
    label: (tx) => tx?.relatedUser?.username ? `Received from @${tx.relatedUser.username}` : 'Received a gift',
  },
  CHALLENGE_BONUS: {
    icon: 'trophy', color: '#FFD700',
    label: () => 'Weekly Challenge bonus',
  },
  BARANGAY_CREATE: {
    icon: 'flag', color: '#0038A8',
    label: () => 'Established a Barangay',
  },
  BARANGAY_REFUND: {
    icon: 'refresh-circle', color: '#06D6A0',
    label: () => 'Refund — Barangay creation failed',
  },
  REDEEM: {
    icon: 'pricetag', color: '#A855F7',
    label: (tx) => `Redeemed ${tx?.relatedEntity || 'a reward'}`,
  },
  ADMIN: {
    icon: 'shield-checkmark', color: '#FF9F1C',
    label: () => 'Admin adjustment',
  },
});

export const DEFAULT_TX_VISUAL = Object.freeze({
  icon: 'ellipse', color: '#8E8E93', label: () => 'Points activity',
});

/**
 * Resolve display info for a raw PointTransaction row from GET /points/history.
 * @param {{ type: string, amount: number, relatedEntity?: string, relatedUserId?: string }} tx
 */
export const getTxVisual = (tx) => {
  const entry = TX_VISUAL_MAP[tx?.type] || DEFAULT_TX_VISUAL;
  return {
    icon: entry.icon,
    color: entry.color,
    label: entry.label(tx),
    relatedUser: tx?.relatedUser || null, // { id, name, username, avatarUrl } when the row has a counterpart
  };
};

// ─────────────────────────────────────────────────────────────
// GIFT CATALOG — icon-based gifts for GiftPointsSheet, mirroring the visual
// language already used in the Live-room gifting feature (emoji + name +
// ⚡ cost pill). Every gift still spends through the same PointsService.gift()
// call under the hood — `cost` IS the `amount` sent to /points/gift, and
// `key` is passed as the gift's identity so the ledger/notification can say
// "sent a 👑 Crown" instead of a bare number.
//
// All costs stay ≤ DAILY_GIFT_LIMIT (500) so a single gift can never exceed
// what a person is allowed to send in a day — Diamond (500) is intentionally
// the ceiling, same as the existing Live gifting catalog.
// ─────────────────────────────────────────────────────────────
export const GIFT_CATALOG = Object.freeze([
  { key: 'ROSE',       emoji: '🌹', label: 'Rose',       cost: 5,   colors: ['#7A2245', '#3D0F22'] },
  { key: 'CHEERS',     emoji: '🍻', label: 'Cheers',     cost: 10,  colors: ['#8A6A1E', '#4A3610'] },
  { key: 'STAR',       emoji: '⭐', label: 'Star',       cost: 20,  colors: ['#6B5A12', '#332A08'] },
  { key: 'CROWN',      emoji: '👑', label: 'Crown',      cost: 25,  colors: ['#9A7A1E', '#5C3D0A'] },
  { key: 'FIRE',       emoji: '🔥', label: 'Fire',       cost: 40,  colors: ['#8A2E1E', '#421205'] },
  { key: 'BALLOON',    emoji: '🎈', label: 'Balloon',    cost: 50,  colors: ['#7A1E68', '#3D0F33'] },
  { key: 'TROPHY',     emoji: '🏆', label: 'Trophy',     cost: 75,  colors: ['#7A6A1E', '#3A3010'] },
  { key: 'SPORTS_CAR', emoji: '🏎️', label: 'Sports Car', cost: 100, colors: ['#8A1E52', '#3D0F22'] },
  { key: 'ROCKET',     emoji: '🚀', label: 'Rocket',     cost: 150, colors: ['#1E3A7A', '#0F1F3D'] },
  { key: 'UNICORN',    emoji: '🦄', label: 'Unicorn',    cost: 250, colors: ['#5A1E8A', '#22103D'] },
  { key: 'DIAMOND',    emoji: '💎', label: 'Diamond',    cost: 500, colors: ['#0F6A7A', '#0A3038'] },
]);

// The 5 shown by default (matches the Live gifting sheet's layout exactly:
// 3 on the first row, 2 on the second). Tapping "+" reveals the rest.
export const GIFT_QUICK_KEYS = Object.freeze(['ROSE', 'CHEERS', 'CROWN', 'SPORTS_CAR', 'DIAMOND']);

export const getGiftByKey = (key) => GIFT_CATALOG.find((g) => g.key === key) || null;