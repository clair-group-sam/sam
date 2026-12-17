import { DeleteTest } from "@/components/DeleteTest";
import { isTestData as isTestObj } from "@/lib/testdata";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isCompliancePost } from "@/lib/compliance-posts";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PageHeader, Metric } from "@/components/Page";
import { ENT } from "@/lib/nav";
import { isCmm } from "@/lib/revisions";
import { STAGE_LABEL, STAGE_TONE, fr, loadTypes, today, type AuthorityFile, type FileType } from "@/lib/authority";
import { DEPARTMENTS, LINK_LABEL, PIVOT_LABEL, PROJECT_STATUS_LABEL, STATUS_LABEL, STATUS_TONE, departmentOf, isConditional, loadProject, progress, project as projectDates, projectedEnd, resolveLinks, upstream, type Task, type TaskStatus } from "@/lib/projects";
import { addForm, saveForm, addTask, duplicateProject, cancelProject, closeProject, deleteProject, holdProject, resumeProject, createFilingTasks, toggleFilingCheck, cancelTaskDraft, deleteTask, detachTaskLink, openFileForTask, pushToTemplate, removeTaskFile, saveProject, startDraftForTask, startTask, tickTask, updateTask, setTaskTodo, setTaskInProgress, setTaskDone, setAskDone, markAppSent, uploadTaskFile, answerDecisionLine, closeRiskLine, reopenRiskLine, judgeAssumptionTrue, judgeAssumptionNotTrue, judgeAssumptionToChange } from "../actions";
import { assumptionOf, brief, decisionOf, riskOf } from "@/lib/project-brief";
import Gantt from "@/components/Gantt";
import ProjectRework from "@/components/ProjectRework";
import ProjectFiles from "@/components/ProjectFiles";
import ConfirmButton from "@/components/ConfirmButton";
import Lazy from "@/components/Lazy";
import ProjectActions from "@/components/ProjectActions";
import { draftRex } from "@/lib/rex";
import { buildBoard, loadExchanges, type ExRow, type FormRow } from "@/lib/authority-board";
import { exchangeAuthorities } from "@/lib/authority-forms";
import { addExchange, answerExchange, markExchangeAsked } from "../authority-actions";
import type { Authority } from "@/lib/claude-brief";
import { appName, filingHint, filingPlan, filingTitle, leadTimeFor, type FTask } from "@/lib/filing";
import CopyButton from "@/components/CopyButton";
import { claudeBrief } from "@/lib/claude-brief";
import { taskRef } from "@/lib/task-ref";
import { syncReworkTask } from "@/lib/rework-pending";
import { loadAuthorities } from "@/lib/authorities";
import { headers } from "next/headers";
import { authorityOf, plateOf } from "@/lib/app-plate";
import { guessPivot } from "@/lib/pivot-guess";
import { OUTCOME_TEXT, TASK_KIND, TASK_KINDS, guessKind, isKind, outcomeOf } from "@/lib/task-kind";
import { READABLE, mimeOf } from "@/lib/doc-text";
import EntityBand from "@/components/EntityBand";
import AskSam from "@/components/AskSam";
import { subjectOf, type Analysis } from "@/lib/project-ask";
import { Icon } from "@/lib/icons";

const STATUSES: TaskStatus[] = ["todo", "in_progress", "done", "not_needed", "blocked"];
const dnum = (d: string) => Math.round(new Date(d.slice(0, 10) + "T00:00:00Z").getTime() / 86400000);
const TONES = ["tone-a", "tone-b", "tone-c", "tone-d"];
const APP_STEPS = ["Preparing", "Filed", "With the authority", "Granted"];

export const maxDuration = 300; // PRJ-04 · the rework of the plan by S.A.M. can take a minute or two
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; kind?: string; answer?: string; who?: string; af?: string; step?: string; exchange?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const { view: view0 = "tasks", kind: kindQ, answer: answerQ, who: whoQ, exchange: exchangeQ } = await searchParams;
  const view = view0 === "auth" ? "tasks" : view0; // 17/12 · the forms are a section of the tasks again
  const db = supabaseAdmin();
  const loaded = await loadProject(db, id);
  if (!loaded) notFound();
  const { project: p, phases, deps, files: taskFiles } = loaded;
  if (!s.group && !s.entities.includes(p.entity)) notFound();
  // 14/12 (Guillaume, T7-AVG) · S.A.M. opens nothing by itself and changes no status: a task freed of its predecessors only
  // appears in « To do now »; the links say what they see (« draft open, task not started », « finished: mark the task done »)
  const links = await resolveLinks(db, p, loaded.tasks);
  const [{ data: logRows }, { data: manRows }, { data: anRows }] = await Promise.all([
    db.from("project_task_status_log").select("task_id,at,actor,from_status,to_status,mode,reason").eq("project_id", id).order("at", { ascending: false }).limit(500),
    db.from("manuals").select("code,title").eq("entity", p.entity).order("code"),
    db.from("project_analyses").select("*").eq("project_id", id).order("created_at", { ascending: false }).limit(200),
  ]);
  // 17/12 · « Ask S.A.M. »: the latest analysis of each decision (by its question) and of each question task
  const analyses = new Map<string, Analysis>(); for (const x of (anRows ?? []) as Analysis[]) { const k = x.task_id ? `t:${x.task_id}` : `d:${x.subject}`; if (!analyses.has(k)) analyses.set(k, x); }
  const statusLog = (logRows ?? []) as { task_id: string; at: string; actor: string | null; from_status: string | null; to_status: string; mode: "manual" | "auto"; reason: string | null }[];
  const manualsOf = (manRows ?? []) as { code: string; title: string }[];
  const actorIds = [...new Set(statusLog.map((l) => l.actor).filter((x): x is string => !!x))];
  const { data: actorRows } = actorIds.length ? await db.from("people").select("id,display_name").in("id", actorIds) : { data: [] };
  const actorName = new Map(((actorRows ?? []) as { id: string; display_name: string }[]).map((x) => [x.id, x.display_name]));
  const { data: fresh } = await db.from("project_tasks").select("*").eq("project_id", id).order("ord");
  const tasks = (fresh ?? loaded.tasks) as Task[];
  const cmm = isCmm(s);
  const owner = p.owner_person ? s.person?.id === p.owner_person : !!p.owner_role && s.roles.map(basePost).includes(basePost(p.owner_role));
  const active = p.status === "open" || p.status === "on_hold";
  const mayEdit = (cmm || owner) && p.status !== "cancelled";
  const compliance = isCompliancePost(s.roles.map(basePost)); // 14/12 · the compliance may start any task, even one that is not theirs
  const mayWork = (t: Task) => mayEdit || compliance || (t.owner_person ? s.person?.id === t.owner_person : !!t.owner_role && s.roles.map(basePost).includes(basePost(t.owner_role)));
  const proj = projectDates(tasks, deps, p.started_at);
  const pr = progress(tasks);
  const end = projectedEnd(tasks, proj);
  const t0 = today();
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const depsOf = (t: Task) => deps.filter((d) => d.task_id === t.id).map((d) => byId.get(d.depends_on)).filter((x): x is Task => !!x);
  const late = tasks.filter((t) => proj.get(t.id)?.late).length;
  const ready = tasks.filter((t) => (t.status === "todo" || t.status === "in_progress") && !proj.get(t.id)?.openDeps.length && t.link_kind !== "authority_file");
  // left: what people do; right: the applications S.A.M. prepares and files
  // 17/12 (Guillaume) · the forms, their « Prepare and file » tasks and the questions to an authority are in the section « Forms &
  // authorities »; the departments keep the rest (no line shown twice)
  // 16/12 (Guillaume, 9HMAF) · the task « Prepare and file » of a form is the work of its post: it is in the list of its department
  // again, edited as any task (the form row keeps showing where it stands)
  const work = tasks.filter((t) => t.link_kind !== "authority_file" && !(guessKind(t) === "ask" && exchangeAuthorities(t.title, t.detail).length));
  const apps = tasks.filter((t) => t.link_kind === "authority_file");
  const appTypes: Map<string, FileType> = apps.length ? new Map((await loadTypes(db)).map((t) => [t.code, t])) : new Map();
  const { data: afData } = await db.from("authority_files").select("*").eq("project_id", p.id);
  const auths = await loadAuthorities(db); // 16/12 · the channel and contact of each authority, shown on its block
  const exRecords = await loadExchanges(db, p.id);
  const hh = await headers(); const origin = `${hh.get("x-forwarded-proto") ?? "https"}://${hh.get("x-forwarded-host") ?? hh.get("host")}`;
  const files = (afData ?? []) as AuthorityFile[];
  const personIds = [...new Set([p.owner_person, ...tasks.map((t) => t.done_by), ...tasks.map((t) => t.owner_person)].filter((x): x is string => !!x))];
  const { data: people } = personIds.length ? await db.from("people").select("id,display_name").in("id", personIds) : { data: [] };
  const nameOf = new Map(((people ?? []) as { id: string; display_name: string }[]).map((x) => [x.id, x.display_name]));
  const pivotTxt = Object.entries(p.pivot ?? {}).map(([k, v]) => `${PIVOT_LABEL[k] ?? k} ${v}`).join(", ");
  // PRJ-06 · the type of each task, and the list filtered by type (?kind=ask)
  const kindF = isKind(kindQ) ? kindQ : null;
  const pendingN = mayEdit ? await syncReworkTask(db, p) : 0; // 12/12 · answers given since the last rework (and the Inbox line kept in step)
  // 12/12 · back from "Done, with this answer": S.A.M. proposes at once what the answer changes
  const answered = answerQ ? tasks.find((t) => t.id === answerQ && t.answer) : undefined;
  // 16/12 · back from an answer recorded in « Exchanges »: S.A.M. proposes at once what it changes
  const exAnswered = exchangeQ ? exRecords.find((e) => e.id === exchangeQ && e.answer) : undefined;
  const autoRework = exAnswered ? { label: exAnswered.subject, instruction: `Answer received from ${exAnswered.authority} to "${exAnswered.subject}": ${exAnswered.answer}. Propose what it changes in the project: tasks or forms to add, change or drop, and the decisions and assumptions it settles.` } : answered ? { label: answered.title, instruction: `${outcomeOf(answered) === "decision" ? "Decision taken on" : "Answer to"} the task "${answered.title}": ${answered.answer}. Propose what it changes in the project: tasks or forms to add, change or drop (a question answered "not needed" drops the work that depended on it; answered "needed" adds the work it calls for), and the decisions and assumptions it settles. Propose ONLY what this answer requires and change nothing else in the project: no other task, form, dependency, post or duration. If it changes nothing, say so.` } : null;
  const kindCount = new Map<string, number>(); for (const t of work) if (t.status !== "not_needed") { const k = guessKind(t); kindCount.set(k, (kindCount.get(k) ?? 0) + 1); }
  // 16/12 (Guillaume) · « My work » first: the tasks and applications of the posts of the person who opens the project; a selector
  // shows another post or the whole project
  const myPosts = new Set(s.roles.map(basePost));
  const mine = (t: Task) => (t.owner_person ? t.owner_person === s.person?.id : !!t.owner_role && myPosts.has(basePost(t.owner_role)));
  const postsHere = [...new Set(tasks.filter((t) => t.status !== "not_needed").map((t) => (t.owner_role ? basePost(t.owner_role) : "")).filter(Boolean))].sort();
  const hasMine = tasks.some((t) => mine(t) && t.status !== "not_needed");
  // 17/12 (Guillaume) · the project manager (owner) and the CMM open the whole project; the others open their own work
  const whoDef = cmm || owner ? "all" : "me";
  const who = whoQ === "all" ? "all" : whoQ && whoQ !== "me" && postsHere.includes(whoQ) ? whoQ : whoQ === "me" ? (hasMine ? "me" : "all") : whoDef === "me" && hasMine ? "me" : "all";
  const inView = (t: Task) => who === "all" || (who === "me" ? mine(t) : !!t.owner_role && basePost(t.owner_role) === who);
  const qs = (x: { who?: string; kind?: string | null }) => { const u = new URLSearchParams(); const w = x.who ?? who; if (w !== whoDef) u.set("who", w); const k = x.kind === undefined ? kindF : x.kind; if (k) u.set("kind", k); const q = u.toString(); return `/proj/boards/${p.id}${q ? `?${q}` : ""}`; };
  // 16/12 · the filing task of each application (lib/filing.ts), and those still missing
  const plan = filingPlan(tasks as FTask[], deps);
  const filingOf = new Map(plan.filter((r) => r.mode === "linked").map((r) => [r.app.id, byId.get(r.task!.id)!]));
  const missing = plan.filter((r) => r.mode !== "linked");
  const releaseTask = tasks.find((t) => t.link_kind !== "authority_file" && t.status !== "done" && t.status !== "not_needed" && /\brelease\b|first (ncc )?flight/i.test(t.title) && depsOf(t).some((d) => d.link_kind === "authority_file"));
  const releaseMissing = releaseTask ? tasks.filter((t) => t.link_kind === "authority_file" && t.status !== "not_needed" && !depsOf(releaseTask).some((d) => d.id === t.id)).length : 0;
  const groups = DEPARTMENTS.map((d) => ({ dept: d, tasks: work.filter((t) => departmentOf(t.owner_role) === d && (!kindF || guessKind(t) === kindF)).sort((a, b) => (proj.get(a.id)!.start < proj.get(b.id)!.start ? -1 : proj.get(a.id)!.start > proj.get(b.id)!.start ? 1 : a.ord - b.ord)) })).filter((g) => g.tasks.length);
  const viewGroups = groups.map((g) => ({ ...g, tasks: g.tasks.filter(inView) })).filter((g) => g.tasks.length);
  const readyIds = new Set(ready.map((t) => t.id));
  const endLate = !!(end && p.target_date && end > p.target_date);
  // time line: from the start to the latest of target, projected end and today
  const d0 = dnum(p.started_at); const span = Math.max(1, Math.max(dnum(end ?? p.started_at), dnum(p.target_date ?? p.started_at), dnum(t0)) - d0);
  const pos = (d: string) => Math.min(100, Math.max(0, Math.round(((dnum(d) - d0) / span) * 1000) / 10));
  // one colour per place an application is filed (authority portal), shared by the plates and the diamonds of the time line
  const toneKeys: string[] = [];
  // 11/12 (Guillaume) · the applications in the order they are sent: the date filed when it is, otherwise the day it can go (its
  // preparation done); those not needed at the bottom
  const fileOf = (a: Task) => files.find((x) => x.id === a.link_id);
  const sendAt = (a: Task) => (fileOf(a)?.submitted_at ?? a.sent_at ?? proj.get(a.id)!.start).slice(0, 10);
  const appRows = apps.sort((a, b) => Number(a.status === "not_needed") - Number(b.status === "not_needed") || sendAt(a).localeCompare(sendAt(b)) || proj.get(a.id)!.end.localeCompare(proj.get(b.id)!.end)).map((a) => {
    const f = files.find((x) => x.id === a.link_id);
    const up = upstream(a.id, deps, byId).filter((t) => t.status !== "not_needed");
    const ty = a.link_ref ? appTypes.get(a.link_ref) : undefined;
    // 11/12 (Guillaume) · the authority comes from the form (SM xx = San Marino CAA; CAD xxx, CAME, SPA = TM-CAD), then from the text,
    // then from the file, then the entity's own: a project can file with a foreign CAA
    const key: string = authorityOf(a, f?.authority, ENT[p.entity]?.auth ?? null);
    const where = key;
    if (!toneKeys.includes(key)) toneKeys.push(key);
    return { a, f, up, doneUp: up.filter((t) => t.status === "done").length, ty, where, tone: TONES[toneKeys.indexOf(key) % 4] };
  });
  const isGranted = (r: (typeof appRows)[number]) => (r.f ? ["approved", "published", "closed"].includes(r.f.stage) : r.a.status === "done");
  const appsCounted = appRows.filter((r) => r.a.status !== "not_needed").length, appsGranted = appRows.filter(isGranted).length;
  // 11/12 (Guillaume) · each milestone of the line says what it is on hover (or keyboard focus): the applications due the same day
  // share one diamond, with their number, and the card lists them all
  const appMarks = appRows.filter((r) => r.a.status !== "not_needed").map((r) => { const done = isGranted(r); const pl = { ...plateOf(r.a.title, r.a.link_ref ?? r.where), name: appName(r.a.title, r.a.link_ref ?? r.where) };
    const decision = { kind: "decision" as const, late: false, id: r.a.id, title: r.a.title, plate: pl.plate, name: pl.name, where: r.where, tone: r.tone, done, state: done ? "granted" : r.f ? STAGE_LABEL[r.f.stage as keyof typeof STAGE_LABEL] ?? "in progress" : "not filed yet", at: (done && r.a.done_at ? r.a.done_at : proj.get(r.a.id)!.end).slice(0, 10) };
    // 17/12 (Guillaume) · the day an application must be sent is a milestone as much as its approval: a hollow diamond at the
    // date it can go (its preparation done), at the real date once it is sent; none for one granted with no date of sending
    const sentOn = (r.f?.submitted_at ?? r.a.sent_at ?? "").slice(0, 10); const sendDay = sentOn || sendAt(r.a);
    const send = !sentOn && done ? null : { ...decision, kind: "send" as const, id: `s${r.a.id}`, done: !!sentOn, late: !sentOn && sendDay < t0, state: sentOn ? "sent" : sendDay < t0 ? "to send, late" : "to send", at: sendDay };
    return send ? [send, decision] : [decision]; }).flat();
  // 11/12 (Guillaume) · under the line, the internal tasks of the critical path: open ones where they are planned, those ticked kept
  // in green at the date they were done (ticked tasks that led to the critical path), one dot per day
  const critOpen = tasks.filter((t) => t.link_kind !== "authority_file" && t.status !== "done" && t.status !== "not_needed" && proj.get(t.id)?.critical);
  const critDone = new Set<string>(); for (const t of tasks.filter((x) => proj.get(x.id)?.critical && x.status !== "not_needed")) for (const u of upstream(t.id, deps, byId)) if (u.status === "done" && u.link_kind !== "authority_file") critDone.add(u.id);
  const taskMarks = [...critOpen, ...tasks.filter((t) => critDone.has(t.id))].map((t) => { const done = t.status === "done"; const pj = proj.get(t.id)!;
    return { id: t.id, ref: taskRef(p.code, t.num), title: t.title, who: t.owner_role ?? "", done, late: !done && pj.late, at: (done && t.done_at ? t.done_at : pj.end).slice(0, 10) }; });
  const taskGroups = [...new Set(taskMarks.map((m) => m.at))].sort().map((at) => ({ at, list: taskMarks.filter((m) => m.at === at) }));
  // 17/12 (Guillaume) · the decisions on the line, the days to send on their own row under it: one group per day and per row
  const markGroups = (["decision", "send"] as const).flatMap((kind) => [...new Set(appMarks.filter((m) => m.kind === kind).map((m) => m.at))].sort().map((at) => ({ kind, at, list: appMarks.filter((m) => m.kind === kind && m.at === at) })));

  // 16/12 (Guillaume) · one task = one short line: [type] title · reference · post · date (the span on hover) · critical path · 📎;
  // one action (Start, Mark done); everything else in « ⋯ », put in the page only when it is opened. A second line only when it
  // says something: what it waits for, or ready to start; the linked object; the application it files; the note, folded.
  // 16/12 (Guillaume, 9HMAF) · a decision or a question is closed with its outcome; S.A.M. then proposes what it changes
  const outcomeForm = (t: Task, oc: "decision" | "answer") => (
    <form action={setAskDone} className="askform"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} />
      <label><span className="mini">{guessKind(t) === "ask" ? "The answer received" : OUTCOME_TEXT[oc].label}</span><textarea name="answer" className="inp" rows={3} required minLength={3} maxLength={1500} placeholder={guessKind(t) === "ask" ? "e.g. SMAR confirms SM 02 then SM 28; inspection on site; 15 working days" : OUTCOME_TEXT[oc].placeholder} /></label>
      <button className="btn primary sm" type="submit">{OUTCOME_TEXT[oc].done}</button><span className="mini">S.A.M. then proposes what it changes in the project; nothing is applied without you.</span>
      {guessKind(t) !== "ask" && active && <AskSam id={p.id} entity={p.entity} question={t.title} taskId={t.id} initial={analyses.get(`t:${t.id}`) ?? null} mayAsk={mayWork(t)} scope="form" />}</form>);
  const bareTasks = tasks.filter((t) => t.status === "done" && !(t.answer ?? "").trim() && outcomeOf(t));
  const taskRow = (t: Task) => {
    const pj = proj.get(t.id)!; const lk = links.get(t.id); const ds = depsOf(t); const openDs = ds.filter((d) => pj.openDeps.includes(d.id));
    const canWork = mayWork(t) && active; const tf = taskFiles.filter((f) => f.task_id === t.id); const open = t.status !== "done" && t.status !== "not_needed";
    const later = t.status === "todo" && pj.openDeps.length > 0; const k = guessKind(t); const ref = taskRef(p.code, t.num);
    const app = t.for_app ? byId.get(t.for_app) : undefined; const appFile = app ? fileOf(app) : undefined;
    const hint = app ? filingHint(t, app, !!appFile?.submitted_at) : null;
    const going = t.status === "in_progress" || t.status === "waiting" || t.status === "blocked";
    const oc = outcomeOf(t); const bare = !!oc && t.status === "done" && !(t.answer ?? "").trim(); // 16/12 · a decision or a question done without its outcome
    const action = !open ? null : !canWork ? <span className={"pill " + STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</span>
      : t.status === "todo" ? <form><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><button type="submit" formAction={setTaskInProgress} className="btn sm" title={later ? `Start now, before: ${openDs.map((d) => d.title).join(", ")}` : "Start the task"}>Start</button></form>
      : oc ? <details className="askdone"><summary className="btn sm primary">Mark done…</summary>{outcomeForm(t, oc)}</details>
      : <form><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><button type="submit" formAction={setTaskDone} className="btn sm primary">Mark done</button></form>;
    const more = [t.detail && open ? t.detail : "", t.note ?? ""].filter(Boolean).join(" · ");
    const line2 = (open && (openDs.length > 0 || readyIds.has(t.id))) || lk || app || t.answer || t.status === "not_needed" || more || (t.checks ?? []).length > 0;
    // 17/12 (Guillaume) · as clear as the Monday board: one row per task, the same columns for all, the status as a coloured pill;
    // everything else (waits for, note, linked object, answer) in « ⋯ »
    const st = t.status === "done" ? ["Done", "mp-done"] : t.status === "not_needed" ? ["Not needed", "mp-nn"] : t.status === "blocked" ? ["Blocked", "mp-blk"] : going ? ["In progress", "mp-ip"] : later ? ["Waiting", "mp-wt"] : ["To do", "mp-todo"];
    const stTip = [later || openDs.length ? `Waits for: ${openDs.map((d) => d.title).join(", ")}` : "", lk?.hint ? `${lk.label}: ${lk.hint}` : "", t.status === "not_needed" && t.not_needed_reason ? `Not needed: ${t.not_needed_reason}` : ""].filter(Boolean).join("\n");
    return (
      <div key={t.id} id={`t-${t.id}`} className={"mrow" + (t.status === "done" ? " isdone" : t.status === "not_needed" ? " muted" : "") + (pj.late && open ? " islate" : "")}>
        <div className="mc-title"><span className="ktag" style={{ ["--kc" as string]: TASK_KIND[k].color }} title={t.kind ? TASK_KIND[k].label : `${TASK_KIND[k].label} (read from the title)`}>{TASK_KIND[k].label}</span><span className="tt" title={[t.title, t.detail, t.note ? `Note: ${t.note}` : ""].filter(Boolean).join("\n")}>{t.title}</span>{tf.length > 0 && <span className="tclip" title={tf.map((f) => f.name).join(", ")}><Icon name="clip" size={12} /> {tf.length}</span>}{(t.note || t.answer) && <span className="mnote" title={[t.answer ? `Answer: ${t.answer}` : "", t.note ? `Note: ${t.note}` : ""].filter(Boolean).join("\n")}>✎</span>}</div>
        <div className="mc-ref mono">{ref}</div>
        <div className="mc-post">{t.owner_person ? nameOf.get(t.owner_person) : t.owner_role ?? "—"}</div>
        <div className="mc-st"><span className={"stpill " + (bare ? "mp-wt" : st[1])} title={bare ? `Done without ${oc === "decision" ? "the decision taken" : "the answer"}: record it in « ⋯ » so the project follows` : stTip || undefined}>{bare ? "No outcome" : st[0]}{lk?.hint && open ? " •" : ""}</span></div>
        <div className={"mc-date" + (pj.late && open ? " red" : "")} title={t.status === "done" ? undefined : `${fr(pj.start)} → ${fr(pj.end)}${t.days ? `, ${t.days} d` : ""}${t.due ? ", fixed date" : ""}`}>{pj.critical && open && <span className="crit" title="Critical path: a day lost here moves the end of the project"><Icon name="bolt" size={11} /></span>}{t.status === "done" ? fr(t.done_at) : t.status === "not_needed" ? "" : fr(pj.end)}</div>
        <div className="mc-act">{action}</div>
        <div className="mc-more">
          {(canWork || (mayEdit && active) || tf.length > 0 || line2) && <Lazy className="more tmenu" summary="⋯" title="Details, edit, attach, not needed, delete">
            <div className="morepanel">
              {bare && oc && canWork && <div className="mgrp"><div className="mini"><b>Done without {oc === "decision" ? "the decision taken" : "its answer"}.</b> Record it: it is what the project needs.</div>{outcomeForm(t, oc)}</div>}
              {line2 && <div className="mdetail">
          {open && openDs.length > 0 ? <span className="twait" title={`Waits for: ${openDs.map((d) => d.title).join(", ")}`}>Waiting for: {openDs[0].title.length > 48 ? openDs[0].title.slice(0, 46) + "…" : openDs[0].title}{openDs.length > 1 ? ` and ${openDs.length - 1} more` : ""}</span>
            : open && readyIds.has(t.id) && t.status === "todo" ? <span className="tready">Ready to start</span> : null}
          {app && <a className="tapp" href={`/proj/boards/${p.id}?who=all#a-${app.id}`} title={app.title}>Application {taskRef(p.code, app.num) || plateOf(app.title, app.link_ref ?? "").plate}</a>}
          {hint === "mark_filed" && app && <form action={markAppSent} className="inl"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={app.id} /><input type="hidden" name="sent_at" value={t0} /><button className="btn sm" type="submit" title="S.A.M. does not change it by itself">Mark application as Filed?</button></form>}
          {hint === "not_needed" && app && mayEdit && <form action={updateTask} className="inl"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="status" value="not_needed" /><input type="hidden" name="not_needed_reason" value={`Its application is not needed${app.not_needed_reason ? `: ${app.not_needed_reason}` : ""}`} /><button className="btn sm" type="submit">Application not needed: set this task Not needed?</button></form>}
          {(t.checks ?? []).length > 0 && <span className="tchecks">{(t.checks ?? []).map((c, i) => <form key={i} action={toggleFilingCheck} className="inl"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="i" value={i} /><button type="submit" className={"tcheck" + (c.done ? " on" : "")} disabled={!canWork} aria-pressed={c.done} title={c.done ? "Ticked: untick" : "Tick when this form is ready"}>{c.done ? "☑" : "☐"} {c.label}</button></form>)}</span>}
          {lk && t.status === "done" && !t.link_id && (lk.tone === "" || lk.tone === "amber") && lk.state !== "filed" ? (
            <span className="objlink" title={lk.label}><span className="nature">{LINK_LABEL[t.link_kind!]}</span> done outside S.A.M.{t.link_kind === "certificate" ? <>, <Link className="underline" href={lk.href}>attach the certificate</Link></> : t.link_kind === "manual" && lk.state === "create it" ? <>, {t.link_ref} not in S.A.M. yet</> : null}</span>
          ) : lk ? (lk.href ? <Link className="objlink" href={lk.href} title={lk.label}><span className="nature">{LINK_LABEL[t.link_kind!]}</span> {lk.label}, <span className={"pill " + lk.tone}>{lk.state}</span></Link> : <span className="objlink"><span className="nature">{LINK_LABEL[t.link_kind!]}</span> {lk.label}</span>) : null}
          {lk?.hint && t.status !== "not_needed" && <span className={"lkhint" + (t.status === "todo" ? " ns" : "")} title="S.A.M. does not change the status of a task: its owner does">{lk.hint}</span>}
          {t.status === "not_needed" && t.not_needed_reason && <span className="mini">Not needed: {t.not_needed_reason}</span>}
          {t.answer && <span className="mini"><b>Answer{t.answered_at ? ` (${fr(t.answered_at.slice(0, 10))})` : ""}:</b> {t.answer.length > 90 ? t.answer.slice(0, 88) + "…" : t.answer}</span>}
          {more && <details className="tnote"><summary title="Show the whole note">{more}</summary><div className="mini">{t.detail && open && <div>{t.detail}</div>}{t.note && <div><b>Note:</b> {t.note}</div>}</div></details>}
              </div>}
              {canWork && t.status !== "todo" && t.status !== "not_needed" && <form className="flex gap-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} />
                {t.status === "done" ? <button type="submit" formAction={setTaskInProgress} className="btn sm">Reopen (In progress)</button> : <button type="submit" formAction={setTaskTodo} className="btn sm">Back to To do</button>}</form>}
              <div className="mgrp"><div className="eyebrow">Documents</div>
                {tf.map((f) => <div key={f.id} className="mini flex items-center gap-2"><Icon name="clip" size={13} /> {f.path ? <a className="underline" href={`/api/files/${f.path}`} target="_blank" rel="noreferrer">{f.name}</a> : <>{f.name} <span>(on the server)</span></>}{f.size ? <span>{Math.round(f.size / 1024)} KB</span> : null}<span>{fr(f.at)}</span>{mayEdit && <form action={removeTaskFile}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="file_id" value={f.id} /><button className="pfx" type="submit" title={`Remove ${f.name}`}>×</button></form>}</div>)}
                {canWork && open && <form action={uploadTaskFile} className="flex items-center gap-2 flex-wrap" encType="multipart/form-data"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><input type="file" name="file" className="inp" style={{ maxWidth: 260 }} /><button className="btn sm" type="submit">Attach</button></form>}
                {!tf.length && !(canWork && open) && <span className="mini">No document.</span>}</div>
              {t.link_kind === "manual" && !t.link_id && canWork && open && (
                <form action={startDraftForTask} className="flex items-center gap-2 flex-wrap"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><button className="btn sm" type="submit">Start the draft of {t.link_ref} now</button><span className="mini">Starts the task. S.A.M. never opens it by itself.</span></form>)}
              {/* 14/12 (Guillaume) · a draft or an object opened by mistake: detached (kept where it is) or, for a draft, cancelled */}
              {mayEdit && active && t.link_id && t.link_kind && <div className="flex items-center gap-2 flex-wrap mini"><span>Linked: {lk?.label ?? LINK_LABEL[t.link_kind]}{lk?.state ? `, ${lk.state}` : ""}</span>
                <form><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><ConfirmButton formAction={detachTaskLink} className="btn sm" yes="Detach" message={`Detach ${lk?.label ?? "the linked object"} from this task? It stays where it is (in Documents for a draft) and is never bound to this task again.${t.status === "in_progress" ? " The task goes back to To do." : ""}`}>Detach</ConfirmButton></form>
                {t.link_kind === "manual" && lk?.step === "draft" && <form><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><ConfirmButton formAction={cancelTaskDraft} className="btn sm danger" yes="Cancel the draft" message={`Cancel the draft ${lk.label}? The working copy and its chapters are removed; the published revision stays as it is. This cannot be undone.${t.status === "in_progress" ? " The task goes back to To do." : ""}`}>Cancel the draft</ConfirmButton></form>}</div>}
              {(() => { const L = statusLog.filter((l) => l.task_id === t.id); return L.length > 0 && <details className="mini stlog"><summary style={{ cursor: "pointer" }}>Status history ({L.length})</summary><ul>{L.map((l, i) => <li key={i}>{fr(l.at.slice(0, 10))} {l.at.slice(11, 16)} · {STATUS_LABEL[(l.from_status ?? "todo") as TaskStatus] ?? l.from_status} → <b>{STATUS_LABEL[l.to_status as TaskStatus] ?? l.to_status}</b> · {l.mode === "manual" ? <>by hand{l.actor ? `, ${actorName.get(l.actor) ?? "someone"}` : ""}</> : <span className="pill amber">automatic</span>}{l.reason ? ` · ${l.reason}` : ""}</li>)}</ul></details>; })()}
              {ds.length > 0 && <div className="mini">After: {ds.map((d) => `${d.title}${d.status === "done" ? " (done)" : ""}`).join(", ")}</div>}
              {t.source && <div className="mini">{/^https?:/.test(t.source) ? <a className="underline" href={t.source} target="_blank" rel="noreferrer">Source</a> : t.source}</div>}
              {mayEdit && active && <details className="mgrp"><summary className="mini underline" style={{ cursor: "pointer" }}>Edit the task</summary>
                <form action={updateTask} className="grid grid-cols-6 gap-2 mt-2">
                  <input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} />
                  <label className="col-span-4"><span className="mini">Title</span><input name="title" className="inp" defaultValue={t.title} /></label>
                  <label className="col-span-2"><span className="mini">Type</span><select name="kind" className="inp" defaultValue={t.kind ?? ""}><option value="">{TASK_KIND[guessKind({ ...t, kind: null })].label} (read from the title)</option>{TASK_KINDS.map((x) => <option key={x} value={x}>{TASK_KIND[x].label}</option>)}</select></label>
                  <label><span className="mini">Post</span><input name="owner_role" className="inp mono" defaultValue={t.owner_role ?? ""} /></label>
                  <label><span className="mini">Days</span><input name="days" type="number" className="inp" defaultValue={t.days ?? ""} /></label>
                  <label><span className="mini">Fixed date</span><input name="due" type="date" className="inp" defaultValue={t.due ?? ""} /></label>
                  <label className="col-span-6"><span className="mini">Note</span><input name="note" className="inp" defaultValue={t.note ?? ""} /></label>
                  <details className="col-span-6"><summary className="mini underline" style={{ cursor: "pointer" }}>More options: detail, phase, linked object, what it waits for</summary>
                    <div className="grid grid-cols-6 gap-2 mt-2"><input type="hidden" name="deps_edit" value="1" />
                      <label className="col-span-6"><span className="mini">Detail</span><input name="detail" className="inp" defaultValue={t.detail ?? ""} /></label>
                      <label className="col-span-2"><span className="mini">Phase (timeline)</span><select name="phase_id" className="inp" defaultValue={t.phase_id ?? ""}>{phases.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
                      <label className="col-span-2"><span className="mini">Linked object</span><select name="link_kind" className="inp" defaultValue={t.link_kind ?? ""}><option value="">none</option>{Object.entries(LINK_LABEL).map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select></label>
                      <label className="col-span-2"><span className="mini">Code / type / kind</span><input name="link_ref" className="inp mono" list="pmanuals" defaultValue={t.link_ref ?? ""} placeholder="OM-A, AC-NEW, insurance" /></label>
                      <label className="col-span-6"><span className="mini">New manual to create (when the code above is not in the library yet): its title</span><input name="link_title" className="inp" defaultValue={t.link_title ?? ""} placeholder="e.g. B.09 NCC MEL T7-AVG" maxLength={160} /></label>
                      <label className="col-span-6"><span className="mini">Waits for</span><select name="depends_on" multiple className="inp" size={4} defaultValue={ds.map((d) => d.id)}>{tasks.filter((x) => x.id !== t.id).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
                    </div></details>
                  <div className="col-span-6"><button className="btn primary sm" type="submit">Save</button></div>
                </form></details>}
              {mayEdit && active && open && <details className="mgrp"><summary className="mini underline" style={{ cursor: "pointer" }}>Not needed for this project</summary>
                <form action={updateTask} className="flex gap-2 mt-2" style={{ flexWrap: "wrap" }}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="status" value="not_needed" />
                  <input name="not_needed_reason" className="inp" style={{ flex: 1, minWidth: 200 }} placeholder="Why (kept for the authority)" required /><button className="btn sm" type="submit">Set as not needed</button></form></details>}
              {mayEdit && active && t.status === "not_needed" && <form action={updateTask}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><input type="hidden" name="status" value="todo" /><button className="btn sm" type="submit">Needed again</button></form>}
              {/* kept apart, at the bottom, in red, and asked in the page before it acts */}
              {mayEdit && active && <div className="mdel"><form><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><ConfirmButton formAction={deleteTask} yes="Delete for good" message={`Delete “${t.title}”? It is removed with its dependencies; this cannot be undone. To keep a trace, set it to Not needed instead.`} className="btn sm danger" title="Delete this task for good">Delete the task</ConfirmButton></form></div>}
            </div>
          </Lazy>}
        </div>
      </div>);
  };

  // 16/12/2026 (Guillaume, T7-AVG) · « Authorities – Forms & Exchanges »: one block per authority (order of the project, dragged),
  // its forms by theme and its exchanges; the applications and the Ask tasks, shown here too (one data, two displays)
  const board = buildBoard({ p, tasks, deps, files, taskFiles, types: appTypes as Map<string, FileType>, auths, exchanges: exRecords, start: (t) => proj.get(t.id)!.start, filingOf });
  const authName = (code: string) => board.find((b) => b.code === code)?.auth?.name ?? code;
  const channelOf = (au: Authority | null) => !au ? "channel not set (References › Authorities)" : au.channel === "email" ? `e-mail ${au.email_to ?? ""}${Object.keys(au.form_emails ?? {}).length ? ` (${Object.entries(au.form_emails).map(([k, v]) => `${v} for ${k}`).join(", ")})` : ""}` : au.channel === "post" ? "post" : au.portal_name ?? "portal";
  // 16/12 (Guillaume, 9HMAF) · the fields of a form, the same when it is added and when it is edited
  const authCodes = [...new Set([...auths.keys(), ...board.map((b) => b.code), ENT[p.entity]?.auth ?? ""].filter(Boolean))].sort();
  const byNum = [...tasks].sort((x, y) => (x.num ?? 9999) - (y.num ?? 9999) || x.ord - y.ord);
  const waitOptions = (skip: string[]) => byNum.filter((x) => !skip.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{[taskRef(p.code, x.num), x.link_kind === "authority_file" ? "[form]" : "", x.title, x.status === "done" ? "(done)" : x.status === "not_needed" ? "(not needed)" : ""].filter(Boolean).join(" ")}</option>);
  const formFields = (a: Task | null, ft: Task | null, read: string) => (<>
    <label className="col-span-4"><span className="mini">Title, the form number first</span><input name="title" className="inp" defaultValue={a?.title ?? ""} placeholder="SM 02: Application for the Issue of a C of A" required maxLength={200} /></label>
    <label className="col-span-2"><span className="mini">Reference (type of application)</span><input name="link_ref" className="inp mono" defaultValue={a?.link_ref ?? ""} placeholder="AW-CERT, OM-APP…" readOnly={!!a?.link_id} title={a?.link_id ? "The CAA file is opened: its type no longer changes" : undefined} /></label>
    <label className="col-span-2"><span className="mini">Post</span><input name="owner_role" className="inp mono" defaultValue={a?.owner_role ?? ""} placeholder="NPCA, NPFO, CMM…" maxLength={16} /></label>
    <label className="col-span-2"><span className="mini">Authority</span><select name="authority" className="inp" defaultValue={a?.authority ?? ""}><option value="">{read}</option>{authCodes.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
    <label className="col-span-2"><span className="mini">Phase (timeline)</span><select name="phase_id" className="inp" defaultValue={a?.phase_id ?? phases[phases.length - 1]?.id ?? ""}>{phases.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
    <label className="col-span-3"><span className="mini">Preparation (days, once what it waits for is done)</span><input name="prep_days" type="number" min={0} max={730} className="inp" defaultValue={ft?.days ?? 2} /></label>
    <label className="col-span-3"><span className="mini">Authority lead time (days, from the day it is sent)</span><input name="lead_days" type="number" min={0} max={730} className="inp" defaultValue={a?.days ?? ""} placeholder={a ? String(leadTimeFor(a.title) ?? "") : "registration 42, CofA 77, AOC 35"} /></label>
    <label className="col-span-6"><span className="mini">Waits for (tasks and forms; Ctrl or ⌘ to pick several)</span><select name="depends_on" multiple className="inp" size={8} defaultValue={a ? deps.filter((d) => d.task_id === a.id && d.depends_on !== ft?.id).map((d) => d.depends_on) : []}>{waitOptions(a ? [a.id, ...(ft ? [ft.id] : [])] : [])}</select></label>
  </>);
  const formRow = (r: FormRow, code: string) => { const a = r.a; const f = r.file; const off = r.step === "Not needed"; const granted = r.step === "Granted";
    const canOpen = mayWork(a) && !a.link_id && a.status !== "done" && !off && active; const canSkip = mayEdit && !off && !a.link_id && active;
    const canDone = cmm && a.status !== "done" && !off && !a.link_id && active; const canReopen = cmm && a.status === "done" && !a.link_id && active;
    const up = upstream(a.id, deps, byId).filter((t) => t.status !== "not_needed"); const filed = !!(a.sent_at || f?.submitted_at || granted);
    // 17/12 (Guillaume) · one row per form, as on the Monday board: form · title · post · preparation · sent? · date · one action; the rest in « ⋯ »
    const ft = r.filing; const fw = ft ? mayWork(ft) && active : false;
    const prep = off ? ["NA", "mp-nn"] : !ft ? ["No task", "mp-wt"] : ft.status === "done" ? ["Ready", "mp-done"] : ft.status === "todo" ? (proj.get(ft.id)?.openDeps.length ? ["Waiting", "mp-wt"] : ["To do", "mp-todo"]) : ["In progress", "mp-ip"];
    const sentL = off ? ["NA", "mp-nn"] : granted ? ["Granted", "mp-done"] : r.step === "With the authority" ? ["With authority", "mp-ip"] : r.step === "Filed" ? [`Sent${a.sent_at || f?.submitted_at ? ` ${fr((a.sent_at ?? f?.submitted_at)!)}` : ""}`, "mp-sent"] : ["Pending", "mp-todo"];
    const act = off || granted || !active ? null
      : ft && fw && ft.status === "todo" ? <form><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={ft.id} /><button type="submit" formAction={setTaskInProgress} className="btn sm" title={`Start « ${ft.title} »`}>Start</button></form>
      : ft && fw && ft.status !== "done" && ft.status !== "not_needed" ? <form><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={ft.id} /><button type="submit" formAction={setTaskDone} className="btn sm primary" title={`« ${ft.title} » done`}>Mark ready</button></form>
      : r.step === "To prepare" || r.step === "Preparing" ? ((mayWork(a) || s.superadmin) ? <form action={markAppSent}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={a.id} /><input type="hidden" name="sent_at" value={t0} /><button className="btn sm primary" type="submit" title="Filed today with the authority">Mark sent</button></form> : null) : null;
    return (
      <div key={a.id} id={`a-${a.id}`} className={"mrow f8" + (off ? " muted" : granted ? " isdone" : "")}>
        <div className="mc-title"><span className="fplate mono">{r.plate}</span><span className="tt" title={[r.title, r.object, a.detail].filter(Boolean).join("\n")}>{r.title}</span>{r.docs.length > 0 && <span className="tclip" title={r.docs.map((d) => d.name).join(", ")}><Icon name="clip" size={12} /> {r.docs.length}</span>}{r.twins.map((x) => <a key={x.id} className="ftwin" href={`#a-${x.id}`} title={`The same subject with ${authName(x.authority)}`}>also {x.authority}</a>)}</div>
        <div className="mc-ref mono">{taskRef(p.code, a.num)}</div>
        <div className="mc-post">{r.post}</div>
        <div className="mc-st"><span className={"stpill " + prep[1]} title={ft ? `${ft.title} (${STATUS_LABEL[ft.status]})` : "No task « Prepare and file » yet"}>{prep[0]}</span></div>
        <div className="mc-st"><span className={"stpill " + sentL[1]} title={off && a.not_needed_reason ? `Not needed: ${a.not_needed_reason}` : undefined}>{sentL[0]}</span></div>
        <div className="mc-date">{!off && !granted && r.send && r.step !== "Filed" ? fr(r.send) : ""}</div>
        <div className="mc-act">{act}</div>
        <div className="mc-more"><Lazy className="more tmenu" summary="⋯" title="Pieces, waits for, documents, actions"><div className="morepanel">
        <div className="fbody">
          <div className="mini">{taskRef(p.code, a.num)} · {authName(code)}{f && <> · <Link className="underline" href={`/proj/auth/${f.id}`}>CAA file{f.portal_ref ? ` ${f.portal_ref}` : ""}</Link>, {STAGE_LABEL[f.stage] ?? f.stage}</>}</div>
          {a.detail && <p className="mini">{a.detail}</p>}
          {!off && !granted && <div className="mini">{filed ? <>Sent {fr((f?.submitted_at ?? a.sent_at ?? proj.get(a.id)!.start).slice(0, 10))}</> : <>To send {fr(proj.get(a.id)!.start)} (last task waited for{ft ? `, plus ${ft.days ?? 2} d of preparation` : ""})</>}
            {" · "}authority lead time {a.days != null ? `${a.days} d` : "not set"} · decision expected <b>{fr(proj.get(a.id)!.end)}</b>{proj.get(a.id)!.critical ? " · on the critical path" : ""}</div>}
          <div className="fcols">
            <div><div className="eyebrow">To file</div><ul className="fchk">
              {r.filing ? <li className={r.filing.status === "done" ? "ok fil" : "fil"}>{r.filing.status === "done" ? "✓" : "○"} <a className="underline" href={`/proj/boards/${p.id}?who=all#t-${r.filing.id}`}>{taskRef(p.code, r.filing.num) || "Filing task"}</a> {r.filing.title} <span className="mini">({STATUS_LABEL[r.filing.status]})</span></li> : <li className="amber">○ no filing task yet</li>}
              {r.pieces.map((x, i) => <li key={i} className={filed || r.filing?.status === "done" ? "ok" : ""}>{filed || r.filing?.status === "done" ? "✓" : "○"} {x}</li>)}</ul></div>
            <div><div className="eyebrow">Waits for</div>{r.waits.length ? <ul className="fchk">{r.waits.map((w) => <li key={w.id} className={w.status === "done" ? "ok" : ""}>{w.status === "done" ? "✓" : "○"} <a className="underline" href={`/proj/boards/${p.id}?who=all#t-${w.id}`}>{taskRef(p.code, w.num) || "Task"}</a> {w.title}</li>)}</ul> : <p className="mini">Nothing.</p>}</div>
            <div><div className="eyebrow">Documents</div>{r.docs.length ? <ul className="fchk">{r.docs.map((d) => <li key={d.id}>{d.path ? <a className="underline" href={`/api/files/${d.path}`} target="_blank" rel="noreferrer">{d.name}</a> : d.name}</li>)}</ul> : <p className="mini">None yet: attach them to the filing task.</p>}</div>
          </div>
          {(canOpen || canSkip || canDone || canReopen) && <div className="flex gap-2 flex-wrap items-end">
            {canOpen && <form action={openFileForTask}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={a.id} /><button className="btn sm" type="submit">Open the CAA file now</button></form>}
            {canSkip && <Lazy className="mgrp" summary={<span className="mini underline">Not needed…</span>}><form action={updateTask} className="flex gap-2 mt-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={a.id} /><input type="hidden" name="status" value="not_needed" /><input name="not_needed_reason" className="inp" placeholder="Why (kept for the authority)" required /><button className="btn sm" type="submit">Not needed</button></form></Lazy>}
            {canDone && <Lazy className="mgrp" summary={<span className="mini underline">Already granted outside S.A.M.…</span>}><form action={updateTask} className="flex gap-2 mt-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={a.id} /><input type="hidden" name="status" value="done" /><input name="done_at" type="date" className="inp" /><button className="btn sm" type="submit">Already granted</button></form></Lazy>}
            {canReopen && <form action={updateTask}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={a.id} /><input type="hidden" name="status" value="todo" /><button className="btn sm" type="submit">Reopen</button></form>}
          </div>}
          {/* 17/12 (Guillaume, 9HMAF) · a form that is not needed after all (its content goes within another application) is set so here, with the reason */}
          {mayEdit && active && a.status !== "done" && a.status !== "not_needed" && <details className="mgrp"><summary className="mini underline" style={{ cursor: "pointer" }}>Not needed for this project</summary>
            <form action={updateTask} className="flex gap-2 mt-2" style={{ flexWrap: "wrap" }}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={a.id} /><input type="hidden" name="status" value="not_needed" />
              <input name="not_needed_reason" className="inp" style={{ flex: 1, minWidth: 200 }} placeholder="Why (kept for the authority)" required /><button className="btn sm" type="submit">Set the form as not needed</button><span className="mini">Its task « Prepare and file » follows.</span></form></details>}
          {mayEdit && active && <details className="mgrp"><summary className="mini underline" style={{ cursor: "pointer" }}>Edit the form</summary>
            <form action={saveForm} className="grid grid-cols-6 gap-2 mt-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={a.id} />
              {formFields(a, ft ?? null, `${authorityOf({ ...a, authority: null }, f?.authority, ENT[p.entity]?.auth ?? null)} (read from the form)`)}
              <div className="col-span-6"><button className="btn primary sm" type="submit">Save the form</button> <span className="mini">Its task « Prepare and file » takes the post and the « Waits for » of the form; its date follows them.</span></div>
            </form></details>}
          {/* 12/12 (Guillaume) · the third way: S.A.M. prepares, the super admin's own Claude files or drafts the e-mail; nobody else */}
          {s.superadmin && active && !off && !granted && (() => { const au = auths.get(code) ?? null;
            const brief = claudeBrief({ ref: taskRef(p.code, a.num), entityName: ENT[p.entity]?.name ?? p.entity, reg: p.pivot?.aircraft_reg ?? null, aircraftType: p.pivot?.aircraft_type ?? null, project: p.title, plate: r.plate, name: r.title, detail: a.detail, typeCode: a.link_ref, authority: au, authorityCode: code,
              prepared: up.filter((t) => t.status === "done").map((t) => ({ title: t.title, answer: t.answer })), documents: taskFiles.filter((x) => x.task_id === a.id || up.some((t) => t.id === x.task_id)).map((x) => ({ name: x.name, url: x.path ? `${origin}/api/files/${x.path}` : null })),
              signer: { name: s.name, post: "Compliance Monitoring Manager" } });
            return <Lazy className="forclaude" summary={<>{`Prepare the application (${au?.channel === "email" ? "e-mail" : au?.channel === "post" ? "post" : au?.portal_name ?? code})`}{a.sent_at ? <span className="pill green">sent {fr(a.sent_at)}</span> : null}</>}>
              <div className="grid gap-2 mt-2"><div className="flex items-center gap-2"><CopyButton text={brief} label="Copy the brief" /><span className="mini">{au ? "Paste it where you prepare the application." : `No “${code}” in References › Authorities: add its channel and addresses.`}</span></div>
                <pre className="cbrief">{brief}</pre>
                {!a.sent_at && !f?.submitted_at && <form action={markAppSent} className="flex items-center gap-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={a.id} /><input type="date" name="sent_at" className="inp" style={{ width: 160 }} defaultValue={t0} /><button className="btn sm" type="submit">I sent it</button><span className="mini">Only then it shows as filed.</span></form>}</div></Lazy>; })()}
        </div>
        </div></Lazy></div>
      </div>);
  };
  const exRow = (x: ExRow, code: string) => { const tk = x.task; const tw = tk ? mayWork(tk) && active : false;
    const act = !active || x.status === "Answered" ? null : tk && tw && tk.status === "todo" ? <form><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={tk.id} /><button type="submit" formAction={setTaskInProgress} className="btn sm" title="Asked: the question is sent">Asked</button></form>
      : x.record && x.status === "To ask" && mayEdit ? <form action={markExchangeAsked}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="exchange_id" value={x.record.id} /><button className="btn sm" type="submit">Asked</button></form> : null;
    return (
    <div key={x.key} className="mrow f8 xl" id={`x-${code}-${x.key}`}>
      <div className="mc-title"><span className="xtag" title={x.dir}>{x.dir === "Received" ? "In" : "Q"}</span><span className="tt" title={[x.subject, x.question].filter(Boolean).join("\n")}>{x.subject}</span>{x.docs.length > 0 && <span className="tclip"><Icon name="clip" size={12} /> {x.docs.length}</span>}{x.others.map((o) => <a key={o} className="ftwin" href={`#auth-${o}`}>also {o}</a>)}</div>
      <div className="mc-ref mono">{tk ? taskRef(p.code, tk.num) : ""}</div>
      <div className="mc-post">{x.owner ?? "—"}</div>
      <div className="mc-st"><span className={"stpill " + (x.status === "Answered" ? "mp-done" : x.status === "Asked" ? "mp-ip" : "mp-todo")}>{x.status}</span></div>
      <div className="mc-ans" title={x.answer ?? undefined}>{x.answer ?? ""}</div>
      <div className="mc-date">{x.date ? fr(x.date) : ""}</div>
      <div className="mc-act">{act}</div>
      <div className="mc-more"><Lazy className="more tmenu" summary="⋯" title="Question, answer, impact"><div className="morepanel">
      <div className="fbody">
        {x.task && <div className="mini">Task <a className="underline" href={`/proj/boards/${p.id}?who=all#t-${x.task.id}`}>{taskRef(p.code, x.task.num) || "Ask"}</a> · {x.owner ?? "no post"} · one data with the task: answering it here or there is the same</div>}
        {x.question && <div><div className="eyebrow">Question</div><p className="mini" style={{ whiteSpace: "pre-wrap" }}>{x.question}</p></div>}
        {x.answer && <div><div className="eyebrow">Answer{x.date && x.status === "Answered" ? ` (${fr(x.date)})` : ""}</div><p className="mini" style={{ whiteSpace: "pre-wrap" }}>{x.answer}</p></div>}
        {x.docs.length > 0 && <ul className="fchk">{x.docs.map((d) => <li key={d.id}>{d.path ? <a className="underline" href={`/api/files/${d.path}`} target="_blank" rel="noreferrer">{d.name}</a> : d.name}</li>)}</ul>}
        {x.impacts.length > 0 && <div><div className="eyebrow">Impact</div><ul className="fchk">{x.impacts.map((t) => <li key={t.id}><a className="underline" href={t.link_kind === "authority_file" ? `#a-${t.id}` : `/proj/boards/${p.id}?who=all#t-${t.id}`}>{taskRef(p.code, t.num) || "Task"}</a> {t.title} <span className="mini">({STATUS_LABEL[t.status]})</span></li>)}</ul><span className="mini">S.A.M. proposes the changes in « Rework the plan »; nothing changes by itself.</span></div>}
        {x.task && x.status !== "Answered" && mayWork(x.task) && active && <Lazy className="mgrp" summary={<span className="mini underline">Answer received…</span>}><form action={setAskDone} className="grid gap-1 mt-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={x.task.id} /><textarea name="answer" className="inp" rows={3} required minLength={3} maxLength={1500} placeholder="The answer of the authority" /><div><button className="btn sm primary" type="submit">Done, with this answer</button> <span className="mini">S.A.M. then proposes what it changes; nothing is applied without you.</span></div></form></Lazy>}
        {x.record && x.status === "To ask" && mayEdit && active && <form action={markExchangeAsked}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="exchange_id" value={x.record.id} /><button className="btn sm" type="submit">Asked today</button></form>}
        {x.record && x.status !== "Answered" && mayEdit && active && <Lazy className="mgrp" summary={<span className="mini underline">Answer received…</span>}><form action={answerExchange} encType="multipart/form-data" className="grid gap-1 mt-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="exchange_id" value={x.record.id} />
          <div className="flex gap-2"><input type="date" name="answered_at" className="inp" style={{ width: 160 }} defaultValue={t0} /><input type="file" name="file" className="inp" /></div>
          <textarea name="answer" className="inp" rows={3} required placeholder="The answer of the authority" />
          <label className="mini">What it changes (tasks or forms)<select name="impacts" multiple className="inp" size={4}>{tasks.filter((t) => t.status !== "not_needed").map((t) => <option key={t.id} value={t.id}>{taskRef(p.code, t.num)} {t.title}</option>)}</select></label>
          <div><button className="btn sm primary" type="submit">Save the answer</button> <span className="mini">S.A.M. then proposes the changes; the owner validates.</span></div></form></Lazy>}
      </div>
      </div></Lazy></div>
    </div>); };
  // 17/12 (Guillaume) · the forms in their own section, after the departments, as on the Monday board: one group per authority
  // (its forms, then its exchanges), the same columns for every row, the rest behind « ⋯ »
  const fview = (r: FormRow) => who === "all" || inView(r.a) || (!!r.filing && inView(r.filing));
  const xview = (x: ExRow) => who === "all" || (x.task ? inView(x.task) : !x.owner || (who === "me" ? myPosts.has(basePost(x.owner)) : basePost(x.owner) === who));
  const allForms = board.flatMap((b) => b.forms.flatMap((g) => g.rows)); const formsN = allForms.length;
  const formsSection = board.length === 0 ? null : (
    <details className="card dept forms" id="forms" open>
      <summary><span className="dname">Forms &amp; authorities</span><span className="mini mono dposts">{board.map((b) => b.code).join(" · ")}</span>
        <span className="mini dcount"><b>{board.reduce((n, b) => n + b.counters.toPrepare, 0)}</b> to prepare · {board.reduce((n, b) => n + b.counters.filed, 0)} sent · {board.reduce((n, b) => n + b.counters.granted, 0)} granted · <b className={board.some((b) => b.counters.open) ? "amber" : ""}>{board.reduce((n, b) => n + b.counters.open, 0)}</b> questions open</span></summary>
      {mayEdit && active && missing.length > 0 && <div className="fpad"><details className="filingfix"><summary><b>{missing.length} form{missing.length > 1 ? "s have" : " has"} no task « Prepare and file » yet</b> <span className="mini">open to review and create them</span></summary>
          <form action={createFilingTasks} className="grid gap-1 mt-2"><input type="hidden" name="id" value={p.id} />
            {missing.map((r) => { const a = byId.get(r.app.id)!; const where = authorityOf(a, fileOf(a)?.authority, ENT[p.entity]?.auth ?? null); const due = (a.sent_at ?? proj.get(a.id)!.start).slice(0, 10);
              return <label key={a.id} className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" name="pick" value={a.id} defaultChecked style={{ marginTop: 3 }} />
                <span><span className="mono mini">{taskRef(p.code, a.num)}</span> {r.mode === "link" ? <>link the task that already does it: <b>{r.task!.title}</b> <span className="mini">({taskRef(p.code, byId.get(r.task!.id)?.num) || "task"})</span></> : <><b>{filingTitle(a, where)}</b> <span className="mini">· {a.owner_role ?? "no post"} · {a.status === "not_needed" ? "not needed, as its application" : `2 d of preparation, to send about ${fr(due)}`}</span></>}</span></label>; })}
            {releaseTask && releaseMissing > 0 && <label className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" name="release" value={releaseTask.id} defaultChecked style={{ marginTop: 3 }} /><span>And make <b>{releaseTask.title}</b> wait for the {releaseMissing} application{releaseMissing > 1 ? "s" : ""} it does not wait for yet (filing and approval in the critical path)</span></label>}
            <div className="flex items-center gap-2 mt-1"><button className="btn primary sm" type="submit">Create the missing filing tasks</button><span className="mini">No status changes. Each filing task waits for what its application waited for; the application then waits for it.</span></div>
          </form></details></div>}
      {board.map((b) => { const au = b.auth; const rows = b.forms.flatMap((g) => g.rows).filter(fview).sort((x, y) => Number(x.step === "Not needed") - Number(y.step === "Not needed") || (x.send ?? "9999").localeCompare(y.send ?? "9999"));
        const ex = b.exchanges.filter(xview); const c = b.counters;
        return (
          <div key={b.code} id={`auth-${b.code}`} className="fgroup">
            <div className="fauth"><b>{au?.name ?? b.code}</b><span className="mono mini">{b.code}</span><span className="mini">{channelOf(au)}</span><span className="mini">{au?.contact_name ?? "no contact (References › Authorities)"}</span>
              <span className="mini ml-auto">{c.toPrepare} to prepare · {c.filed} sent · {c.granted} granted · {c.open} open{c.next ? ` · next ${fr(c.next)}` : ""}</span>
              <a className="mini underline" href={`/proj/boards/${p.id}/authority/${encodeURIComponent(b.code)}?format=csv`} title="Export this authority (Excel)">Excel</a><a className="mini underline" href={`/proj/boards/${p.id}/authority/${encodeURIComponent(b.code)}?format=print`} target="_blank" rel="noreferrer" title="Export this authority (PDF)">PDF</a></div>
            {rows.length > 0 && <div className="mrow f8 mhead"><div>Form</div><div>Ref</div><div>Post</div><div>Preparation</div><div>Sent?</div><div>To send</div><div /><div /></div>}
            {rows.map((r) => formRow(r, b.code))}
            {ex.length > 0 && <div className="mrow f8 mhead"><div>Exchange</div><div>Ref</div><div>Post</div><div>Status</div><div>Answer</div><div>Date</div><div /><div /></div>}
            {ex.map((x) => exRow(x, b.code))}
            {mayEdit && active && <Lazy className="addtask fpad" summary={<span className="mini">+ Add an exchange</span>}>
            <form action={addExchange} encType="multipart/form-data" className="grid grid-cols-6 gap-2 mt-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="authority" value={b.code} />
              <label className="col-span-2"><span className="mini">Date</span><input type="date" name="at" className="inp" defaultValue={t0} /></label>
              <label className="col-span-2"><span className="mini">Way</span><select name="direction" className="inp" defaultValue="asked"><option value="asked">Question (asked by us)</option><option value="received">Received from the authority</option></select></label>
              <label className="col-span-2"><span className="mini">Status</span><select name="status" className="inp" defaultValue="to_ask"><option value="to_ask">To ask</option><option value="asked">Asked</option></select></label>
              <label className="col-span-4"><span className="mini">Subject</span><input name="subject" className="inp" required maxLength={300} /></label>
              <label className="col-span-2"><span className="mini">With</span><input name="counterpart" className="inp" defaultValue={au?.contact_name ?? ""} /></label>
              <label className="col-span-6"><span className="mini">Question / text</span><textarea name="question" className="inp" rows={2} /></label>
              <label className="col-span-6"><span className="mini">Answer (if already received)</span><textarea name="answer" className="inp" rows={2} /></label>
              <label className="col-span-2"><span className="mini">Post following it</span><input name="owner_role" className="inp mono" placeholder="CMM" /></label>
              <label className="col-span-2"><span className="mini">Also with</span><select name="also" className="inp" defaultValue=""><option value="">no other authority</option>{board.filter((o) => o.code !== b.code).map((o) => <option key={o.code} value={o.code}>{o.auth?.name ?? o.code}</option>)}</select></label>
              <label className="col-span-2"><span className="mini">E-mail or PDF</span><input type="file" name="file" className="inp" /></label>
              <label className="col-span-6"><span className="mini">What the answer changes (tasks or forms)</span><select name="impacts" multiple className="inp" size={3}>{tasks.filter((t) => t.status !== "not_needed").map((t) => <option key={t.id} value={t.id}>{taskRef(p.code, t.num)} {t.title}</option>)}</select></label>
              <div className="col-span-6"><button className="btn primary sm" type="submit">Add the exchange</button> <span className="mini">An answer changes nothing by itself: S.A.M. proposes in « Rework the plan ».</span></div>
            </form></Lazy>}
          </div>); })}
      {mayEdit && active && <Lazy className="addtask fpad" summary={<span className="mini">+ Add a form</span>}>
        <form action={addForm} className="grid grid-cols-6 gap-2 mt-2"><input type="hidden" name="id" value={p.id} />
          {formFields(null, null, "read from the form number")}
          <div className="col-span-6"><button className="btn primary sm" type="submit">+ Add the form</button> <span className="mini">Its task « Prepare and file » comes with it, at the same post, waiting for the same tasks. « To send » = the last of them + the preparation; what waits for the form starts after the lead time.</span></div></form></Lazy>}
    </details>);

  // 16/12 (Guillaume) · the lessons learned drafted from the data when the project closes (lib/rex.ts)
  const rexB = brief(p.description ?? ""); const rexRisks = rexB.risks.map(riskOf);
  const rexDraft = (p.status === "closed" || pr.pct === 100) ? draftRex({ title: p.title, started_at: p.started_at, created_at: (p as { created_at?: string }).created_at ?? p.started_at, target: p.target_date, end: (p as { closed_at?: string | null }).closed_at ?? t0,
    tasks, authorityOf: (t) => authorityOf(t as Task, fileOf(t as Task)?.authority, ENT[p.entity]?.auth ?? null), askLike: (t) => guessKind(t as Task) === "ask",
    closedRisks: rexRisks.filter((x) => x.closed).map((x) => ({ r: x.r, why: x.why })), openRisks: rexRisks.filter((x) => !x.closed).map((x) => x.r),
    exchanges: exRecords.map((e) => ({ authority: e.authority, subject: e.subject, answer: e.answer, at: e.at, answered_at: e.answered_at })) }) : "";

  return (
    <>
      <EntityBand entity={p.entity} current={s.entity} multi={s.group || s.entities.length > 1} what="project" />
      <datalist id="pmanuals">{manualsOf.map((m) => <option key={m.code} value={m.code}>{m.title}</option>)}</datalist>
      <PageHeader eyebrow={`Projects, ${p.entity}, ${p.template_code ?? "project"}`} title={p.title}
        tag={<div className="pchips">
          <span className={"ent " + p.entity} style={{ borderRadius: 999, padding: "2px 10px", fontSize: 13, fontWeight: 600 }}>{ENT[p.entity]?.name ?? p.entity}</span>
          {pivotTxt && <span className="pchip">{pivotTxt}</span>}
          {p.code && <span className="pchip mono" title="Code of the project, prefix of its task references">{p.code}</span>}
          <span className="pchip"><i>Owner</i>{p.owner_person ? nameOf.get(p.owner_person) ?? "" : p.owner_role ?? "not set"}</span>
          <span className="pchip"><i>Started</i>{fr(p.started_at)}</span>
          {p.target_date && <span className="pchip"><i>Target</i>{fr(p.target_date)}</span>}
        </div>}
        right={<><span className={"pill " + (p.status === "closed" ? "green" : p.status === "open" ? "amber" : "")} style={{ alignSelf: "center" }}>{PROJECT_STATUS_LABEL[p.status]}</span>
          {/* 16/12 (Guillaume) · what happens to the project: on hold, resume, close; cancel or delete (super admin) */}
          {(mayEdit || s.superadmin) && <Lazy className="more pmenu" summary={<span className="btn">Actions ▾</span>} title="On hold, close, new project from it, template, cancel, delete">
            <ProjectActions p={{ id: p.id, title: p.title, status: p.status, template_code: p.template_code, reg: p.pivot?.aircraft_reg ?? null }} mayEdit={mayEdit} cmm={cmm} superadmin={s.superadmin} openTasks={tasks.filter((t) => t.status !== "done" && t.status !== "not_needed").length} today={t0} /></Lazy>}
          <Link href="/proj/boards" className="btn">‹ All projects</Link></>} />
      {p.description && (() => { const b = brief(p.description); const n = (a: string[]) => (a.length > 1 ? <span className="n">{a.length}</span> : null); return (
        <section className="card pbrief mb-4">
          {b.summary.length > 0 && <p className="psum">{b.summary.join("\n\n")}</p>}
          {(b.decisions.length > 0 || b.assumptions.length > 0 || b.risks.length > 0) && <div className="pdraws" id="decisions">
            {b.decisions.length > 0 && (() => { const D = b.decisions.map((x, i) => ({ i, ...decisionOf(x) })); const openD = D.filter((d) => d.open), doneD = D.filter((d) => !d.open);
              // 12/12 (Guillaume) · what is answered goes into its own fold; the list shows what is still to decide
              const L = ({ q, a, open, i }: { q: string; a: string; open: boolean; i: number }) => <li key={i}>{q} {open ? <span className="pill amber">open</span> : a ? <b>{a}</b> : null}
              {/* 10/12 (Guillaume) · a decision is answered here, after the project exists: the answer is kept in the summary and in the audit log */}
              {mayEdit && (open ? <form action={answerDecisionLine} className="flex gap-2 mt-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="i" value={i} /><input name="answer" className="inp" maxLength={300} placeholder="Your answer" required style={{ flex: 1 }} /><button className="btn sm">Answer</button></form>
                : <details className="mt-1"><summary className="mini" style={{ cursor: "pointer" }}>Change the answer</summary><form action={answerDecisionLine} className="flex gap-2 mt-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="i" value={i} /><input name="answer" className="inp" maxLength={300} defaultValue={a} placeholder="Leave empty to open it again" style={{ flex: 1 }} /><button className="btn sm">Save</button></form></details>)}
              {/* 17/12 (Guillaume, 9HMAF) · on request, S.A.M. gives its analysis from the rules and the manuals it holds; it says so when it is an internal decision */}
              {active && <AskSam key={q} id={p.id} entity={p.entity} question={q} initial={analyses.get(`d:${subjectOf(q)}`) ?? null} mayAsk={mayEdit && open} folded={!open} />}</li>;
              return <details className="pdraw" open={openD.length > 0}><summary>Decisions {openD.length > 0 ? <span className="n">{openD.length}</span> : null}{openD.length > 0 ? <span className="pill amber">to decide</span> : <span className="pill green">all answered</span>}</summary>
                {openD.length > 0 && <ul>{openD.map((d) => <L key={d.i} {...d} />)}</ul>}
                {doneD.length > 0 && <details className="pdone"><summary>Answered <span className="n">{doneD.length}</span></summary><ul>{doneD.map((d) => <L key={d.i} {...d} />)}</ul></details>}</details>; })()}
            {b.assumptions.length > 0 && (() => { const A = b.assumptions.map((x, i) => ({ x, i, todo: (() => { const v = assumptionOf(x).v; return !v || /^not reviewed/i.test(v); })() })); const openA = A.filter((y) => y.todo), doneA = A.filter((y) => !y.todo);
              const L = ({ x, i }: { x: string; i: number }) => { const { a, v } = assumptionOf(x); const todo = !v || /^not reviewed/i.test(v); const F = (
                <form action={judgeAssumptionToChange} className="flex gap-2 mt-1" style={{ flexWrap: "wrap" }}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="i" value={i} />
                  <button className="btn sm" formAction={judgeAssumptionTrue}>True</button><button className="btn sm" formAction={judgeAssumptionNotTrue}>Not true</button><button className="btn sm" formAction={judgeAssumptionToChange}>To change</button>
                  <input name="text" className="inp" maxLength={300} placeholder="What is true instead (for Not true / To change)" style={{ flex: 1, minWidth: 180 }} /></form>);
              return <li key={i}>{a} {v && <span className={"pill " + (/^confirm/i.test(v) ? "green" : /^reject/i.test(v) ? "red" : /^not reviewed/i.test(v) ? "amber" : "")}>{v}</span>}
                {mayEdit && (todo ? F : <details className="mt-1"><summary className="mini" style={{ cursor: "pointer" }}>Change the verdict</summary>{F}</details>)}</li>; };
              return <details className="pdraw" open={openA.length > 0}><summary>Assumptions {openA.length > 0 ? <span className="n">{openA.length}</span> : null}{openA.length > 0 ? <span className="pill amber">to review</span> : <span className="pill green">all reviewed</span>}</summary>
                {openA.length > 0 && <ul>{openA.map((y) => <L key={y.i} x={y.x} i={y.i} />)}</ul>}
                {doneA.length > 0 && <details className="pdone"><summary>Reviewed <span className="n">{doneA.length}</span></summary><ul>{doneA.map((y) => <L key={y.i} x={y.x} i={y.i} />)}</ul></details>}</details>; })()}
            {b.risks.length > 0 && (() => { const K = b.risks.map((x, i) => ({ i, ...riskOf(x) })); const openR = K.filter((k) => !k.closed), doneR = K.filter((k) => k.closed);
              // 14/12 (Guillaume) · a risk that no longer applies is closed with its reason, by hand or by a rework; it goes into « Closed »
              return <details className="pdraw riskfold"><summary>Risks {openR.length > 0 ? <span className="n">{openR.length}</span> : <span className="pill green">all closed</span>}</summary>
                {openR.length > 0 && <ul>{openR.map((k) => <li key={k.i}>{k.r}
                  {mayEdit && <details className="mt-1"><summary className="mini" style={{ cursor: "pointer" }}>Close this risk</summary><form action={closeRiskLine} className="flex gap-2 mt-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="i" value={k.i} /><input name="why" className="inp" maxLength={300} required placeholder="Why it no longer applies (e.g. access received 10/12)" style={{ flex: 1 }} /><button className="btn sm">Close</button></form></details>}</li>)}</ul>}
                {doneR.length > 0 && <details className="pdone"><summary>Closed <span className="n">{doneR.length}</span></summary><ul>{doneR.map((k) => <li key={k.i}><s>{k.r}</s> <span className="pill green">closed</span>{k.why && <span className="mini block">{k.why}</span>}
                  {mayEdit && <form action={reopenRiskLine} className="mt-1"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="i" value={k.i} /><button className="btn sm">Open again</button></form>}</li>)}</ul></details>}</details>; })()}
          </div>}
          {/* PRJ-04 · the plan reworked with the answers, once the project exists: S.A.M. proposes, the owner ticks */}
          {mayEdit && active && (b.decisions.length > 0 || b.assumptions.length > 0 || tasks.some((t) => t.answer)) && <ProjectRework auto={autoRework} pending={pendingN} id={p.id} entity={p.entity} answered={b.decisions.filter((x) => { const d = decisionOf(x); return !d.open && !!d.a; }).length} judged={b.assumptions.filter((x) => /^(confirm|reject|chang)/i.test(assumptionOf(x).v)).length} />}
        </section>); })()}
      {/* PRJ-05 · the folder of documents of the project: those put here and those attached to a task, their text read by S.A.M. */}
      <ProjectFiles id={p.id} entity={p.entity} mayEdit={mayEdit && active} files={[...taskFiles].sort((x, y) => y.at.localeCompare(x.at)).map((f) => ({ id: f.id, name: f.name, path: f.path, size: f.size, at: f.at, task: f.task_id ? tasks.find((t) => t.id === f.task_id)?.title ?? "a task" : null, status: f.text_status ?? null, note: f.text_note ?? null, text: (f.text ?? "").slice(0, 120000), readable: !!READABLE[mimeOf(f.name, f.mime)] }))} />
      {(() => { const miss = [...links.values()].filter((l) => l.state === "create it").length; return miss >= 3 ? <div className="lockbar mb-4" style={{ marginLeft: 0, marginRight: 0 }}>{miss} manuals of this template do not exist in {ENT[p.entity]?.name ?? p.entity} yet, each task below offers to create its manual; the rest of the project is not blocked.</div> : null; })()}

      {/* where the project stands: figures on one line, then the time line from start to target with the applications on it */}
      <section className="card mb-4">
        <div className="pband">
          <div><div className="big" style={pr.pct === 100 ? { color: "var(--green)" } : undefined}>{pr.pct} %</div><div className="bar mt-2" style={{ width: 120 }}><i style={{ width: `${pr.pct}%` }} /></div></div>
          <div className="pfigs">
            <div className="pfig"><b>{pr.done} / {pr.total}</b><span>tasks done{tasks.length - pr.total ? `, ${tasks.length - pr.total} not needed` : ""}</span></div>
            <div className="pfig"><b className={endLate ? "red" : ""}>{end ? fr(end) : "not set"}</b><span>projected end{p.target_date ? (endLate ? `, after the target (${fr(p.target_date)})` : `, target ${fr(p.target_date)}`) : ""}</span></div>
            <div className="pfig"><b className={late ? "red" : ""}>{late}</b><span>late</span></div>
            <div className="pfig"><b>{ready.length}</b><span>to do now</span></div>
            {apps.length > 0 && <div className="pfig"><b>{appsGranted} / {appsCounted}</b><span>applications granted</span></div>}
          </div>
        </div>
        <div className="pline">
          <div className="track" /><div className="fill" style={{ width: `${pos(t0)}%` }} />
          {end && <span className="tick" style={{ left: `${pos(end)}%` }} title={`Projected end ${fr(end)}`} aria-hidden="true" />}
          {markGroups.map((g) => { const m = g.list[0]; const x = pos(g.at); const side = x > 70 ? "r" : x < 30 ? "l" : "";
            return <span key={g.kind + g.at} className={"pm " + (g.kind === "send" ? "ps " : "") + side} style={{ left: `${x}%` }} tabIndex={0} aria-label={g.list.map((y) => `${y.plate} ${y.name}, ${y.where}, ${y.kind === "send" ? (y.done ? "sent" : "to send") : y.done ? "granted" : "decision expected"} ${fr(g.at)}`).join("; ")}>
              <i className={"dia " + m.tone + (g.list.every((y) => y.kind === "send") ? " send" : "") + (g.list.every((y) => y.done) ? " done" : g.list.some((y) => y.late) ? " late" : "")} />{g.list.length > 1 && <b className="n">{g.list.length}</b>}
              <span className="ptip" role="tooltip"><span className="mini">{fr(g.at)}</span>
                {g.list.map((y) => <span key={y.id} className="pti"><span className="mini">{y.kind === "send" ? (y.done ? "Sent" : "To send") : y.done ? "Granted" : "Decision expected"}</span><span><b>{y.plate}</b> {y.name}</span><span className="mini">{y.where} · {y.state}</span></span>)}</span>
            </span>; })}
          <span className="lab" style={{ left: 0, transform: "none" }}>{fr(p.started_at)}</span>
          {pos(t0) > 8 && pos(t0) < 100 && <span className="lab up" style={{ left: `${pos(t0)}%` }}>Today</span>}
          <span className="now" style={{ left: `${pos(t0)}%` }} />
          {p.target_date ? <span className="lab flag" style={pos(p.target_date) > 88 ? { right: 0, transform: "none" } : { left: `${pos(p.target_date)}%` }}>Target {fr(p.target_date)}</span> : end ? <span className="lab" style={{ right: 0, transform: "none" }}>{fr(end)}</span> : null}
          {p.target_date && <span className="tgt" style={{ left: `${pos(p.target_date)}%` }} />}
          {markGroups.some((g) => g.kind === "send") && <span className="rowlab" style={{ top: 42 }}>to send</span>}{taskGroups.length > 0 && <span className="rowlab" style={{ top: 64 }}>tasks</span>}
          {taskGroups.map((g) => { const x = pos(g.at); const side = x > 70 ? "r" : x < 30 ? "l" : ""; const all = g.list.every((y) => y.done); const late = g.list.some((y) => y.late);
            return <span key={`t${g.at}`} className={"pm pt " + side} style={{ left: `${x}%` }} tabIndex={0} aria-label={g.list.map((y) => `${y.title}, ${y.done ? "done" : "planned"} ${fr(g.at)}`).join("; ")}>
              <i className={"dot" + (all ? " done" : late ? " late" : "")} />{g.list.length > 1 && <b className="n">{g.list.length}</b>}
              <span className="ptip" role="tooltip"><span className="mini">Critical path · {all ? "done" : late ? "late, planned" : "planned"} {fr(g.at)}</span>
                {g.list.map((y) => <span key={y.id} className="pti">{y.title}<span className="mini">{y.ref ? `${y.ref} · ` : ""}{y.who}{y.who ? " · " : ""}{y.done ? "done" : y.late ? "late" : "to do"}</span></span>)}</span>
            </span>; })}
        </div>
        {toneKeys.length > 0 && <div className="plegend">{toneKeys.map((k, i) => <span key={k}><i className={"dia " + TONES[i % 4]} />{k}</span>)}<span><i className="dia key" />decision expected (on the line)</span><span><i className="dia send" />to send (row under it)</span><span className="mini">applications, at their projected dates</span>{taskGroups.length > 0 && <><span><i className="dot" />task of the critical path</span><span><i className="dot done" />done</span></>}</div>}
      </section>

      {/* 16/12 (Guillaume, 9HMAF) · decisions and questions closed without their outcome: they changed nothing in the project */}
      {active && bareTasks.length > 0 && (
        <section className="card mb-4" style={{ borderTop: "3px solid var(--state-amber, var(--amber-ink))" }}>
          <div className="ch"><span className="eyebrow">{bareTasks.length} decision{bareTasks.length > 1 ? "s" : ""} or question{bareTasks.length > 1 ? "s" : ""} done without an outcome</span><span className="mini">Record what was decided or answered: S.A.M. then proposes what it changes in the project.</span></div>
          <ul className="cb" style={{ display: "grid", gap: 4 }}>{bareTasks.map((t) => <li key={t.id} className="text-[13px]"><span className="mono mini">{taskRef(p.code, t.num)}</span> <a className="underline" href={`${qs({ who: "all" })}#t-${t.id}`}>{t.title}</a> <span className="mini">{t.owner_role ?? "no post"}, done {fr(t.done_at)}</span></li>)}</ul>
        </section>)}

      {/* everything that can move today: several tasks run side by side, none waits for the others of this list */}
      {view === "tasks" && active && ready.filter(inView).length > 0 && (
        <section className="card mb-4">
          <div className="ch"><span className="eyebrow">To do now</span><span className="mini">{ready.filter(inView).length} {ready.filter(inView).length > 1 ? "tasks can run side by side" : "task"}, nothing blocks {ready.filter(inView).length > 1 ? "them" : "it"}{who !== "all" ? ` (${who === "me" ? "your posts" : who})` : ""}</span></div>
          <div className="cb nowgrid">
            {ready.filter(inView).map((t) => { const pj = proj.get(t.id)!; const canWork = mayWork(t); return (
              <div key={t.id} className={"nowitem" + (pj.late ? " late" : t.status === "in_progress" ? " going" : "")}>
                <div className="flex-1 min-w-0">
                  <a href={`#t-${t.id}`} className="tt">{t.title}</a>
                  <div className="tmeta"><span className="post">{t.owner_person ? nameOf.get(t.owner_person) : t.owner_role ?? "no post"}</span><span className={pj.late ? "red" : ""}>by {fr(pj.end)}</span>{pj.critical && <span className="crit" title="On the critical path: a day lost here moves the end of the project"><Icon name="bolt" size={12} /> Critical path</span>}</div>
                </div>
                {canWork && (t.status === "todo"
                  ? <form action={startTask}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><button type="submit" className="btn">Start</button></form>
                  : outcomeOf(t) ? <a className="btn primary" href={`#t-${t.id}`} title={`${OUTCOME_TEXT[outcomeOf(t)!].label}: asked on the line of the task`}>Mark done…</a>
                  : <form action={tickTask}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="task_id" value={t.id} /><button type="submit" className="btn primary">Mark done</button></form>)}
                {!canWork && <span className={"pill " + STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</span>}
              </div>); })}
          </div>
        </section>
      )}

      <div className="grid gap-4 items-start">
        <div className="grid gap-4">
          <div className="tabs"><Link href={`/proj/boards/${p.id}`} className={"tab" + (view === "tasks" ? " on" : "")}>Tasks by department</Link><a href={`/proj/boards/${p.id}?who=all#forms`} className="tab">Forms &amp; authorities ↓</a><Link href={`/proj/boards/${p.id}?view=gantt`} className={"tab" + (view === "gantt" ? " on" : "")}>Timeline</Link><span className="mini ml-auto">Dates are projected from durations and dependencies.</span></div>
          {view === "tasks" && <div className="whosel" role="group" aria-label="Whose work">
            <Link href={qs({ who: "me" })} className={"kchip" + (who === "me" ? " on" : "")} aria-disabled={!hasMine}>My work</Link>
            <Link href={qs({ who: "all" })} className={"kchip" + (who === "all" ? " on" : "")}>Whole project</Link>
            <details className="whomore"><summary className={"kchip" + (who !== "me" && who !== "all" ? " on" : "")}>{who !== "me" && who !== "all" ? who : "Another post"} ▾</summary><div className="whopanel">{postsHere.map((x) => <Link key={x} href={qs({ who: x })} className={"kchip" + (who === x ? " on" : "")}>{x}</Link>)}</div></details>
            {who === "me" && <span className="mini">your posts: {[...myPosts].filter((x) => postsHere.includes(x)).join(", ") || "none here"}</span>}
            {!hasMine && whoQ === "me" && <span className="mini">nothing for your posts in this project: the whole project is shown</span>}
          </div>}
          {view === "gantt" && <section className="card"><div className="ch"><span className="eyebrow">Timeline</span><span className="mini">projected, {fr(p.started_at)} → {end ? fr(end) : "—"}</span></div><div className="cb"><Gantt projectId={p.id} phases={phases} tasks={tasks} proj={proj} startedAt={p.started_at} target={p.target_date} /></div></section>}
          {view === "tasks" && kindCount.size > 1 && <div className="kfilter" role="group" aria-label="Filter the tasks by type">
            <Link href={qs({ kind: null })} className={"kchip all" + (!kindF ? " on" : "")}>All</Link>
            {TASK_KINDS.filter((k) => kindCount.has(k)).map((k) => <Link key={k} href={qs({ kind: k })} className={"kchip" + (kindF === k ? " on" : "")} style={{ ["--kc" as string]: TASK_KIND[k].color }}>{TASK_KIND[k].label} <b>{kindCount.get(k)}</b></Link>)}
          </div>}
          {view === "tasks" && !viewGroups.length && <p className="mini">{kindF ? "No task of this type" : "No task"}{who !== "all" ? ` for ${who === "me" ? "your posts" : who}` : ""}. <Link className="underline" href={qs({ who: "all" })}>Whole project</Link></p>}
          {view === "tasks" && viewGroups.map((g) => {
            // 16/12 (Guillaume) · one line per section: who, how many to do now / waiting / done, the next date; then the tasks late,
            // to do now, waiting, later; those done folded
            const cat = (t: Task) => { const pj = proj.get(t.id)!; return t.status === "done" || t.status === "not_needed" ? 4 : pj.late ? 0 : readyIds.has(t.id) ? 1 : t.status !== "todo" ? 2 : 3; };
            const open = g.tasks.filter((t) => cat(t) < 4).sort((a, b) => cat(a) - cat(b) || proj.get(a.id)!.end.localeCompare(proj.get(b.id)!.end) || a.ord - b.ord);
            const closed = g.tasks.filter((t) => cat(t) === 4).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""));
            const nowN = open.filter((t) => cat(t) <= 1).length, waitN = open.length - nowN, doneN = g.tasks.filter((t) => t.status === "done").length;
            const next = open.map((t) => proj.get(t.id)!.end).sort()[0];
            const posts = [...new Set(g.tasks.map((t) => (t.owner_role ? basePost(t.owner_role) : "")).filter(Boolean))];
            return (
              <details key={g.dept} className="card dept" open={nowN > 0 || who !== "all"}>
                <summary><span className="dname">{g.dept}</span><span className="mini mono dposts">{posts.join(" · ")}</span>
                  <span className="mini dcount"><b className={nowN ? "amber" : ""}>{nowN} to do now</b> · {waitN} waiting · {doneN} done</span>
                  {next && <span className="mini dnext">next {fr(next)}</span>}</summary>
                <div className="trows">
                  <div className="mrow mhead"><div>Task</div><div>Ref</div><div>Post</div><div>Status</div><div>Due</div><div /><div /></div>
                  {open.map((t) => taskRow(t))}
                  {closed.length > 0 && <details className="tdone"><summary className="mini">Show done ({closed.length})</summary>{closed.map((t) => taskRow(t))}</details>}
                </div>
              </details>);
          })}
          {view === "tasks" && formsSection}
          {view === "tasks" && mayEdit && active && (
            <details className="addtask"><summary className="mini">+ Add a task</summary>
              <form action={addTask} className="nprow add"><input type="hidden" name="id" value={p.id} />
                <input name="title" className="inp" placeholder="What has to be done" required /><input name="owner_role" className="inp mono" style={{ maxWidth: 80 }} placeholder="Post" /><input name="days" type="number" className="inp" style={{ maxWidth: 70 }} placeholder="days" />
                <select name="phase_id" className="inp" style={{ maxWidth: 170 }} defaultValue={phases[0]?.id ?? ""}>{phases.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
                <select name="link_kind" className="inp" style={{ maxWidth: 150 }} defaultValue=""><option value="">no linked object</option>{Object.entries(LINK_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><input name="link_ref" className="inp mono" style={{ maxWidth: 100 }} placeholder="OM-A / AC-NEW" />
                <button className="btn" type="submit">+ Add</button></form>
            </details>
          )}
        </div>

        <div className="grid gap-4">
          {/* 16/12 · the applications are now in « Authorities – Forms & Exchanges » (one block per authority, with the exchanges) */}
          <details className="card"><summary className="ch" style={{ cursor: "pointer" }}><span className="eyebrow">Project settings</span><span className="mini">title, owner, dates, status</span></summary>
            <form action={saveProject} className="cb grid gap-2"><input type="hidden" name="id" value={p.id} />
              <label><span className="mini">Title</span><input name="title" className="inp" defaultValue={p.title} disabled={!mayEdit} /></label>
              <label><span className="mini">Code (prefix of the task references)</span><input name="code" className="inp mono" defaultValue={p.code ?? ""} disabled={!mayEdit} maxLength={16} /></label>
              <label><span className="mini">Owner post</span><input name="owner_role" className="inp mono" defaultValue={p.owner_role ?? ""} disabled={!mayEdit} /></label>
              {["aircraft_type", "aircraft_reg", "np_post_code"].map((k) => { const g = (guessPivot(`${p.title} ${p.description ?? ""}`) as Record<string, string | undefined>)[k]; const v = p.pivot?.[k] ?? ""; return <label key={k}><span className="mini">{PIVOT_LABEL[k]}{!v && g ? " (read from the title: Save to keep it)" : ""}</span><input name={`pivot_${k}`} className="inp mono" defaultValue={v || g || ""} disabled={!mayEdit} /></label>; })}
              <div className="grid grid-cols-2 gap-2"><label><span className="mini">Start</span><input name="started_at" type="date" className="inp" defaultValue={p.started_at} disabled={!mayEdit} /></label><label><span className="mini">Target</span><input name="target_date" type="date" className="inp" defaultValue={p.target_date ?? ""} disabled={!mayEdit} /></label></div>
              <label><span className="mini">Status</span><select name="status" className="inp" defaultValue={p.status} disabled={!mayEdit}>{Object.entries(PROJECT_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label><span className="mini">Summary</span><textarea name="description" className="inp" rows={3} defaultValue={p.description ?? ""} disabled={!mayEdit} /></label>
              {mayEdit && <button className="btn" type="submit">Save</button>}
            </form>
          </details>

          {(p.status === "closed" || pr.pct === 100) && (
            <section className="card" id="lessons"><div className="ch"><span className="eyebrow">Lessons learned</span><span className="mini">{p.lessons ? "validated" : "draft by S.A.M. from the data of the project: correct it, then Save"}</span></div>
              {p.lessons && mayEdit && <details className="cb"><summary className="mini underline" style={{ cursor: "pointer" }}>S.A.M.'s draft from the data (to compare)</summary><pre className="cbrief">{rexDraft}</pre></details>}
              <form action={saveProject} className="cb grid gap-2"><input type="hidden" name="id" value={p.id} /><textarea name="lessons" className="inp" rows={p.lessons ? 6 : 16} defaultValue={p.lessons ?? (mayEdit ? rexDraft : "")} disabled={!mayEdit} placeholder="What to do differently next time" />{mayEdit && <button className="btn" type="submit">Save</button>}</form>
              {cmm && <p className="cb mini" style={{ borderTop: "1px solid var(--line)" }}>Then: <b>Project ▾ › Save as template</b>, so that the next plans start from the real durations and the tasks this project added. <Link className="underline" href={`/ref/ptpl${p.template_code ? `#${p.template_code}` : ""}`}>Templates in References</Link></p>}
            </section>
          )}
          <p className="mini" style={{ color: "var(--slate5)" }}>Tick what S.A.M. cannot see (contracts, inspections, training, systems). Each task changes status only when its owner does it: S.A.M. shows what it sees (a draft open, an application filed) and proposes.</p>
        </div>
      </div>
      {s.superadmin && !s.viewAs && isTestObj(p.title) && <DeleteTest kind="project" id={p.id} what={`${p.title}, with its tasks and the CAA application files opened from it`} />}
    </>
  );
}