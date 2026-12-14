"use client";
import { actionResult } from "@/lib/build-guard";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SamBusy from "@/components/SamBusy";
import { readProjectFileText, removeProjectFile, uploadProjectFiles } from "@/app/(app)/proj/boards/file-actions";

/* PRJ-05 (10/12, Guillaume) · the folder of documents of a project: every document of the project in one list (those put here and
 * those attached to a task), several put at once, the text of each PDF or photo read by S.A.M. (scans included) so that the folder
 * can be searched. */
export type PFile = { id: string; name: string; path: string | null; size: number | null; at: string; task: string | null; status: "done" | "partial" | "failed" | null; note: string | null; text: string; readable: boolean };
const fr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const kb = (n: number | null) => (n === null ? "" : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function ProjectFiles({ id, entity, files, mayEdit }: { id: string; entity: string; files: PFile[]; mayEdit: boolean }) {
  const router = useRouter(); const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(""); const [busy, setBusy] = useState<string>(""); const [err, setErr] = useState(""); const [open, setOpen] = useState<string>("");
  const found = useMemo(() => {
    const w = fold(q.trim()); if (w.length < 2) return files.map((f) => ({ f, hit: "" }));
    return files.flatMap((f) => { if (fold(f.name).includes(w)) return [{ f, hit: "" }]; const t = fold(f.text); const i = t.indexOf(w); if (i < 0) return [];
      const a = Math.max(0, i - 70), b = Math.min(f.text.length, i + w.length + 90); return [{ f, hit: `${a ? "…" : ""}${f.text.slice(a, b).replace(/\s+/g, " ")}${b < f.text.length ? "…" : ""}` }]; });
  }, [q, files]);
  async function read(ids: string[]) {
    for (const fid of ids) { setBusy(fid); const r = actionResult(await readProjectFileText(id, fid).catch(() => ({ ok: false as const, error: "The reading took too long. Try again." })), "Not read"); if (!r.ok) setErr(r.error); }
    setBusy(""); router.refresh();
  }
  async function put(list: FileList | null) {
    if (!list?.length) return; setErr(""); setBusy("upload");
    const fd = new FormData(); fd.set("id", id); for (const f of Array.from(list)) fd.append("file", f);
    const r = actionResult(await uploadProjectFiles(fd).catch(() => ({ ok: false as const, error: "Not sent: the documents are too large together (10 MB at most per sending)." })), "Not sent");
    if (input.current) input.current.value = "";
    if (!r.ok) { setErr(r.error); setBusy(""); return; }
    router.refresh(); await read(r.ids);
  }
  async function remove(fid: string, name: string) { if (!window.confirm(`Remove ${name} from the project? The file is deleted.`)) return; setBusy(fid); const r = actionResult(await removeProjectFile(id, fid).catch(() => undefined), "Not removed"); if (!r.ok) setErr(("error" in r && r.error) || "Not removed."); setBusy(""); router.refresh(); }
  // 14/12 (Guillaume) · working documents pile up fast: the folder folds, closed by default; the choice is kept on this browser
  const [shown, setShown] = useState(false);
  useEffect(() => { try { if (localStorage.getItem(`sam.pfiles.${id}`) === "1") setShown(true); } catch { /* no storage */ } }, [id]);
  const toggle = (v: boolean) => { setShown(v); try { localStorage.setItem(`sam.pfiles.${id}`, v ? "1" : "0"); } catch { /* no storage */ } };
  const toRead = files.filter((f) => f.readable && !f.status).map((f) => f.id);
  const tag = (f: PFile) => f.status === "done" ? <span className="pill green">text read</span> : f.status === "partial" ? <span className="pill amber" title={f.note ?? ""}>text partly read</span> : f.status === "failed" ? <span className="pill red" title={f.note ?? ""}>not read</span> : f.readable ? <span className="pill">text not read</span> : null;
  return (
    <details className="card mb-4 pfiles" open={shown || !!busy || !!err} onToggle={(e) => { const v = (e.target as HTMLDetailsElement).open; if (v !== shown && !busy && !err) toggle(v); }}>
      <summary className="ch" style={{ flexWrap: "wrap", gap: 8, cursor: "pointer", listStyle: "none" }}><span><span className="pfchev" aria-hidden>▸</span> <b>Documents of the project</b> <span className="mini">{files.length} document{files.length === 1 ? "" : "s"}, those attached to a task included</span></span>
        <span className="flex items-center gap-2" style={{ flexWrap: "wrap" }}>
          {mayEdit && <><input ref={input} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.msg,.eml,.txt,.zip" style={{ display: "none" }} onChange={(e) => put(e.target.files)} />
            <button type="button" className="btn primary" disabled={!!busy} onClick={(e) => { e.preventDefault(); input.current?.click(); }}>{busy === "upload" ? "Sending…" : "+ Add documents"}</button></>}
        </span></summary>
      <div className="cb" style={{ padding: 0 }}>
        {files.length > 0 && <div style={{ padding: "8px 16px 0" }}><input className="inp" style={{ width: 280, maxWidth: "100%" }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the names and the text" aria-label="Search the documents" /></div>}
        {err && <p className="mini red" role="alert" style={{ padding: "8px 16px" }}>{err}</p>}
        {busy && busy !== "upload" && <div className="samwait" role="status" style={{ margin: "8px 16px" }}><SamBusy entity={entity} /><span><b>S.A.M. reads {files.find((f) => f.id === busy)?.name ?? "the document"}.</b><span className="mini block">Scanned pages included; up to a minute for a long document. Keep this page open.</span></span></div>}
        {!files.length ? <p className="mini" style={{ padding: "12px 16px" }}>No document yet. {mayEdit ? "Add the contracts, letters, forms and evidence of the project here; PDF files and photos are read, scans included, so that their text can be searched." : ""}</p> :
          !found.length ? <p className="mini" style={{ padding: "12px 16px" }}>Nothing found for “{q}”.</p> :
          <table className="tbl"><thead><tr><th>Document</th><th>Task</th><th style={{ width: 150 }}>Text</th><th style={{ width: 110 }}>Added</th>{mayEdit && <th style={{ width: 32 }} />}</tr></thead><tbody>
            {found.map(({ f, hit }) => <tr key={f.id}>
              <td>{f.path ? <a className="underline" href={`/api/files/${f.path}`} target="_blank" rel="noreferrer"><b>{f.name}</b></a> : <><b>{f.name}</b> <span className="mini">(on the server)</span></>} <span className="mini">{kb(f.size)}</span>
                {hit && <div className="mini" style={{ marginTop: 2 }}>{hit}</div>}
                {f.text && <details open={open === f.id} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open ? f.id : open === f.id ? "" : open)}><summary className="mini underline" style={{ cursor: "pointer" }}>Show the text ({f.text.length.toLocaleString("en-GB")} characters)</summary>
                  <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: 13, maxHeight: 360, overflowY: "auto", background: "var(--field)", padding: 10, borderRadius: "var(--r)", marginTop: 6 }}>{f.text}</pre></details>}</td>
              <td className="mini">{f.task ?? <span>Project</span>}</td>
              <td>{tag(f)}{f.readable && f.path && (f.status !== "done") && <button type="button" className="linkbtn mini" style={{ display: "block" }} disabled={!!busy} onClick={() => read([f.id])}>{f.status ? "read again" : "read the text"}</button>}{f.note && f.status !== "done" && <div className="mini">{f.note}</div>}</td>
              <td className="mini">{fr(f.at)}</td>
              {mayEdit && <td><button type="button" className="pfx" disabled={!!busy} onClick={() => remove(f.id, f.name)} title={`Remove ${f.name}`} aria-label={`Remove ${f.name}`}>×</button></td>}
            </tr>)}
          </tbody></table>}
        {toRead.length > 1 && !busy && <div style={{ padding: "8px 16px" }}><button type="button" className="btn sm" onClick={() => read(toRead)}>Read the text of the {toRead.length} documents not read yet</button></div>}
      </div>
    </details>
  );
}
