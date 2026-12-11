import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DUE_KIND, loadDeadlines, type Due, type DueKind } from "@/lib/deadlines";
import { today } from "@/lib/authority";

/** The dated commitments of some entities around today: 3 weeks back (and anything still late, whatever its age), 45 days ahead. */
export async function dueWindow(db: SupabaseClient, ents: string[]) {
  const t0 = today(); const day = (n: number) => { const x = new Date(t0); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const win = { t0, from: day(-21), to: day(45) };
  const dues = (await loadDeadlines(db, ents, { from: day(-400), to: win.to })).filter((d) => d.date >= win.from || d.state === "late");
  return { win, dues };
}

/* DUE-03 (10/12, Guillaume) · the band is read at once, without the mouse: one line per deadline, its date and its title on the
 * left, its dot on the time line on the right, on the same line. Deadlines of the same kind on the same day share a line (the dot
 * carries their number); what is older than the window sits on its left edge, one line per kind. Red = past, amber = within 15 days,
 * green = later; a hollow dot = the authority's turn. The calendar (Open the calendar) keeps the full view. */
const MAX_ROWS = 18;
const COLOR = { late: "var(--state-red)", soon: "var(--amber)", later: "var(--green)" } as const;
const INK = { late: "var(--state-red)", soon: "var(--amber-ink)", later: "var(--green-ink)" } as const; // the date takes the colour of its dot, in a shade that reads as text
/* 10/12 (Guillaume) · a colour per kind, so that the kind is seen before it is read. None of them is a red, an amber or a green:
 * those three stay the urgency, on the date and on the dot. */
const KIND_COLOR: Record<DueKind, string> = { file: "#1f5fae", finding: "#6d3fa3", action: "#0b7a80", mor: "#a5327c", audit: "#0d2a3f", check: "#7a5230", watch: "#3f4fb0", certificate: "#52616b", review: "#4a6b8a", board: "#2e4057", competency: "#8a3d6b" };
const low = (t: string) => (/^[A-Z]{2,}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1)); // "CAA applications" keeps its capitals
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const ms = (d: string) => new Date(d + "T00:00:00Z").getTime();
const ROW = 24;

/** "Deadlines, the next 45 days": the band of CODIR / SRB, also on top of the Inbox. */
export default function DueBand({ dues, win, lanes }: { dues: Due[]; win: { t0: string; from: string; to: string }; lanes: string[] }) {
  const late = dues.filter((d) => d.state === "late" && d.ball !== "authority").length, lateAuth = dues.filter((d) => d.state === "late" && d.ball === "authority").length, soon = dues.filter((d) => d.state === "soon").length;
  const many = lanes.length > 1;
  const pct = (d: string) => Math.min(100, Math.max(0, ((ms(d) - ms(win.from)) / Math.max(1, ms(win.to) - ms(win.from))) * 100));
  const tp = pct(win.t0);
  const months: string[] = []; { const d = new Date(win.from + "T00:00:00Z"); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1); while (d.getTime() <= ms(win.to)) { months.push(d.toISOString().slice(0, 10)); d.setUTCMonth(d.getUTCMonth() + 1); } }
  const grid = { display: "grid", gridTemplateColumns: "minmax(320px, 50%) 1fr", columnGap: 14, alignItems: "center" } as const;
  // the time line behind every row: what is past is tinted, a line per month, a dashed line for today
  const Track = ({ children, head }: { children?: React.ReactNode; head?: boolean }) => (
    <div style={{ position: "relative", height: head ? 20 : ROW, margin: "0 8px", background: head ? undefined : `linear-gradient(to right, var(--terra-s) ${tp}%, transparent ${tp}%)`, borderBottom: head ? undefined : "1px solid var(--line)" }}>
      {months.map((m) => <span key={m} style={{ position: "absolute", left: `${pct(m)}%`, top: 0, bottom: 0, borderLeft: "1px solid var(--line)" }}>{head && <span className="mini" style={{ paddingLeft: 4, whiteSpace: "nowrap" }}>{new Date(m).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}{m.slice(5, 7) === "01" ? ` ${m.slice(0, 4)}` : ""}</span>}</span>)}
      <span style={{ position: "absolute", left: `${tp}%`, top: 0, bottom: 0, borderLeft: "2px dashed var(--navy)" }}>{head && <b style={{ position: "absolute", left: 5, top: 0, fontSize: 12, whiteSpace: "nowrap", color: "var(--navy)", background: "var(--white)", padding: "0 3px" }}>today, {dm(win.t0)}</b>}</span>
      {children}
    </div>);
  return (
    <section className="card mb-4">
      <div className="ch"><span className="eyebrow">Deadlines, the next 45 days</span><span className="mini">{late} past on our side{lateAuth ? `, ${lateAuth} past with the authority` : ""}, {soon} within 15 days. <Link className="underline" href="/home/due">Open the calendar</Link></span></div>
      <div className="cb">
        {!dues.length && <p className="mini">Nothing dated in the next 45 days.</p>}
        {lanes.map((l) => {
          const D = dues.filter((d) => d.entity === l).sort((a, b) => a.date.localeCompare(b.date)); if (!D.length) return many ? <div key={l} className="mini mb-2"><b style={{ color: "var(--navy)" }}>{l}</b> · nothing dated</div> : null;
          // one line per kind and day; what is older than the window shares the left edge
          const at = (d: Due) => (d.date < win.from ? win.from : d.date);
          const groups: Due[][] = []; for (const d of D) { const g = groups.find((x) => x[0].kind === d.kind && at(x[0]) === at(d)); if (g) g.push(d); else groups.push([d]); }
          const shown = groups.slice(0, MAX_ROWS), rest = groups.slice(MAX_ROWS).reduce((n, g) => n + g.length, 0);
          return (
            <div key={l} className={many ? "mb-4" : undefined}>
              <div style={grid}><div>{many && <b style={{ color: "var(--navy)", fontSize: 13 }}>{l}</b>}</div><Track head /></div>
              {shown.map((g) => { const d = g[0]; const one = g.length === 1; const old = d.date < win.from; const hollow = g.every((x) => x.ball === "authority"); const c = COLOR[d.state];
                const worst = g.some((x) => x.state === "late") ? "late" : d.state; const col = COLOR[worst];
                return (
                  <Link key={d.key} href={one ? d.href : "/home/due"} style={{ ...grid, fontSize: 13, lineHeight: `${ROW}px` }} title={g.map((x) => `${dm(x.date)} · ${x.ref} ${x.title}`.trim()).join("\n").slice(0, 800)}>
                    <div style={{ display: "flex", gap: 8, minWidth: 0, borderBottom: "1px solid var(--line)", height: ROW }}>
                      <b style={{ flex: "none", width: 44, color: INK[worst] }}>{old && !one ? "older" : dm(d.date)}</b>
                      {/* the kind, as a plain tag in a column of its own: colour stays the urgency, on the dot */}
                      <span style={{ flex: "none", width: 112, alignSelf: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 11.5, lineHeight: "17px", fontWeight: 700, textAlign: "center", color: "#fff", background: KIND_COLOR[d.kind], border: `1px solid ${KIND_COLOR[d.kind]}`, borderRadius: 4, padding: "0 5px", boxSizing: "border-box" }}>{DUE_KIND[d.kind].label}</span>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{one ? (d.title || d.ref) : <><b>{g.length}</b> {low(DUE_KIND[d.kind].plural)}{old ? `, since ${dm(d.date)}/${d.date.slice(2, 4)}` : ""}</>}</span>
                    </div>
                    <Track>
                      <span aria-hidden style={{ position: "absolute", left: `${pct(at(d))}%`, top: "50%", transform: "translate(-50%, -50%)", minWidth: one ? 12 : 18, height: one ? 12 : 18, padding: one ? 0 : "0 4px", borderRadius: 99, boxSizing: "border-box", background: hollow ? "var(--white)" : col, border: `2px solid ${hollow ? c : col}`, color: hollow ? "var(--navy)" : "var(--white)", fontSize: 11, fontWeight: 700, lineHeight: "14px", textAlign: "center" }}>{one ? "" : g.length}</span>
                    </Track>
                  </Link>); })}
              {rest > 0 && <div style={grid}><Link href="/home/due" className="mini underline" style={{ lineHeight: `${ROW}px` }}>+ {rest} later, in the calendar</Link><span /></div>}
            </div>);
        })}
        {dues.length > 0 && <div className="mini" style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8 }}>
          {([["late", "Past"], ["soon", "Within 15 days"], ["later", "Later"]] as const).map(([k, t]) => <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span aria-hidden style={{ width: 10, height: 10, borderRadius: 99, background: COLOR[k] }} />{t}</span>)}
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span aria-hidden style={{ width: 10, height: 10, borderRadius: 99, boxSizing: "border-box", background: "var(--white)", border: "2px solid var(--slate6)" }} />The authority&apos;s turn</span>
          <span>A number in a dot: several deadlines of the same kind that day</span>
        </div>}
      </div>
    </section>
  );
}
