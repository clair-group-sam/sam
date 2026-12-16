/* 16/12/2026 (Guillaume) · what can be done with a project, the same in the list of projects (« ⋯ ») and on the page of the project
 * (« Actions ▾ »). What changes the project is held to confirm (« Hold to … »): put on hold, close, cancel, delete. Resume and open
 * again are plain buttons (nothing is lost). Owner or CMM: on hold, resume, close, new project from this one; CMM: save as template;
 * super admin: cancel, delete. */
import HoldButton from "@/components/HoldButton";
import Lazy from "@/components/Lazy";
import { cancelProject, closeProject, deleteProject, duplicateProject, holdProject, pushToTemplate, resumeProject } from "@/app/(app)/proj/boards/actions";

export type PA = { id: string; title: string; status: string; template_code: string | null; reg: string | null };
export default function ProjectActions({ p, mayEdit, cmm, superadmin, openTasks, today }: { p: PA; mayEdit: boolean; cmm: boolean; superadmin: boolean; openTasks: number; today: string }) {
  const live = p.status === "open" || p.status === "on_hold";
  const Row = ({ text, children }: { text: React.ReactNode; children: React.ReactNode }) => <div className="parow"><span className="mini">{text}</span><span className="paact">{children}</span></div>;
  return (
    <div className="morepanel paspanel">
      {mayEdit && p.status === "open" && <form><input type="hidden" name="id" value={p.id} /><Row text="Put on hold: nothing changes, its dates stop being chased."><HoldButton formAction={holdProject} tone="navy" question={`Put « ${p.title} » on hold?`} done="…">Hold to put on hold</HoldButton></Row></form>}
      {mayEdit && p.status === "on_hold" && <form action={resumeProject}><input type="hidden" name="id" value={p.id} /><Row text="On hold since it was paused."><button className="btn sm primary" type="submit">Resume</button></Row></form>}
      {mayEdit && live && <form><input type="hidden" name="id" value={p.id} /><Row text={<>Close: {openTasks} task{openTasks === 1 ? "" : "s"} still open; S.A.M. drafts the lessons learned. It can be opened again.</>}><HoldButton formAction={closeProject} tone="navy" question={`Close « ${p.title} »?`} done="Closing…">Hold to close</HoldButton></Row></form>}
      {mayEdit && p.status === "closed" && <form action={resumeProject}><input type="hidden" name="id" value={p.id} /><Row text="Closed."><button className="btn sm" type="submit">Open again</button></Row></form>}
      {mayEdit && <Lazy className="mgrp" summary={<span className="mini underline">New project from this one…</span>}><form action={duplicateProject} className="grid gap-1 mt-1"><input type="hidden" name="id" value={p.id} />
        <span className="mini">Same tasks, forms, posts, durations and dependencies; everything To do, without dates, answers, documents nor exchanges.</span>
        <input name="title" className="inp" required defaultValue={`${p.title} (copy)`} />
        <div className="flex gap-2"><input name="reg" className="inp mono" placeholder={`Registration (was ${p.reg ?? "none"})`} /><input type="date" name="started_at" className="inp" defaultValue={today} /></div>
        <div><button className="btn sm primary" type="submit">Create the new project</button></div></form></Lazy>}
      {cmm && <Lazy className="mgrp" summary={<span className="mini underline">Save as template…</span>}><div className="grid gap-1 mt-1">
        <span className="mini">The project as it ran (tasks, posts, real durations, dependencies, forms) becomes the starting point of the next ones.</span>
        {p.template_code && <form action={pushToTemplate}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="mode" value="update" /><button className="btn sm" type="submit">Update template {p.template_code}</button></form>}
        <form action={pushToTemplate} className="flex gap-2 items-end flex-wrap"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="mode" value="new" /><input name="code" className="inp mono" style={{ width: 120 }} placeholder="NEW-CODE" required /><input name="name" className="inp" style={{ flex: 1 }} placeholder="Name" /><button className="btn sm" type="submit">Save as new template</button></form>
      </div></Lazy>}
      {superadmin && live && <form className="mgrp"><input type="hidden" name="id" value={p.id} /><Row text="Cancel: kept in the list, greyed, with its history; its CAA files in preparation go on standby."><HoldButton formAction={cancelProject} question={`Cancel « ${p.title} »?`} done="Cancelling…">Hold to cancel</HoldButton></Row><input name="reason" className="inp" placeholder="Why it is cancelled (optional)" /></form>}
      {superadmin && <form className="mgrp"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="confirm" value="on" /><Row text="Delete for good: tasks, documents, exchanges and history are lost. CAA files opened from it are kept, on standby."><HoldButton formAction={deleteProject} question={`Delete « ${p.title} » and all its data for good?`} done="Deleting…">Hold to delete</HoldButton></Row></form>}
      {!mayEdit && !superadmin && <span className="mini">Only the owner of the project, the CMM or the super admin can change it.</span>}
    </div>
  );
}
