import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { saveTokens } from "@/lib/msgraph-user";

/** OAuth return from Supabase (Entra ID). Exchanges the code, then refreshes the person row (scope from Entra groups when present). */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  if (code) {
    const sb = await supabaseServer();
    const { data } = await sb.auth.exchangeCodeForSession(code);
    const user = data?.user;
    if (user) {
      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      const custom = (meta.custom_claims ?? {}) as Record<string, unknown>;
      const app = (user.app_metadata ?? {}) as Record<string, unknown>;
      const groups = (custom.groups ?? meta.groups ?? app.groups ?? []) as string[];
      const name = (meta.full_name ?? meta.name ?? "") as string;
      try {
        await supabaseAdmin().rpc("touch_person", { p_auth_uid: user.id, p_email: user.email, p_name: name, p_groups: Array.isArray(groups) ? groups : [] });
      } catch { /* identity refresh is best effort; RLS still protects the data */ }
      // 11/12 · the super admin's Microsoft token is kept (encrypted) for e-mail drafts to the authorities; nobody else's is
      const refresh = data?.session?.provider_refresh_token, access = data?.session?.provider_token;
      if (refresh || access) {
        try {
          const { data: p } = await supabaseAdmin().from("people").select("id,sam_roles,roles").eq("auth_uid", user.id).maybeSingle();
          const P = p as { id: string; sam_roles?: string[] | null; roles?: string[] | null } | null;
          if (P && [...(P.sam_roles ?? []), ...(P.roles ?? [])].some((r) => String(r).split("@")[0] === "SUPERADMIN")) await saveTokens(P.id, { refresh, access, expiresIn: 3000 });
        } catch { /* the draft will ask to sign in again */ }
      }
    }
  }
  return NextResponse.redirect(new URL("/home", req.url));
}
