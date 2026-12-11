/* 11/12/2026 (Guillaume) · an e-mail DRAFT in the mailbox of the person (Outlook › Drafts), for the authorities without a portal.
 * S.A.M. never sends: the person opens the draft, reads it and sends it. Microsoft Graph, delegated Mail.ReadWrite. */
import { userToken } from "@/lib/msgraph-user";

export type DraftAttachment = { name: string; contentType: string; bytes: Buffer };
const addr = (a: string) => ({ emailAddress: { address: a.trim() } });
const list = (v: string[] | undefined) => [...new Set((v ?? []).map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))];

export async function createDraft(personId: string, m: { to: string[]; cc?: string[]; subject: string; html: string; attachments?: DraftAttachment[] }): Promise<{ id: string; webLink: string | null; skipped: string[] }> {
  const token = await userToken(personId);
  const H = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const r = await fetch("https://graph.microsoft.com/v1.0/me/messages", { method: "POST", headers: H, body: JSON.stringify({ subject: m.subject, body: { contentType: "HTML", content: m.html }, toRecipients: list(m.to).map(addr), ccRecipients: list(m.cc).map(addr) }) });
  const j = (await r.json().catch(() => ({}))) as { id?: string; webLink?: string; error?: { message?: string } };
  if (!r.ok || !j.id) throw new Error(j.error?.message ?? `Outlook refused the draft (HTTP ${r.status}).`);
  const skipped: string[] = [];
  for (const a of m.attachments ?? []) {
    if (a.bytes.length > 3 * 1024 * 1024) { skipped.push(`${a.name} (over 3 MB: attach it in Outlook)`); continue; }
    const x = await fetch(`https://graph.microsoft.com/v1.0/me/messages/${j.id}/attachments`, { method: "POST", headers: H, body: JSON.stringify({ "@odata.type": "#microsoft.graph.fileAttachment", name: a.name, contentType: a.contentType, contentBytes: a.bytes.toString("base64") }) });
    if (!x.ok) skipped.push(`${a.name} (refused by Outlook)`);
  }
  return { id: j.id, webLink: j.webLink ?? null, skipped };
}
