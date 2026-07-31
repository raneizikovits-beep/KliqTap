# דוח אודיט הנדסי — Users Module
**קבצים:** `users.service.ts` / `users.controller.ts` / `users.module.ts`
**תאריך:** 30.06.2026

---

## תמונת מצב — מה היה טוב לפני שנכנסנו

לפני שמפרטים את הבעיות חשוב לומר את האמת: ה-Users module הוא הכי בשל מבין כל מה שסקרנו עד כה. כבר קיימים בו: `$transaction` על `awardPoints` ועל `toggleFollow`, whitelist שדות ב-`updateUser` ו-`updateSettings`, admin check ב-`isUserAdmin`, ban via Supabase Auth native, `deleteAccount` עם הסבר ארכיטקטוני מלא על הסדר הנכון של מחיקת DB לפני מחיקת Auth identity, `getSupabaseAdmin()` lazy singleton עם בדיקת env vars לפני אתחול. כל אלה — נכונים ונשארים בדיוק כפי שהם.

שתי בעיות אמיתיות מצאתי, שתיהן בוצעו ותוקנו.

---

## ממצא #1 (חומרה גבוהה) — `GET /users/vibe-status` לא ניתן להגעה בפועל

### מה קרה

ב-`users.controller.ts`, `@Get('vibe-status')` היה מוצהר **אחרי** `@Get(':id')`:

```
שורה 83:  @Get(':id')        → getUserById
שורה 141: @Get('vibe-status')  → getVibeStatus   ← לעולם לא מגיעים לכאן
```

NestJS משתמש ב-Express תחת הקלעים, ו-Express רושם ומתאים נתיבים **בסדר ההצהרה שלהם**. `:id` הוא wildcard שמתאים לכל מחרוזת — כולל `vibe-status`. אז בקשה ל-`GET /users/vibe-status` תמיד נקלטה על ידי `getUserById` עם `id='vibe-status'`, מה שמחזיר 404 NotFoundException (או, גרוע יותר — user שה-ID שלו במקרה הוא `vibe-status`) במקום לקרוא ל-`getVibeStatus`.

### הסיבה שזה קרה

הנתיב הזה כנראה נוסף מאוחר יותר ונצמד לסוף הקלאס בלי לשים לב לסדר הקיים. זה דפוס שחוזר בצוותים שעובדים על אותו קובץ לאורך זמן.

### התיקון

העברתי את `@Get('vibe-status')` לפני `@Get(':id')`. **הכלל:** כל נתיב GET סטטי (ללא params) חייב להיות מוצהר לפני כל `@Get(':id')` wildcard באותו קלאס. הנתיבים `me`, `settings`, `leaderboard`, `preview/:id` כבר היו נכונים — רק `vibe-status` היה בסוף הקובץ.

**הסדר הנכון כעת:**
```
@Get('me')
@Get('settings')
@Get('leaderboard')
@Get('vibe-status')   ← הועבר לכאן
@Get('preview/:id')
@Get(':id')           ← wildcard, תמיד אחרון
```

---

## ממצא #2 (חומרה גבוהה) — `updateMotivation`: Race Condition + נקודות שליליות

### מה קרה

```ts
// קוד ישן:
const user = await this.prisma.user.findUnique({ where: { id }, select: { points: true } });
let newPointsTotal = user?.points || 0 + points;
// ... עוד לוגיקה ...
return this.prisma.user.update({ data: { points: newPointsTotal } });
```

שתי בעיות נפרדות, שתיהן בקריאה הזו:

**1. Race Condition (קלאסית read-modify-write):**
שני callers מקבילים קוראים את אותו ערך התחלתי, שניהם מחשבים ממנו, ושניהם כותבים — הכתיבה האחרונה מנצחת, וסה"כ הנקודות עלה בפחות מהנכון. לדוגמה:
- caller A קורא `points=1000`, מחשב `1000+50=1050`
- caller B קורא `points=1000`, מחשב `1000+50=1050`
- שניהם כותבים 1050 — במקום 1100

הסיכוי לרוץ למצב הזה אינו ספקולטיבי: `CommunitiesService` כבר קורא ל-`updateMotivation(-500)` וגם לpotential refund של `+500` — שני calls שיכולים לרוץ בפרק זמן קצר אם יש כשל-ותיקון.

**2. נקודות שליליות:**
לא היה שום floor. `updateMotivation(userId, -500, ...)` על משתמש עם 200 נקודות היה כותב -300 לבסיס הנתונים. `CommunitiesService` בודק `user.points < 500` לפני שקורא, אבל חלון הrace condition שתוארה מעל עדיין יכול לייצר מצב שבו הבדיקה הזו עוברת אבל הכתיבה בפועל מייצרת ערך שלילי. וקריאה ישירה מ-admin route ב-controller (`PATCH admin/:targetId/motivation`) עם `points: -9999` לא נבדקת בשום מקום.

### התיקון

עטפתי את כל גוף הפונקציה ב-`$transaction`, כדי שה-read ו-write על נקודות יהיו אטומיים. הוספתי floor של 0 בתוך אותה transaction:

```ts
return this.prisma.$transaction(async (tx) => {
  const updateData: any = {};

  if (points !== undefined) {
    const user = await tx.user.findUnique({ where: { id }, select: { points: true } });
    let newPointsTotal = (user?.points ?? 0) + points;
    if (newPointsTotal > 1_000_000_000) newPointsTotal = 1_000_000_000; // cap
    if (newPointsTotal < 0) newPointsTotal = 0; // floor — נקודות לא יהיו שליליות
    updateData.points = newPointsTotal;
  }

  if (streak !== undefined) updateData.streak = streak;
  if (badges && Array.isArray(badges)) updateData.badges = { set: badges };

  return tx.user.update({ where: { id }, data: updateData, select: {...} });
});
```

### קישור לאודיט הקודם

בדוח Communities ציינתי שהנחתי ש-`updateMotivation(userId, +500)` הוא ה-inverse הסימטרי של `updateMotivation(userId, -500)`. הקוד שמולי מאשר שזה נכון: הפונקציה מחשבת `currentPoints + points`, כך שחיובי מוסיף ושלילי מפחית. ה-floor שהוספתי עכשיו **מבטיח** שה-refund הזה לא יכול לפגוע במשתמש אם מסיבה כלשהי ה-race הגיע למצב שלילי.

---

## מה שנבדק ונמצא תקין — לא שונה

### `users.module.ts`
נקי לחלוטין. Imports נכונים, `UsersService` מיוצא כנדרש על ידי CommunitiesModule, `PrismaModule` imported. **לא בוצע בו שום שינוי.**

### `awardPoints` (gamification engine)
משתמש ב-`$transaction` — כבר תקין. Composite unique key `userId_date` מוודא שה-tracker היומי לא ייצור duplicates. הגבלות יומיות (cap לפי category) עובדות נכון. ✅

### `toggleFollow`
עטוף ב-`$transaction` עם בדיקת self-follow. ✅

### `deleteAccount`
הסדר Prisma-first → Auth-second נכון ומוסבר. ה-`Pulse.userId` nullification לפני delete מטפל בה-NoAction FK. הלוג הקריטי אם ה-Auth deletion נכשל — נכון. ✅

### `setUserBanStatus` + `getSupabaseAdmin()`
Lazy init עם בדיקת env vars, `ban_duration: 'none'` לביטול ban, `876000h` (~100 שנה) כ-effectively permanent — הכל תקין. הערת הcaveat על tokens שכבר הונפקו — נכונה ומתועדת. ✅

### `updateUser` + `updateSettings`
Whitelist fields בשני המקרים — מניעה נכונה של mass assignment. ✅

### `isUserAdmin`
`select: { isAdmin: true }` בלבד — לא טוען שורה שלמה. ✅

---

## ממצאים שדגלתי — לא תוקנו, החלטה שלך

### (1) `findOneById` ו-`getProfilePreview` — posts ללא pagination

שני הפונקציות טוענות **את כל הפוסטים של המשתמש** בלי שום `take` limit, עם עד 50 תגובות לכל פוסט:

```ts
posts: {
  where: { deletedAt: null },
  orderBy: { timestamp: 'desc' },
  // ← אין take. לא כלום.
  include: {
    comments: { take: 50 ... }
  }
}
```

`findOneById` נקרא על ידי `GET /users/me` — ה-endpoint הנטען הכי הרבה באפליקציה. משתמש עם 200 פוסטים = 200 שורות × 50 תגובות = עד 10,000 שורות בכל לחיצת "פרופיל". זה עובד עכשיו עם בסיס משתמשים קטן, אבל זה צוואר בקבוק מובנה.

**לא תיקנתי** כי הוספת `take: 20` היא **שינוי breaking** לפרונטאנד — הפרופיל יפסיק להציג את כל הפוסטים בבת אחת. הדרך הנכונה היא cursor-based pagination: endpoint נפרד `GET /users/:id/posts?cursor=xxx&take=20`, ו-`GET /users/me` יחזיר רק פרופיל בלי פוסטים בכלל. זה שינוי שדורש תיאום עם הפרונטאנד.

### (2) `updateDailyStreak` — `awardStreakPoint = true` גם על streak שנשבר

כשמשתמש מפסיד יום (`daysSinceLast > 1`):
```ts
newStreak = 1;        // הרצף מאופס
awardStreakPoint = true; // ← גם מקבל נקודה?
```

גם ה"שבירה" וגם ה"ריסטרט" מקנים נקודה. זה אומר שמשתמש שנכנס אחרי 30 יום חוסר מקבל נקודה בדיוק כמו מי שנכנס 30 יום ברצף. יכול להיות שזה מכוון ("כל יום חדש שמגיע = +1 נקודה, ללא קשר לרצף") — אבל כדאי שתאשר. לא שיניתי.

### (3) `updateDailyStreak` — לא עטוף ב-`$transaction`

קוראים `user.lastLoginAt` ואז מעדכנים בנפרד. שני logins מקבילים בשנייה הראשונה של היום יכולים שניהם לעבור את הבדיקה `daysSinceLast === 1` ושניהם להוסיף streak. בפועל, הסיכוי לזה קטן (login events הם נדירים יחסית), וה-consequence קטן (streak ×2 עם מקסימום +1 נקודה פעמיים). דגלתי אבל לא תיקנתי — לא שווה את ה-complexity overhead לסיכון הזה.

### (4) `updateLocation` — אין validation על טווח קואורדינטות

`latitude` ו-`longitude` מגיעים ישירות מה-body בלי בדיקה שהם בטווח חוקי (-90..90, -180..180). ערך כמו `latitude: 9999` יעבור בשקט ל-DB. Postgres יכול לאחסן את זה אם העמודה היא `DOUBLE PRECISION` רגילה, אבל אם תוסיף בעתיד גאו-קוורי או PostGIS, הנתונים יהיו פגומים. DTO שדות `@Min/@Max` על `latitude`/`longitude` יפתרו את זה.

### (5) `updateSettings` — מחזיר HTTP 200 גם בכישלון

```ts
} catch (error) {
  return { success: false, message: "Settings sync skipped to prevent crash." };
}
```

כשל ב-DB (שרת מת, constraint violation) מחזיר HTTP 200 עם `{ success: false }`. זה שובר את ה-HTTP contract — הלקוח צריך 500 כדי לדעת שמשהו לא עבד. לא שיניתי כי זה שינוי behavioral שיכול לשבור קוד פרונטאנד שמסתמך על HTTP 200 עם `success: false`. לשקולך להחליף ל-`throw new InternalServerErrorException` בתוך ה-catch.

---

## פתרון של שאלה פתוחה מאודיט Communities

בדוח הקודם כתבתי: *"הנחה שאני חושף בפירוש: הזיכוי מניח ש-`updateMotivation(userId, +500)` הוא הפעולה הסימטרית המדויקת ל-`updateMotivation(userId, -500)`. לא ראיתי את `users.service.ts` — אם יש תופעות לוואי נוספות..."*

**עכשיו אני רואה את הקוד.** מאשר: `updateMotivation` עושה רק חשבון נקודות + streak set + badges set. אין תופעות לוואי נוספות (לא לוג נקודות, לא level-up event, לא analytics). ה-refund שהוספתי בCommunitiesService תקין במלואו.

הדרך ה"נכונה יותר" מארכיטקטורה עדיין היא `prisma.$transaction` שיעטוף גם את `updateMotivation` וגם את `pulse.create` יחד — אבל לזה נדרש `updateMotivation` לקבל Prisma `tx` client מבחוץ. כרגע הפרמטר הזה לא קיים ב-signature. עם ה-floor שהוספתי ב-`updateMotivation` עצמה, המצב הגרוע ביותר הוא: pulse.create נכשל, refund נשלח, אבל בגלל ה-floor הנקודות לא ירדו מתחת ל-0 אפילו ב-race. זה מספיק בטוח לפרודקשן.

---

## סטטוס סופי — Users Module

| קובץ | שינויים |
|---|---|
| `users.controller.ts` | ✅ תיקון routing: `@Get('vibe-status')` הועבר לפני `@Get(':id')` |
| `users.service.ts` | ✅ תיקון `updateMotivation`: `$transaction` + floor 0 |
| `users.module.ts` | ✅ נבדק, נמצא תקין במלואו — לא שונה |

כל שלושת הקבצים עברו TypeScript syntax check — נקי.

**5 פריטים שדגלתי אך לא שיניתי** (כולם מתועדים למעלה עם הסיבה): posts without pagination, streak-reset point award, `updateDailyStreak` לא atomic, location bounds validation, `updateSettings` HTTP 200 on error.
