import { NextResponse } from "next/server";

/* הנקודה הזאת ציבורית ומעבירה כל שורה לגיליון הלידים, ולכן כל מה שנכנס
   נבדק כאן: JSON תקין, טלפון סביר, אורך מוגבל לכל שדה, מלכודת בוטים
   (honeypot) והגבלת קצב לפי IP. */

const MAX_BODY_BYTES = 10_000;
const LIMITS = { name: 100, phone: 30, message: 2000, source: 100 } as const;

/* ספרות, רווחים, מקפים, נקודות, סוגריים ו-+ בלבד, ובין 7 ל-15 ספרות —
   אותו סף של 7 ספרות שהצד של הלקוח משתמש בו כדי לספור המרה. */
const PHONE_CHARS = /^[0-9+\-\s().]+$/;
function isPlausiblePhone(phone: string) {
  if (!PHONE_CHARS.test(phone)) return false;
  const digits = phone.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
}

/* הגבלת קצב: 5 בקשות ל-IP בכל 10 דקות. הזיכרון הוא של מופע השרת בלבד —
   ב-Vercel כל מופע סופר לעצמו, ולכן זו בלימה של הצפה פשוטה ולא הגנה
   מלאה. משתמש רגיל שולח שורה אחת או שתיים בביקור. */
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const hits = new Map<string, number[]>();

function rateLimited(ip: string, now: number) {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  /* ניקוי מדי פעם, שהמפה לא תגדל בלי סוף */
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= RATE_WINDOW_MS)) hits.delete(key);
    }
  }
  return false;
}

function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

/** undefined/null → "", מחרוזת → אחרי trim, כל סוג אחר → null (שגיאה) */
function text(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  return value.trim();
}

export async function POST(request: Request) {
  const webAppUrl = process.env.GOOGLE_SHEETS_WEBAPP_URL;
  if (!webAppUrl) {
    return NextResponse.json({ error: "missing webapp url" }, { status: 500 });
  }

  if (rateLimited(clientIp(request), Date.now())) {
    return bad("too many requests", 429);
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return bad("invalid body");
  }
  if (raw.length > MAX_BODY_BYTES) return bad("body too large", 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return bad("invalid json");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return bad("invalid json");
  }
  const data = body as Record<string, unknown>;

  /* honeypot: שדה מוסתר בטופס שאדם לא רואה ולא ממלא. אם מולא — זה בוט.
     מחזירים הצלחה כרגיל (כדי לא ללמד את הבוט מה נכשל), אבל לא כותבים. */
  const trap = text(data.website);
  if (trap === null || trap !== "") {
    return NextResponse.json({ result: "success" });
  }

  const name = text(data.name);
  const phone = text(data.phone);
  const message = text(data.message);
  /* המקור הוא תווית שהאתר עצמו מייצר (טופס / שם כפתור), ולכן חותכים אותו
     במקום לדחות — שורה אמיתית לא תיפול בגלל תווית ארוכה. */
  const source = text(data.source)?.slice(0, LIMITS.source) ?? null;
  if (name === null || phone === null || message === null || source === null) {
    return bad("invalid field type");
  }

  /* שם אינו חובה: בטופס עצמו רק הטלפון הוא שדה חובה. בלי טלפון אין דרך
     לחזור לפונה, ולכן השורה לא נכתבת. */
  if (!phone) return bad("phone is required");
  if (!isPlausiblePhone(phone)) return bad("invalid phone");

  if (name.length > LIMITS.name) return bad("name too long");
  if (phone.length > LIMITS.phone) return bad("phone too long");
  if (message.length > LIMITS.message) return bad("message too long");

  let sheetResponse: Response;
  try {
    sheetResponse = await fetch(webAppUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone, message, source }),
    });
  } catch {
    return NextResponse.json({ error: "sheet append failed" }, { status: 502 });
  }

  if (!sheetResponse.ok) {
    return NextResponse.json({ error: "sheet append failed" }, { status: 502 });
  }

  /* Apps Script מחזיר 200 גם כשהכתיבה נכשלה, והשגיאה נמצאת רק בגוף התשובה */
  const outcome = (await sheetResponse.json().catch(() => null)) as { result?: string } | null;
  if (outcome?.result === "error") {
    return NextResponse.json({ error: "sheet append failed" }, { status: 502 });
  }

  return NextResponse.json({ result: "success" });
}
