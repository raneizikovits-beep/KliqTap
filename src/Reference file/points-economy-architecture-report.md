# דוח ארכיטקטורה — מערכת נקודות (Points Economy) ב-KliqTap

**תאריך:** יולי 2026
**סטטוס:** בליבה מוכן ומחובר; שני פריטי follow-up פתוחים (מפורט בסוף)

---

## 1. התמונה הגדולה — למה בכלל בנינו את זה

נקודת המוצא הייתה בעיה עסקית: היה קיים מטבע נקודות (`points`) שמשתמשים צוברים מ-activity, אבל כמעט ואי אפשר היה **לעשות איתו כלום** — אין outlet, אין הרגשת בעלות, אין שום דבר שמזכיר את הלולאות הממכרות של אפליקציות כמו TikTok/BIGO.

**ההחלטה האסטרטגית:** לא לפתוח כלכלת כסף-אמיתי חדשה (gifting עם cash-out). זה היה דורש רישיון e-money מה-BSP בפיליפינים — מעבר לסקופ של דבלופר יחיד. במקום זה, המטרה הייתה **מטרה אחת בלבד: להפוך `points` למטבע חברתי בעל שימוש אמיתי**, ולהשאיר את `kliqCoins` (שדה שכבר קיים ב-DB, לא בשימוש) כמקום שמור לעתיד אם יוחלט לפתוח כלכלת כסף אמיתי — בלי לגעת בו כרגע.

זו הסיבה שהמערכת החדשה **עצמאית וממוקדת**: היא לא "עוד feature", היא שכבת חשבונאות מרכזית שכל שאר המערכת מתחברת אליה.

---

## 2. שכבת ה-DB

### טבלאות חדשות (ב-`schema.prisma` + הרצת SQL ידנית ב-Supabase)

| טבלה | תפקיד |
|---|---|
| `PointTransaction` | **ה-Ledger** — יומן תנועות אמיתי: כל זיכוי/חיוב נכתב כאן, כולל `type`, `amount`, `balanceAfter`, ומי היה מעורב (`relatedUserId`, `relatedEntity`) |
| `RewardCatalog` | קטלוג התגמולים שאפשר לקנות ב-points (badge / ימי פרימיום / theme) — `key`, `costPoints`, `kind`, `metadata` |
| `DailyGiftTracker` | מגבלה יומית על gifting בין משתמשים — שורה אחת ליום למשתמש, מונעת ניצול לרעה |

### שדות קיימים שהתגלו כבר "מוכנים" (לא נגענו בהם)

```
kliqCoins        Int       @default(0)   // מטבע כסף-אמיתי עתידי — dormant, לא בשימוש
subscriptionEnd  DateTime?               // כבר משמש גם ל-Premium בתשלום וגם ל-Premium שנקנה ב-points
badges           String[]                // מקבל ערכים חדשים גם דרך redeem
```

זה חשוב: **לא היה צריך migration נוסף** בשביל "פרימיום מ-points" — השדה כבר היה קיים כי תוכנן מראש (גם אם לא במודע) להפרדה בין שני סוגי הכלכלה.

---

## 3. שכבת השרת — `PointsService` כ"בנק המרכזי"

זה הקובץ היחיד שמותר לו לגעת ב-`user.points`. כל מודול אחר (weekly-challenge, groups, communities) **קורא לו**, ולא נוגע בעמודת ה-points ישירות.

```
server/src/points/
  ├── points.service.ts     ← הלוגיקה
  ├── points.controller.ts  ← REST API
  └── points.module.ts
```

### 4 הפעולות המרכזיות ב-`PointsService`

| מתודה | מתי משתמשים בה | דוגמה בפועל |
|---|---|---|
| `award(userId, type, amount, relatedEntity?)` | זיכוי כללי (יכול להיות שלילי) | `points.award(userId, 'CHALLENGE_BONUS', 50, challengeId)` ב-weekly-challenge |
| `charge(userId, type, cost, relatedEntity?)` | תשלום עבור פעולה (לא redeem מקטלוג) | `points.charge(adminId, 'BARANGAY_CREATE', 300)` בהקמת קהילה |
| `gift(fromUserId, toUserId, amount, relatedEntity?)` | העברה בין משתמשים | endpoint `/points/gift` מ-`GiftPointsSheet` |
| `redeem(userId, rewardKey)` | קנייה מקטלוג התגמולים | endpoint `/points/redeem` מ-`RewardShopSheet` |

**כל ארבע הפעולות עטופות ב-`prisma.$transaction`** — בדיקת יתרה, עדכון `user.points`, וכתיבת שורת `PointTransaction` קורים באטומיות אחת. אם משהו נכשל באמצע, כלום לא מתבצע חלקית.

### הגנות אנטי-abuse מובנות

- **`DAILY_GIFT_LIMIT = 500`** — משתמש לא יכול לשלוח יותר מ-500 points ביום, דרך `DailyGiftTracker`. זו ההגנה העיקרית נגד **Sybil farming**: שני חשבונות שמעבירים נקודות ביניהם כדי לנפח leaderboard או "לקנות" תגמולים בזול.
- **איסור self-gift** — נבדק גם בשרת (`gift()`) וגם בקליינט (הכפתור לא מוצג על הפוסטים של עצמך ב-`PostCard.js`).
- **Refund atomic על כשלון** — כל מקום שמחייב נקודות ואז מבצע פעולה (הקמת Barangay, פרסום הכרזה) עוטף את זה ב-`try/catch` עם `award(..., 'X_REFUND', ...)` בכשלון, כדי שאף פעם לא ייגבו נקודות בלי לקבל בתמורה מה שהובטח.

### מי כבר מחובר ל-`PointsService`

| מודול | מה השתנה |
|---|---|
| `weekly-challenge.service.ts` | `enterChallenge` היה עושה `prisma.user.update` ישירות (עוקף הכל) → עכשיו `points.award(userId, 'CHALLENGE_BONUS', 50, challengeId)` |
| `groups.service.ts` (Barangay) | היה משתמש ב-`usersService.updateMotivation` (עוקף את ה-ledger) → עכשיו `points.charge()` / `points.award(..., 'BARANGAY_REFUND', ...)`. גם הוסר `forwardRef` מיותר ל-`UsersModule` |
| `points.controller.ts` | 4 endpoints חדשים: `POST /points/gift`, `POST /points/redeem`, `GET /points/history`, `GET /points/catalog` |

---

## 4. שכבת הקליינט

### `useAppStore.js` — 4 actions חדשים (בלוק `POINTS ECONOMY`)

| Action | תפקיד |
|---|---|
| `giftPoints(toUserId, amount, relatedEntity)` | Optimistic update — מנכה מקומית מיד, מבטל (`rollback`) אם השרת דוחה |
| `redeemReward(rewardKey)` | קורא ל-redeem, ואז מרענן את כל ה-`user` (points/badges/subscriptionEnd) דרך `fetchUserDataAndMotivation` הקיים ב-`authSlice.js` |
| `fetchRewardCatalog()` | טוען את קטלוג התגמולים מהשרת |
| `fetchPointsHistory()` | טוען את יומן התנועות של המשתמש |

### `constants/rewardsConfig.js` (חדש)

מיפוי מקומי `reward.key → אייקון/צבע/טקסט` — **בכוונה לא ב-DB**, אותה מוסכמה כמו `STANDARD_VIBES` ו-`KIND_EMOJIS` שכבר קיימים אצלך. זה חוסך round-trip לתמונות וקל לעדכן ויזואלית בלי migration.

### 2 Sheets חדשים

- **`GiftPointsSheet.js`** — שליחת נקודות למשתמש אחר, עם אנימציית glow/ring (אותה שפה עיצובית כמו `KliqPulseBoard`), presets + סכום מותאם אישית
- **`RewardShopSheet.js`** — חנות התגמולים, טוענת מ-`GET /points/catalog`, מציגה יתרה ומאפשרת redeem

### `PostCard.js` (עריכה)

כפתור 🎁 נוסף ליד הלייק/שיתוף — **מוסתר אוטומטית על הפוסטים של עצמך** (הגנה כפולה: UX + השרת גם דוחה self-gift).

---

## 5. תרשים זרימה — "מאיפה נקודה מגיעה ולאן היא הולכת"

```
                         ┌─────────────────┐
   activity (like/       │                 │
   post/streak/          │  PointsService  │◄──── redeem (RewardShopSheet)
   challenge)  ─────────►│    award()      │       badge / premium days / theme
                         │    charge()      │◄──── gift (GiftPointsSheet)
   Barangay creation ───►│    gift()        │       בין שני משתמשים
                         │    redeem()       │
                         └────────┬────────┘
                                  │ כל פעולה = $transaction אטומי
                                  ▼
                    ┌─────────────────────────┐
                    │  user.points (מספר)      │
                    │  PointTransaction (ledger)│ ← נראה ב-/points/history
                    └─────────────────────────┘
```

---

## 6. מה נשאר פתוח (Follow-up)

1. **`socialSlice.js` — `createGroup`**: אחרי הקמת Barangay מוצלחת, `points` המקומי ב-store לא מתעדכן מיד (רק UX, לא bug אבטחה). התיקון: קריאה ל-`fetchUserDataAndMotivation()` בסוף, בדיוק כמו ב-`redeemReward`. ממתין לקובץ המלא כדי לערוך בביטחון.
2. **נקודת כניסה ל-`RewardShopSheet`**: עוד לא משולב בשום מסך (למשל `SpeedDial.js` או מסך פרופיל) — צריך להחליט איפה זה נפתח.
3. **`RewardCatalog` — עדיין ריקה**: הטבלה נוצרה אבל אין בה עדיין שורות בפועל (`GOLD_BADGE`, `PREMIUM_WEEK` וכו'). צריך INSERT ידני ב-Supabase כדי שה-shop יראה משהו.

---

## 7. עקרון העל שהמערכת שומרת עליו

**נקודה אחת בלבד נוגעת ב-`user.points`: `PointsService`.** כל מודול חדש שירצה להעניק/לחייב נקודות בעתיד (למשל תכונה חדשה) צריך לקרוא ל-`award`/`charge`/`gift`/`redeem` — לא לגעת ב-`prisma.user.update({ points: ... })` ישירות. זה מה שמונע את הבעיה שכבר תפסנו פעמיים (ב-weekly-challenge וב-Barangay): כלכלה עם "שתי מערכות חשבונאות" שלא מסתנכרנות ולא נראות ב-ledger.
