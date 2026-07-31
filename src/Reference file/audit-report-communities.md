# דוח אודיט הנדסי — Communities Module
**קבצים:** `communities.service.ts` / `communities.controller.ts` / `communities.module.ts`
**תאריך:** 30.06.2026

---

## לפני הכל — הממצא שצריך לטפל בו עוד היום

`AdminGuard` מיובא ב-`communities.controller.ts`, ורשום נכון כ-provider ב-`communities.module.ts`. אבל בקוד בפועל הוא **לא היה מיושם בשום `@UseGuards()`** — שני הראוטים `POST admin/notice` ו-`DELETE admin/notice/clear` היו מוגנים רק ב-`JwtAuthGuard`, כלומר **כל משתמש מחובר, לא רק אדמין**, יכול היה:

1. לפרסם הודעת `"🚨 EMERGENCY"` גלובלית ללוח המודעות (`Pulse Board`) שמוצג לכל המשתמשים, עם כל טקסט/תמונה שהוא רוצה.
2. למחוק (לאפס תפוגה) של כל הודעת אדמין/מערכת ש**הוא עצמו** יצר (הסקופ של `clearAdminNotices` לפי `authorId` לפחות תקין — אז זה לא היה יכול למחוק הודעות של אדמינים אחרים, רק את שלו).

זה לא רק חור אבטחה — זה גם **עוקף את כל הכלכלה** של `user/announcement`: ראות מה-`getActivePulse()` לא מבדילה בין "הודעת אדמין" ל"הכרזת משתמש" — היא פשוט מחזירה את ה-Pulse הלא-פג-תוקף האחרון. אז במקום לשלם 500 Vibe Points על `POST user/announcement`, כל משתמש יכול היה פשוט לקרוא ל-`POST admin/notice` בחינם ולקבל **תג "EMERGENCY" שנראה רשמי יותר** מהכרזה רגילה.

הסיבה שזה קרה כנראה ברורה מההערות שהיו בקוד: ליד שני הראוטים האלה הייתה הערה מפורשת — `🔓 הוסר מנעול הניהול` — שסותרת ישירות את הערת הכותרת של אותו קובץ (`V5.2: ... WITH SERVER-SIDE ADMIN GUARD`). מישהו (כנראה במהלך דיבוג) הוריד את ה-Guard בפועל ולא עדכן את שורת ה-import/comment בחזרה. **שוחזר.**

```ts
// היה:
@UseGuards(JwtAuthGuard) 
@Post('admin/notice')

// אחרי התיקון:
@UseGuards(JwtAuthGuard, AdminGuard)
@Post('admin/notice')
```

זהה גם ל-`admin/notice/clear`. שני התיקונים מיושמים בקובץ המצורף.

⚠️ **דבר אחד שאני לא יכול לאשר בלי לראות אותו:** את ההתנהגות המדויקת של `AdminGuard` עצמו (`admin.guard.ts`) — לא קיבלתי את הקובץ הזה. ההנחה שלי, מבוססת על הערת הכותרת של ה-controller ("רק משתמשים עם isAdmin=true ב-DB"), היא ש-Guard בודק שדה `isAdmin` על המשתמש. שווה שתאשר/תבדוק את זה ישירות מול הקובץ עצמו לפני שאתה דוחף לפרודקשן — אם יש שם באג נפרד (למשל בדיקה הפוכה, או תלות שלא מסתדרת ב-DI), התיקון שלי ב-controller לא יציל אותך מזה.

---

## ממצא #2 (חומרה גבוהה) — ניפוח מספר חברים ב-`joinCommunity`

```ts
const { error } = await this.supabase.from('community_members').insert({...});
if (error && error.code !== '23505') throw error;
await this.supabase.rpc('increment_community_members', { comm_id: communityId }); // ⬅ רץ תמיד
```

קוד `23505` ב-Postgres הוא unique-violation — כלומר "המשתמש הזה כבר חבר בקהילה הזו". הקוד **בכוונה** סולח לשגיאה הזו (לא throw), וזה תקין כעיקרון — אבל אז הוא ממשיך וקורא ל-RPC שמעלה את `member_count` ב-1 **בלי תנאי**, גם כשה-insert בפועל נכשל ולא נוצרה שום שורת חברות חדשה.

המשמעות בפועל: משתמש יכול לקרוא ל-`POST /communities/join` עם אותו `communityId` שוב ושוב, ולכל קריאה (אחרי הראשונה) המספר המוצג של "חברים בקהילה" יעלה ב-1 — בלי שהוא בפועל הצטרף שוב. זה הופך קל יותר בגלל ש-`@SkipThrottle()` מוצמד לראוט הזה ספציפית ב-controller (כלומר אין שום rate-limit שמגביל כמה פעמים אפשר לדפוק על זה בשנייה).

**התיקון:** ה-RPC רץ רק אם `!error` (כלומר רק כשה-insert באמת הצליח ונוצרה שורה חדשה):

```ts
if (!error) {
  await this.supabase.rpc('increment_community_members', { comm_id: communityId });
}
```

נקודה נוספת שלא תיקנתי בכוונה, רק מסמן: **אין שום `leaveCommunity`** בקובץ הזה. גם בלי הבאג, המונה הזה יכול רק לעלות, אף פעם לא לרדת — זה פער פיצ'ר, לא רק באג.

ולגבי `@SkipThrottle()` על `join` — אחרי התיקון למעלה, ה-exploit הספציפי של "ניפוח מונה" נסגר (כי קריאות חזרות פשוט יפגעו ב-23505 ולא יעשו כלום). אבל זה עדיין משאיר ראוט שמבצע insert ל-DB בלי שום rate-limit כלל. לא הסרתי את ה-`@SkipThrottle()` כי לא ידעתי אם זה הוחלט בכוונה (למשל בשביל UX של "join all" מהיר) — זו החלטה שלך, רק מסמן את הקשר בין הדברים.

---

## ממצא #3 (חומרה גבוהה) — חיסור נקודות לא-אטומי ב-`postUserAnnouncement`

```ts
await this.usersService.updateMotivation(userId, -500, undefined, undefined); // מחסיר נקודות
return this.prisma.pulse.create({ ... }); // אם זה נכשל — אין refund, אין הכרזה
```

שני שלבים נפרדים, בלי `transaction`, בלי שום רשת ביטחון. אם `pulse.create` נכשל מכל סיבה (תקלת DB, constraint violation, רשת) — המשתמש כבר שולמו לו 500 נקודות, ולא קיבל שום הכרזה בתמורה. זה בדיוק הדפוס המסוכן של "לחייב ואז אולי לא לספק".

**התיקון שיושם:** עטפתי את `pulse.create` ב-`try/catch`, ובמקרה כשלון — זיכוי מפורש של 500 הנקודות בחזרה, עם לוג קריטי אם גם הזיכוי נכשל (כדי שלפחות תדע לטפל ידנית במקרה הקצה הזה):

```ts
try {
  return await this.prisma.pulse.create({...});
} catch (err) {
  await this.usersService.updateMotivation(userId, 500, undefined, undefined).catch(refundErr => {
    console.error('[CommunitiesService] CRITICAL: failed to refund...', { userId, refundErr });
  });
  throw new InternalServerErrorException('...your points have been refunded.');
}
```

⚠️ **הנחה שאני חושף בפירוש:** הזיכוי הזה מניח ש-`updateMotivation(userId, +500, ...)` הוא הפעולה הסימטרית המדויקת ל-`updateMotivation(userId, -500, ...)`. לא ראיתי את `users.service.ts` בפועל — אם לפונקציה הזו יש תופעות לוואי נוספות שלא סימטריות אוטומטית (כתיבה ללוג נקודות, בדיקת level-up, אירוע analytics וכו'), צריך שתאשר את זה. הדרך ה"נכונה" ארכיטקטונית היא `prisma.$transaction()` אמיתי שעוטף גם את עדכון הנקודות וגם את יצירת ה-pulse באטומיות מלאה — אבל זה מחייב ש-`updateMotivation` יוכל לקבל Prisma transaction client (`tx`) מבחוץ, וזה שינוי ל-contract של `UsersService` שלא רציתי לנחש בלי לראות את הקובץ. אם תשלח לי אותו, אני יכול לעשות את זה נכון לגמרי.

---

## ממצא #4 (חומרה בינונית) — שליפת `trending_topics` נזרקת לפח + תיעוד מטעה

```ts
const [trends, featured, live, communities] = await Promise.all([
  this.supabase.from('trending_topics').select('*')...,  // ⬅ "trends" לא נקרא יותר אף פעם
  ...
]);
// ...
const trendingTopicsData = [ /* 10 אובייקטים קשיחים */ ];
return { trendingTopics: trendingTopicsData, ... }; // trends.data מעולם לא נכנס לתשובה
```

`getExploreData()` הוא כנראה הראוט הנפתח הכי הרבה באפליקציה (מסך ה-Explore). בכל קריאה אליו, הוא שולח שליפה מלאה ל-`trending_topics` בענן — ואז **לא משתמש בתוצאה בכלל**, ומחזיר במקום 10 אובייקטי "Trend" קשיחים לחלוטין. זה round-trip מלא ל-DB שמשולם על כל user, על כל refresh, בשביל בדיוק כלום. הסרתי את השליפה המתה.

יש כאן גם ניגוד פנימי בתוך הפונקציה עצמה ששווה לשים אליו לב: ה-fallback של `liveZonesData` עושה את זה **נכון** — "תשתמש בדאטה האמיתי אם יש, אחרת fallback" (`live.data?.length ? live.data : [...]`). ה-trending topics עשו את זה **לא נכון** — "תמיד תחזיר את הקשיח, בלי קשר אם יש דאטה אמיתי או לא" (ולמעשה גם לא נתנו לדאטה האמיתי הזדמנות, כי לא נעשה בו שימוש בכלל). תיקנתי את התיעוד כדי שיגיד את האמת (זו רשימה "curated", לא "הזרקה שמחליפה דאטה אמיתי" — כי לא היה דאטה אמיתי להחליף), והשארתי TODO מדויק עם השלבים לחבר את זה אמיתית כש-`trending_topics` יהיה מוכן עם ה-schema הנכון (לא ניחשתי את ה-schema של הטבלה, כי לא ראיתי אותה).

**שאלה אליך:** יש שורות אמיתיות ב-`trending_topics` כבר עכשיו? אם כן, באיזו צורה (אילו עמודות)? אם תשלח לי, אני יכול לחבר את זה נכון תוך דקות, מראה את ה-fallback בדיוק כמו `live_zones`.

נקודה נוספת ששמתי לב אליה בתוך הרשימה הקשיחה עצמה — **לא שיניתי אותה בלי לשאול אותך**: ה-trend `DuetChallenge` מכיל `payload: { partnerId: 'Eliaz_Sagiv' }`. אם זה שם אמיתי של מישהו ולא placeholder גנרי, זה נחשף כרגע **לכל משתמש בעולם** שפותח את ה-Explore tab. תגיד לי אם זה מכוון (למשל seed account אמיתי למצב דמו) או שצריך להחליף ל-placeholder גנרי — זו בדיוק הסוג של החלטה שלא רציתי לקבל בשמך.

---

## מה נבדק ונמצא תקין — לא שונה

- `communities.module.ts` — ה-imports, ה-providers (כולל רישום `AdminGuard`), וה-exports נכונים ותקינים ב-100%. **לא בוצע בו שום שינוי** — אין צורך.
- `getActivePulse()` — לוגיקת ה-filter (`expiresAt: { gt: new Date() }`) וה-`orderBy` תקינים, מחזיר את ה-Pulse הנכון.
- אתחול ה-Supabase client עם `transport: ws` — תקין כקונספט (Node.js צריך פולי-פיל ל-WebSocket ש-דפדפן מקבל באופן טבעי). שווה לציין: לא מצאתי שום `.channel()`/`.subscribe()` בקובץ הזה בכלל — כלומר הקונפיג הזה מגדיר יכולת Realtime שהשירות הזה בפועל לא משתמש בה. כל עוד client Supabase לא פותח חיבור websocket באופן יזום רק כי הקונפיג קיים (וזה ההתנהגות הסטנדרטית שלו — חיבור lazy רק כש-channel נפתח), זה לא מזיק, רק קוד שיכול להיות שהועתק משירות אחר (כמו ה-chat) ולא פוּנה. לא שיניתי, רק מסמן.
- ה-3-way fallback chain לחילוץ `userId` (`req.user?.userId || req.user?.id || req.user?.sub`) חוזר על עצמו 4 פעמים זהה ב-controller. לא באג, אבל DRY violation קלאסי — helper function או `@CurrentUser()` custom decorator (`createParamDecorator`) יחסכו את החזרה. לא נגעתי בזה כי זה קוסמטי טהור ולא רציתי להגדיל את ה-diff מעבר לתיקוני נכונות אמיתיים.

---

## פערי אימות קלט (Validation) — דגל, לא תיקון

`postAdminNotice(userId, noticeData: any)` ו-`postUserAnnouncement` עם `body: any` / `body: { text: string }` — שני הטיפוסים האלה הם רק hint בזמן קומפילציה, לא אכיפה בזמן ריצה. בפועל: אם `expiresInHours` מגיע כמחרוזת לא-מספרית (למשל `"abc"`), `(expiresInHours || 24) * 3600000` ייתן `NaN`, ו-`new Date(NaN)` ייצור Invalid Date — ש-Prisma/Postgres עלולים לדחות עם שגיאה לא-מטופלת (500 מכוער במקום 400 נקי). לא הוספתי DTO + `class-validator` בעצמי בסיבוב הזה כדי לא להגדיל את ה-diff סביב הנחה (אם `class-validator`/`class-transformer` כבר מותקנים, ואם יש `ValidationPipe` גלובלי קיים ב-`main.ts` או לא) — אבל אם תרצה, זו תוספת קטנה ובטוחה:

```ts
class PostAdminNoticeDto {
  @IsOptional() @IsString() @MaxLength(500) text?: string;
  @IsOptional() @IsString() @MaxLength(60) title?: string;
  @IsOptional() @IsUrl() imageUrl?: string;
  @IsOptional() @IsNumber() @Min(1) @Max(9999) expiresInHours?: number;
  @IsOptional() @IsBoolean() isEmergency?: boolean;
}
```
עם `@Body() body: PostAdminNoticeDto` + `@UsePipes(new ValidationPipe({ whitelist: true }))` על אותו ראוט (בטוח להוסיף גם אם יש pipe גלובלי קיים — Nest פשוט יריץ את שניהם, בלי קונפליקט).

---

## המלצות לביצועים (לא תוקן, לשיקולך)

`getExploreData()` מריץ עכשיו 3 שליפות Supabase מקבילות בכל קריאה, בלי שום caching. אם זה אכן המסך הנפתח ביותר באפליקציה, ואתה כבר מחזיק מודול Redis בבקאנד (מהאודיט הקודם על Storage/Redis/Permissions/Users) — זה מועמד טבעי ל-cache בעל TTL קצר (30-60 שניות), כי `featured_cards`/`live_zones`/`communities` (לפי `member_count`) לא משתנים כל שנייה. זה יכול לחתוך עומס DB משמעותית כשמספר המשתמשים יעלה.

ל-`joinCommunity`, אם תרצה גם תיקון אטומי וגם round-trip יחיד (במקום insert+rpc נפרדים), הדרך הנכונה היא פונקציית Postgres יחידה שעושה `INSERT ... ON CONFLICT DO NOTHING` ומגדילה את המונה רק אם שורה אכן נוספה — אבל בהתאם למדיניות שלך (לא `prisma migrate`, שינויי DB רק ידנית ב-Supabase SQL Editor), אני כותב לך כאן SQL מוכן שתוכל להדביק בעצמך, ולא נוגע בזה אוטומטית:

```sql
CREATE OR REPLACE FUNCTION join_community_atomic(p_user_id uuid, p_community_id uuid)
RETURNS boolean AS $$
DECLARE inserted boolean;
BEGIN
  INSERT INTO community_members (user_id, community_id)
  VALUES (p_user_id, p_community_id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted THEN
    UPDATE communities SET member_count = member_count + 1 WHERE id = p_community_id;
  END IF;
  RETURN inserted > 0;
END;
$$ LANGUAGE plpgsql;
```
(לא הרצתי את זה — זה כתוב בשבילך להחליט אם וכמה רוצה אותו.)

---

## מה שלא רלוונטי לשלושת הקבצים האלה

ביקשת גם סעיף "AI Systems Assessment" (Agent Reliability, RAG, Vector DB, וכו'). שלושת הקבצים האלה הם service/controller/module סטנדרטיים ל-communities ו-pulse board — אין בהם שום agent, embedding, RAG, או vector logic. הסעיף הזה לא רלוונטי לקוד שקיבלתי, ולא רציתי לכתוב לך תוכן מומצא רק כדי "למלא" קטגוריה — אם תרצה אודיט אמיתי על שכבת ה-AI matching (KliqMind), תצטרך לשלוח לי את הקבצים הרלוונטיים אליה בנפרד.

באותו רוח: לא נתתי ציון "Production Readiness 0-100" מספרי. נתינת מספר מדויק לשלושה קבצים מתוך מערכת גדולה בהרבה שלא ראיתי את כולה תהיה המצאה שנשמעת מדויקת בלי שום בסיס אמיתי. במקום זה, פסק זמן כן: **לפני התיקון, הקבצים האלה לא היו בטוחים לפרודקשן** (חור ה-AdminGuard בלבד מספיק כדי לפסול), **אחרי התיקון** — הבעיות הקריטיות והגבוהות סגורות, ונשארות רק החלטות-מוצר פתוחות (trending_topics, partnerId, SkipThrottle) שלא משפיעות על בטיחות, רק על דיוק/ניקיון.

---

## סטטוס סופי

| קובץ | סטטוס |
|---|---|
| `communities.service.ts` | ✅ 3 תיקונים (join RPC, points refund, demo data) |
| `communities.controller.ts` | ✅ תיקון קריטי אחד (AdminGuard משוחזר על 2 ראוטים) |
| `communities.module.ts` | ✅ נבדק, נמצא תקין במלואו — לא שונה |

שלושת הקבצים עברו אימות syntax מלא (TypeScript parser, ללא הרצת type-check מלאה כי אין לי גישה לשאר המודולים שהם תלויים בהם — `users.service.ts`, `admin.guard.ts`, `jwt-auth.guard.ts` וכו').

**שאלות פתוחות אליך** (כולן מפורטות בדוח למעלה): (1) שלח לי את `users.service.ts` אם תרצה ש-`postUserAnnouncement` יהפוך ל-transaction אמיתי במקום refund-on-failure. (2) מה ה-schema האמיתי של `trending_topics`, אם קיים? (3) `partnerId: 'Eliaz_Sagiv'` — מכוון או להחליף? (4) להשאיר את `@SkipThrottle()` על `join`, או להסיר אותו כעת שבאג הניפוח סגור?
