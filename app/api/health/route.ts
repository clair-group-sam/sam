// 14/12 · `build` lets an open page know that S.A.M. was deployed again since it was loaded (components/ActionGuard.tsx)
export const dynamic = "force-dynamic";
export const GET = () => Response.json({ ok: true, app: "sam", at: new Date().toISOString(), build: process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local" }, { headers: { "cache-control": "no-store" } });
