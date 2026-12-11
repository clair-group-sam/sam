/* 12/12/2026 (Guillaume) · « the third way »: S.A.M. prepares, the super admin's own Claude files (portal, with his skill) or drafts the
 * e-mail (Outlook, never sent). This is the brief S.A.M. hands over, ready to paste into Claude. Pure, tested in tests/. */
export type Authority = { code: string; name: string; channel: "portal" | "email" | "post"; portal_name: string | null; portal_url: string | null; email_to: string | null; email_cc: string[]; contact_name: string | null; form_emails: Record<string, string>; skills: Record<string, string>; notes: string | null };
export type BriefInput = { ref?: string; entityName: string; reg: string | null; aircraftType: string | null; project: string; plate: string; name: string; detail: string | null; typeCode: string | null;
  authority: Authority | null; authorityCode: string; prepared: { title: string; answer?: string | null }[]; documents: { name: string; url: string | null }[]; signer: { name: string; post: string } };
const FORM = /^[A-Z]{1,6} ?\d/;
export function addressesFor(a: Authority | null, plate: string): { to: string[]; cc: string[] } {
  if (!a) return { to: [], cc: [] };
  const codes = plate.split(/\s*·\s*/); const hit = codes.map((c) => a.form_emails?.[c] ?? a.form_emails?.[c.replace(/\s+/g, " ")]).find(Boolean);
  return { to: [hit ?? a.email_to].filter((x): x is string => !!x), cc: [...(a.email_cc ?? [])] };
}
export function subjectFor(i: Pick<BriefInput, "reg" | "plate" | "name">): string {
  return [i.reg, FORM.test(i.plate) ? `Form ${i.plate.split(/\s*·\s*/).join(", ")}` : null, i.name].filter(Boolean).join(" – ");
}
export function claudeBrief(i: BriefInput): string {
  const a = i.authority; const email = a?.channel === "email"; const { to, cc } = addressesFor(a, i.plate);
  const skill = a?.skills?.[i.typeCode ?? ""] ?? a?.skills?.["*"] ?? null;
  const docs = i.documents.length ? i.documents.map((d) => `- ${d.name}${d.url ? `: ${d.url}` : " (kept on the server: attach it by hand)"}`).join("\n") : "- none in S.A.M. yet: ask me before going on";
  const prep = i.prepared.length ? i.prepared.map((t) => `- ${t.title}${t.answer ? ` → ${t.answer}` : ""}`).join("\n") : "- nothing recorded";
  const head = `${i.ref ? `S.A.M. ${i.ref} · ` : ""}${i.entityName}${i.aircraftType || i.reg ? `, ${[i.aircraftType, i.reg].filter(Boolean).join(" ")}` : ""} · project « ${i.project} »`;
  if (email) {
    const body = [`Dear ${a?.contact_name ? a.contact_name : "Sir or Madam"},`, "",
      `On behalf of ${i.entityName}${i.reg ? `, operator of ${[i.aircraftType, i.reg].filter(Boolean).join(" ")}` : ""}, please find attached ${FORM.test(i.plate) ? `Form ${i.plate.split(/\s*·\s*/).join(", ")}` : "our application"} (${i.name}) with its supporting documents.`,
      i.detail ? i.detail : "", "", "We remain at your disposal for any further information.", "", "Kind regards,", i.signer.name, `${i.signer.post}, ${i.entityName}`].filter((x, k, arr) => !(x === "" && arr[k - 1] === "")).join("\n");
    return [`Prepare an e-mail DRAFT in my Outlook. Do NOT send it: I read it and send it myself.`, "",
      `To: ${to.join(", ") || "(no address in S.A.M.: ask me)"}`, `Cc: ${cc.join(", ") || "none"}`, `Subject: ${subjectFor(i)}`, "",
      `Body (English, keep it short; adjust only what is wrong):`, body, "",
      `Attach these documents (download them from S.A.M., I am signed in):`, docs, "",
      `Context (do not paste it in the e-mail): ${head}. Authority: ${a?.name ?? i.authorityCode}.${a?.notes ? ` ${a.notes}` : ""}`, `Prepared before: \n${prep}`, "",
      `When the draft is ready, give me its subject. After I have sent it, I click « I sent it » in S.A.M.`].join("\n");
  }
  return [`Prepare this application on ${a?.portal_name ?? i.authorityCode}${a?.portal_url ? ` (${a.portal_url})` : ""}${skill ? ` with my skill « ${skill} »` : ""}. Fill it and save it as a draft; NEVER click Submit / Envoyer: I check and submit myself.`, "",
    `Application: ${FORM.test(i.plate) ? `${i.plate} – ` : ""}${i.name}`, i.detail ? `What is asked: ${i.detail}` : "", "",
    `Documents to attach (download them from S.A.M., I am signed in):`, docs, "",
    `Context: ${head}. Authority: ${a?.name ?? i.authorityCode}.${a?.notes ? ` ${a.notes}` : ""}`, `Prepared before: \n${prep}`, "",
    `If the portal shows its sign-in page, stop and ask me to sign in. When the draft is saved, give me its reference. After I have submitted it, I click « I sent it » in S.A.M.`].filter((x) => x !== undefined).join("\n").replace(/\n{3,}/g, "\n\n");
}
