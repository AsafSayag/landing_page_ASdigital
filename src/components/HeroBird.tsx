"use client";

import { useEffect, useRef } from "react";

/* העיט שחוצה את ההירו פעם אחת.

   הציפור עצמה היא רינדור תלת-ממדי מ-Blender (blender/eagle.py): סרטון שקוף של
   תשע שניות שבו העיט נשאר במרכז הפריים ומסתובב מול המצלמה, מנפנף, דואה בהטיה
   ומתרחק. כאן רק מזיזים את הסרטון על פני ההירו ומגדילים אותו כשהוא "מתקרב".

   ספארי לא מציג שקיפות ב-WebM, ולכן הוא מקבל את גרסת ה-HEVC. הסרטון נטען רק
   אחרי שהדף עלה, כדי לא להתחרות בתוכן על רוחב הפס. */

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export default function HeroBird() {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const root = rootRef.current, video = videoRef.current;
    if (!root || !video) return;
    /* הנוף ממשיך לנוע כל הזמן, אז עוצרים אותו כשההירו לא על המסך */
    const scape = root.parentElement;
    const io = new IntersectionObserver(([en]) => scape?.classList.toggle("is-paused", !en.isIntersecting));
    if (scape) io.observe(scape);
    const stopIo = () => io.disconnect();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return stopIo;
    if (document.documentElement.classList.contains("a11y-no-motion")) return stopIo;

    const ua = navigator.userAgent;
    const safari = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(ua);
    let raf = 0;
    let done = false;

    const frame = () => {
      const d = video.duration || 9;
      const u = clamp(video.currentTime / d);
      const W = root.clientWidth;
      const H = root.clientHeight;
      const size = video.offsetWidth;
      /* קרוב למצלמה באמצע המעוף: גדול יותר ונמוך יותר */
      const near = Math.pow(Math.sin(Math.PI * u), 1.2);
      const scale = lerp(0.4, 0.86, near);
      const edge = W / 2 + size * 0.36;
      const x = lerp(edge, -edge, u);
      const y = H * lerp(0.2, 0.4, near);
      video.style.transform =
        `translate3d(${(x - size / 2).toFixed(1)}px,${(y - size / 2).toFixed(1)}px,0) scale(${scale.toFixed(4)})`;
      video.style.opacity = (smooth(0, 0.04, u) * (1 - smooth(0.96, 1, u))).toFixed(3);
      if (!done) raf = requestAnimationFrame(frame);
    };

    const onEnd = () => {
      done = true;
      cancelAnimationFrame(raf);
      root.style.display = "none";
    };
    const start = () => {
      video.play().then(() => { raf = requestAnimationFrame(frame); }).catch(onEnd);
    };
    const load = () => {
      video.src = safari ? "/video/eagle.mov" : "/video/eagle.webm";
      video.addEventListener("canplaythrough", start, { once: true });
      video.addEventListener("ended", onEnd, { once: true });
      video.addEventListener("error", onEnd, { once: true });
      video.load();
    };
    const timer = window.setTimeout(load, 900);

    return () => {
      stopIo();
      done = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      video.removeEventListener("canplaythrough", start);
      video.removeEventListener("ended", onEnd);
      video.removeEventListener("error", onEnd);
    };
  }, []);

  return (
    <div className="scape__flight" ref={rootRef}>
      <video ref={videoRef} className="bird" muted playsInline preload="none" disablePictureInPicture tabIndex={-1} />
    </div>
  );
}
