"use client";
import { useState } from "react";
import { draftChangeSummary, saveChangeSummary } from "@/app/(app)/docs/manual/[id]/actions";
import { Icon } from "@/lib/icons";
import SamBusy from "@/components/SamBusy";

/** DOC-17 · the summary the readers see at the top of "What changed": drafted by S.A.M. from the revised passages, read and saved by
 *  the owner of the manual or Compliance. */
export default function ChangeSummary({ revisionId, initial }: { revisionId: string; initial: string }) {
  const [text, setText] = useState(initial); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  async function draft() {
    if (busy) return; setBusy(true); setMsg("");
    const r = await draftChangeSummary(revisionId); setBusy(false);
    if (!r.ok) { setMsg(r.error); return; }
    setText(r.summary); setMsg(`Drafted from the revised passages of ${r.chapters} chapter${r.chapters === 1 ? "" : "s"}: read it, correct it, then save. Readers see nothing until you save.`);
  }
  return (
    <form action={saveChangeSummary} className="chgsum-edit"><input type="hidden" name="revision_id" value={revisionId} />
      <label className="block"><span className="mini">Summary for the readers: what changes for them, in a few lines</span>
        <textarea name="summary" className="inp" rows={Math.min(12, Math.max(4, text.split("\n").length + 1))} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <button type="button" className="btn" onClick={draft} disabled={busy}>{busy ? <><SamBusy />S.A.M. is reading the changes…</> : <><Icon name="bulb" size={14} /> Draft it with S.A.M.</>}</button>
        <button type="submit" className="btn primary" disabled={busy}>Save</button>
        <span className="mini">{msg}</span>
      </div>
    </form>
  );
}
