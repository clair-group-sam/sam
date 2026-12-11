/* PRJ · the aircraft a project is about, read from its title and summary when the project settings are empty (pure, tested). */
const MODELS: [RegExp, string][] = [
  [/\bGlobal\s*(?:Express|XRS|6000|6500)\b/i, "BD-700-1A10"], [/\bGlobal\s*(?:5000|5500)\b/i, "BD-700-1A11"], [/\bGlobal\s*(?:7500|8000)\b/i, "BD-700-2A12"],
  [/\bChallenger\s*350\b/i, "BD-100-1A10"], [/\bChallenger\s*650\b/i, "CL-600-2B16"], [/\b(?:Citation\s*)?Latitude\b/i, "680A"], [/\b(?:Citation\s*)?Mustang\b/i, "510"],
  [/\bFalcon\s*7X\b/i, "Falcon 7X"], [/\bFalcon\s*8X\b/i, "Falcon 8X"], [/\bFalcon\s*900\s*LX\b/i, "Falcon 900EX"], [/\bPhenom\s*300\b/i, "EMB-505"],
];
// registration: a national prefix and its letters, e.g. T7-AVG, 9H-SOC, F-HASJ, G-ABCD, N123AB
const REG = /\b((?:T7|9H|HB|OE|OK|SP|EI|LX|OO|PH|D|F|G|I|M|VP|VQ|2|C|N)-?[A-Z0-9]{3,5})\b/;
const KNOWN_PREFIX = /^(T7|9H|HB|OE|OK|SP|EI|LX|OO|PH|VP|VQ)-[A-Z0-9]{3}$|^(D|F|G|I|M|C|2)-[A-Z]{4}$|^N\d{1,5}[A-Z]{0,2}$/;
export function guessPivot(text: string): { aircraft_type?: string; aircraft_reg?: string } {
  const out: { aircraft_type?: string; aircraft_reg?: string } = {};
  const model = text.match(/\b(BD-\d{3}-\d[A-Z]\d{2}|CL-600-\d[A-Z]\d{2}|EMB-\d{3})\b/)?.[1] ?? MODELS.find(([re]) => re.test(text))?.[1];
  if (model) out.aircraft_type = model;
  for (const m of text.matchAll(new RegExp(REG, "g"))) { if (KNOWN_PREFIX.test(m[1])) { out.aircraft_reg = m[1]; break; } }
  return out;
}
