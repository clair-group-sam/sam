import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { PageHeader } from "@/components/Page";
import Link from "next/link";
import Register, { RegisterAdd } from "@/components/Register";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { lastErpExercises } from "@/lib/erp-exercises";
import { DeleteTest } from "@/components/DeleteTest";
import { isTestData } from "@/lib/testdata";

export default async function Page({ searchParams }: { searchParams: Promise<{ open?: string; new?: string }> }) {
  const s = await getSession(); if (!s) redirect("/login");
  const sp = await searchParams;
  const scope = s.entity === "ALL" ? s.entities : [s.entity];
  const fromCommittees = [...(await lastErpExercises(supabaseAdmin(), scope)).entries()].filter(([, x]) => x.from === "committee");
  // super admin: the exercises left by a test session, to remove (they count as the yearly exercise while they exist)
  const { data: tx } = s.superadmin && !s.viewAs ? await supabaseAdmin().from("erp_exercises").select("id,entity,scenario,held_on").in("entity", scope) : { data: [] };
  const tests = ((tx ?? []) as { id: string; entity: string; scenario: string; held_on: string | null }[]).filter((x) => isTestData(x.scenario));
  // S12-10 · one place for the exercises: an exercise run from "Raise an alert" is listed here too, even when it was closed
  // before the register line was written automatically
  const [{ data: ac }, { data: reg }] = await Promise.all([
    supabaseAdmin().from("erp_activations").select("id,entity,title,scenario,started_at,closed_at").eq("exercise", true).eq("status", "closed").in("entity", scope).order("started_at", { ascending: false }).limit(50),
    supabaseAdmin().from("erp_exercises").select("entity,scenario,held_on").in("entity", scope)]);
  const inReg = new Set(((reg ?? []) as { entity: string; scenario: string | null }[]).map((x) => `${x.entity}|${(x.scenario ?? "").trim().toLowerCase()}`));
  const runs = ((ac ?? []) as { id: string; entity: string; title: string; scenario: string | null; started_at: string; closed_at: string | null }[]).filter((a) => !inReg.has(`${a.entity}|${a.title.trim().toLowerCase()}`));
  const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  return (
    <>
      <PageHeader eyebrow="ERP, Exercises" title="Exercises" sub="Tabletop, drill and full-scale exercises of the plans, with lessons learned and the actions decided." right={await RegisterAdd({ reg: "erp_exercises", s })} />
      {fromCommittees.length > 0 && <div className="lockbar mb-4" style={{ margin: "0 0 16px" }}>{fromCommittees.map(([e, x]) => <span key={e}>{e}: last ERP exercise held on {x.on.slice(0, 10).split("-").reverse().join("/")} and recorded as a safety meeting ({x.ref}, {x.title}); it counts for the yearly exercise. </span>)}<Link className="underline" href="/dash/comm">Safety › Committees</Link>. Record the next ones here to keep the lessons learned with the plan.</div>}
      <Register reg="erp_exercises" s={s} open={sp.open} adding={sp.new === "1"} empty="No exercise recorded yet." />
      {runs.length > 0 && <section className="card mt-4"><div className="ch"><span className="eyebrow">Exercises run from “Raise an alert”, not in the register above</span><span className="mini">{runs.length}</span></div><div className="cb" style={{ padding: 0 }}><table className="tbl"><thead><tr><th>Held on</th><th>Entity</th><th>Exercise</th><th>Scenario</th><th></th></tr></thead><tbody>
        {runs.map((a) => <tr key={a.id}><td className="due">{dmy(a.started_at)}</td><td>{a.entity}</td><td><b>{a.title}</b></td><td>{a.scenario ?? "—"}</td><td><Link className="underline" href="/erp/activate">Log</Link></td></tr>)}
      </tbody></table></div></section>}
      {s.superadmin && !s.viewAs && runs.filter((a) => isTestData(a.title)).map((a) => <DeleteTest key={a.id} kind="activation" id={a.id} what={`${a.entity}, ${a.title}, ${dmy(a.started_at)}, with its log`} />)}
      {tests.map((x) => <DeleteTest key={x.id} kind="exercise" id={x.id} what={`${x.entity}, ${x.scenario}${x.held_on ? `, ${x.held_on.slice(8, 10)}/${x.held_on.slice(5, 7)}/${x.held_on.slice(0, 4)}` : ""}`} />)}
    </>
  );
}
