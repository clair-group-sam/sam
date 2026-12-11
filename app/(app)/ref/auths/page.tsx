import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PageHeader } from "@/components/Page";
import { isCmm } from "@/lib/revisions";
import { loadAuthorities } from "@/lib/authorities";
import type { Authority } from "@/lib/claude-brief";
import { saveAuthority } from "./actions";

const CH: Record<string, string> = { portal: "Portal", email: "E-mail", post: "Post" };
/* 12/12 (Guillaume) · References › Authorities: how each authority receives an application, the addresses per form, the case officer in
 * copy and the skill of the owner's Claude. S.A.M. prepares from it; it never files nor sends. */
function Form({ a }: { a: Authority | null }) {
  const lines = (o: Record<string, string> | undefined) => Object.entries(o ?? {}).map(([k, v]) => `${k} = ${v}`).join("\n");
  return (
    <form action={saveAuthority} className="grid grid-cols-4 gap-3 mt-3 p-3" style={{ background: "var(--gray05)", borderRadius: 10 }}>
      <label><span className="mini">Code</span><input name="code" className="inp mono" defaultValue={a?.code ?? ""} readOnly={!!a} required placeholder="SMAR" /></label>
      <label className="col-span-2"><span className="mini">Name</span><input name="name" className="inp" defaultValue={a?.name ?? ""} /></label>
      <label><span className="mini">Receives applications by</span><select name="channel" className="inp" defaultValue={a?.channel ?? "portal"}>{Object.entries(CH).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="col-span-2"><span className="mini">Portal</span><input name="portal_name" className="inp" defaultValue={a?.portal_name ?? ""} placeholder="Centrik TM-CAD" /></label>
      <label className="col-span-2"><span className="mini">Portal address</span><input name="portal_url" className="inp" defaultValue={a?.portal_url ?? ""} placeholder="https://…" /></label>
      <label className="col-span-2"><span className="mini">E-mail, by default</span><input name="email_to" className="inp" defaultValue={a?.email_to ?? ""} placeholder="registration@smar.aero" /></label>
      <label><span className="mini">Always in copy</span><input name="email_cc" className="inp" defaultValue={(a?.email_cc ?? []).join(", ")} /></label>
      <label><span className="mini">Case officer</span><input name="contact_name" className="inp" defaultValue={a?.contact_name ?? ""} /></label>
      <label className="col-span-2"><span className="mini">E-mail per form (one per line: SM 15 = licensing@smar.aero)</span><textarea name="form_emails" className="inp mono" rows={3} defaultValue={lines(a?.form_emails)} /></label>
      <label className="col-span-2"><span className="mini">Skill of your Claude per application type (CAME = tmcad-came-submission; * = by default)</span><textarea name="skills" className="inp mono" rows={3} defaultValue={lines(a?.skills)} /></label>
      <label className="col-span-3"><span className="mini">Note</span><input name="notes" className="inp" defaultValue={a?.notes ?? ""} /></label>
      <div className="flex items-end"><button className="btn primary" type="submit">{a ? "Save" : "Add the authority"}</button></div>
    </form>);
}
export default async function Authorities() {
  const s = await getSession(); if (!s) redirect("/login");
  const all = [...(await loadAuthorities(supabaseAdmin())).values()];
  const edit = isCmm(s) || s.superadmin;
  return (
    <>
      <PageHeader eyebrow="References, Authorities" title="Authorities" sub="How each authority receives an application: its portal, or its e-mail addresses (per form when they differ) and the case officer in copy. S.A.M. prepares the application from it; the super admin's Claude files it or drafts the e-mail. S.A.M. never files nor sends." />
      <div className="grid gap-4">
        {all.map((a) => <section key={a.code} className="card"><div className="ch"><span><b>{a.code}</b> <span className="mini">{a.name}</span></span><span className="pill">{CH[a.channel]}</span></div>
          <div className="cb mini grid gap-1">
            {a.channel === "portal" ? <span>Portal: <b>{a.portal_name ?? "—"}</b>{a.portal_url ? ` (${a.portal_url})` : ""}</span> : a.channel === "email" ? <span>To <b>{a.email_to ?? "—"}</b>{a.email_cc.length ? `, copy ${a.email_cc.join(", ")}` : ""}{a.contact_name ? ` (${a.contact_name})` : ""}</span> : <span>By post</span>}
            {Object.keys(a.form_emails ?? {}).length > 0 && <span>Per form: {Object.entries(a.form_emails).map(([k, v]) => `${k} → ${v}`).join(" · ")}</span>}
            {Object.keys(a.skills ?? {}).length > 0 && <span>Skills: {Object.entries(a.skills).map(([k, v]) => `${k} → ${v}`).join(" · ")}</span>}
            {a.notes && <span>{a.notes}</span>}
            {edit && <details><summary className="underline" style={{ cursor: "pointer" }}>Edit</summary><Form a={a} /></details>}
          </div></section>)}
        {edit && <details className="card"><summary className="ch" style={{ cursor: "pointer" }}><b>+ Add an authority</b></summary><div className="cb"><Form a={null} /></div></details>}
      </div>
    </>
  );
}
