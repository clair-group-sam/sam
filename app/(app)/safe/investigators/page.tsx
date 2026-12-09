import { fr } from "@/lib/dates";
import { redirect } from "next/navigation";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { Metric, PageHeader } from "@/components/Page";
import { ENT, ENT_COLOR, ENTS4 } from "@/lib/nav";
import { ACC_STATUS, ACC_TONE, formOf, type Accreditation } from "@/lib/auditor-forms";
import { daysTo, type Auditor } from "@/lib/compliance-registers";
import { today } from "@/lib/authority";
import QualifiedList, { QField, type QRow } from "@/components/QualifiedList";
import { addInvestigator, saveInvestigator } from "./actions";

/* SAF · Safety › Investigators (09/12, Guillaume): the « List of qualified internal investigators » of ENR-CM-09 (§1.2), per entity,
 * kept in Safety and no longer in Compliance, read the same way as the internal auditors: a line per person, the rest on opening it. */
export default async function Investigators({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const s = await getSession(); if (!s) redirect("/login");
  const sp = await searchParams; const db = supabaseAdmin(); const t0 = today();
  const ents = s.entity === "ALL" ? (s.group ? ENTS4 : s.entities) : [s.entity];
  const desk = s.role === "cmm" || s.roles.map(basePost).some((r) => ["CMM", "SM", "SUPERADMIN"].includes(r));
  const [{ data: acd }, { data: ad }, { data: ppl }, { data: inv }] = await Promise.all([
    db.from("auditor_accreditations").select("*").eq("kind", "investigator").in("entity", ents),
    db.from("auditors").select("id,person_id,name"),
    db.from("people").select("id,display_name").order("display_name").limit(1500),
    db.from("investigations").select("id,entity,status,lead_person").in("entity", ents).limit(3000),
  ]);
  const accs = (acd ?? []) as Accreditation[]; const reg = (ad ?? []) as Pick<Auditor, "id" | "person_id" | "name">[];
  const people = (ppl ?? []) as { id: string; display_name: string }[];
  const regOf = (id: string) => reg.find((a) => a.id === id) ?? null;
  const nameOf = (x: Accreditation) => { const a = regOf(x.auditor_id); return a?.name ?? people.find((p) => p.id === a?.person_id)?.display_name ?? "—"; };
  // investigations this person leads, when the investigation names its lead (shown for information: no rule hangs on it)
  const led = (x: Accreditation) => { const pid = regOf(x.auditor_id)?.person_id; return pid ? ((inv ?? []) as { entity: string; status: string; lead_person: string | null }[]).filter((i) => i.entity === x.entity && i.lead_person === pid) : []; };
  const soon = (x: Accreditation) => { const d = daysTo(x.expiry, t0); return x.status === "active" && d !== null && d <= 60; };
  const ROW = (x: Accreditation): QRow => {
    const d = daysTo(x.expiry, t0); const L = led(x);
    return { key: x.id, open: sp.open === x.id, dim: x.status === "withdrawn", alert: x.status === "active" && d !== null && d < 0,
      name: nameOf(x), domain: x.domains.join(", ") || "—", fn: x.function ?? "—", side: x.external_org ? `External (${x.external_org})` : "Internal",
      status: <span className={"pill " + (ACC_TONE[x.status] ?? "")} style={{ whiteSpace: "nowrap" }}>{ACC_STATUS[x.status]}</span>,
      body: <>
        <div className="qfields">
          <QField label="Date of training">{fr(x.training_date) || "—"}</QField>
          <QField label="Date of expiry">{x.expiry_note ?? (x.expiry ? fr(x.expiry) : "—")}{x.status === "active" && d !== null && d <= 60 && <div className="mt-1"><span className={"pill " + (d < 0 ? "red" : "amber")}>{d < 0 ? "expired" : `${d} d left`}</span></div>}</QField>
          <QField label="Investigations led in S.A.M.">{L.length ? `${L.length}, ${L.filter((i) => !["closed", "cancelled"].includes(i.status)).length} in progress` : "none recorded"}</QField>
          {x.limitation && <QField label="Limitation"><span style={{ color: "var(--amber-ink)" }}>{x.limitation}</span></QField>}
          {x.list_ref && <QField label="ENR-CM-09 edition">{x.list_ref}</QField>}
          {x.note && <QField label="Note">{x.note}</QField>}
        </div>
        {desk && <details className="mt-3"><summary className="btn sm">Edit this line</summary>
          <form action={saveInvestigator} className="grid gap-2 mt-3"><input type="hidden" name="id" value={x.id} />
            <div className="grid grid-cols-3 gap-2">
              <label><span className="mini">Function</span><input name="function" className="inp" defaultValue={x.function ?? ""} /></label>
              <label><span className="mini">Domain (several separated by commas)</span><input name="domains" className="inp" defaultValue={x.domains.join(", ")} /></label>
              <label><span className="mini">External company (blank = internal)</span><input name="external_org" className="inp" defaultValue={x.external_org ?? ""} /></label>
              <label><span className="mini">Date of training</span><input type="date" name="training_date" className="inp" defaultValue={x.training_date ?? ""} /></label>
              <label><span className="mini">Status</span><select name="status" className="inp" defaultValue={x.status}>{Object.entries(ACC_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label><span className="mini">Date of expiry</span><input type="date" name="expiry" className="inp" defaultValue={x.expiry ?? ""} /></label>
              <label><span className="mini">or as written (NIL, NA…)</span><input name="expiry_note" className="inp" defaultValue={x.expiry_note ?? ""} /></label>
              <label><span className="mini">Limitation</span><input name="limitation" className="inp" defaultValue={x.limitation ?? ""} /></label>
              <label><span className="mini">ENR-CM-09 edition</span><input name="list_ref" className="inp" defaultValue={x.list_ref ?? ""} /></label>
            </div>
            <label><span className="mini">Note</span><textarea name="note" className="inp" rows={2} defaultValue={x.note ?? ""} /></label>
            <div className="flex justify-between items-center"><span className="mini">A line is not deleted: set it to Withdrawn, with a note.</span><button className="btn primary">Save</button></div>
          </form></details>}
      </> };
  };
  const rowsFor = (e: string) => accs.filter((x) => x.entity === e).sort((x, y) => (x.status === "withdrawn" ? 1 : 0) - (y.status === "withdrawn" ? 1 : 0) || nameOf(x).localeCompare(nameOf(y)));
  const active = accs.filter((x) => x.status === "active");
  return (
    <>
      <PageHeader eyebrow="Safety, Investigators" title="Qualified internal investigators"
        tag={<span className="flex gap-2" style={{ flexWrap: "wrap" }}>{ents.map((e) => <span key={e} className="pill"><span className="entdot" style={{ background: ENT_COLOR[e] ?? "var(--field)" }} /><b>ENR-CM-09</b> §1.2{ents.length > 1 ? ` · ${e}` : ""}</span>)}</span>}
        sub="Who may lead an internal safety investigation, per entity, as on the list published in Web Manuals (ENR-CM-09). Open a line for its dates and its notes."
        right={desk ? <details className="inlineedit" style={{ position: "relative" }}><summary className="btn">+ Investigator</summary>
          <form action={addInvestigator} className="card cb grid gap-2" style={{ position: "absolute", right: 0, top: 36, width: 460, zIndex: 5 }}>
            <label><span className="mini">Person (staff)</span><select name="person" className="inp" defaultValue=""><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
            <label><span className="mini">or name, when not in S.A.M.</span><input name="name" className="inp" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label><span className="mini">On the list of</span><select name="entity" className="inp" defaultValue={ents.length === 1 ? ents[0] : ""} required><option value="" disabled>entity</option>{ents.map((e) => <option key={e} value={e}>{ENT[e]?.name ?? e}</option>)}</select></label>
              <label><span className="mini">Date of training</span><input type="date" name="training_date" className="inp" /></label>
              <label><span className="mini">Function</span><input name="function" className="inp" placeholder="Safety Manager" /></label>
              <label><span className="mini">Domain</span><input name="domains" className="inp" placeholder="Flight operations" /></label>
            </div>
            <input name="external_org" className="inp" placeholder="External company, if not staff" />
            <div className="flex justify-end"><button className="btn primary">Add to the list</button></div></form></details> : undefined} />

      <div className="grid grid-cols-3 gap-4 mb-5">
        <Metric label="Qualified investigators" value={active.length} tone={active.length ? "green" : undefined} hint={ents.length > 1 ? "lines on the lists" : undefined} />
        <Metric label="Expiry within 60 days" value={accs.filter(soon).length} tone={accs.some((x) => soon(x) && (daysTo(x.expiry, t0) ?? 0) < 0) ? "red" : accs.some(soon) ? "amber" : undefined} hint="or already passed" />
        <Metric label="In qualification" value={accs.filter((x) => x.status === "in_qualification").length} tone={accs.some((x) => x.status === "in_qualification") ? "amber" : undefined} />
      </div>

      {ents.map((e) => { const I = rowsFor(e); const listRef = I.find((x) => x.list_ref)?.list_ref; return (
        <section key={e} className="card mb-4">
          <div className="ch" style={{ flexWrap: "wrap", gap: 8 }}><span><span className="entdot" style={{ background: ENT_COLOR[e] ?? "var(--field)" }} /><b>List of qualified internal investigators</b> <span className="mini">· {ENT[e]?.name ?? e}</span></span><span className="mini">{listRef ? `as published: ${listRef}` : formOf(e).list}</span></div>
          <div className="cb" style={{ padding: 0 }}>
            <QualifiedList who="Investigator" empty="No investigator on this list yet." groups={[{ rows: I.map(ROW) }]} />
            <p className="mini" style={{ padding: "8px 14px 10px" }}>Note: when updating this list, do not forget to update ENR-CM-01.</p>
          </div>
        </section>); })}
    </>
  );
}
