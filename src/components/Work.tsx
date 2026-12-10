import { WORK } from "@/lib/content";
import WorkShowcase from "./WorkShowcase";

/* אולם התצוגה — מחשב נייד תלת-ממדי אחד שמסתובב בין הפרויקטים.
   הכותרת נשארת בצד השרת, והבמה עצמה היא קומפוננטת לקוח. */
export default function Work() {
  return (
    <section id="work" className="section surface-white">
      <div className="container-x">
        <div className="section-head" data-reveal>
          <p className="eyebrow">{WORK.eyebrow}</p>
          <h2 className="h2">{WORK.title}</h2>
          <p className="lead">{WORK.intro}</p>
        </div>
        <WorkShowcase projects={WORK.projects} />
      </div>
    </section>
  );
}
