# דוח אודיט הנדסי — Prisma Module
**קבצים:** `prisma.service.ts` / `prisma.module.ts`
**תאריך:** 01.07.2026

---

## תמונת מצב — מה היה טוב לפני שנכנסנו

ה-Prisma module הוא מהחלקים הבשלים ביותר בכל הקוד שסקרנו עד עכשיו. soft-delete middleware מלא עם הגנה נגד findUnique/findUniqueOrThrow, whitelist לטבלאות ב-hardDelete, graceful shutdown, הסבר ארכיטקטוני מפורט לגבי `$use` deprecation ב-Prisma 5.x — הכל כתוב בצורה מקצועית. שני תיקונים בלבד, שניהם בוצעו.

---

## ממצא #1 (חומרה גבוהה) — JSDoc של `hardDelete` מכיל דוגמה שגויה בשתי דרכים

### מה קרה

הקוד שהיה:

```ts
/**
 * [NEW] Helper to permanently delete records...
 *
 * Example:
 *   await prisma.hardDeleteWhere('Post', { deletedAt: { lt: thirtyDaysAgo } });
 */
async hardDelete(tableName: string, whereClause: string, params: any[] = []) {
```

שתי שגיאות באותו JSDoc:

**א. שם שגוי:** הדוגמה קוראת ל-`hardDeleteWhere` אבל השם האמיתי הוא `hardDelete`. מי שמעתיק את הדוגמה כפי שהיא — מקבל `TypeError: prisma.hardDeleteWhere is not a function` בזמן ריצה.

**ב. טיפוס שגוי בארגומנט השני:** הדוגמה מראה `{ deletedAt: { lt: thirtyDaysAgo } }` — כלומר Prisma `where` object. אבל הפרמטר האמיתי של `whereClause` הוא `string` — מחרוזת SQL גולמית. מי שמעתיק את הדוגמה ועוקף את שגיאת ה-TypeError הראשונה (על ידי תיקון השם) — יקרא:

```ts
await prisma.hardDelete('Post', { deletedAt: { lt: thirtyDaysAgo } });
```

מה שקורה כאן: `{ deletedAt: { lt: date } }.toString()` = `"[object Object]"`. וה-SQL שייווצר:

```sql
DELETE FROM "Post" WHERE [object Object]
```

זה ייכשל עם שגיאת SQL syntax בזמן ריצה — ולא יגרום לנזק. אבל אם JavaScript אי פעם מחזיר מחרוזת שנראית כמו SQL (לא צפוי כאן, אבל זה העיקרון) — זה בדיוק הדרך שבה נוצרת SQL injection.

### התיקון

תוקן ה-JSDoc עם:
- שם נכון (`hardDelete`)
- דוגמה נכונה עם `$1` placeholder ו-`params` array
- דוגמה שנייה לclause סטטי (ללא params)
- דוגמה שלישית של מה **לא** לעשות (interpolation ישיר)
- הערת `@security` שמסבירה מה מוגן (tableName — whitelist) ומה לא (whereClause — באחריות ה-caller)

---

## ממצא #2 (חומרה בינונית) — `aggregate` ו-`groupBy` לא היו מסוננים ב-soft-delete middleware

### מה קרה

הmiddleware טיפל ב-`count` אבל דילג על `aggregate` ו-`groupBy`:

```ts
// היה:
if (params.action === 'count') {  // ← רק זה
  params.args.where.deletedAt = null;
}

// prisma.post.aggregate({ _count: true })  ← כלל רשומות שנמחקו!
// prisma.post.groupBy({ by: ['authorId'] }) ← כלל רשומות שנמחקו!
```

דוגמה קונקרטית לאי-עקביות שיכלה להתרחש: תצוגת פרופיל שמציגה "23 פוסטים" (מ-`count` שמסונן נכון) לצד גרף "פעילות לפי חודש" (מ-`groupBy` שלא מסונן) — שיראה פעמים יותר פוסטים מאשר ה-count עצמו.

### התיקון

הוספתי את אותו בלוק `deletedAt: null` שכבר קיים ב-`count`:

```ts
if (params.action === 'aggregate' || params.action === 'groupBy') {
  params.args = params.args || {};
  params.args.where = params.args.where || {};
  if (params.args.where.deletedAt === undefined) {
    params.args.where.deletedAt = null;
  }
}
```

שינוי של 9 שורות, בדיוק כמו `count`, עם אותה guard על `deletedAt === undefined` כדי שmiddleware לא יציית מה שה-caller הביע במפורש.

---

## מה שנבדק ונמצא תקין — לא שונה

### `prisma.module.ts`
`@Global()` + provide + export — הקצר ביותר, הנקי ביותר. **לא נגעתי בו.**

### soft-delete `delete` → `update` / `deleteMany` → `updateMany`
הוא מוסיף `deletedAt: new Date()` לתוך `data` בלי למחוק שדות קיימים (spread `{ ...params.args.data || {} }`). תקין. ✅

### `findUnique` → `findFirst` conversion
ידוע בתיעוד Prisma כ-workaround הנדרש. ה-guard `deletedAt === undefined` (לא `=== null` ולא `!== null`) מאפשר ל-caller לעקוף את המiddleware כשהוא מעוניין לראות רשומות מחוקות במפורש — תקין. ✅

### `onModuleDestroy`
`$disconnect()` — graceful shutdown נכון לכל deploy שמפסיק אפליקציה. ✅

### whitelist ב-`hardDelete`
`['Post', 'Comment', 'Pulse', 'Notification']` — מונע SQL injection דרך `tableName`. ✅

---

## ממצאים שדגלתי — לא תוקנו, לידיעתך

### (1) `update` ו-`updateMany` לא מוסיפים soft-delete filter

אם מישהו קורא:
```ts
prisma.post.update({ where: { id: 'xyz' }, data: { text: 'edited' } })
```
ורשומה עם ה-ID הזה כבר soft-deleted — ה-update יצליח, הרשומה "שמחוקה" תתעדכן. ייתכן שזה **מכוון** (כדי לאפשר restore — `data: { deletedAt: null }`), אבל ייתכן גם שזה oversight. לא שיניתי. אם אתה רוצה שghost records לא יהיו ניתנים לעדכון, צריך להוסיף:

```ts
if (params.action === 'update' || params.action === 'updateMany') {
  params.args.where = params.args.where || {};
  if (params.args.where.deletedAt === undefined) {
    params.args.where.deletedAt = null;
  }
}
```

אבל הזהר: **זה ישבור restore logic** (כי `prisma.post.update({ data: { deletedAt: null } })` גם יכשל אם הwhere clause ידחה רשומות מחוקות). אז אם תוסיף את זה, restore חייב לעבור דרך `$executeRaw` ישירות.

### (2) DB-level cascades עוקפות את ה-middleware לחלוטין

כשמוחקים `User` מ-`users.service.ts` (deleteAccount), ה-cascade של Postgres מוחק את כל ה-`Post`/`Comment` שלו ב-DB level. ה-Prisma middleware לא רץ על cascade deletes — הם אמיתיים לגמרי, גם אם `Post` ב-SOFT_DELETE_MODELS. זה **נכון** בשביל account deletion (אתה רוצה מחיקה מלאה), אבל חשוב שתדע: אם אי פעם תמחק `Post` דרך cascade ממשהו אחר (לא account deletion), הוא יימחק hard, לא soft.

### (3) `SoftDeleteModel` type — מוצהר, לא בשימוש

```ts
type SoftDeleteModel = typeof SOFT_DELETE_MODELS[number]; // 'Post' | 'Comment'
```

הtype מוצהר אבל לא משמש בשום annotation בקובץ. TypeScript מתעלם מzero-usage types בזמן בנייה, אז אין שום נזק — כנראה נשאר מגרסה קודמת שהשתמשה בו, או כdocumentation מכוון. לא נגעתי.

### (4) `$connect()` ב-`onModuleInit` — אין retry

```ts
await this.$connect();
```

אם ה-DB לא זמין בעלייה (race condition בין containers, cold start), `$connect()` יזרוק ו-NestJS ייפול. Prisma ממליצה על retry logic לproduction. לא תיקנתי כי זה שינוי יותר גדול (timeout, exponential backoff), ובסביבה הנוכחית שלך (Oracle Cloud VM + PM2, לא serverless) זה נדיר יחסית. להשקלה בעתיד:

```ts
let retries = 5;
while (retries--) {
  try { await this.$connect(); break; }
  catch (e) { if (!retries) throw e; await new Promise(r => setTimeout(r, 2000)); }
}
```

---

## סטטוס סופי

| קובץ | שינויים |
|---|---|
| `prisma.service.ts` | ✅ תיקון JSDoc של `hardDelete` (שם שגוי + טיפוס שגוי) + `aggregate`/`groupBy` הוספו ל-soft-delete middleware |
| `prisma.module.ts` | ✅ נבדק, נמצא תקין במלואו — לא שונה |

שניהם עברו TypeScript syntax check — נקי.
