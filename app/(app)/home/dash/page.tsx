import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PageHeader } from "@/components/Page";
import { ENT, ENTS4 } from "@/lib/nav";
import { fr, frText } from "@/lib/dates";
import DueBand, { dueWindow } from "@/components/DueBand";
import { KIND, myInbox, parisParts } from "@/lib/inbox";
import { isTestData } from "@/lib/testdata";
import { DUE_KIND, loadDeadlines } from "@/lib/deadlines";

export const maxDuration = 60;

/* 09/12 (Guillaume) · Home › Dashboard: the Inbox and the Deadlines in one page, lighter to read. Four tiles that filter (late, this week,
 * this month, for me), the 45-day band, then one folding section per domain — closed, with its count and the colour of its worst item.
 * A task and the deadline of the same object are one line (the task wins: it says what to do). */
type Sp = { f?: string };
type Item = { key: string; domain: string; date: string | null; title: string; what: string; link: string | null; entity: string; mine: boolean; authority: boolean; ctx?: string };
const DOMAINS = ["Findings", "Audits & checks", "Safety", "CAA applications", "Documents", "Regulatory watch", "Committees", "Projects", "People", "Other"];
const domainOfLink = (l: string | null) => !l ? "Other" : /^\/comp\/find/.test(l) ? "Findings" : /^\/comp\/(audits|prog|checks|subs|auditors|kpi)/.test(l) ? "Audits & checks" : /^\/safe\//.test(l) ? "Safety"
  : /^\/proj\/auth/.test(l) ? "CAA applications" : /^\/docs\//.test(l) ? "Documents" : /^\/reg\//.test(l) ? "Regulatory watch" : /^\/dash\/comm/.test(l) ? "Committees" : /^\/proj\//.test(l) ? "Projects" : /^\/np\//.test(l) ? "People" : "Other";
const DOMAIN_OF_DUE: Record<string, string> = { file: "CAA applications", finding: "Findings", action: "Safety", mor: "Safety", audit: "Audits & checks", check: "Audits & checks", review: "Audits & checks", watch: "Regulatory watch", certificate: "Documents", board: "Committees", competency: "People" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<Sp> }) {
  const s = await getSession(); if (!s) redirect("/login");
  const sp = await searchParams;
  const { day: t0, hour } = parisParts();
  const add = (n: number) => new Date(Date.parse(t0) + n * 86_400_000).toISOString().slice(0, 10);
  const in7 = add(7), in31 = add(31);
  const pilot = ["cmm", "am", "np"].includes(s.role);
  const ents = s.entity === "ALL" ? ENTS4.filter((e) => s.group || s.entities.includes(e)) : [s.entity];
  const db = supabaseAdmin();
  const [tasks, dues, band] = await Promise.all([myInbox(s), pilot && ents.length ? loadDeadlines(db, ents, { from: add(-400), to: add(60) }) : Promise.resolve([]), pilot && ents.length ? dueWindow(db, ents) : Promise.resolve(null)]);
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const t of tasks.filter((x) => !isTestData(x.title, x.ctx))) {
    if (t.link) seen.add(t.entity + "|" + t.link.split(/[?#]/)[0]);
    items.push({ key: "t:" + t.id, domain: domainOfLink(t.link), date: t.due, title: t.title, what: KIND[t.kind]?.[0] ?? t.kind.replace(/_/g, " "), link: t.link, entity: t.entity, mine: true, authority: false, ctx: t.ctx });
  }
  for (const d of dues) {
    if (seen.has(d.entity + "|" + d.href.split(/[?#]/)[0])) continue; // the task on the same object already says it
    items.push({ key: "d:" + d.key, domain: DOMAIN_OF_DUE[d.kind] ?? "Other", date: d.date, title: `${d.ref ? d.ref + " · " : ""}${d.title}`, what: d.todo || DUE_KIND[d.kind]?.label || d.kind, link: d.href, entity: d.entity, mine: false, authority: d.ball === "authority" });
  }
  // S12-07 · the Late tile and the deadline strip below count the same deadlines: a task that is also a deadline of the strip
  // counts as a deadline, and the tile says how many of each it adds up
  const dueKeys = new Set(dues.filter((d) => d.ball !== "authority").map((d) => d.entity + "|" + d.href.split(/[?#]/)[0]));
  const isDue = (i: Item) => !i.mine || (!!i.link && dueKeys.has(i.entity + "|" + i.link.split(/[?#]/)[0]));
  const late = (i: Item) => !!i.date && i.date < t0 && !i.authority;
  // the deadlines are counted as the strip counts them (a task of the list may stand for several deadlines of one record)
  const lateDues = dues.filter((d) => d.state === "late" && d.ball !== "authority").length, lateOther = items.filter((i) => late(i) && !isDue(i)).length;
  const week = (i: Item) => !!i.date && i.date >= t0 && i.date <= in7;
  const month = (i: Item) => !!i.date && i.date > in7 && i.date <= in31;
  const F: Record<string, [string, string, (i: Item) => boolean]> = { late: ["Late", "red", late], week: ["This week", "amber", week], month: ["This month", "blue", month], me: ["For me", "", (i) => i.mine] };
  const shown = sp.f && F[sp.f] ? items.filter(F[sp.f][2]) : items.filter((i) => !i.date || i.date <= in31 || i.mine || late(i)); // beyond a month: in Deadlines
  const tone = (i: Item) => late(i) ? "red" : week(i) ? "amber" : month(i) ? "blue" : "";
  const first = s.name.split(" ")[0]; const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return (
    <>
      <PageHeader eyebrow="Home, Dashboard" title={`${greet} ${first}`} sub={`What needs you${pilot ? " and what falls due" : ""} in ${s.entity === "ALL" ? "your entities" : ENT[s.entity]?.name ?? s.entity}. Click a tile to filter, a section to open it.`}
        right={<div className="flex gap-2">{pilot && <Link className="btn" href="/home/due">All deadlines</Link>}<Link className="btn" href="/home/tasks">Full Inbox</Link></div>} />
      <div className="hdtiles mb-4">
        {Object.entries(F).map(([k, [l, t, fn]]) => { const n = k === "late" && pilot ? lateDues + lateOther : items.filter(fn).length; return (
          <Link key={k} href={sp.f === k ? "/home/dash" : `/home/dash?f=${k}`} className={"hdtile " + (n ? t : "") + (sp.f === k ? " on" : "")}>
            <span className="hdl">{l}</span><span className="hdn">{n}</span><span className="mini">{k === "late" ? (pilot && n ? `${lateDues} deadlines on our side, ${lateOther} other tasks of yours` : "past their date, on our side") : k === "week" ? `up to ${fr(in7)}` : k === "month" ? `up to ${fr(in31)}` : "tasks addressed to you"}</span></Link>); })}
      </div>
      {band && <DueBand dues={band.dues} win={band.win} lanes={ents} />}
      {/* S13-05 · the unit of the figures below, written once */}
      <p className="mini mb-2">By domain: your tasks and the dated deadlines, one line each. An object (a CAA application, a finding) can carry several lines, and an object without a task or a date is not listed: the full count is on the screen of each module.</p>
      {DOMAINS.map((dom) => { const L = shown.filter((i) => i.domain === dom).sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999")); if (!L.length) return null;
        const worst = L.some(late) ? "red" : L.some(week) ? "amber" : L.some(month) ? "blue" : "";
        return (
          <details key={dom} className="card mb-2 hdsec" open={!!sp.f}>
            <summary className="ch" style={{ cursor: "pointer" }}><span className="flex items-center gap-2"><i className={"hddot " + worst} /><b>{dom}</b></span>
              <span className="flex gap-2 items-center mini">{L.filter(late).length > 0 && <span className="pill red">{L.filter(late).length} late</span>}{L.filter(week).length > 0 && <span className="pill amber">{L.filter(week).length} this week</span>}<span className="pill">{L.length} {L.length === 1 ? "line" : "lines"}</span></span></summary>
            <table className="tbl"><tbody>{L.map((i) => (
              <tr key={i.key}>
                <td style={{ width: 8, padding: 0 }}><i className={"hdbar " + tone(i)} /></td>
                {ents.length > 1 && <td style={{ width: 70 }}><span className={"ent " + i.entity}>{i.entity}</span></td>}
                <td style={{ width: 96 }} className={"mono" + (late(i) ? " red" : "")}>{i.date ? fr(i.date) : <span className="mini">no date</span>}</td>
                <td>{i.ctx && <div className="mini">{i.ctx}</div>}{i.link ? <Link href={i.link}><b>{frText(i.title)}</b></Link> : <b>{frText(i.title)}</b>}<div className="mini">{frText(i.what)}{i.authority ? " · with the authority" : ""}{i.mine ? " · for you" : ""}</div></td>
              </tr>))}</tbody></table>
          </details>); })}
      {!shown.length && <section className="card"><div className="p-6 text-slate6">{sp.f ? "Nothing in this filter." : "Nothing to do. Enjoy."}</div></section>}
    </>
  );
}
