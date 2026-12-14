/* 14/12 (Guillaume, T7-AVG) · a page left open while S.A.M. is deployed again calls actions of the old build: Next.js finds
 * them no more and the save is lost without a word (« Depends on », « Linked object », « Apply what is ticked » saved only at
 * the second try). The guard (components/ActionGuard.tsx) notes here that the build changed; forms and buttons then refuse to
 * send and say why, instead of failing silently. */
export const STALE_MSG = "S.A.M. was updated since this page was opened: reload the page, then save again. Nothing was saved.";
let stale = false;
export const markStale = () => { stale = true; };
export const isStale = () => stale;
/** The result of an action called from a client component: undefined (an action of an old build) is an explicit error. */
export function actionResult<T extends { ok: boolean }>(x: T | undefined | null, what = "It was not saved"): T | { ok: false; error: string } {
  if (x && typeof x === "object" && "ok" in x) return x;
  return { ok: false, error: isStale() ? STALE_MSG : `${what}: S.A.M. gave no answer. Reload the page and try again.` };
}
