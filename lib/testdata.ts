/**
 * FB-024 · Test data lives next to real data on sam-dev (projects "test addition", manual "TEST OM", aircraft 9HTEST…).
 * Until a proper flag exists, an object whose title / code / registration starts with "test" is treated as test data:
 * it keeps working, but it is labelled, and it is left out of the counters people read at a glance.
 */
// S13-01 (18/12) · the word must OPEN the title ("TEST S13 - …", "test addition", "9HTEST"), possibly after the reference a task
// puts in front ("2026-006, TEST S13 - …", "Answer FND-ASJMT-2026-079 — TEST …"). A real object that merely contains the word
// ("… phase de test de 6 mois", "Operational Evaluation Test") is no longer taken for test data.
const RE = /^\W*(?:(?:[A-Za-z]+\s+){0,2}(?=[-A-Za-z0-9]*\d{3})[-A-Za-z0-9]+\s*[,—–:-]\s*)?(?:[0-9][a-z]-?)?test(?:ing)?(?![a-z])/i;
export function isTestData(...fields: (string | null | undefined)[]): boolean {
  return fields.some((f) => !!f && RE.test(f));
}
export const TEST_PILL_TITLE = "Test data — left out of the counters";
