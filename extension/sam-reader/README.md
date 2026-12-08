# S.A.M. Reader (Chrome extension)

Lets the « Read the portals » button of S.A.M. (Projects › CAA applications) read TMCAD — and METEOR next — in your own signed-in
Chrome session. Read-only: GET requests to the portal's pages, nothing clicked, saved or sent on the portal. No password is stored
or typed by the extension: if a portal shows its sign-in page, S.A.M. asks you to sign in and click again.

Install (once per computer, for the people allowed to read the portals):
1. Chrome › `chrome://extensions` › turn on « Developer mode ».
2. « Load unpacked » › choose this folder (`extension/sam-reader` of the S.A.M. repository).
3. Reload the S.A.M. tab: the button says « Read the portals ».

## ↑ Prepare on METEOR (0.3.0, 08/12/2026)
Compliance › Findings › Civil aviation findings › « ↑ Prepare on METEOR » (CMM and deputy only). S.A.M. sends our answer (root cause of the
last round, corrective actions linked to the finding); the extension opens the constatation in the METEOR tab and shows a S.A.M. panel.
Each « Fill » opens METEOR's own form (« Modifier l'analyse des causes », « Ajouter » an action: date, mise en œuvre oui / non, description,
explications) and types our text. The extension never clicks Sauvegarder, Répondre or Envoyer: the person checks and saves on METEOR.
Actions already on the portal (same description) are shown « already on METEOR ». TMCAD (tmcad.centrik.net) comes next.
After an update: chrome://extensions › S.A.M. Reader › ↻.
