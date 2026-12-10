import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DUE_KIND, loadDeadlines, type Due } from "@/lib/deadlines";
import { today } from "@/lib/authority";

/** The dated commitments of some entities around today: 3 weeks back (and anything still late, whatever its age), 45 days ahead. */
export async function dueWindow(db: SupabaseClient, ents: string[]) {
  const t0 = today(); const day = (n: number) => { const x = new Date(t0); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const win = { t0, from: day(-21), to: day(45) };
  const dues = (await loadDeadlines(db, ents, { from: day(-400), to: win.to })).filter((d) => d.date >= win.from || d.state === "late");
  return { win, dues };
}

/* DUE-02 (10/12, Guillaume) · the band is read without the mouse: the anonymous dots are replaced by named groups. What is past is
 * folded into one count per kind; what comes is written in the order of the dates, one mark per day and kind (its number when there are
 * several, its reference when it is alone), six at most per entity, the rest as "+ n later". Colours and the hollow mark for the
 * authority's turn are those of the calendar, which keeps its dots (Open the calendar). */
const MAX_AHEAD = 6;
const COLOR = { late: "var(--state-red)", soon: "var(--amber)", later: "var(--green)" } as const;
const low = (t: string) => (/^[A-Z]{2,}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1)); // "CAA applications" keeps its capitals
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const Mark = ({ state, hollow }: { state: Due["state"]; hollow: boolean }) => <span aria-hidden style={{ display: "inline-block", width: 10, height: 10, borderRadius: 99, flex: "none", background: hollow ? "var(--white)" : COLOR[state], border: `2px solid ${COLOR[state]}` }} />;
const chip = { display: "inline-flex", alignItems: "center", gap: 7, padding: "4px 11px", border: "1px solid var(--line2)", borderRadius: 999, background: "var(--white)", fontSize: 13, lineHeight: 1.3, maxWidth: 340, whiteSpace: "nowrap" as const, overflow: "hidden", textOverflow: "ellipsis" };

/** "Deadlines, the next 45 days": the band of CODIR / SRB, also on top of the Inbox. One line per entity. */
export default function DueBand({ dues, win, lanes }: { dues: Due[]; win: { t0: string; from: string; to: string }; lanes: string[] }) {
  const late = dues.filter((d) => d.state === "late").length, soon = dues.filter((d) => d.state === "soon").length;
  const many = lanes.length > 1;
  return (
    <section className="card mb-4">
      <div className="ch"><span className="eyebrow">Deadlines, the next 45 days</span><span className="mini">{late} past, {soon} within 15 days. <Link className="underline" href="/home/due">Open the calendar</Link></span></div>
      <div className="cb" style={{ display: "grid", gap: 12 }}>
        {!dues.length && <p className="mini">Nothing dated in the next 45 days.</p>}
        {lanes.map((l) => {
          const D = dues.filter((d) => d.entity === l); if (!D.length) return many ? <div key={l} className="mini"><b style={{ color: "var(--navy)" }}>{l}</b> · nothing dated</div> : null;
          const past = D.filter((d) => d.state === "late"); const ahead = D.filter((d) => d.state !== "late").sort((a, b) => a.date.localeCompare(b.date));
          const pastKinds = [...new Set(past.map((d) => d.kind))].map((k) => ({ k, n: past.filter((d) => d.kind === k).length })).sort((a, b) => b.n - a.n);
          const oldest = past.reduce((m, d) => (d.date < m ? d.date : m), past[0]?.date ?? "");
          const groups: Due[][] = []; for (const d of ahead) { const g = groups.find((x) => x[0].date === d.date && x[0].kind === d.kind); if (g) g.push(d); else groups.push([d]); }
          const shown = groups.slice(0, MAX_AHEAD), rest = groups.slice(MAX_AHEAD).reduce((n, g) => n + g.length, 0);
          return (
            <div key={l} style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
              {many && <b style={{ width: 62, flex: "none", paddingTop: 5, color: "var(--navy)", fontSize: 13 }}>{l}</b>}
              {past.length > 0 && <Link href="/home/due" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "4px 11px", borderRadius: "var(--r)", background: "var(--terra-s)", fontSize: 13, lineHeight: 1.3 }} title={`The oldest was due on ${dm(oldest)}/${oldest.slice(0, 4)}`}>
                <Mark state="late" hollow={false} /><b style={{ color: "var(--state-red)" }}>{past.length} past</b>
                <span>{pastKinds.map(({ k, n }) => `${n} ${low(n > 1 ? DUE_KIND[k].plural : DUE_KIND[k].label)}`).join(" · ")}</span>
                {past.some((d) => d.ball === "authority") && <span className="mini">({past.filter((d) => d.ball === "authority").length} the authority&apos;s turn)</span>}
              </Link>}
              <span className="mini" style={{ paddingTop: 5, flex: "none", borderLeft: "2px dashed var(--navy)", paddingLeft: 8, color: "var(--navy)", fontWeight: 600 }}>today, {dm(win.t0)}</span>
              {shown.map((g) => { const d = g[0]; const one = g.length === 1;
                return <Link key={d.key} href={one ? d.href : "/home/due"} style={chip} title={g.map((x) => `${x.ref} ${x.title}`.trim()).join("\n").slice(0, 600)}>
                  <Mark state={d.state} hollow={g.every((x) => x.ball === "authority")} /><b>{dm(d.date)}</b>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{one ? `${d.ref} ${d.title}`.trim().slice(0, 44) : `${g.length} ${low(DUE_KIND[d.kind].plural)}`}</span>
                </Link>; })}
              {rest > 0 && <Link href="/home/due" className="mini underline" style={{ paddingTop: 5 }}>+ {rest} later</Link>}
              {!ahead.length && <span className="mini" style={{ paddingTop: 5 }}>nothing else dated in the next 45 days</span>}
            </div>);
        })}
        {dues.length > 0 && <div className="mini" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Mark state="late" hollow={false} />Past</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Mark state="soon" hollow={false} />Within 15 days</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Mark state="later" hollow={false} />Later</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span aria-hidden style={{ display: "inline-block", width: 10, height: 10, borderRadius: 99, background: "var(--white)", border: "2px solid var(--slate6)" }} />The authority&apos;s turn</span>
        </div>}
      </div>
    </section>
  );
}
