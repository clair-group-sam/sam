/* 12/12/2026 (Guillaume) · « how do I know I must rework the plan? »: the answers given since the last rework (decisions answered,
 * assumptions judged, Ask tasks closed with their answer) are counted; the rework block turns orange and a line reaches the Inbox of
 * the owner. Reworking (applied) or discarding the proposal clears it. Nothing is reworked by itself, except after an Ask answer. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Project } from "@/lib/projects";

export const ANSWER_ACTIONS = ["project_decision_answered", "project_decision_reopened", "project_assumption_judged", "task_answered", "project_exchange_answered"]; // 16/12 · an answer of an authority recorded in « Exchanges »
export const CLEAR_ACTIONS = ["project_reworked_with_sam", "project_rework_dismissed"];
/** Pure: the answers after the last rework (or dismissal). */
export function pendingOf(log: { action: string; at: string }[]): number {
  const last = log.filter((l) => CLEAR_ACTIONS.includes(l.action)).reduce((m, l) => (l.at > m ? l.at : m), "");
  return log.filter((l) => ANSWER_ACTIONS.includes(l.action) && l.at > last).length;
}
export async function pendingAnswers(db: SupabaseClient, projectId: string): Promise<number> {
  const { data } = await db.from("audit_log").select("action,at").eq("object_type", "project").eq("object_id", projectId).in("action", [...ANSWER_ACTIONS, ...CLEAR_ACTIONS]).order("at", { ascending: false }).limit(300);
  return pendingOf((data ?? []) as { action: string; at: string }[]);
}
/** Keeps the Inbox line of the owner in step: one open line per project while answers wait for a rework. */
export async function syncReworkTask(db: SupabaseClient, p: Project): Promise<number> {
  const n = await pendingAnswers(db, p.id);
  const { data: open } = await db.from("tasks").select("id").eq("kind", "project_rework").eq("ref_id", p.id).eq("status", "open");
  const cur = (open ?? []) as { id: string }[];
  if (n > 0 && (p.status === "open" || p.status === "on_hold")) {
    const row = { title: `${p.title}: rework the plan with your ${n} new answer${n > 1 ? "s" : ""}`.slice(0, 200), detail: "Decisions answered, assumptions judged or Ask answers received since the last rework: S.A.M. proposes what they change, you validate." };
    if (cur.length) await db.from("tasks").update(row).eq("id", cur[0].id);
    else await db.from("tasks").insert({ entity: p.entity, kind: "project_rework", ...row, owner_role: p.owner_person ? null : p.owner_role ?? "CMM", owner_person: p.owner_person, status: "open", link: `/proj/boards/${p.id}#rework`, ref_id: p.id });
  } else if (cur.length) await db.from("tasks").update({ status: "done" }).in("id", cur.map((x) => x.id));
  return n;
}
