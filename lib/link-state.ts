/* 14/12 (Guillaume, T7-AVG) · S.A.M. never changes the status of a task: the link only says what it sees (pure; tested). */
export const NOT_STARTED = "draft open, task not started";
/** What the link says next to the task, from the state of the object and of the task (pure; tested). */
export function linkState(object: { done: boolean; state: string }, task: { status: string }): { state: string; tone: string; hint?: string } {
  if (object.done) return task.status === "done" || task.status === "not_needed" ? { state: object.state, tone: "green" } : { state: object.state, tone: "green", hint: "finished: mark the task done" };
  if (task.status === "todo") return { state: object.state === "draft" ? NOT_STARTED : `${object.state}, task not started`, tone: "amber", hint: "nobody started the task yet" };
  return { state: object.state, tone: "amber" };
}
