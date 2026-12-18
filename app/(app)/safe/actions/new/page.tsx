import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { PageHeader } from "@/components/Page";
import NewActionForm from "@/components/NewActionForm";
import { mayManageActions } from "@/lib/actions";

/** Raise an action, prefilled from where it comes from (a SAM suggestion on a report, a planned mitigation of a hazard, an assessment). */
/** S12-21 · a suggestion of S.A.M. is a full sentence: the action takes a short title (first clause, 80 characters at most) and
 *  the whole sentence goes to the description. */
function short(t?: string): string | undefined {
  if (!t || t.length <= 80) return t;
  const cut = [t.indexOf(" ("), t.indexOf(": "), t.indexOf("; "), t.indexOf(", ")].filter((i) => i >= 20 && i <= 80).sort((a, b) => a - b)[0];
  if (cut) return t.slice(0, cut);
  // never stop on a small word ("… to confirm no…"): they are taken off the end of the cut
  let w = t.slice(0, t.lastIndexOf(" ", 78)).split(" ");
  while (w.length > 3 && /^(no|not|to|the|a|an|of|and|or|that|is|are|with|for|in|on|at|by|if|whether|ne|pas|de|du|des|le|la|les|et|ou|que|à|au|aux|un|une|en|pour|avec|sur)$/i.test(w[w.length - 1])) w = w.slice(0, -1);
  return w.join(" ") + "…";
}
export default async function NewAction({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!mayManageActions(s)) redirect("/safe/actions");
  const p = await searchParams;
  const entity = p.entity && s.entities.includes(p.entity) ? p.entity : s.entity !== "ALL" ? s.entity : s.entities[0];
  const back = p.report ? `/safe/reports/${p.report}` : p.hazard ? `/safe/risk/${p.hazard}` : p.assessment ? `/safe/risk/a/${p.assessment}` : "/safe/actions";
  return (
    <>
      <PageHeader eyebrow="Safety, Actions" title="New action" sub="Who does what by when, the owner gets it in the Inbox, marks it done with the evidence, the safety desk verifies." right={<Link className="btn" href={back}>Back</Link>} />
      <section className="card"><div className="cb">
        <NewActionForm entity={entity} source={p.source ?? (p.report ? "report" : p.hazard ? "hazard" : p.assessment ? "assessment" : "other")} title={short(p.title)} description={p.description ?? (p.title && short(p.title) !== p.title ? p.title : undefined)} owner_role={p.owner_role} report_id={p.report} hazard_id={p.hazard} mitigation_id={p.mitigation} assessment_id={p.assessment} />
      </div></section>
    </>
  );
}
