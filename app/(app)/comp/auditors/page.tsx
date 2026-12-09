import { fr } from "@/lib/dates";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { Metric, PageHeader } from "@/components/Page";
import { ENT, ENT_COLOR, ENTS4 } from "@/lib/nav";
import { AUDITOR_DOMAINS, auditorRoster, daysTo, sameAuditor, splitAuditor, type Auditor, type AuditorDoc, auditorByPost, holdsReviewPost } from "@/lib/compliance-registers";
import { ACC_STATUS, ACC_TONE, accreditationGaps, accreditationState, formOf, type Accreditation } from "@/lib/auditor-forms";
import { today } from "@/lib/authority";
import { addAccreditation, removeDoc, saveAccreditation, saveAuditor, uploadDoc } from "./actions";
import QualifiedList, { QField, type QRow } from "@/components/QualifiedList";
import { functionShown, loadPosts, postsOfPerson, rankInFunction } from "@/lib/post-of";

type Sp = { a?: string; acc?: string };
/* COMP-05 · Internal auditors, as in our manuals (07/12, Guillaume): per entity the ENR-CM-09 « List of qualified auditors (and investigators) »
 * of Web Manuals, line for line; each auditor's file is the PRO-CM-04 accreditation checklist with its evidence. The CMM grants the
 * accreditation for a field and a period (AJD / ASJ: 1 year, ASF: 2 years — one audit cycle); renewal needs an audit in the period. */
const MSM_REF: Record<string, string> = { ASJMT: "MSM §2.3.1", ASJFR: "MSM §2.2.1", ASFFR: "MSM §2.2.1", ASTFR: "CAE §B.2" };
export default async function Auditors({ searchParams }: { searchParams: Promise<Sp> }) {
  const s = await getSession(); if (!s) redirect("/login");
  const sp = await searchParams;
  const scope = s.entity === "ALL" ? (s.group ? null : s.entities) : [s.entity];
  const db = supabaseAdmin(); const desk = s.role === "cmm" || s.roles.map(basePost).includes("CMM"); const t0 = today();
  const ents = scope ?? ENTS4;
  const [{ data: ad }, { data: ppl }, { data: aud }, { data: acd }, { data: dcs }, { data: its }] = await Promise.all([
    db.from("auditors").select("*").order("created_at"),
    db.from("people").select("id,display_name,roles,home_entity").limit(800),
    db.from("audits").select("id,number,entity,kind,status,planned_month,done_on,lead_auditor,auditors,external_auditor").neq("status", "cancelled").limit(5000),
    db.from("auditor_accreditations").select("*").in("entity", ents),
    db.from("auditor_docs").select("*").order("at"),
    db.from("auditor_items").select("auditor_id,done").limit(5000),
  ]);
  const people = (ppl ?? []) as { id: string; display_name: string; roles: string[]; home_entity: string | null }[];
  const pname = (id: string | null) => people.find((p) => p.id === id)?.display_name ?? null;
  const auditors = (ad ?? []) as Auditor[]; const auditorOf = (id: string) => auditors.find((a) => a.id === id) ?? null;
  const nameOf = (a: Auditor | null) => a ? (a.name ?? pname(a.person_id) ?? "—") : "—";
  const accs = (acd ?? []) as Accreditation[];
  const docs = (dcs ?? []) as (AuditorDoc & { url: string | null; entity: string | null })[];
  type AuRow = { id: string; number: string; entity: string; kind: string; status: string; planned_month: string; done_on: string | null; lead_auditor: string | null; auditors: string[]; external_auditor: string | null };
  const allAudits = (aud ?? []) as AuRow[];
  const audits = allAudits.filter((x) => ents.includes(x.entity));
  /** Audits this auditor performed (lead, team, or named as external auditor) in the last `months` — done only, never the planned ones;
   *  `entity` null = every entity of the group (PRO-CM-04 asks for « at least one audit » in the period, without naming the entity). */
  const auditsBy = (a: Auditor | null, entity: string | null, months: number) => {
    if (!a) return [] as AuRow[]; const from = new Date(t0 + "T00:00:00Z"); from.setUTCMonth(from.getUTCMonth() - months); const f0 = from.toISOString().slice(0, 10);
    const names = [a.name, pname(a.person_id), ...(a.aliases ?? [])].filter(Boolean) as string[];
    return allAudits.filter((x) => (!entity || x.entity === entity) && x.kind !== "authority" && (!!x.done_on || ["closed", "report"].includes(x.status)) && (x.done_on ?? x.planned_month) >= f0 && ((!!a.person_id && x.lead_auditor === a.person_id) || (!!a.person_id && x.auditors.includes(a.person_id)) || (!!x.external_auditor && x.external_auditor.split(/\s*[/,&+]\s*/).some((p) => names.some((n) => sameAuditor(n, splitAuditor(p).name))))));
  };
  // people named in our audits with no file at all (10/11 rule): still listed, in red, with « Create the file »
  const roster = auditorRoster(auditors.filter((a) => !scope || a.entities.some((e) => scope.includes(e)) || !a.entities.length), people, audits, (its ?? []) as { auditor_id: string; done: boolean }[], docs as { auditor_id: string }[], t0);
  const posts = await auditorByPost(db, ents);
  // 09/12 (Guillaume) · function and order come from NP management › Posts & org chart: the CMM first, the deputy next, then the others
  const orgPosts = await loadPosts(db, ents);
  const mineOf = (x: Accreditation) => { const a = auditorOf(x.auditor_id); return postsOfPerson(orgPosts, x.entity, a?.person_id, nameOf(a)); };
  const rankOf = (x: Accreditation) => rankInFunction(mineOf(x), x.function, ["CMM", "SM"]);
  const noFile = roster.filter((r) => !r.auditor && !ents.some((e) => holdsReviewPost(posts, e, r.key.startsWith("p:") ? r.key.slice(2) : null, r.name)));
  // a certificate belongs to the person: the file of each entity shows all of them, those filed for this entity first
  const docsOf = (acc: Accreditation) => docs.filter((d) => d.auditor_id === acc.auditor_id).sort((x, y) => (x.entity === acc.entity ? 0 : 1) - (y.entity === acc.entity ? 0 : 1));
  const rowsFor = (e: string, kind: "auditor" | "investigator") => accs.filter((x) => x.entity === e && x.kind === kind).sort((x, y) => (x.status === "withdrawn" ? 1 : 0) - (y.status === "withdrawn" ? 1 : 0) || rankOf(x) - rankOf(y) || nameOf(auditorOf(x.auditor_id)).localeCompare(nameOf(auditorOf(y.auditor_id))));
  const live = accs.filter((x) => x.kind === "auditor" && x.status !== "withdrawn");
  const stateOf = (x: Accreditation) => accreditationState(x, auditsBy(auditorOf(x.auditor_id), x.entity, formOf(x.entity).validityMonths).length, t0);
  const open = accs.find((x) => x.kind === "auditor" && x.id === sp.acc) ?? (sp.a ? accs.find((x) => x.auditor_id === sp.a && x.kind === "auditor") : null) ?? null;
  // 09/12 (Guillaume) · closed: name, domain, function, internal / external, status. Opened: the rest, and the way to the file.
  const ROW = (x: Accreditation): QRow => {
    const e = x.entity; const f = formOf(e); const au = auditorOf(x.auditor_id); const st = stateOf(x); const g = x.status === "active" ? accreditationGaps(x, docsOf(x).length) : []; const n = auditsBy(au, e, f.validityMonths).length; const ng = auditsBy(au, null, f.validityMonths).length; const nd = docsOf(x).length;
    // an accreditation that has run out, or runs out soon, is said on the closed line: something must be done before the auditor is used
    const lapsed = x.status === "active" && st.tone === "red", due = x.status === "active" && st.tone === "amber";
    return { key: x.id, open: open?.id === x.id, dim: x.status === "withdrawn", alert: g.length > 0 || lapsed,
      name: nameOf(au), domain: x.domains.join(", ") || "—", fn: functionShown(mineOf(x), x.function, ["CMM"]), side: x.external_org ? `External (${x.external_org})` : "Internal",
      status: lapsed ? <span className="pill red" style={{ whiteSpace: "nowrap" }} title="Listed as active, but the accreditation has run out: renew it (PRO-CM-04) before this auditor is used">To renew{st.until ? `, lapsed ${fr(st.until)}` : ""}</span>
        : due ? <span className="pill amber" style={{ whiteSpace: "nowrap" }} title="The accreditation ends within 60 days">Active{st.until ? `, until ${fr(st.until)}` : ""}</span>
        : <span className={"pill " + (ACC_TONE[x.status] ?? "")} style={{ whiteSpace: "nowrap" }}>{ACC_STATUS[x.status]}</span>,
      body: <>
        {lapsed && <p className="mb-3" style={{ color: "var(--red-ink)" }}><b>Accreditation to renew before this auditor is used.</b> It ran until {fr(st.until)} ({f.validityMonths} months from the decision of {fr(x.decided_on)}); the line of the list still says “Active”. Renew it in the accreditation file ({f.procedure}): a new decision and its date.</p>}
        <div className="qfields">
          <QField label="Date of training">{fr(x.training_date) || "—"}</QField>
          <QField label="Date of expiry">{x.expiry_note ?? (x.expiry ? fr(x.expiry) : "—")}</QField>
          {mineOf(x).length > 0 && x.function && functionShown(mineOf(x), x.function, ["CMM"]) !== x.function && <QField label="Function written on the list">{x.function}</QField>}
          <QField label="Accreditation">{x.decided_on ? `${fr(x.decided_on)}${x.decided_by ? `, ${x.decided_by}` : ""}` : "—"}{x.status === "active" && <div className="mt-1"><span className={"pill " + st.tone}>{st.until ? `until ${fr(st.until)}` : st.label}</span></div>}</QField>
          {x.status === "active" && !/^NIL/i.test(x.expiry_note ?? "") && <QField label={`Audits done in ${f.validityMonths} months`}>{n} for {e}{ng > n ? `, ${ng} in the group` : ""}</QField>}
          <QField label="File">{g.length ? <><span className="pill red">Incomplete</span><div className="mini" style={{ color: "var(--red-ink)" }}>{g.join(", ")}</div></> : <span className={"pill " + (x.status === "active" ? "green" : "")}>{nd} doc{nd === 1 ? "" : "s"}</span>}</QField>
          {x.limitation && <QField label="Limitation"><span style={{ color: "var(--amber-ink)" }}>{x.limitation}</span></QField>}
          {x.note && <QField label="Note">{x.note}</QField>}
        </div>
        <div className="mt-3"><Link className="btn sm" href={`/comp/auditors?acc=${x.id}#auditor`}>Open the accreditation file</Link></div>
      </> };
  };
  const gaps = live.map((x) => ({ x, g: accreditationGaps(x, docsOf(x).length) })).filter((r) => r.g.length && r.x.status === "active");
  const openAud = open ? auditorOf(open.auditor_id) : null;
  return (
    <>
      <PageHeader eyebrow="Compliance, Internal auditors" title="Internal auditors"
        tag={<span className="flex gap-2" style={{ flexWrap: "wrap" }}>{ents.map((e) => <span key={e} className="pill" title={`${formOf(e).list} · ${formOf(e).wm}`}><span className="entdot" style={{ background: ENT_COLOR[e] ?? "var(--field)" }} /><b>ENR-CM-09</b> · {MSM_REF[e] ?? "MSM"}{ents.length > 1 ? ` · ${e}` : ""}</span>)}</span>}
        sub="The list of qualified auditors (ENR-CM-09 §1.1) as published in Web Manuals, and each auditor's accreditation checklist (PRO-CM-04) with its evidence. Open a line for its dates, its accreditation and its file. The CMM grants the accreditation for a field and a period; an audit led by someone off the list, or outside his field, is flagged on the audit."
        right={desk ? <details className="inlineedit" style={{ position: "relative" }}><summary className="btn">+ Auditor</summary>
          <form action={saveAuditor} className="card cb grid gap-2" style={{ position: "absolute", right: 0, top: 36, width: 460, zIndex: 5 }}>
            <label><span className="mini">Person (staff)</span><select name="person" className="inp" defaultValue=""><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
            <label><span className="mini">or external auditor, name</span><input name="name" className="inp" placeholder="L. Rudelle" /></label>
            <div className="mini">On the list of {ENTS4.map((e) => <label key={e} style={{ marginRight: 8 }}><input type="checkbox" name="entities" value={e} defaultChecked={ents.length === 1 && ents.includes(e)} /> {e}</label>)}</div>
            <input name="external" className="inp" placeholder="External company (Bizav, Aero Services EI…) if not staff" />
            <input type="hidden" name="lead" value="1" />
            <div className="flex justify-end"><button className="btn primary">Open the accreditation file</button></div></form></details> : undefined} />

      {(gaps.length > 0 || noFile.length > 0) && <section className="card mb-4" style={{ borderColor: "var(--state-red)" }}><div className="cb" style={{ color: "var(--red-ink)" }}>
        <b>{gaps.length + noFile.length} auditor file{gaps.length + noFile.length > 1 ? "s" : ""} not complete</b>, an audit led by one of them cannot count as qualified (PRO-CM-04).
        <div className="mini mt-1">{[...gaps.map((r) => `${nameOf(auditorOf(r.x.auditor_id))} (${r.x.entity}): ${r.g.join(", ")}`), ...noFile.map((r) => `${r.name}: named in audits, no file`)].join(" · ")}</div></div></section>}

      <div className="grid grid-cols-4 gap-4 mb-5">
        <Metric label="Qualified auditors" value={live.filter((x) => x.status === "active").length} tone="green" hint={ents.length > 1 ? "lines on the lists" : undefined} />
        <Metric label="Renewal due" value={live.filter((x) => x.status === "active" && stateOf(x).tone !== "green").length} hint={`accreditation ending ≤ 60 d or lapsed (${ents.map((e) => `${e} ${formOf(e).validityMonths} months`).join(", ")})`} tone={live.some((x) => x.status === "active" && stateOf(x).tone === "red") ? "red" : live.some((x) => x.status === "active" && stateOf(x).tone === "amber") ? "amber" : undefined} />
        <Metric label="In qualification" value={live.filter((x) => x.status === "in_qualification").length} hint="checklist in progress" tone={live.some((x) => x.status === "in_qualification") ? "amber" : undefined} />
        <Metric label="Files incomplete" value={gaps.length + noFile.length} hint="an audit led by one of them does not count as qualified" tone={gaps.length + noFile.length ? "red" : "green"} />
      </div>

      {ents.map((e) => { const f = formOf(e); const A = rowsFor(e, "auditor"), I = rowsFor(e, "investigator"); const listRef = A.find((x) => x.list_ref)?.list_ref ?? I.find((x) => x.list_ref)?.list_ref; return (
        <section key={e} className="card mb-4">
          <div className="ch" style={{ flexWrap: "wrap", gap: 8 }}><span><span className="entdot" style={{ background: ENT_COLOR[e] ?? "var(--field)" }} /><b>{f.list}</b> <span className="mini">· {ENT[e]?.name ?? e}</span></span><span className="mini">{listRef ? `as published: ${listRef}` : "not published in Web Manuals yet"} · {f.wm}</span></div>
          <div className="cb" style={{ padding: 0 }}>
            <div className="mini" style={{ padding: "8px 14px 0", fontWeight: 700 }}>1.1 List of qualified auditors</div>
            <QualifiedList who="Auditor" empty="No auditor on this list yet." groups={[{ label: "Internal auditors", rows: A.filter((x) => !x.external_org).map(ROW) }, { label: "External auditors (subcontracted)", rows: A.filter((x) => !!x.external_org).map(ROW) }]} />
            <p className="mini" style={{ padding: "8px 14px 10px" }}>Note: the auditor must be independent of the activity being audited.{I.length > 0 && <> The qualified internal investigators of this list ({I.filter((x) => x.status === "active").length}) are kept in <Link className="underline" href="/safe/investigators">Safety, Investigators</Link>.</>}</p>
          </div>
        </section>); })}

      {noFile.length > 0 && <section className="card mb-4"><div className="ch"><span className="eyebrow">Named in our audits, not on any list</span></div><div className="cb" style={{ padding: 0 }}><table className="tbl"><tbody>{noFile.map((r) => { const es = [...new Set(r.audits.map((x) => x.entity))]; return <tr key={r.key} style={{ background: "var(--terra-s)" }}><td><b>{r.name}</b>{r.company && <div className="mini">{r.company}</div>}</td><td className="mini mono">{r.audits.slice(0, 4).map((x) => x.number).join(", ")}</td><td>{desk && <form action={saveAuditor}>{r.key.startsWith("p:") ? <input type="hidden" name="person" value={r.key.slice(2)} /> : <><input type="hidden" name="name" value={r.name} /><input type="hidden" name="external" value={r.company ?? ""} /></>}{es.map((x) => <input key={x} type="hidden" name="entities" value={x} />)}<input type="hidden" name="lead" value="1" /><button className="btn sm primary">Open the accreditation file</button></form>}</td></tr>; })}</tbody></table></div></section>}

      {open && openAud && (() => { const f = formOf(open.entity); const c = open.checklist ?? {}; const D = docsOf(open); const st = stateOf(open); const g = open.kind === "auditor" ? accreditationGaps(open, D.length) : []; const n = auditsBy(openAud, open.entity, f.validityMonths); const met = (v?: string) => v === "yes" ? <span className="pill green">Yes</span> : v === "no" ? <span className="pill red">No</span> : v === "na" ? <span className="pill">N/A</span> : <span className="pill amber">to fill</span>;
        return <div id="auditor" className="grid gap-4" style={{ gridTemplateColumns: "minmax(0,3fr) minmax(0,2fr)" }}>
          <section className="card"><div className="ch" style={{ flexWrap: "wrap", gap: 8 }}><span><b>{nameOf(openAud)}</b> · {f.title} · <span className="mini">{f.procedure}, {open.entity}</span></span><span className="flex gap-2 items-center"><span className={"pill " + (ACC_TONE[open.status] ?? "")}>{ACC_STATUS[open.status]}</span>{open.status === "active" && <span className={"pill " + st.tone}>{st.until ? `until ${fr(st.until)}` : st.label}</span>}</span></div>
            <div className="cb grid gap-3">
              {g.length > 0 && <p className="mini" style={{ color: "var(--red-ink)" }}><b>File incomplete:</b> {g.join(", ")}.</p>}
              {f.thirdParty && (open.external_org || c.third_party?.name) && <div><div className="eyebrow mb-1">Third party</div><table className="tbl"><tbody>
                <tr><td>Name of third party</td><td><b>{c.third_party?.name ?? open.external_org}</b></td></tr><tr><td>Contract / documented arrangement</td><td>{c.third_party?.contract ?? <span className="pill amber">to verify</span>}</td></tr><tr><td>Third party / auditor impartiality</td><td>{c.third_party?.impartiality ?? <span className="pill amber">to verify</span>}</td></tr></tbody></table></div>}
              <div><div className="eyebrow mb-1">{open.entity === "ASFFR" ? "Critères PRO-CM-04" : "Training and experience"}</div><table className="tbl"><thead><tr><th>Criterion</th><th>Met</th><th>Evidence (auditor file)</th><th>Remark</th></tr></thead><tbody>{f.criteria.map((k) => { const v = c.criteria?.[k.key]; return <tr key={k.key}><td>{k.label}{k.ref && <div className="mini">{k.ref}</div>}</td><td>{met(v?.met)}</td><td className="mini">{v?.evidence ?? "—"}</td><td className="mini">{v?.remark ?? ""}</td></tr>; })}</tbody></table></div>
              <div><div className="eyebrow mb-1">{open.entity === "ASFFR" ? "Périmètre d'audit (modules ENR-ATO-01)" : "Knowledge of the area audited and scope"}</div><table className="tbl"><thead><tr><th>Field</th>{open.entity !== "ASFFR" && <th>Knowledge</th>}<th>Accredited</th><th>Note</th></tr></thead><tbody>{f.fields.map((d) => <tr key={d}><td><b>{d}</b></td>{open.entity !== "ASFFR" && <td>{c.knowledge?.[d] === "yes" ? "X" : c.knowledge?.[d] ?? ""}</td>}<td>{c.scope?.[d] === "yes" ? <span className="pill green">Yes</span> : c.scope?.[d] === "no" ? <span className="pill">No</span> : "—"}</td><td className="mini">{c.scope_note?.[d] ?? ""}</td></tr>)}</tbody></table></div>
              <div className="grid grid-cols-3 gap-2 mini"><div>Decision<div style={{ fontSize: 15 }}>{open.decision === "yes" ? <span className="pill green">Accredited</span> : open.decision === "no" ? <span className="pill red">Not accredited</span> : <span className="pill amber">pending</span>}</div></div><div>Date<div style={{ fontSize: 15 }}>{fr(open.decided_on)}</div></div><div>Accredited by<div style={{ fontSize: 15 }}>{open.decided_by ?? "—"}</div></div></div>
              {(c.limitations || open.limitation) && <p className="mini"><b>Limitations (ENR-CM-09):</b> {c.limitations ?? open.limitation}</p>}
              <p className="mini">Follow-up ({f.procedure} §5): {f.auditsPerPeriod}. Audits in the last {f.validityMonths} months: {n.length ? n.map((x) => x.number).join(", ") : "none"}.{open.note ? ` ${open.note}` : ""}</p>
              {open.source_url && <p className="mini"><a href={open.source_url} target="_blank" rel="noreferrer">Checklist on SharePoint ↗</a></p>}
              {desk && <details className="mt-1"><summary className="btn sm">Edit the checklist and the ENR-CM-09 line</summary>
                <form action={saveAccreditation} className="grid gap-3 mt-3"><input type="hidden" name="id" value={open.id} />
                  <div className="grid grid-cols-3 gap-2">
                    <label><span className="mini">Function</span><input name="function" className="inp" defaultValue={open.function ?? ""} /></label>
                    <label><span className="mini">External company (blank = internal)</span><input name="external_org" className="inp" defaultValue={open.external_org ?? ""} /></label>
                    <label><span className="mini">Date of training</span><input type="date" name="training_date" className="inp" defaultValue={open.training_date ?? ""} /></label>
                    <label><span className="mini">Status</span><select name="status" className="inp" defaultValue={open.status}>{Object.entries(ACC_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                    <label><span className="mini">Date of expiry</span><input type="date" name="expiry" className="inp" defaultValue={open.expiry ?? ""} /></label>
                    <label><span className="mini">or as written (NIL (Postholder), NA…)</span><input name="expiry_note" className="inp" defaultValue={open.expiry_note ?? ""} /></label>
                    <label className="col-span-2"><span className="mini">Limitation shown on ENR-CM-09</span><input name="limitation" className="inp" defaultValue={open.limitation ?? ""} placeholder="No management system" /></label>
                    <label><span className="mini">ENR-CM-09 edition</span><input name="list_ref" className="inp" defaultValue={open.list_ref ?? ""} placeholder="Iss 01 Rev 05 (…)" /></label>
                  </div>
                  {f.thirdParty && <div className="grid grid-cols-3 gap-2"><label><span className="mini">Third party</span><input name="tp_name" className="inp" defaultValue={c.third_party?.name ?? open.external_org ?? ""} /></label><label><span className="mini">Contract / documented arrangement</span><input name="tp_contract" className="inp" defaultValue={c.third_party?.contract ?? ""} placeholder="Verified" /></label><label><span className="mini">Third party / auditor impartiality</span><input name="tp_impartiality" className="inp" defaultValue={c.third_party?.impartiality ?? ""} placeholder="Verified" /></label></div>}
                  <table className="tbl"><tbody>{f.criteria.map((k) => { const v = c.criteria?.[k.key]; return <tr key={k.key}><td className="mini" style={{ width: "34%" }}>{k.label}</td><td><select name={`c_${k.key}_met`} className="inp" defaultValue={v?.met ?? ""} style={{ marginTop: 0 }}><option value="">—</option><option value="yes">Yes</option><option value="no">No</option><option value="na">N/A</option></select></td><td><input name={`c_${k.key}_ev`} className="inp" defaultValue={v?.evidence ?? ""} placeholder="Evidence (course, date, document)" style={{ marginTop: 0 }} /></td><td><input name={`c_${k.key}_rm`} className="inp" defaultValue={v?.remark ?? ""} placeholder="Remark" style={{ marginTop: 0 }} /></td></tr>; })}</tbody></table>
                  <table className="tbl"><tbody>{f.fields.map((d) => <tr key={d}><td><b>{d}</b></td>{open.entity !== "ASFFR" && <td className="mini"><label><input type="checkbox" name={`k_${d}`} value="1" defaultChecked={c.knowledge?.[d] === "yes"} /> knowledge</label></td>}<td><select name={`s_${d}`} className="inp" defaultValue={c.scope?.[d] ?? ""} style={{ marginTop: 0 }}><option value="">—</option><option value="yes">Accredited</option><option value="no">Not accredited</option></select></td><td><input name={`n_${d}`} className="inp" defaultValue={c.scope_note?.[d] ?? ""} placeholder="Note" style={{ marginTop: 0 }} /></td></tr>)}</tbody></table>
                  <label><span className="mini">Limitations</span><input name="limitations" className="inp" defaultValue={c.limitations ?? ""} /></label>
                  <div className="grid grid-cols-3 gap-2"><label><span className="mini">Decision (CMM)</span><select name="decision" className="inp" defaultValue={open.decision ?? ""}><option value="">pending</option><option value="yes">Accredited</option><option value="no">Not accredited</option></select></label><label><span className="mini">Date</span><input type="date" name="decided_on" className="inp" defaultValue={open.decided_on ?? ""} /></label><label><span className="mini">Accredited by</span><input name="decided_by" className="inp" defaultValue={open.decided_by ?? ""} placeholder={`${s.name} (CMM)`} /></label></div>
                  <label><span className="mini">Note</span><textarea name="note" className="inp" rows={2} defaultValue={open.note ?? ""} /></label>
                  <div className="flex justify-end"><button className="btn primary">Save the accreditation</button></div></form></details>}
              {desk && <details><summary className="mini">Add {nameOf(openAud)} to another entity's list</summary><form action={addAccreditation} className="flex gap-2 mt-2"><input type="hidden" name="auditor" value={openAud.id} /><select name="entity" className="inp" style={{ marginTop: 0 }}>{ENTS4.map((e) => <option key={e} value={e}>{e}</option>)}</select><input type="hidden" name="kind" value="auditor" /><button className="btn sm">Add</button></form></details>}
            </div></section>
          <section className="card"><div className="ch"><span className="eyebrow">Auditor file, {D.length} document{D.length === 1 ? "" : "s"}</span><span className="mini">{open.entity}</span></div><div className="cb">
            <table className="tbl"><tbody>{D.map((d) => { const dd = daysTo(d.valid_until, t0); return <tr key={d.id}><td>{d.url ? <a href={d.url} target="_blank" rel="noreferrer"><b>{d.name}</b> ↗</a> : d.path ? <a href={`/api/files/${d.path}`} target="_blank" rel="noreferrer"><b>{d.name}</b></a> : <b>{d.name}</b>}<div className="mini">{d.kind ?? ""}{d.issued_on ? `, ${fr(d.issued_on)}` : ""}{d.url ? ", SharePoint" : ""}{d.entity && d.entity !== open.entity ? `, filed for ${d.entity}` : ""}</div></td><td className={dd !== null && dd < 0 ? "late" : "mini"}>{d.valid_until ? `valid until ${fr(d.valid_until)}` : ""}{dd !== null && dd <= 90 && <div className="mini">{dd < 0 ? "expired" : `${dd} d`}</div>}</td>{desk && <td><form action={removeDoc}><input type="hidden" name="id" value={d.id} /><button className="btn sm">Remove</button></form></td>}</tr>; })}{!D.length && <tr><td className="mini">No document yet.</td></tr>}</tbody></table>
            {desk && <form action={uploadDoc} className="grid gap-2 mt-3" style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}><input type="hidden" name="auditor" value={openAud.id} /><input type="hidden" name="entity" value={open.entity} />
              <div className="grid grid-cols-3 gap-2"><input name="name" className="inp col-span-2" placeholder="Auditor training certificate (SOFEMA, 30/11/2023)" /><select name="kind" className="inp" defaultValue="training"><option value="training">Training</option><option value="approval">Accreditation / acceptance</option><option value="independence">Independence</option><option value="other">CV / other</option></select></div>
              <input name="url" className="inp" placeholder="Link to the document on SharePoint (https://…), or attach the file below" />
              <div className="grid grid-cols-3 gap-2"><input type="date" name="issued_on" className="inp" title="Issued on" /><input type="date" name="valid_until" className="inp" title="Valid until" /><input type="file" name="file" className="mini" /></div>
              <div className="flex justify-end"><button className="btn sm">Add to the file</button></div></form>}
            <p className="mini mt-3">Certificates with a validity date are reminded through the Inbox at D-90 and D-30.</p>
            <p className="mini">Domains the audits check: {AUDITOR_DOMAINS.filter((d) => openAud.domains.includes(d)).join(", ") || "—"}{openAud.exclusions.length ? `; not: ${openAud.exclusions.join("; ")}` : ""}.</p>
          </div></section>
        </div>; })()}
    </>
  );
}
