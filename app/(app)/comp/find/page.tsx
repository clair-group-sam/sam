import Link from "next/link";
import { fr as frd } from "@/lib/dates";
import { DueChip } from "@/components/DueChip";
import { redirect } from "next/navigation";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PageHeader } from "@/components/Page";
import { ENT_COLOR } from "@/lib/nav";
import { CMM_TURN, guessType, TYPE_LABEL, LEVEL_LABEL, NP_TURN, OPEN_STATUSES, progress, SOURCE_LABEL, STATUS_LABEL, STATUS_TONE, type Change, type Finding } from "@/lib/findings";
import type { Action } from "@/lib/actions-shared";
import { authorityStep } from "@/lib/authority-audit";
import PortalReadButton from "@/components/PortalReadButton";
import PortalPrepareButton from "@/components/PortalPrepareButton";
import { mayReadPortals } from "@/app/(app)/proj/auth/sync/actions";

type Sp = { tab?: string; src?: string; view?: string };
/** Compliance › Findings: every audit / authority finding, who holds it, what S.A.M. waits for. */
export default async function Findings({ searchParams }: { searchParams: Promise<Sp> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const scope = s.entity === "ALL" ? s.entities : [s.entity];
  const db = supabaseAdmin();
  let q = db.from("findings").select("*").order("due", { ascending: true, nullsFirst: false }).limit(1000);
  if (!(s.group && s.entity === "ALL")) q = q.in("entity", scope);
  const { data } = await q;
  const t0d = new Date().toISOString().slice(0, 10);
  const { data: pgs } = s.entity !== "ALL" ? await db.from("audit_programmes").select("entity,starts_on,ends_on,status,cycle_months").eq("entity", s.entity) : { data: [] };
  const { oversightSince } = await import("@/lib/audit-programme");
  const cycleStart = s.entity !== "ALL" ? oversightSince((pgs ?? []) as never, s.entity, t0d) : null; // the cycle in force and the one before
  const every = (data ?? []) as Finding[];
  // two registers (Guillaume 10/11): findings raised by the authority · findings we raise ourselves (internal audits, checks, subcontractors)
  // S13-11 (18/12) · without a choice, the register that has open findings is the one listed (it showed "Nothing here" under
  // "33 open" when every open finding came from the authority)
  const openIn = (auth: boolean) => every.some((f) => (f.source === "authority") === auth && OPEN_STATUSES.includes(f.status));
  const src = sp.src === "authority" ? "authority" : sp.src === "internal" ? "internal" : !openIn(false) && (openIn(true) || every.every((f) => f.source === "authority") && every.length > 0) ? "authority" : "internal";
  const all = every.filter((f) => (f.source === "authority") === (src === "authority"));
  const nAuth = every.filter((f) => f.source === "authority").length, nInt = every.length - nAuth;
  // FND-04 · the work done on each finding, visible without opening it
  const ids = all.map((f) => f.id);
  const [{ data: chs }, { data: acs }] = ids.length ? await Promise.all([db.from("finding_changes").select("*").in("finding_id", ids).neq("status", "removed").limit(5000), db.from("safety_actions").select("*").in("finding_id", ids).neq("status", "cancelled").limit(5000)]) : [{ data: [] }, { data: [] }];
  const chBy = new Map<string, Change[]>(), acBy = new Map<string, Action[]>();
  for (const c of (chs ?? []) as Change[]) chBy.set(c.finding_id, [...(chBy.get(c.finding_id) ?? []), c]);
  for (const a of (acs ?? []) as (Action & { finding_id: string })[]) acBy.set(a.finding_id, [...(acBy.get(a.finding_id) ?? []), a]);
  // 10/11 · findings grouped by the audit they come from (Guillaume); the flat list stays one click away
  const view = sp.view === "list" ? "list" : "audit";
  const aids = [...new Set(all.map((f) => f.audit_id).filter(Boolean))] as string[];
  const { data: aus } = aids.length ? await db.from("audits").select("id,number,title,kind,authority,external_auditor,done_on,planned_month,planned_on").in("id", aids) : { data: [] };
  const auditOf = new Map(((aus ?? []) as { id: string; number: string; title: string; kind: string; authority: string | null; external_auditor: string | null; done_on: string | null; planned_month: string; planned_on: string | null }[]).map((a) => [a.id, a]));
  const prog = (f: Finding) => progress(f, chBy.get(f.id) ?? [], acBy.get(f.id) ?? []);
  const compliance = s.role === "cmm";
  const posts = s.roles.map(basePost);
  const mine = (f: Finding) => (f.owner_person && f.owner_person === s.person?.id) || (f.owner_role && posts.includes(basePost(f.owner_role)));
  const open = all.filter((f) => OPEN_STATUSES.includes(f.status));
  const t0 = new Date().toISOString().slice(0, 10);
  const tab = sp.tab ?? (compliance ? "open" : "mine");
  const rows = tab === "mine" ? open.filter(mine) : tab === "review" ? open.filter((f) => CMM_TURN.includes(f.status)) : tab === "closed" ? all.filter((f) => !OPEN_STATUSES.includes(f.status)) : tab === "all" ? all : open;
  const tabs: [string, string, number][] = [["mine", "Mine", open.filter(mine).length], ["open", "Open", open.length], ["review", "To review", open.filter((f) => CMM_TURN.includes(f.status)).length], ["closed", "Closed", all.length - open.length], ["all", "All", all.length]];
  const Table = (list: Finding[]) => (
    <table className="tbl">
      <thead><tr><th>Finding</th><th>Type</th><th>Requirement</th><th>Level</th><th>Owner</th><th>Due</th><th>Status</th><th>Work done</th></tr></thead>
      <tbody>
{list.map((f) => (
                  <tr key={f.id} className="rowlink">
                    <td><Link className="stretch" href={`/comp/find/${f.id}`}><b className="mono">{f.number}</b> {f.title}</Link><div className="mini"><span className="entdot" style={{ background: ENT_COLOR[f.entity] ?? "var(--field)" }} />{f.entity}, {SOURCE_LABEL[f.source] ?? f.source}{f.authority ? `, ${f.authority}` : ""}{f.audit_ref ? `, ${f.audit_ref}` : ""}</div></td>
                    <td className="mini">{TYPE_LABEL[f.finding_type ?? guessType(f)]?.split(" (")[0]}{!f.finding_type && <span title="proposed by S.A.M."> ·?</span>}</td>
                    <td className="mono mini" style={{ maxWidth: 180 }}>{f.requirement ?? "—"}</td>
                    <td><span className={"lvdot l" + f.level} title={LEVEL_LABEL[f.level] ?? f.level}>{f.level === "obs" ? "O" : f.level}</span></td>
                    <td>{f.owner_role ?? "person"}</td>
                    <td><DueChip due={f.due} done={!OPEN_STATUSES.includes(f.status)} t0={t0} /></td>
                    <td><span className={"pill " + (STATUS_TONE[f.status] ?? "")}>{STATUS_LABEL[f.status] ?? f.status}</span>{f.current_round > 1 && <div className="mini">round {f.current_round}</div>}</td>
                    {(() => { const p = prog(f); return <td style={{ minWidth: 190 }}><div className="flex items-center gap-2"><span className="wbar" title={`${p.pct} %`}><i style={{ width: `${p.pct}%` }} className={p.tone || undefined} /></span><span className={"mini " + (p.tone === "red" ? "late" : "")} style={p.tone === "green" ? { color: "var(--green)" } : undefined}>{p.label}</span></div>{p.detail.length > 0 && <div className="mini">{p.detail.join(" · ")}</div>}</td>; })()}
                  </tr>
                ))}
      </tbody>
    </table>);
  const gmap = new Map<string, Finding[]>();
  for (const f of rows) { const k = f.audit_id ?? "none"; gmap.set(k, [...(gmap.get(k) ?? []), f]); }
  const groups = [...gmap.entries()].map(([key, list]) => { const audit = key === "none" ? null : auditOf.get(key) ?? null; const op = list.filter((f) => OPEN_STATUSES.includes(f.status));
    return { key, audit, list, open: op.length, closed: list.length - op.length, late: op.filter((f) => f.due && f.due < t0).length, sort: audit ? (audit.done_on ?? audit.planned_month) : "0000" }; })
    .sort((a, b) => (b.open ? 1 : 0) - (a.open ? 1 : 0) || b.sort.localeCompare(a.sort));
  return (
    <>
      <PageHeader eyebrow="Compliance, Findings" title="Findings" sub="Authority and internal audit findings: the nominated person analyses and plans, S.A.M. pre-reads, Compliance decides, the plan is followed to closure." right={compliance ? <Link className="btn primary" href="/comp/find/new">+ Raise a finding</Link> : undefined} />
      {(() => { // 07/12 (Guillaume) · an overview of every finding first, internal and civil aviation side by side, in the spirit of the Compliance overview
        const P = ({ parts }: { parts: { n: number; tone: string; label: string }[] }) => { const t = parts.reduce((a, x) => a + x.n, 0); return <><div className="ovbar" aria-hidden="true">{t ? parts.filter((x) => x.n).map((x, k) => <i key={k} className={x.tone} style={{ flex: x.n }} />) : <i className="grey" style={{ flex: 1 }} />}</div><div className="ovleg">{parts.filter((x) => x.n).map((x, k) => <span key={k}><b className={x.tone} />{x.n} {x.label}</span>)}</div></>; };
        const I = every.filter((f) => f.source !== "authority"), A = every.filter((f) => f.source === "authority");
        const oI = I.filter((f) => OPEN_STATUSES.includes(f.status)), oA = A.filter((f) => OPEN_STATUSES.includes(f.status));
        const oAo = oA.filter((f) => f.level === "obs"); const oAf = oA.filter((f) => f.level !== "obs"); // 08/12 · observations: handled internally, nothing owed to the authority
        const st = oAf.map((f) => authorityStep(f as never).label);
        const late = (l: Finding[]) => l.filter((f) => f.level !== "obs" && f.due && f.due < t0).length, l1 = (l: Finding[]) => l.filter((f) => f.level === "1").length;
        const Box = ({ k, title, sub, list, openL, parts }: { k: string; title: string; sub: string; list: Finding[]; openL: Finding[]; parts: { n: number; tone: string; label: string }[] }) => (
          <Link href={`/comp/find?src=${k}&tab=open`} className={"ovrow" + (src === k ? " on" : "") + (late(openL) ? " red" : "")} style={src === k ? { outline: "2px solid var(--accent, var(--ink))", outlineOffset: -2 } : undefined}>
            <div className="ovtop"><span className="ovl">{title}</span><span className="ovv">{openL.length} <span className="mini">open / {list.length}</span></span></div>
            <P parts={parts} />
            <div className="ovs">{sub}{l1(openL) ? ` · ${l1(openL)} level 1` : ""}{late(openL) ? ` · ${late(openL)} past due` : ""} · {list.length - openL.length} closed</div>
          </Link>);
        return <section className="card mb-5"><div className="ch"><b>All findings</b><span className="mini">{oI.length + oA.length} open of {every.length}, click a family to see its list</span></div>
          <div className="cb"><div className="grid grid-cols-2 gap-4">
            <Box k="internal" title="Internal findings" sub="audits, checks, subcontractors" list={I} openL={oI} parts={[{ n: oI.filter((f) => NP_TURN.includes(f.status)).length, tone: "amber", label: "waiting for the analysis" }, { n: oI.filter((f) => CMM_TURN.includes(f.status)).length, tone: "blue", label: "with Compliance" }, { n: oI.filter((f) => f.status === "accepted").length, tone: "green", label: "plan in progress" }]} />
            <Box k="authority" title="Civil aviation findings" sub="raised by the authority" list={A} openL={oA} parts={[{ n: st.filter((x) => x === "Answer to send").length, tone: "amber", label: "answer to send" }, { n: st.filter((x) => x.startsWith("Sent")).length, tone: "blue", label: "awaiting the authority" }, { n: st.filter((x) => x.startsWith("Refused") || x === "Proof refused").length, tone: "red", label: "refused, to rework" }, { n: st.filter((x) => x.startsWith("Accepted") || x.startsWith("Proof accepted")).length, tone: "green", label: "accepted, plan / proof under way" }, { n: oAo.length, tone: "grey", label: "observations, handled internally" }]} />
          </div></div></section>;
      })()}
      {src === "authority" && s.entity !== "ALL" && await mayReadPortals() && (() => { // 07/12 · sync with the civil aviation portal of the entity: ↓ read it into S.A.M., ↑ prepare our answers on it (never sent)
        const P = s.entity === "ASJMT" ? { key: "tmcad", label: "TMCAD" } : { key: "meteor", label: "METEOR" };
        const since = cycleStart; // findings and observations: the cycle in force and the previous one only
        return <PortalReadButton key={s.entity} portals={[P]} entity={s.entity} title={`Sync with ${P.label}`} cta={`↓ Import from ${P.label}`} importAll since={since} extra={<PortalPrepareButton label={P.label} findings={every.filter((f) => f.source === "authority" && f.level !== "obs" && OPEN_STATUSES.includes(f.status) && f.entity === s.entity) /* observations are handled internally, nothing is written back */.map((f) => ({ id: f.id, number: f.number, ref: f.authority_ref ?? null, title: f.title }))} />} />;
      })()}
      <div className="seg mb-3" style={{ display: "inline-flex" }}>
        <Link href="/comp/find?src=internal" className={src === "internal" ? "on" : ""}>Internal findings <span className="mini">{every.filter((f) => f.source !== "authority" && OPEN_STATUSES.includes(f.status)).length} open / {nInt}</span></Link>
        <Link href="/comp/find?src=authority" className={src === "authority" ? "on" : ""}>Civil aviation findings <span className="mini">{every.filter((f) => f.source === "authority" && OPEN_STATUSES.includes(f.status)).length} open / {nAuth}</span></Link>
      </div>
      <div className="flex items-center justify-between mb-3" style={{ flexWrap: "wrap", gap: 8 }}>
        <div className="tabs" style={{ marginBottom: 0 }}>{tabs.map(([k, l, n]) => <Link key={k} href={`/comp/find?src=${src}&tab=${k}&view=${view}`} className={"tab" + (tab === k ? " on" : "")}>{l} <span className="mini">{n}</span></Link>)}</div>
        <div className="seg" style={{ display: "inline-flex" }}><Link href={`/comp/find?src=${src}&tab=${tab}&view=audit`} className={view === "audit" ? "on" : ""}>By audit</Link><Link href={`/comp/find?src=${src}&tab=${tab}&view=list`} className={view === "list" ? "on" : ""}>List</Link></div>
      </div>
      {!rows.length ? <section className="card"><div className="cb"><p className="mini">Nothing here.</p></div></section> : view === "list" ? <section className="card"><div className="cb" style={{ padding: 0 }}>{Table(rows)}</div></section> : groups.map((g) => (
        <section key={g.key} className="card mb-3">
          <div className="ch" style={{ flexWrap: "wrap", gap: 8 }}>
            <span>{g.audit ? <Link href={`/comp/audits/${g.audit.id}`}><b className="mono">{g.audit.number}</b> <b>{g.audit.title}</b></Link> : <b>Not linked to an audit</b>}
              {g.audit && <span className="mini"> · {g.audit.authority ?? g.audit.external_auditor ?? ""}{g.audit.done_on ? `, ${frd(g.audit.done_on)}` : g.audit.planned_on ? `, ${frd(g.audit.planned_on)}` : ""}</span>}</span>
            <span className="flex items-center gap-2"><span className="fstack" title={`${g.open} open, ${g.closed} closed`}><i className="o" style={{ flex: g.open }} /><i className="c" style={{ flex: g.closed }} /></span><span className="mini"><b>{g.open}</b> open, {g.closed} closed{g.late ? <>, <span className="late">{g.late} past due</span></> : null}</span></span>
          </div>
          <div className="cb" style={{ padding: 0 }}>{Table(g.list)}</div>
        </section>))}
      {(() => { // heatmap of open findings: category × cause (Centrik model), only when the fields are used
        type FX = Finding & { category?: string | null; cause?: string | null; repeat?: boolean | null };
        const fx = open as FX[]; const cats = [...new Set(fx.map((f) => f.category).filter(Boolean))] as string[]; const causes = [...new Set(fx.map((f) => f.cause).filter(Boolean))] as string[];
        if (!cats.length || !causes.length) return null;
        const n = (c: string, k: string) => fx.filter((f) => f.category === c && f.cause === k).length; const max = Math.max(1, ...cats.flatMap((c) => causes.map((k) => n(c, k))));
        return <section className="card mt-4"><div className="ch"><span className="eyebrow">Open findings, category × cause</span><span className="mini">{fx.filter((f) => f.repeat).length} repeat</span></div><div className="cb" style={{ overflow: "auto" }}>
          <table className="matrix"><thead><tr><th></th>{causes.map((k) => <th key={k}>{k}</th>)}<th>Total</th></tr></thead><tbody>{cats.map((c) => <tr key={c}><td style={{ textAlign: "left" }}><b>{c}</b></td>{causes.map((k) => { const v = n(c, k); return <td key={k} style={{ background: v ? `rgba(226,6,18,${0.12 + 0.6 * v / max})` : undefined, color: v / max > 0.5 ? "var(--white)" : undefined }}>{v || ""}</td>; })}<td><b>{fx.filter((f) => f.category === c).length}</b></td></tr>)}</tbody></table>
        </div></section>; })()}
    </>
  );
}
