/** 12/12 · the reference of a project task: <project code>-<number on 3 digits>, e.g. T7AVG-014 (pure, tested). */
export const taskRef = (code: string | null | undefined, num: number | null | undefined) => (code && num ? `${code}-${String(num).padStart(3, "0")}` : "");
