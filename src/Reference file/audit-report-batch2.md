# דוח ביקורת הנדסית — Batch 2: 10 קבצים
**KliqCameraFilters (+ .web) · PostCard · GroupUpdatesBar · Header · InfoBlocks · KliqPulseBoard · KliqTapLogo · ListItems · PeopleHeartLogo**

עברתי על כל 10 הקבצים במלואם, כולל שני קבצים גדולים (`PostCard.js` — 966 שורות, `KliqCameraFilters.js` — 585 שורות) שלא הופיעו בתצוגה המקדימה וקראתי ישירות מהדיסק.

---

## 🔴 קריטי 1 — GroupUpdatesBar.js: דאטה דמו מתערבבת עם משתמשים אמיתיים בפרודקשן

```js
const activePulses = DEMO_GROUP_UPDATES.filter(item => !item.isSelf);
...
activePulses.forEach(item => {
  if (!updates.find(u => u.id === item.id)) {
    updates.push(item);
  }
});
```

זה בדיוק קטגוריית הבאג שכבר אותרה וטופלה בעבר ("fake/placeholder data displayed to real users"). כאן `DEMO_GROUP_UPDATES` — קבוע ששמו מצהיר על עצמו כדאטה דמו — נטען תמיד ומוזרק לתוך שורת ה-"stories" האמיתית, יחד עם הפולס האמיתי של המשתמש. כל משתמש אמיתי רואה בועות עם משתמשים/תוכן דמיוניים בשורה שאמורה להראות activity אמיתי של הקהילה.

**לא נגעתי בזה** כי יכול להיות ששזה מכוון (למשל: "מילוי" השורה כשאין מספיק activity אמיתי, בדומה למנגנוני seed content ב-Instagram/Snap). צריך שתחליט: אם זה לא מכוון — התיקון הוא להסיר את המיזוג עם `DEMO_GROUP_UPDATES` (או להחליף למקור דאטה אמיתי, כמו pulses של חברי קהילה). אם כן מכוון — שווה לפחות תיוג ברור (`isDemo: true`) כדי שזה לא יתבלבל עם דאטה אמיתי בעתיד.

---

## 🔴 קריטי 2 — KliqPulseBoard.js: זיהוי "admin pulse" מבוסס היסק שגוי, לא flag מפורש

```js
const activeAdminPulse = useMemo(
  () => pulses.find((p) => !STANDARD_VIBES.has(p.vibe)),
  [pulses]
);
```

הקומפוננטה הזו מציגה באנר מערכתי גדול (עם gradient, אנימציה, "SYSTEM: ONLINE") — אבל המנגנון שקובע אם פולס הוא "admin pulse" הוא לא flag מפורש (`isAdmin`/`isSystem`) אלא **היסק שלילי**: "אם ה-vibe שלו לא ברשימת 30 הvibes הסטנדרטיים, תתייחס אליו כמנהל־מערכת". 

**הסיכון:** אם משתמש אמיתי יוצר פולס עם vibe מותאם אישית (טקסט חופשי, סלנג בשוגו/ביסאיה, טעות הקלדה, אמוג'י) שלא נמצא ב-`STANDARD_VIBES` — הפולס שלו יתפוס את הבאנר המערכתי הגדול בעמוד הבית ויוצג לכל המשתמשים כאילו זו הודעת מערכת רשמית. עבור אפליקציה עם קהל פיליפיני שמשתמש בסלנג מקומי בשדות טקסט חופשי, זה תרחיש סביר, לא edge-case תיאורטי.

**המלצה:** להחליף לבדיקה מפורשת (`pulse.isAdmin === true` או `pulse.type === 'system'`) שמגיעה מהשרת, ולא היסק על סמך "מה שלא סטנדרטי". שוב, לא תיקנתי כי אין לי גישה לשדה שה-backend באמת שולח על פולסים — צריך שתאשר את שם השדה הנכון.

---

## 🟠 גבוה — `_submitSecurityReport` עם URL קשיח, עכשיו מאושר כפטרן חוזר (לא מקרה בודד)

מצאתי את **אותה פונקציה, מילה במילה**, גם ב-`PostCard.js` וגם (מהביקורת הקודמת) ב-`GroupDetailsSheet.js`:

```js
async function _submitSecurityReport(reportedId, reason, token) {
  ...
  const resp = await fetch('https://api.kliqtap.com/security/report', { ... });
```

זה כבר לא ממצא בודד — זה **קוד מועתק-הדבק בין קבצים** עם אותו hardcoded URL. משמעות: כל שינוי עתידי ב-endpoint (migration, staging/prod switch) דורש לזכור לעדכן בכל מקום שבו הפונקציה שוכפלה — ואם שוכחים מקום אחד, הדיווח שם נשבר בשקט.

**המלצה (לא בוצעה — ממתין לאישורך):** לחלץ את `_submitSecurityReport` לקובץ util/service משותף (למשל `services/security.js`) שמושך את ה-base URL מקונפיג מרכזי, ולייבא אותו בשני המקומות. גם כאן — לא ממציא איפה ה-config הזה אמור לגור.

---

## 🟡 בינוני — KliqCameraFilters.web.js: הערת "תיקון" שגויה עובדתית

```js
// ⭐️ FIX: added the missing `export default`. The native KliqCameraFilters.js
// exports both named AND default; this file only had the named export...
```

בדקתי בפועל את `KliqCameraFilters.js` (הקובץ הנייטיבי) — **הוא מייצא רק named export** (`export const KliqCameraFilters = ...`), **אין בו `export default` בכלל**. ההערה בקובץ ה-web טוענת ההפך.

המשמעות: אם יש איפשהו בקוד `import KliqCameraFilters from './KliqCameraFilters'` (default import) — זה נשבר **בצד הנייטיב**, לא בווב (ההפך ממה שההערה טוענת). קובץ ה-web "תיקן" symmetry שמעולם לא היה קיים בפועל בצד השני.

**לא תיקנתי** — צריך `grep -rn "from '.*KliqCameraFilters'"` על כל ה-repo כדי לראות אם קריאה כלשהי משתמשת ב-default import. אם כן — הבאג האמיתי הוא בקובץ הנייטיבי (חסר `export default`), לא בווב.

---

## 🟡 בינוני — PostCard.js: `handleShareToPulse` מעדכן מונה שיתופים בלי לשמור בשרת

```js
const handleShareToPulse = useCallback(() => {
  setShowShareMenu(false);
  setShareCount(prev => prev + 1);   // ⬅️ אופטימי, בלי קריאת שרת
  if (hasValidImage) setPulseImageUri(mediaUri);
  ...
  setPulseCreateOpen(true);           // רק פותח את חלון היצירה
```

בהשוואה ל-`handleRepost` הסמוך, שגם מעדכן אופטימית אבל **קורא בפועל ל-`repostPost(post)`** ומבצע rollback אם זה נכשל — `handleShareToPulse` רק פותח את מסך יצירת הפולס ומעלה את המונה מיד, בלי לדעת אם המשתמש בכלל ישלים את הפעולה (הוא יכול לבטל את יצירת הפולס). המונה בעצם משקר עד הרענון הבא מהשרת (`post.stats.shares`), שידרוס אותו בחזרה. יש כאן חוסר עקביות בין שני handlers דומים מאוד באותו קובץ.

**לא תיקנתי** — לא ברור לי אם יש מנגנון שמתעדכן אחרי `PulseCreateModal` בפועל שולח את הפולס (שיוכל להזיז את ה-increment לשם). שווה שתגיד לי אם `handlePulseSubmit` (שראיתי ב-`AppModals.js` בביקורת הקודמת) הוא המקום הנכון לעדכן את ה-shareCount במקום כאן.

---

## 🟢 נמוך / DRY — לוגיקת "לחיצה ארוכה 10 שניות → AdminNotice" משוכפלת

`Header.js` ו-`KliqTapLogo.js` שני מממשים בדיוק את אותו קוד:

```js
const handlePressIn = () => {
  timerRef.current = setTimeout(() => navigation.navigate('AdminNotice'), 10000);
};
const handlePressOut = () => { if (timerRef.current) { clearTimeout(...); timerRef.current = null; } };
```

זה לא באג פונקציונלי (שניהם עובדים תקין), אבל זו לוגיקת גישה נסתרת למנהל ששוכפלה מילה-במילה בשני קבצים. הצעה קלה: `useHiddenAdminGesture()` hook משותף ב-`hooks/`, כדי שאם המשך/הroute משתנה בעתיד צריך לגעת במקום אחד.

---

## 🟢 נמוך — התנגשות שם: `CommentItem` מוגדר בשני קבצים שונים

`ListItems.js` מייצא `CommentItem` (רכיב תגובה גנרי), ו-`CommentsSheet.js` (מהביקורת הקודמת) מגדיר `CommentItem` פנימי משלו — שני מימושים שונים לחלוטין תחת אותו שם. זו בדיוק קטגוריית "naming collisions between features" שכבר אותרה בעבר. כרגע זה לא שובר כלום כי הם לא מיובאים לאותו namespace, אבל שווה בדיקה איזה מהשניים בפועל בשימוש ב-flow האמיתי של תגובות (עוד קשור לשאלה הפתוחה על `CommentsSheet.js` מהדוח הקודם).

---

## קבצים תקינים — ללא ממצא

| קובץ | הערה |
|---|---|
| `InfoBlocks.js` | default ל-`actions=[]` תקין בשני הבלוקים, key fallback תקין. |
| `PeopleHeartLogo.js` | נקי, memo() תקין. |
| `KliqCameraFilters.js` | קוד ה-AR/DeepAR עצמו סביר (crop, mirror-flip fix מתועד, resolution fix מתועד). ראה כן את ההערה על ה-API key למטה. |

### הערת מידע — DEEPAR_API_KEY קשיח בקוד לקוח
```js
const DEEPAR_API_KEY = 'a103cc0834883df8761d40338796a91de73a80eda4cd962bf5089f94a0250e7c42523f49b0393378';
```
ב-SDK-ים כמו DeepAR זה בדרך כלל *מכוון* — המפתח מיועד לרוץ בצד קליינט ונעול לפי domain/bundle-id ברמת ה-vendor, לא סוד אמיתי. לא מסמן כבאג, רק כדאי לוודא מול קונסולת DeepAR שהמפתח נעול לדומיין/האפליקציה שלך ולא "מפתח master" עם הרשאות רחבות מדי.

---

## סיכום — מה אני צריך ממך כדי להמשיך

1. **GroupUpdatesBar** — `DEMO_GROUP_UPDATES` בפרודקשן: מכוון או באג?
2. **KliqPulseBoard** — מה שם השדה האמיתי מה-backend לסימון פולס כ"מערכתי" (אם קיים)?
3. **`_submitSecurityReport`** — מאיפה אמור להגיע ה-base URL, כדי לחלץ לקובץ משותף אחד?
4. **KliqCameraFilters** — `grep -rn "from '.*KliqCameraFilters'"` בכל ה-repo, לבדוק אם מישהו עושה default import.
5. **PostCard.handleShareToPulse** — האם `handlePulseSubmit` (ב-AppModals) הוא המקום הנכון להעלות שם את מונה השיתופים במקום כאן?

לא ביצעתי שינויי קוד בבאץ' הזה — כל הממצאים תלויים בהחלטות ארכיטקטורה/דאטה שרק אתה יכול לאשר, בהתאם לכלל "לא ממציאים דבר שלא אומת".
