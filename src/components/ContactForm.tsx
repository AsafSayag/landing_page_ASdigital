"use client";

import { useEffect, useRef, useState } from "react";
import { BUSINESS, CONTACT, whatsappHref } from "@/lib/content";
import { saveLead, updateLeadDraft } from "@/lib/save-lead";
import { PhoneIcon, WhatsAppIcon } from "./icons";
import SentModal from "./SentModal";
import "./contact-form.css";

export default function ContactForm() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [sentOpen, setSentOpen] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "failed">("idle");
  const failedRef = useRef<HTMLDivElement>(null);
  /* honeypot — שדה שאדם לא רואה. בוט שממלא כל שדה בטופס ימלא גם אותו. */
  const [website, setWebsite] = useState("");

  /* מזינים את הטיוטה תוך כדי הקלדה — כדי שגם מי שימלא כאן ואז ילחץ על
     כפתור וואטסאפ אחר בעמוד, במקום על "שליחה", עדיין ייכנס לגיליון. */
  useEffect(() => {
    updateLeadDraft({ name, phone, message });
  }, [name, phone, message]);

  function buildMessage() {
    const lines = [
      "היי אסף, הגעתי מהאתר של AS digital 👋",
      name && `שם: ${name}`,
      phone && `טלפון: ${phone}`,
      message && `מעוניין/ת ב: ${message}`,
    ].filter(Boolean);
    return lines.join("\n");
  }

  /* הודעת הכישלון מגיעה כמה שניות אחרי הלחיצה — מביאים אותה למרכז המסך */
  useEffect(() => {
    if (status !== "failed") return;
    failedRef.current?.focus({ preventScroll: true });
    failedRef.current?.scrollIntoView({ block: "center" });
  }, [status]);

  /* הפנייה נכתבת לגיליון בלבד — בלי מעבר לוואטסאפ. האישור מוצג רק אחרי
     שהשרת אישר שהשורה נכתבה. וכיוון שהמשתמש נשאר מול טופס מלא, לחיצה
     נוספת הייתה מוסיפה שורה זהה; שולחים שוב רק כששם או טלפון באמת השתנו,
     או כשהשליחה הקודמת נכשלה. */
  const submittedKey = useRef<string | null>(null);
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending") return;
    const key = `${name.trim()}|${phone.trim()}`;
    if (submittedKey.current !== key) {
      setStatus("sending");
      const ok = await saveLead({ name, phone, message }, "טופס יצירת קשר", website);
      if (!ok) {
        setStatus("failed");
        return;
      }
      submittedKey.current = key;
    }
    setStatus("idle");
    setSentOpen(true);
  }

  const mailHref = `mailto:${BUSINESS.email}?subject=${encodeURIComponent(
    "פנייה מהאתר — AS digital"
  )}&body=${encodeURIComponent(buildMessage())}`;

  return (
    <>
      <form id="contact-form" onSubmit={onSubmit} className="cf" aria-busy={status === "sending"}>
        {/* שם וטלפון זה לצד זה — חוסך שורה שלמה מגובה הטופס */}
        <div className="cf__row">
          <div>
            <label htmlFor="cf-name" className="field-label">
              {CONTACT.formNameLabel}
            </label>
            <input
              id="cf-name"
              className="field"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="איך קוראים לכם?"
              maxLength={100}
            />
          </div>

          <div>
            <label htmlFor="cf-phone" className="field-label">
              {CONTACT.formPhoneLabel}
            </label>
            {/* חובה: בלי המעבר לוואטסאפ, שליחה בלי טלפון הייתה כותבת שורה
                ריקה לגיליון ומציגה "אחזור אלייך" שאי אפשר לקיים. */}
            <input
              id="cf-phone"
              className="field ltr"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="050-0000000"
              required
              maxLength={30}
              /* אותה בדיקה כמו בשרת (ספרות ו-+ - ( ) . ורווח). בלעדיה טלפון
                 שהשרת דוחה היה מציג "נחזור אלייך" בלי שהשורה נכתבה. */
              pattern="[0-9+\-\s\(\)\.]{7,30}"
              title="מספר טלפון: ספרות בלבד, אפשר עם + או מקפים"
            />
          </div>
        </div>

        <div>
          <label htmlFor="cf-msg" className="field-label">
            {CONTACT.formMsgLabel}
          </label>
          <textarea
            id="cf-msg"
            className="field cf__msg"
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={CONTACT.formMsgPlaceholder}
            maxLength={2000}
          />
        </div>

        {/* honeypot: מוסתר מהעין, מחוץ לסדר הטאב ומוסתר מקוראי מסך */}
        <div className="cf__hp" aria-hidden="true">
          <label htmlFor="cf-website">לא למילוי</label>
          <input
            id="cf-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        <button type="submit" className="btn btn--primary cf__submit" disabled={status === "sending"}>
          {status === "sending" ? CONTACT.sending : CONTACT.submit}
        </button>

        {status === "failed" && (
          <div className="cf__failed" role="alert" ref={failedRef} tabIndex={-1}>
            <p className="cf__failed-title">{CONTACT.failedTitle}</p>
            <p>{CONTACT.failedText}</p>
            <a
              href={whatsappHref(buildMessage())}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--primary"
              data-lead-label="אחרי שליחה שנכשלה"
            >
              <WhatsAppIcon width={18} height={18} />
              {CONTACT.failedWhatsapp}
            </a>
          </div>
        )}

        <div className="cf__alt">
          <a href={`tel:${BUSINESS.phoneDial}`} className="btn">
            <PhoneIcon width={18} height={18} />
            <span className="ltr">{BUSINESS.phoneDisplay}</span>
          </a>
          <a href={mailHref} className="btn">
            שליחת מייל
          </a>
        </div>

        <p className="caption cf__note">
          הפרטים נשמרים לצורך יצירת קשר בלבד ולא מועברים לגורמי שיווק חיצוניים.
        </p>
      </form>
      <SentModal open={sentOpen} onClose={() => setSentOpen(false)} />
    </>
  );
}
