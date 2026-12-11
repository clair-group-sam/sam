import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
// The S.A.M. app registration in Entra ID (Arthur Boutin, 20/10). Used by the sign-in, the Teams bot and the application-level Graph calls.
// Personal Microsoft token: only the super admin's, for e-mail drafts (11/12/2026); calendar and chats went with Morning coffee (20/11).
// These ids are not secrets: the env vars win only when they are well-formed GUIDs, so a mistyped value in Vercel cannot break the connection.
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CLIENT_ID = GUID.test((process.env.GRAPH_CLIENT_ID ?? "").trim()) ? process.env.GRAPH_CLIENT_ID!.trim() : "f5834b34-2908-4ab2-a5ae-0673d98c7752";
export const TENANT_ID = GUID.test((process.env.GRAPH_TENANT_ID ?? "").trim()) ? process.env.GRAPH_TENANT_ID!.trim() : "e5ea6d43-2b89-4845-899c-a8240c5099d1";
/** Scopes asked at sign-in (Supabase Azure provider). Keep in step with app/login/page.tsx.
 *  11/12/2026 (Guillaume) · Mail.ReadWrite back, for one use only: e-mail DRAFTS to the authorities without a portal, in the mailbox of
 *  the super admin. Nothing is read, moved or sent; the token of the others is not kept. */
export const SIGNIN_SCOPES = "openid profile email offline_access User.Read Mail.ReadWrite";
export const GRAPH_SCOPES = "https://graph.microsoft.com/Mail.ReadWrite offline_access";

export const graphConfigured = () => !!process.env.GRAPH_CLIENT_SECRET;
const key = () => createHash("sha256").update((process.env.SAM_TOKEN_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "") + ":sam-graph-tokens").digest();
function seal(plain: string): string { const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", key(), iv); const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]); return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join("."); }
function unseal(sealed: string): string { const [iv, tag, enc] = sealed.split(".").map((x) => Buffer.from(x, "base64")); const d = createDecipheriv("aes-256-gcm", key(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(enc), d.final()]).toString("utf8"); }
type Stored = { r?: string; a?: string; exp?: number };
const read = (sealed: string): Stored => JSON.parse(unseal(sealed)) as Stored;
/** Keeps the refresh token (and the access token of the sign-in, valid about an hour) of one person. */
export async function saveTokens(personId: string, t: { refresh?: string | null; access?: string | null; expiresIn?: number }) {
  const db = supabaseAdmin();
  const { data } = await db.from("graph_tokens").select("refresh_enc").eq("person_id", personId).maybeSingle();
  const prev: Stored = data ? (() => { try { return read((data as { refresh_enc: string }).refresh_enc); } catch { return {}; } })() : {};
  const next: Stored = { r: t.refresh || prev.r, a: t.access || prev.a, exp: t.access ? Date.now() + (t.expiresIn ?? 3000) * 1000 : prev.exp };
  await db.from("graph_tokens").upsert({ person_id: personId, refresh_enc: seal(JSON.stringify(next)), updated_at: new Date().toISOString() }, { onConflict: "person_id" });
}
export async function hasMailbox(personId: string): Promise<boolean> {
  if (!graphConfigured()) return false;
  const { data } = await supabaseAdmin().from("graph_tokens").select("person_id").eq("person_id", personId).maybeSingle();
  return !!data;
}
/** A fresh access token for this person (the rotated refresh token is stored back). */
export async function userToken(personId: string): Promise<string> {
  if (!graphConfigured()) throw new Error("Microsoft Graph is not configured in Vercel (GRAPH_CLIENT_SECRET).");
  const db = supabaseAdmin();
  const { data } = await db.from("graph_tokens").select("refresh_enc").eq("person_id", personId).maybeSingle();
  if (!data) throw new Error("Your mailbox is not connected yet: sign out of S.A.M. and sign in again.");
  const st = read((data as { refresh_enc: string }).refresh_enc);
  if (st.a && st.exp && st.exp - Date.now() > 120_000) return st.a;
  if (!st.r) throw new Error("Microsoft session expired: sign out of S.A.M. and sign in again.");
  const body = new URLSearchParams({ client_id: CLIENT_ID, client_secret: process.env.GRAPH_CLIENT_SECRET!.trim(), grant_type: "refresh_token", refresh_token: st.r, scope: GRAPH_SCOPES });
  const r = await fetch(`https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`, { method: "POST", body });
  const j = (await r.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!j.access_token) {
    const detail = (j.error_description ?? "").split("\n")[0].replace(/Trace ID.*$/i, "").trim();
    const dead = j.error === "invalid_grant";
    if (dead) await db.from("graph_tokens").delete().eq("person_id", personId);
    throw new Error(dead ? "Microsoft session expired: sign out of S.A.M. and sign in again." : `Microsoft refused (${j.error ?? r.status}${detail ? ": " + detail.slice(0, 200) : ""}).`);
  }
  await saveTokens(personId, { refresh: j.refresh_token, access: j.access_token, expiresIn: j.expires_in });
  return j.access_token;
}
