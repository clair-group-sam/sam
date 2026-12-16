/* 16/12/2026 (Guillaume) · « Export this authority »: its forms (theme, steps, dates) and its exchanges, for a meeting with the
 * authority or the management. format=csv opens in Excel; format=print is a page to print or save as PDF. Reads only. */
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadProject, project as projectDates, type Task } from "@/lib/projects";
import { loadAuthorities } from "@/lib/authorities";
import { fr, loadTypes, type AuthorityFile, type FileType } from "@/lib/authority";
import { filingPlan, type FTask } from "@/lib/filing";
import { buildBoard, loadExchanges } from "@/lib/authority-board";
import { authorityCsv } from "@/lib/authority-forms";
import { taskRef } from "@/lib/task-ref";

const esc = (x: string) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export async function GET(req: Request, { params }: { params: Promise<{ id: string; code: string }> }) {
  const s = await getSession(); if (!s) return new Response("Not signed in", { status: 401 });
  const { id, code: raw } = await params; const code = decodeURIComponent(raw);
  const db = supabaseAdmin(); const L = await loadProject(db, id); if (!L) return new Response("Not found", { status: 404 });
  const p = L.project; if (!s.group && !s.entities.includes(p.entity)) return new Response("Out of scope", { status: 403 });
  const proj = projectDates(L.tasks, L.deps, p.started_at);
  const { data: af } = await db.from("authority_files").select("*").eq("project_id", p.id);
  const byId = new Map(L.tasks.map((t) => [t.id, t]));
  const filingOf = new Map(filingPlan(L.tasks as FTask[], L.deps).filter((r) => r.mode === "linked").map((r) => [r.app.id, byId.get(r.task!.id) as Task]));
  const board = buildBoard({ p, tasks: L.tasks, deps: L.deps, files: (af ?? []) as AuthorityFile[], taskFiles: L.files, types: new Map((await loadTypes(db)).map((t) => [t.code, t])) as Map<string, FileType>,
    auths: await loadAuthorities(db), exchanges: await loadExchanges(db, p.id), start: (t) => proj.get(t.id)!.start, filingOf });
  const b = board.find((x) => x.code === code); if (!b) return new Response("No such authority in this project", { status: 404 });
  const name = `${b.auth?.name ?? b.code} (${b.code}) · ${p.title}`;
  const forms = b.forms.flatMap((g) => g.rows.map((r) => ({ theme: g.theme, ref: taskRef(p.code, r.a.num), plate: r.plate, title: r.title, post: r.post, send: r.send ? fr(r.send) : "", step: r.step === "Not needed" && r.a.not_needed_reason ? `Not needed: ${r.a.not_needed_reason}` : r.step })));
  const ex = b.exchanges.map((x) => ({ date: x.date ? fr(x.date) : "", subject: x.subject, dir: x.dir, who: x.who ?? "", status: x.status, answer: x.answer ?? "" }));
  const file = `${p.code ?? "project"}-${b.code}-${new Date().toISOString().slice(0, 10)}`.replace(/[^\w.-]+/g, "_");
  if (new URL(req.url).searchParams.get("format") !== "print")
    return new Response(authorityCsv(name, forms, ex), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file}.csv"` } });
  const c = b.counters;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(file)}</title><style>body{font:13px/1.4 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0 0 4px}h2{font-size:15px;margin:18px 0 6px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f2f4f7}.m{color:#555}@media print{a{display:none}}</style></head><body>
<h1>${esc(name)}</h1><div class="m">${esc(new Date().toISOString().slice(0, 10))} · ${c.toPrepare} forms to prepare · ${c.filed} filed · ${c.granted} granted · ${c.open} questions open${c.next ? ` · next ${esc(fr(c.next))}` : ""}</div>
<p><a href="javascript:window.print()">Print / save as PDF</a></p>
<h2>Forms</h2><table><tr><th>Theme</th><th>Ref</th><th>Form(s)</th><th>Title</th><th>Post</th><th>To send / sent</th><th>Step</th></tr>${forms.map((f) => `<tr><td>${esc(f.theme)}</td><td>${esc(f.ref)}</td><td>${esc(f.plate)}</td><td>${esc(f.title)}</td><td>${esc(f.post)}</td><td>${esc(f.send)}</td><td>${esc(f.step)}</td></tr>`).join("")}</table>
<h2>Exchanges</h2><table><tr><th>Date</th><th>Subject</th><th>Way</th><th>With</th><th>Status</th><th>Answer</th></tr>${ex.map((e) => `<tr><td>${esc(e.date)}</td><td>${esc(e.subject)}</td><td>${esc(e.dir)}</td><td>${esc(e.who)}</td><td>${esc(e.status)}</td><td>${esc(e.answer)}</td></tr>`).join("")}</table>
<script>setTimeout(()=>window.print(),400)</script></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}
