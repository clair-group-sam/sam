// SAF-01 · constants shared with the browser (no server import here).
export const PHASES = ["Parked / ground", "Taxi", "Take-off", "Initial climb", "Climb", "Cruise", "Descent", "Approach", "Landing", "After landing", "Training / simulator", "Maintenance", "Not in flight"];

export type Precision = { key: string; label: string; type: "choice" | "text" | "time"; options?: string[] };
/** Used when the assistant is not reachable: the usual missing facts. */
export const DEFAULT_PRECISIONS: Precision[] = [
  { key: "time_utc", label: "Time of the event (UTC)", type: "time" },
  { key: "phase", label: "Phase of flight", type: "choice", options: PHASES },
  { key: "alert", label: "What made you notice it?", type: "text" },
  { key: "consequence", label: "Any consequence (damage, injury, delay, go-around…)?", type: "text" },
];

/** S12-11 · the precisions of a report as "question, answer": the question as it was asked when the report kept it (`_labels`),
 *  else the key in plain words. Technical keys (the Teams conversation, the labels themselves) are left out. */
export function precisionLines(c: Record<string, unknown> | null | undefined): [string, string][] {
  const o = c ?? {}; let labels: Record<string, string> = {};
  try { labels = typeof o._labels === "string" ? JSON.parse(o._labels) : {}; } catch { labels = {}; }
  return Object.entries(o).filter(([k]) => !k.startsWith("_") && k !== "teams_thread" && k !== "teams_messages").map(([k, v]) => {
    const plain = k.replace(/_/g, " ").replace(/\butc\b/i, "(UTC)").replace(/\batc\b/i, "ATC"); return [labels[k] ?? plain.charAt(0).toUpperCase() + plain.slice(1), String(v)];
  });
}
