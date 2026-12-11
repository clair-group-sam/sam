"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { createDraft } from "@/lib/mail-draft";

/** 11/12 · super admin: a test draft in his own Outlook (Drafts), never sent, to check the right before using it for the SMAR. */
export async function testMailDraft() {
  const s = await getSession(); if (!s?.superadmin || !s.person) return;
  const db = supabaseAdmin();
  try {
    const d = await createDraft(s.person.id, { to: [s.email], subject: "S.A.M. test draft (not sent)", html: "<p>This draft was created by S.A.M. to check that it can prepare e-mails to the authorities in your mailbox. It was not sent. You can delete it.</p>" });
    await db.from("audit_log").insert({ actor: s.person.id, entity: null, object_type: "mail_draft", object_id: s.person.id, action: "mail_draft_test", after: { status: "ok", id: d.id.slice(0, 12) } });
  } catch (e) {
    await db.from("audit_log").insert({ actor: s.person.id, entity: null, object_type: "mail_draft", object_id: s.person.id, action: "mail_draft_test", after: { status: "error", error: e instanceof Error ? e.message.slice(0, 300) : "failed" } });
  }
  revalidatePath("/set/integ");
}
