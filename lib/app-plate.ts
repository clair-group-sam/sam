/* PRJ · how an application of a project is named and to whom it goes. Pure functions (no import): tested in tests/.
 * One application = one official form, with its official name. Several form numbers before the colon ("SM 09, SM 76A, SM 100: …")
 * are shown together on the plate. */
const CODE = String.raw`(?:[A-Z][A-Za-z]{0,7}[ ./-]?)?(?:[A-Z]{1,6}[ ./-]?)?\d[\w./-]{0,9}`;
const PLATE = new RegExp(String.raw`^\s*(?:(?:Form|Formulaire|Cerfa|CERFA)\s+)?(${CODE}(?:\s*(?:,|/|&|and)\s*${CODE})*)\s*[:,–—-]\s+(\S[\s\S]*)$`);
/** "Form SM 113: Application for…" gives the plate "SM 113" and the name; without a form number the plate is the fallback. */
export function plateOf(title: string, fallback: string): { plate: string; name: string } {
  const m = title.match(PLATE);
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  if (!m) return { plate: fallback, name: title };
  const codes = m[1].split(/\s*(?:,|\/|&|\band\b)\s*/).map((x) => x.trim()).filter(Boolean);
  if (codes.some((c) => c.length > 12) || codes.length > 6) return { plate: fallback, name: title }; // 16/12 · SM 04, 05, 06, 30, 138 filed together
  return { plate: codes.join(" · "), name: cap(m[2].trim()) };
}
/** The authority an application goes to: the one chosen by hand on the form, else its form number (SM xx = San Marino CAA; CAD xxx, CAME, SPA = TM-CAD), then the
 *  authority the text names, then the one recorded on the file, then the entity's own. */
export function authorityOf(a: { title: string; detail?: string | null; link_ref?: string | null; authority?: string | null }, recorded?: string | null, entityDefault?: string | null): string {
  if (a.authority && a.authority.trim()) return a.authority.trim(); // 16/12 · chosen by hand on the form (« Edit the form »): it wins
  const plate = plateOf(a.title, "").plate;
  if (/^SM\b/i.test(plate)) return "SMAR";
  if (/^(CAD\b|CAME\b|SPA\b|TM\b)/i.test(plate)) return "TM-CAD";
  if (/^(Cerfa|DSAC|OSAC)/i.test(plate)) return /OSAC/i.test(plate) ? "OSAC" : "DSAC";
  const t = `${a.title} ${a.detail ?? ""}`;
  if (/\bSMAR\b|San Marino/i.test(a.title)) return "SMAR";
  const named = t.match(/\b(TM-?CAD|Transport Malta|DSAC|OSAC|EASA|FAA|UK CAA|SMAR|San Marino CAA)\b/i)?.[1];
  if (named) return /malta|tm-?cad/i.test(named) ? "TM-CAD" : /san marino|smar/i.test(named) ? "SMAR" : named.toUpperCase();
  return recorded || entityDefault || "Authority";
}
