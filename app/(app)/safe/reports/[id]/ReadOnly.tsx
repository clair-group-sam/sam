import Link from "next/link";
import { fr } from "@/lib/dates";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PageHeader } from "@/components/Page";
import { ENT } from "@/lib/nav";
import { STATUS, ercTone, ercValue, morClock } from "@/lib/safety";
import { precisionLines } from "@/lib/safety-shared";
import { ACTION_STATUS } from "@/lib/actions-shared";

type Rep = { id: string; entity: string; received_at: string; event_date: string | null; event_time_utc: string | null; aircraft: string | null; flight_ref: string | null; phase: string | null; location: string | null; headline: string; headline_en: string | null; narrative: string; narrative_en: string | null; language: string | null; complements: Record<string, string>; contributing: string | null; status: string; mor_filed_at: string | null; history?: boolean | null; e2_status?: string | null };

/** S12-03 / S12-05 · a safety report as the Accountable Manager and the nominated person of its domain read it: what happened,
 *  where it stands, what was decided. No reporter, no exchange with the reporter, no analysis of the desk, nothing to act on. */
export default async function ReportReadOnly({ r, why }: { r: Rep; why: string }) {
  const db = supabaseAdmin();
  const [{ data: an }, { data: evs }, { data: lk }, { data: acts }, { data: iv }] = await Promise.all([
    db.from("report_analysis").select("erc_outcome,erc_barriers,erc_value,mor_status,confirmed_at").eq("report_id", r.id).maybeSingle(),
    db.from("report_events").select("id,at,kind,note").eq("report_id", r.id).in("kind", ["received", "acknowledged", "status", "risk", "mor"]).order("at"),
    db.from("hazard_reports").select("hazards(id,ref,title)").eq("report_id", r.id),
    db.from("safety_actions").select("id,number,title,status,due,owner_role").eq("report_id", r.id).order("created_at"),
    db.from("investigations").select("id,number,status,due").eq("report_id", r.id).order("created_at"),
  ]);
  const a = an as { erc_outcome: string | null; erc_barriers: string | null; erc_value: number | null; mor_status: string | null; confirmed_at: string | null } | null;
  const clock = morClock(r.received_at, r.mor_filed_at, a?.confirmed_at ? a.mor_status : null, Date.now(), !!r.history, r.e2_status ?? null);
  const erc = a?.erc_value ?? ercValue(a?.erc_outcome, a?.erc_barriers);
  const translated = !!(r.narrative_en && r.language && r.language !== "en");
  const linked = ((lk ?? []) as unknown as { hazards: { id: string; ref: string; title: string } | null }[]).map((x) => x.hazards).filter(Boolean) as { id: string; ref: string; title: string }[];
  const actions = (acts ?? []) as { id: string; number: string; title: string; status: string; due: string | null; owner_role: string | null }[];
  const invs = (iv ?? []) as { id: string; number: string; status: string; due: string | null }[];
  const events = (evs ?? []) as { id: string; at: string; kind: string; note: string | null }[];
  const when = (x: string) => new Date(x).toLocaleString("en-GB", { timeZone: "Europe/Paris", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const lines = precisionLines(r.complements);
  return (
    <>
      <PageHeader eyebrow={`Safety, Report ${r.id}, ${ENT[r.entity]?.name ?? r.entity}`} title={translated && r.headline_en ? r.headline_en : r.headline}
        tag={<span className="flex gap-2 items-center"><span className={"pill " + (STATUS[r.status]?.[1] ?? "")}>{STATUS[r.status]?.[0] ?? r.status}</span>
          <span className={"pill " + (clock.state === "late" ? "red" : clock.state === "running" ? "amber" : clock.state === "filed_late" ? "amber" : "green")}>MOR, {clock.label}</span>
          {erc != null && <span className={"pill " + ercTone(erc)}>ERC {erc}</span>}</span>}
        sub={`Received ${when(r.received_at)}`} right={<Link href="/safe/reports" className="btn">All reports</Link>} />
      <div className="nextbar mb-4"><b>Read-only, without the reporter&apos;s name.</b> {why} The Safety Manager treats the report; the name of the reporter stays with the safety desk (Regulation (EU) 376/2014, art. 16).</div>
      <div className="repgrid2">
        <div>
          <section className="card mb-4">
            <div className="ch"><span className="eyebrow">The report</span><span className="mini">reporter not shown</span></div>
            <div className="cb">
              <table className="tbl mb-3"><tbody>
                <tr><td className="mini" style={{ width: 130 }}>When</td><td>{fr(r.event_date)} {r.event_time_utc ? r.event_time_utc.slice(0, 5) + " UTC" : ""}</td></tr>
                <tr><td className="mini">Aircraft, flight</td><td>{r.aircraft ?? "—"} {r.flight_ref ? "· " + r.flight_ref : ""}</td></tr>
                <tr><td className="mini">Phase, where</td><td>{r.phase ?? "—"} {r.location ? "· " + r.location : ""}</td></tr>
              </tbody></table>
              <div className="narr">{translated ? r.narrative_en : r.narrative}</div>
              {lines.length > 0 && <><div className="eyebrow mt-4 mb-1">Precisions given before sending</div><ul className="mini">{lines.map(([k, v]) => <li key={k}><b>{k}:</b> {v}</li>)}</ul></>}
              {r.contributing && <><div className="eyebrow mt-4 mb-1">Contributing factors in the reporter&apos;s view</div><p>{r.contributing}</p></>}
            </div>
          </section>
        </div>
        <div>
          <section className="card mb-4">
            <div className="ch"><span className="eyebrow">Where it stands</span></div>
            <div className="cb"><table className="tbl"><tbody>{events.map((e) => <tr key={e.id}><td className="mini" style={{ width: 150 }}>{when(e.at)}</td><td>{e.note ?? e.kind}</td></tr>)}</tbody></table></div>
          </section>
          <section className="card mb-4">
            <div className="ch"><span className="eyebrow">Risk register</span><span className="mini">{linked.length}</span></div>
            <div className="cb">{linked.length ? linked.map((h) => <div key={h.id}><Link className="underline" href={`/safe/risk/${h.id}`}><span className="mono">{h.ref}</span> {h.title}</Link></div>) : <span className="mini">Not linked to a hazard of the log yet.</span>}</div>
          </section>
          <section className="card mb-4">
            <div className="ch"><span className="eyebrow">Actions</span><span className="mini">{actions.length}</span></div>
            <div className="cb">{actions.length ? actions.map((x) => <div key={x.id} className="flex gap-3 items-baseline mb-1"><Link className="underline mono" href={`/safe/actions/${x.id}`}>{x.number}</Link><span className="flex-1">{x.title}</span><span className="mini">{x.owner_role ?? ""}{x.due ? ", due " + fr(x.due) : ""}</span><span className={"pill " + (ACTION_STATUS[x.status]?.[1] ?? "")}>{ACTION_STATUS[x.status]?.[0] ?? x.status}</span></div>) : <span className="mini">No action raised from this report.</span>}</div>
          </section>
          {invs.length > 0 && <section className="card mb-4"><div className="ch"><span className="eyebrow">Investigation</span></div><div className="cb">{invs.map((x) => <div key={x.id}><span className="mono">{x.number}</span>, {x.status}{x.due ? `, due ${fr(x.due)}` : ""}</div>)}</div></section>}
        </div>
      </div>
    </>
  );
}
