/* PRJ-05 (10/12/2026) · the text of a document put in S.A.M.: a PDF (typed or scanned) or a photo is read by Claude, page by page.
 * The document itself stays as it is; its text is kept beside it so that it can be searched. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { callClaude } from "@/lib/ai";

export const READABLE: Record<string, "document" | "image"> = { "application/pdf": "document", "image/png": "image", "image/jpeg": "image", "image/webp": "image", "image/gif": "image" };
export const mimeOf = (name: string, given?: string | null) => {
  if (given && READABLE[given]) return given;
  const e = name.toLowerCase().split(".").pop() ?? "";
  return ({ pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" } as Record<string, string>)[e] ?? given ?? "application/octet-stream";
};
const SYSTEM = `You transcribe documents for an aviation organisation's records. The document may be a typed PDF, a scan or a photo.
Output ONLY the text of the document, in its original language, without translating, correcting, summarising or commenting.
- Begin each page with a line "--- Page N ---".
- Keep the reading order, headings, numbering and lists. A table: one line per row, cells separated by " | ".
- Stamps, signatures and handwriting: transcribe what is legible; write [signature], [stamp] or [illegible] for what is not.
- A page with no text: write [no text on this page].`;

/** Reads the text of one stored file (bucket "evidence"). Returns what to store. */
export async function readText(db: SupabaseClient, f: { path: string | null; name: string; mime?: string | null }, who: { personId: string | null; entity: string }): Promise<{ text: string | null; status: "done" | "partial" | "failed"; note: string | null }> {
  if (!f.path?.startsWith("evidence/")) return { text: null, status: "failed", note: "The document is kept outside S.A.M.: there is nothing to read." };
  const mime = mimeOf(f.name, f.mime); const kind = READABLE[mime];
  if (!kind) return { text: null, status: "failed", note: "Only PDF files and photos (PNG, JPG) are read." };
  const { data, error } = await db.storage.from("evidence").download(f.path.slice(9));
  if (error || !data) return { text: null, status: "failed", note: "The file could not be opened." };
  const buf = Buffer.from(await data.arrayBuffer());
  if (buf.length > 30 * 1024 * 1024) return { text: null, status: "failed", note: "The file is larger than 30 MB: split it to have its text read." };
  try {
    const r = await callClaude({ agent: "ocr", personId: who.personId, entity: who.entity, system: SYSTEM, user: `Transcribe the document "${f.name}".`, maxTokens: 32000, attachments: [{ type: kind, mediaType: mime, b64: buf.toString("base64") }] });
    const text = r.text.trim();
    if (!text) return { text: null, status: "failed", note: "No text was found in the document." };
    const partial = r.stop === "max_tokens";
    return { text, status: partial ? "partial" : "done", note: partial ? "The document is long: its first pages only were read." : null };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return { text: null, status: "failed", note: /100 PDF pages|too many pages|page/i.test(m) ? "The PDF has more than 100 pages: split it to have its text read." : `Not read: ${m.slice(0, 200) || "the reading failed"}.` };
  }
}
