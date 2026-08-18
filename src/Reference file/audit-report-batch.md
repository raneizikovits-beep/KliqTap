# דוח ביקורת הנדסית — Batch: 10 קבצים
**AppModals · CommentsSheet · EditProfileView · GroupDetailsSheet · AiChatBubble · BottomAdBanner (+ .web) · CommonComponents · filters.json · GroupCard**

מתודולוגיה: קריאה מלאה של כל קובץ, מיפוי תלויות צולבות (מי קורא למי, מי כבר "מתוקן" ומה עדיין חשוף), ותיקוני root-cause בלבד.

---

## 🔴 ממצא קריטי 1 — GroupDetailsSheet.js: URL פרודקשן קשיח (Hardcoded)

```js
async function _submitSecurityReport(reportedId, reason, token) {
    ...
    const resp = await fetch('https://api.kliqtap.com/security/report', { ... });
```

זה בדיוק אותו pattern שכבר אותר וטופל בביקורות קודמות (hardcoded production API URLs). כאן זה חמור יותר כי מדובר ב-flow של **דיווח על ניצול לרעה/תוכן פוגעני** — אם ה-base URL ישתנה (staging/prod switch, migration לדומיין אחר וכו') הפיצ'ר הזה יישבר בשקט, בלי error גלוי, כי `_submitSecurityReport` בולע exceptions ומחזיר `false` בלבד.

**לא תיקנתי את זה בפועל** — בהתאם לכלל שלך "לא להמציא endpoint שלא אומת", אני צריך שתגיד לי מאיפה הקובץ הזה *אמור* לקבל את ה-base URL (יש קונפיג מרכזי? `constants/api.js`? env var?). ברגע שתגיד לי — זה תיקון של שורה אחת.

---

## 🟠 ממצא 2 — CommentsSheet.js: קובץ יתום (ghost file) — אותו pattern כמו LeaderboardModal/LocationPicker

בדקתי cross-file: **אף קובץ אחר ב-batch הזה לא מייבא `CommentsSheet`**. ב-`AppModals.js` הזרימה של תגובות על פוסט (`secondSheet.source === 'PostComments'` וגם `thirdSheet.source === 'Comments'`) מנותבת במפורש דרך `PostCommentsModal` (מ-`./modals/PostCommentsModal`) — לא דרך `CommentsSheet`.

כלומר `CommentsSheet.js` הוא **מימוש כפול ומלא** (יש לו `CommentItem` עצמאי, `resolveUser`, upload תמונה, delete, dark mode — עבודה רצינית) שכנראה לא מחובר לשום מקום בפועל. ה-header של הקובץ עצמו מציין V6.4 עם תיקונים קריטיים (N+1 query, image upload חסר) — כלומר מישהו (אולי בעבר) השקיע בתיקון קובץ שאולי בכלל לא רץ ב-production.

**זה בדיוק המלכודת שכבר תפסת עם LeaderboardModal ו-LocationPicker** — יכול להיות שיש מקום שלישי (לא ב-batch הזה) שכן מייבא את `CommentsSheet`, ואז זה לא ghost. אני לא יכול לאשר את זה בלי לראות את `PostCommentsModal.js` וחיפוש `grep -r "CommentsSheet"` על כל ה-repo.

**מה שאני ממליץ:** תריץ `grep -rn "CommentsSheet" client/src/` על כל הפרויקט. אם אין hits מחוץ לקובץ עצמו — זה קוד מת שצריך להחליט: למחוק, או (אם ה-image-upload logic שם עדיף) למזג אותו לתוך `PostCommentsModal.js` ולמחוק את הכפילות.

---

## ✅ תוקן — AppModals.js: קוד מת (dead code)

```js
import { ..., Dimensions, Platform } from "react-native";
...
const { height } = Dimensions.get('window');
```

`height` לא נקרא באף מקום בקובץ, ו-`Platform` מיובא ולא נעשה בו שימוש בכלל. הסרתי את שניהם — קובץ מתוקן מצורף. זה גם מונע חזרה לבאג שכבר תיקנת בעבר (Dimensions.get נתפס ב-module load ולא מתעדכן ב-rotation) — כאן זה פשוט לגמרי לא היה בשימוש, אז אין סיכון רגרסיה.

---

## 🟡 ממצא 3 — BottomAdBanner.js: unit ID אחד ל-iOS ול-Android גם יחד

```js
unitId={__DEV__ ? TestIds.BANNER : 'ca-app-pub-2810133228265423/8575908836'}
```

ב-AdMob, ה-practice הרגיל הוא ליצור **ad unit נפרד לכל פלטפורמה** (iOS app / Android app נרשמים בנפרד ב-console, כל אחד עם unit ID משלו). כאן יש ID בודד שמשמש את שני הפלטפורמות. זה *עלול* להיות תקין אם בכוונה הגדרת אפליקציה יחידה ב-AdMob console שמכסה את שתיהן, אבל אם לא — אתה מאבד reporting נפרד ואולי fill-rate. לא נגעתי בזה כי זה תלוי בהחלטת קונפיגורציה שלך ב-AdMob console, לא בבאג קוד. תגיד לי אם יש unit ID נפרד ל-Android ואוסיף `Platform.select`.

---

## 🟢 ממצא מידע — filters.json: `active_weekly_drop` לא מחובר לשום פילטר

```json
"active_weekly_drop": "week_1_launch",
"filters": [ ... כל הפילטרים עם "is_always_available": true ... ]
```

השדה `active_weekly_drop` קיים ברמת הקובץ, אבל **אף פילטר לא מסומן כ"שייך" לדרופ השבועי** (אין שדה כמו `drop_id` על אף filter, וכולם `is_always_available: true`). כלומר מנגנון ה-weekly-drop (פילטרים זמינים לזמן מוגבל) קיים בסכמה אבל לא מיושם בפועל בדאטה הזה — או שהוא ממתין ל-drop הראשון שעדיין לא הוזן, או שהוא מת. שווה בדיקה מול ה-consumer של הקובץ הזה בקוד (מי קורא ל-`active_weekly_drop`) כדי לוודא שזה לא לוגיקה שקטה שאף פעם לא מפעילה כלום.

---

## קבצים שנבדקו ונמצאו תקינים (ללא שינוי)

| קובץ | ממצא |
|---|---|
| `EditProfileView.js` (V2.1) | תוקן כראוי בעבר — location/website אכן נכנסים ל-`updates` payload, ה-useEffect תלוי ב-`user?.id` ולא ב-`user` שלם, anthem parsing עם global regex. אין ממצא חדש. |
| `GroupCard.js` (V2.1) | dark mode מלא, isMember logic משותף עם GroupDetailsSheet דרך `isUserMemberOfGroup` המיוצא — נכון ל-DRY. |
| `AiChatBubble.js` (V1.1) | guard על `!message`, memo() תקין. |
| `CommonComponents.js` (V1.1) | VIBE_COLORS/VIBE_EMOJIS ב-module scope, "Tired" קיים בשתי המפות. |
| `BottomAdBanner.web.js` | View ריק תקין ל-web (מודעות מובייל לא רלוונטיות שם). |

---

## סיכום פעולות נדרשות ממך

1. **דחוף:** מה ה-base URL constant הנכון ל-`_submitSecurityReport` ב-`GroupDetailsSheet.js`?
2. **חשוב:** `grep -rn "CommentsSheet"` על כל ה-repo — לוודא אם זה קוד מת.
3. **קל:** יש unit ID נפרד ל-Android ב-AdMob, או שה-ID הקיים מכוון בכוונה לשתי הפלטפורמות?

הקובץ המתוקן (`AppModals.js`) מצורף.
