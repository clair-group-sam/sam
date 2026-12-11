import Link from "next/link";
import { fr as frd } from "@/lib/dates";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { HowItWorks } from "@/components/HowItWorks";
import { PageHeader } from "@/components/Page";
import { STEPS, STEP_LABEL, isImportDraft, listManuals } from "@/lib/docs";

export default async function Drafts() {
  const s = await getSession();
  if (!s) redirect("/login");
  const all = (await listManuals(s)).flatMap((r) => r.workings.map((w) => ({ manual: r.manual, working: w })));
  const rows = all.filter((r) => !isImportDraft(r.working)), imported = all.filter((r) => isImportDraft(r.working)); // S12-09
  return (
    <>
      <PageHeader eyebrow="Documents, Drafts in progress" title="Drafts in progress" sub="One draft per manual; the whole manual moves through the steps (DOC-09)." />
      <HowItWorks id="drafts"><div className="grid grid-cols-3 gap-4">
        <section className="card"><div className="ch"><span className="eyebrow">The steps</span></div><div className="cb mini">{STEPS.map((st) => STEP_LABEL[st]).join(" → ")}</div></section>
        <section className="card"><div className="ch"><span className="eyebrow">Who does what</span></div><div className="cb mini">Author drafts, NP approves the content, Compliance checks against the requirements, signatures when required (NP + CMM; MSM by the AM + CMM), Compliance runs the CAA application and publishes.</div></section>
        <section className="card"><div className="ch"><span className="eyebrow">Reading</span></div><div className="cb mini">Reading is not a step: it is tracked per reader on the manual page (Readers tab) and in Communication › Read tracking.</div></section>
      </div></HowItWorks>
      <section className="card">
        <table className="tbl"><thead><tr><th className="entcol">Entity</th><th>Manual</th><th>Draft</th><th>Step</th><th>Started</th></tr></thead>
          <tbody>
            {rows.map(({ manual, working }) => (
              <tr key={working.id}><td className="entcol"><span className={"ent " + manual.entity}>{manual.entity}</span></td>
                <td><Link href={`/docs/editor/${working.id}`}><b>{manual.code}, {manual.title}</b></Link></td>
                <td className="mono">Iss {working.issue} Rev {working.rev}</td><td><span className="pill amber">{STEP_LABEL[working.step]}</span></td><td className="mono">{frd(working.created_at)}</td></tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="p-6 text-slate6">No draft in progress. The revision editor (Write / Publish) arrives with the first revision written in S.A.M.</td></tr>}
          </tbody></table>
      </section>
      {imported.length > 0 && <details className="card mt-4"><summary className="ch" style={{ cursor: "pointer" }}><span className="eyebrow">Drafts opened by the Web Manuals import, not started</span><span className="mini">{imported.length}</span></summary>
        <table className="tbl"><tbody>
          {imported.map(({ manual, working }) => (
            <tr key={working.id}><td className="entcol"><span className={"ent " + manual.entity}>{manual.entity}</span></td>
              <td><Link href={`/docs/editor/${working.id}`}><b>{manual.code}, {manual.title}</b></Link></td>
              <td className="mono">Iss {working.issue} Rev {working.rev}</td><td className="mono">{frd(working.created_at)}</td></tr>))}
        </tbody></table></details>}
    </>
  );
}
