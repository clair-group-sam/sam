import { redirect } from "next/navigation";
import { after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { sweepTeams } from "@/lib/teams";
import Shell from "@/components/Shell";
import ActionGuard from "@/components/ActionGuard";
import { headers } from "next/headers";
import { getSession, isSuspended } from "@/lib/session";
import { mayOpen, ENTS4, subsFor } from "@/lib/nav";
import { menuBadges } from "@/lib/menu-badges";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect((await isSuspended()) ? "/login?suspended=1" : "/login");
  // FB-122 · a screen that is not in the menus of the profile is not opened by its address either
  const path = (await headers()).get("x-sam-path") ?? "";
  // a super admin who is not viewing as someone keeps every screen (they test the pages of the other profiles)
  if (path && !(session.superadmin && !session.viewAs) && !mayOpen(session.role, path) && path !== session.home) redirect(session.home);
  after(() => sweepTeams(supabaseAdmin())); // TMS-02 · tasks created by any action get their Teams card right after the page renders
  // 09/12 · coloured counts next to Findings, Occurrences and Actions (only for the roles that have those entries)
  const has = (m: string, x: string) => subsFor(session.role, m).some((y) => y.id === x);
  const ents = session.entity === "ALL" ? ENTS4.filter((e) => session.group || session.entities.includes(e)) : [session.entity];
  const badges = await menuBadges(supabaseAdmin(), ents, { find: has("comp", "find"), occ: has("safe", "reports"), acts: has("comp", "actions") || has("safe", "actions") || has("home", "actions") }).catch(() => ({}));
  return <Shell session={session} badges={badges}>{children}<ActionGuard build={process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local"} /></Shell>;
}
