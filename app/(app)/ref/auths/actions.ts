"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isCmm } from "@/lib/revisions";
import { fail } from "@/lib/fail";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const pairs = (t: string) => Object.fromEntries(t.split(/\n+/).map((l) => l.split(/\s*[=:]\s*/)).filter((x) => x.length >= 2 && x[0] && x[1]).map(([k, ...v]) => [k.trim(), v.join(":").trim()]));
/** 12/12 · how an authority receives an application (Compliance and the super admin). */
export async function saveAuthority(fd: FormData) {
  const s = await getSession(); if (!s || !(isCmm(s) || s.superadmin)) fail("Reserved to Compliance.");
  const code = str(fd, "code").toUpperCase(); if (!/^[A-Z][A-Z0-9-]{1,15}$/.test(code)) fail("A short code, e.g. SMAR.");
  const channel = str(fd, "channel"); if (!["portal", "email", "post"].includes(channel)) fail("Portal, e-mail or post.");
  const row = { code, name: str(fd, "name") || code, channel, portal_name: str(fd, "portal_name") || null, portal_url: str(fd, "portal_url") || null, email_to: str(fd, "email_to") || null,
    email_cc: str(fd, "email_cc").split(/[,;\s]+/).filter((x) => x.includes("@")), contact_name: str(fd, "contact_name") || null, form_emails: pairs(str(fd, "form_emails")), skills: pairs(str(fd, "skills")), notes: str(fd, "notes") || null, updated_at: new Date().toISOString() };
  const db = supabaseAdmin();
  const { data: before } = await db.from("authorities").select("*").eq("code", code).maybeSingle();
  const { error } = await db.from("authorities").upsert(row, { onConflict: "code" }); if (error) fail(error.message);
  await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: null, object_type: "authority", object_id: code, action: before ? "authority_saved" : "authority_added", before, after: row });
  revalidatePath("/ref/auths");
}
