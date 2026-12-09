"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowIcon } from "./icons";
import "./work-3d.css";

type Project = {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly href: string;
  readonly kicker: string;
  readonly title: string;
  readonly body: string;
  readonly tags: readonly string[];
  readonly image: string;
  readonly alt: string;
};

/* שורות המקלדת: [תו על המקש, רוחב יחסי] */
const key = (l: string, w = 1): [string, number] => [l, w];
const ROWS: [string, number][][] = [
  ["esc", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", ""].map((l) => key(l)),
  [..."§1234567890-=".split("").map((l) => key(l)), key("⌫", 1.6)],
  [key("⇥", 1.6), ..."QWERTYUIOP[]\\".split("").map((l) => key(l))],
  [key("⇪", 1.9), ..."ASDFGHJKL;'".split("").map((l) => key(l)), key("⏎", 1.9)],
  [key("⇧", 2.4), ..."ZXCVBNM,./".split("").map((l) => key(l)), key("⇧", 2.4)],
  [key("fn"), key("⌃"), key("⌥"), key("⌘", 1.2), key("", 5.6), key("⌘", 1.2), key("⌥"), key("←"), key("↕"), key("→")],
];
/* פרוסות שבונות את העובי המעוגל של הבסיס (גובה, צבע) ושל המכסה (עומק, צבע) */
const BASE_SLABS: [number, string][] = [
  [0.06, "#e0e4e9"], [0.16, "#a9aeb5"], [0.3, "#7a7f87"], [0.5, "#5d6168"], [0.75, "#4a4d53"], [1, "#3e4146"],
  [1.3, "#35373c"], [1.6, "#2d2f33"], [1.9, "#26282b"], [2.15, "#202124"], [2.38, "#1a1b1e"],
];
const LID_SLABS: [number, string][] = [
  [-0.5, "#2c2e32"], [-0.36, "#5d6168"], [-0.2, "#9ba0a8"], [-0.06, "#d3d7dc"],
  [0.08, "#aab0b7"], [0.22, "#6f747b"], [0.38, "#3e4146"], [0.5, "#232427"],
];

const INTRO = 3000;
const SPIN = 1500;
const HOLD = 6500;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const outBack = (t: number) => {
  const c = 1.2;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

export default function WorkShowcase({ projects }: { projects: readonly Project[] }) {
  const [cur, setCur] = useState(0);
  const [fading, setFading] = useState(false);
  const [hintHidden, setHintHidden] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const lapRef = useRef<HTMLDivElement>(null);
  const lidRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const goRef = useRef<(i: number, dir: number) => void>(() => {});

  useEffect(() => {
    const stage = stageRef.current, lap = lapRef.current, lid = lidRef.current, root = rootRef.current;
    if (!stage || !lap || !lid || !root) return;
    const imgs = imgRefs.current;
    const n = projects.length;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let current = 0, t0: number | null = null, visible = false, raf = 0, shown = -1, lastTick = 0;
    let tick = 0;
    let spin: { t: number; from: number; to: number; next: number; swapped: boolean } | null = null;
    let spinBase = 0, px = 0, py = 0, sx = 0, sy = 0, dragYaw = 0, paused = false, holdLeft = HOLD;
    let drag: { x: number; yaw: number } | null = null;

    const load = (i: number) => {
      const im = imgs[i];
      if (im && !im.getAttribute("src") && im.dataset.src) im.src = im.dataset.src;
    };
    const setScreen = (i: number) => {
      imgs.forEach((im, k) => im?.classList.toggle("on", k === i));
      shown = i;
    };
    const resetProgress = () => tabRefs.current.forEach((t) => t?.style.setProperty("--p", "0%"));

    const go = (target: number, dir: number) => {
      const i = (target + n) % n;
      if (i === current || spin) return;
      load(i);
      holdLeft = HOLD;
      resetProgress();
      if (reduce || t0 === null) {
        current = i;
        setScreen(i);
        setCur(i);
        return;
      }
      setFading(true);
      spin = { t: performance.now(), from: spinBase, to: spinBase + (dir < 0 ? -360 : 360), next: i, swapped: false };
    };
    goRef.current = go;

    const frame = (now: number) => {
      if (t0 === null) t0 = now;
      const dt = Math.min(64, now - (lastTick || now));
      lastTick = now;
      const p = reduce ? 1 : clamp((now - t0) / INTRO);
      const e = inOut(p);
      sx += (px - sx) * 0.07;
      sy += (py - sy) * 0.07;
      const idle = reduce ? 0 : clamp((p - 0.8) / 0.2);

      if (spin) {
        const q = clamp((now - spin.t) / SPIN);
        spinBase = lerp(spin.from, spin.to, inOut(q));
        if (!spin.swapped && q >= 0.5) {
          spin.swapped = true;
          current = spin.next;
          setScreen(current);
          setCur(current);
          setFading(false);
        }
        if (q >= 1) {
          spinBase = spin.to % 360;
          spin = null;
        }
      }

      const sway = Math.sin(now / 2400) * 6 * idle;
      const yaw = lerp(38, -27, e) + spinBase + sway + (sx * 10 + dragYaw) * idle;
      const pitch = lerp(-48, -17, e) - sy * 5 * idle;
      const bob = Math.sin(now / 1300) * 1.5 * idle;
      stage.style.setProperty("--bob", bob.toFixed(2) + "em");
      /* המודל בנוי בגודל של פי 1.5 ומוקטן כאן בחזרה, כדי שהפרטים הקטנים יצוירו חדים
         בלי לנפח את זיכרון הגרפיקה */
      lap.style.transform = `translateY(${(lerp(10, 0, e) + bob) / 1.5}em) scale(${lerp(0.82, 1, e) / 1.5}) rotateX(${pitch}deg) rotateY(${yaw}deg) translateZ(-26em)`;
      lid.style.transform = `rotateX(${lerp(-90, 16, outBack(clamp((p - 0.14) / 0.55)))}deg)`;

      /* התאורה וההשתקפויות גורמות לצביעה מחדש של משטחים גדולים, אז מעדכנים אותן
         רק בכל פריים שלישי (חוץ מבזמן הפתיחה והסיבוב, שם השינוי מהיר ונראה לעין). */
      tick++;
      if (p < 1 || spin || tick % 3 === 0) {
        const L = -40;
        const sh = (a: number) => (0.6 * (1 - (1 + Math.cos(((a - L) * Math.PI) / 180)) / 2)).toFixed(2);
        stage.style.setProperty("--sf", sh(yaw));
        stage.style.setProperty("--sr", sh(yaw + 90));
        stage.style.setProperty("--sl", sh(yaw - 90));
        stage.style.setProperty("--sb", sh(yaw + 180));
        stage.style.setProperty("--on", clamp((p - 0.58) / 0.2).toFixed(3));
        stage.style.setProperty("--sx", (50 + (((yaw % 360) + 360) % 360) * 0.4 - 20).toFixed(1) + "%");
        stage.style.setProperty("--gx", (50 - yaw * 0.9).toFixed(1) + "%");
      }

      if (p >= 0.5 && shown < 0) {
        setScreen(current);
        for (let i = 0; i < n; i++) setTimeout(() => load(i), 600);
      }
      if (p >= 1 && !paused && !spin && !drag && !reduce) {
        holdLeft -= dt;
        tabRefs.current[current]?.style.setProperty("--p", (100 * (1 - holdLeft / HOLD)).toFixed(1) + "%");
        if (holdLeft <= 0) go(current + 1, 1);
      }
      if (visible) raf = requestAnimationFrame(frame);
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            load(current);
            if (!visible) {
              visible = true;
              lastTick = 0;
              raf = requestAnimationFrame(frame);
            }
          } else {
            visible = false;
            cancelAnimationFrame(raf);
          }
        }
      },
      { threshold: 0.25 }
    );
    io.observe(stage);

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "ArrowLeft") { ev.preventDefault(); go(current + 1, 1); }
      if (ev.key === "ArrowRight") { ev.preventDefault(); go(current - 1, -1); }
    };
    const pause = () => (paused = true);
    const resume = () => (paused = false);
    const onMove = (ev: PointerEvent) => {
      const r = stage.getBoundingClientRect();
      px = ((ev.clientX - r.left) / r.width) * 2 - 1;
      py = ((ev.clientY - r.top) / r.height) * 2 - 1;
      if (drag) dragYaw = clamp(drag.yaw + (ev.clientX - drag.x) * 0.35, -70, 70);
    };
    const onDown = (ev: PointerEvent) => {
      drag = { x: ev.clientX, yaw: dragYaw };
      stage.setPointerCapture(ev.pointerId);
      stage.style.cursor = "grabbing";
      setHintHidden(true);
    };
    const onUp = () => {
      if (!drag) return;
      drag = null;
      stage.style.cursor = "";
      const back = () => {
        if (drag) return;
        dragYaw *= 0.9;
        if (Math.abs(dragYaw) > 0.2) requestAnimationFrame(back);
        else dragYaw = 0;
      };
      setTimeout(back, 1200);
    };
    const onLeave = () => { px = 0; py = 0; };

    root.addEventListener("keydown", onKey);
    root.addEventListener("pointerenter", pause);
    root.addEventListener("pointerleave", resume);
    root.addEventListener("focusin", pause);
    root.addEventListener("focusout", resume);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerdown", onDown);
    stage.addEventListener("pointerup", onUp);
    stage.addEventListener("pointercancel", onUp);
    stage.addEventListener("pointerleave", onLeave);

    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      root.removeEventListener("keydown", onKey);
      root.removeEventListener("pointerenter", pause);
      root.removeEventListener("pointerleave", resume);
      root.removeEventListener("focusin", pause);
      root.removeEventListener("focusout", resume);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerdown", onDown);
      stage.removeEventListener("pointerup", onUp);
      stage.removeEventListener("pointercancel", onUp);
      stage.removeEventListener("pointerleave", onLeave);
    };
  }, [projects]);

  const p = projects[cur];

  return (
    <div className="w3d" ref={rootRef} role="region" aria-roledescription="קרוסלה" aria-label="עבודות אחרונות" data-reveal>
      <div className="show">
        <div className="stage" ref={stageRef}>
          <div className="view">
            <div className="rig">
              <div className="lap" ref={lapRef}>
                <div className="floorshade" />
                {BASE_SLABS.map(([y, c]) => (
                  <div key={y} className="slab" style={{ transform: `translateY(${y}em) rotateX(90deg)`, background: c }} />
                ))}
                <div className="side l" />
                <div className="side r" />
                <div className="bk" />
                <div className="top">
                  <div className="grill" style={{ left: "1.6em" }} />
                  <div className="grill" style={{ left: "76.2em" }} />
                  <div className="well" />
                  <div className="pad" />
                  <div className="spill" />
                  <div className="sheen" />
                </div>
                <div className="front" />
                <div className="kb">
                  {ROWS.map((r, ri) => (
                    <div className={ri === 0 ? "r fn" : "r"} key={ri}>
                      {r.map(([l, g], ki) => (
                        <div className={ri === 0 && ki === r.length - 1 ? "k id" : "k"} key={ki} style={{ flex: g }}>
                          {l}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="hinge" />
                <div className="hinge b" />
                <div className="lid" ref={lidRef}>
                  {LID_SLABS.map(([z, c]) => (
                    <div key={z} className="lslab" style={{ transform: `translateZ(${z}em)`, background: c }} />
                  ))}
                  <div className="face back">
                    <div className="mark" />
                    <div className="sheen" />
                    <div className="shade" />
                  </div>
                  <div className="face screen">
                    <div className="cam" />
                    <div className="disp">
                      {projects.map((proj, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={proj.id}
                          ref={(el) => {
                            imgRefs.current[i] = el;
                          }}
                          data-src={proj.image}
                          alt={i === cur ? proj.alt : ""}
                          decoding="async"
                        />
                      ))}
                      <div className="off" />
                    </div>
                    <div className="chin">AS DIGITAL</div>
                    <div className="gloss" />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <p className="hint" hidden={hintHidden}>גררו כדי לסובב</p>
        </div>

        <div className={`work-copy${fading ? " is-fading" : ""}`} aria-live="polite">
          <p className="eyebrow">{p.kicker}</p>
          <p className="work-name ltr">
            {p.name}
            {p.domain ? ` · ${p.domain}` : ""}
          </p>
          <h3 className="h3">{p.title}</h3>
          <p className="lead">{p.body}</p>
          <ul className="work-tags">
            {p.tags.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          {p.href ? (
            <a className="link-arrow" href={p.href} target="_blank" rel="noopener noreferrer" aria-label={`צפייה באתר ${p.name}`}>
              לצפייה באתר
              <ArrowIcon width={16} height={16} />
            </a>
          ) : (
            <p className="soon">הכתובת תתווסף כשהאתר יעלה לאוויר</p>
          )}
        </div>
      </div>

      <div className="nav">
        <div className="tabs">
          {projects.map((proj, i) => (
            <button
              key={proj.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              className="tab"
              type="button"
              aria-pressed={i === cur}
              onClick={() => goRef.current(i, i > cur ? 1 : -1)}
            >
              <b>{proj.name}</b>
              <span>{proj.kicker}</span>
              <i />
            </button>
          ))}
        </div>
        <div className="arrows">
          <button className="arrow" type="button" aria-label="הפרויקט הקודם" onClick={() => goRef.current(cur - 1, -1)}>
            →
          </button>
          <button className="arrow" type="button" aria-label="הפרויקט הבא" onClick={() => goRef.current(cur + 1, 1)}>
            ←
          </button>
        </div>
      </div>
    </div>
  );
}
