"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isTestData } from "@/lib/testdata";
import { fail } from "@/lib/fail";

/** Test sessions leave objects behind (a report, a published manual, an ERP exercise) that count in the statistics until they
 *  are removed. A super admin removes them here — and only an object whose title says "test" (lib/testdata). Anything real that
 *  still points to it stops the removal, with the reason. Written in the audit log. */
export async function deleteTestObject(fd: FormData) {
  const s = await getSession(); if (!s) fail("Not signed in");
  if (!s.superadmin || s.viewAs) fail("Super admin only");
  if (fd.get("confirm") !== "on") fail("Tick the confirmation to delete");
  const kind = String(fd.get("kind") ?? ""); const id = String(fd.get("id") ?? ""); const db = supabaseAdmin();
  let entity = ""; let label = ""; let back = "/";
  const gone = (e: { message: string } | null) => { if (e) fail(`Not deleted: something still refers to it (${e.message.slice(0, 180)})`); };
  if (kind === "report") {
    const { data } = await db.from("reports").select("id,entity,headline,headline_en").eq("id", id).maybeSingle();
    const r = data as { id: string; entity: string; headline: string | null; headline_en: string | null } | null; if (!r) fail("Report not found");
    if (!isTestData(r.headline, r.headline_en)) fail("Only a report whose title says “test” can be deleted");
    entity = r.entity; label = `report ${r.id} ${r.headline ?? ""}`; back = "/safe/reports";
    await db.from("tasks").update({ status: "done" }).like("link", `/safe/reports/${r.id}%`).eq("status", "open");
    gone((await db.from("reports").delete().eq("id", r.id)).error);
  } else if (kind === "manual") {
    const { data } = await db.from("manuals").select("id,entity,code,title").eq("id", id).maybeSingle();
    const m = data as { id: string; entity: string; code: string; title: string } | null; if (!m) fail("Manual not found");
    if (!isTestData(m.code, m.title)) fail("Only a manual whose code or title says “test” can be deleted");
    entity = m.entity; label = `manual ${m.code} ${m.title}`; back = "/docs/lib";
    await db.from("tasks").update({ status: "done" }).like("link", `/docs/manual/${m.id}%`).eq("status", "open");
    gone((await db.from("revisions").delete().eq("manual_id", m.id)).error);
    gone((await db.from("manuals").delete().eq("id", m.id)).error);
  } else if (kind === "exercise") {
    const { data } = await db.from("erp_exercises").select("id,entity,scenario").eq("id", id).maybeSingle();
    const x = data as { id: string; entity: string; scenario: string } | null; if (!x) fail("Exercise not found");
    if (!isTestData(x.scenario)) fail("Only an exercise whose scenario says “test” can be deleted");
    entity = x.entity; label = `ERP exercise ${x.scenario}`; back = "/erp/exer";
    gone((await db.from("erp_exercises").delete().eq("id", x.id)).error);
  } else if (kind === "action") {
    const { data } = await db.from("safety_actions").select("id,entity,number,title,report_id").eq("id", id).maybeSingle();
    const a = data as { id: string; entity: string; number: string; title: string; report_id: string | null } | null; if (!a) fail("Action not found");
    // an action raised from a test report is a test action, whatever its own title says
    const { data: src } = a.report_id ? await db.from("reports").select("headline,headline_en").eq("id", a.report_id).maybeSingle() : { data: null };
    const fromTest = !!src && isTestData((src as { headline: string | null }).headline, (src as { headline_en: string | null }).headline_en);
    if (!isTestData(a.title) && !fromTest) fail("Only an action whose title says “test”, or raised from a test report, can be deleted");
    entity = a.entity; label = `action ${a.number} ${a.title}`; back = "/safe/actions";
    await db.from("tasks").update({ status: "done" }).like("link", `/safe/actions/${a.id}%`).eq("status", "open");
    gone((await db.from("safety_actions").delete().eq("id", a.id)).error);
  } else if (kind === "project") {
    const { data } = await db.from("projects").select("id,entity,title,created_at").eq("id", id).maybeSingle();
    const pr = data as { id: string; entity: string; title: string; created_at: string } | null; if (!pr) fail("Project not found");
    if (!isTestData(pr.title)) fail("Only a project whose title says “test” can be deleted");
    entity = pr.entity; label = `project ${pr.title}`; back = "/proj/boards";
    // the CAA application files opened from the test project go with it (a file that existed before the project is kept)
    const { data: fl } = await db.from("authority_files").select("id,title").eq("project_id", pr.id).gte("created_at", pr.created_at);
    for (const f of (fl ?? []) as { id: string; title: string }[]) {
      await db.from("tasks").update({ status: "done" }).like("link", `/proj/auth/${f.id}%`).eq("status", "open");
      gone((await db.from("authority_files").delete().eq("id", f.id)).error); label += `; CAA file ${f.title}`;
    }
    await db.from("tasks").update({ status: "done" }).like("link", `/proj/boards/${pr.id}%`).eq("status", "open");
    gone((await db.from("projects").delete().eq("id", pr.id)).error);
  } else if (kind === "communication") {
    const { data } = await db.from("communications").select("id,entity,title").eq("id", id).maybeSingle();
    const c = data as { id: string; entity: string; title: string } | null; if (!c) fail("Communication not found");
    if (!isTestData(c.title)) fail("Only a communication whose title says “test” can be deleted");
    entity = c.entity; label = `communication ${c.title}`; back = "/comm/camp";
    await db.from("tasks").update({ status: "done" }).like("link", `/comm/camp?c=${c.id}%`).eq("status", "open");
    gone((await db.from("communications").delete().eq("id", c.id)).error);
  } else if (kind === "finding") {
    const { data } = await db.from("findings").select("id,entity,number,title").eq("id", id).maybeSingle();
    const f = data as { id: string; entity: string; number: string; title: string } | null; if (!f) fail("Finding not found");
    if (!isTestData(f.title)) fail("Only a finding whose title says “test” can be deleted");
    entity = f.entity; label = `finding ${f.number} ${f.title}`; back = "/comp/find";
    await db.from("tasks").update({ status: "done" }).like("link", `/comp/find/${f.id}%`).eq("status", "open");
    gone((await db.from("findings").delete().eq("id", f.id)).error);
  } else if (kind === "activation") {
    const { data } = await db.from("erp_activations").select("id,entity,title,exercise,status").eq("id", id).maybeSingle();
    const a = data as { id: string; entity: string; title: string; exercise: boolean; status: string } | null; if (!a) fail("Activation not found");
    if (!a.exercise || !isTestData(a.title)) fail("Only an exercise whose title says “test” can be deleted");
    if (a.status !== "closed") fail("Close the exercise first");
    entity = a.entity; label = `ERP exercise activation ${a.title}`; back = "/erp/exer";
    await db.from("tasks").update({ status: "done" }).eq("kind", "erp").eq("ref_id", a.id).eq("status", "open");
    gone((await db.from("erp_activations").delete().eq("id", a.id)).error);
  } else fail("Unknown kind");
  await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity, object_type: kind, object_id: id, action: "test_object_deleted", after: { what: label, by: s.name } });
  revalidatePath(back); revalidatePath("/home/tasks");
  redirect(back);
}
