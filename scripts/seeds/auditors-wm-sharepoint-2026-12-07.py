#!/usr/bin/env python3
"""Builds supabase/migrations/20261207150000_auditor_accreditations.sql.
Sources read on 07/12/2026: Web Manuals ENR-CM-09 (ASTONJET (MT) Iss01 Rev04 18/02/2026, ASTONJET (FR) Iss01 Rev07 16/06/2025,
ASTONFLY Iss01 Rev01 23/09/2026), PRO-CM-04 (AJD Iss01 Rev00, ASF Iss01 Rev01), and the auditor files on SharePoint
(Management System › ASTONJET Ltd › PER › Compliance & Safety › Internal auditor ; ASTONJET SAS › 4 - Personnel Requirements › Auditor ;
ASTONFLY › ATO › 02 - Audits internes › Auditeurs (ENR-CM-09))."""
import json, sys

SP = "https://clairgroupteam.sharepoint.com/sites/msteams_14ba82-ManagementSystem/Documents%20partages/Management%20System/"
MT = SP + "ASTONJET%20Ltd%20(MT%20AOC)/PER%20-%20Personnel%20Requirements/Compliance%20%26%20Safety/Internal%20auditor/"
FR = SP + "ASTONJET%20SAS%20(FR%20AOC)/4%20-%20Personnel%20Requirements/Auditor/"
FLY = SP + "ASTONFLY/ATO/02%20-%20Audits%20internes/Auditeurs%20(ENR-CM-09)/"
def u(base, path): return base + path.replace(" ", "%20").replace("&", "%26")

def q(v):
    if v is None: return "null"
    if isinstance(v, (list, tuple)): return "array[" + ",".join(q(x) for x in v) + "]::text[]" if v else "'{}'::text[]"
    if isinstance(v, dict): return q(json.dumps(v, ensure_ascii=False)) + "::jsonb"
    return "'" + str(v).replace("'", "''") + "'"

def C(met, evidence=None, remark=None):
    d = {"met": met}
    if evidence: d["evidence"] = evidence
    if remark: d["remark"] = remark
    return d

AJD_LIST = "ENR-CM-09 Iss 01 Rev 04 (18/02/2026)"; ASJ_LIST = "ENR-CM-09 Iss 01 Rev 07 (16/06/2025)"; ASF_LIST = "ENR-CM-09 Iss 01 Rev 01 (23/09/2026)"
# people: key → (display name, People match patterns, external company)
P = {
 "GFE": ("Guillaume Fournié", ["%guillaume%", "%fourni%"], None),
 "PJS": ("Pierre-Franck Janssens", ["%pierre%", "%janssens%"], None),
 "ETA": ("Elizabeth Tabone", ["%elizabeth%", "%tabone%"], "Bizav"),
 "DFA": ("Dean Farrugia", ["%dean%", "%farrugia%"], "Bizav"),
 "SBR": ("Steve Bridgman", ["%steve%", "%bridgman%"], "Bizav"),
 "AKJ": ("Akrit Kalwar Jaiswal", ["%akrit%", "%jaiswal%"], None),
 "LRU": ("Loïc Rudelle", ["%rudelle%"], "Aero Services EI"),
 "DRU": ("Donato Russo", ["%donato%", "%russo%"], None),
}
AJD_SCOPE = ["OPS", "CAMO", "PART 145", "Management system"]
def ajd_scope(*yes): return {k: ("yes" if k in yes else "no") for k in AJD_SCOPE}

ACC = []  # (person, entity, kind, fields)
# ---------- ASTONJET LTD (ASJMT) — ENR-CM-09 Rev 04 + checklists (MT folder) ----------
ACC.append(("GFE", "ASJMT", "auditor", dict(domains=["OPS", "CAMO", "PART 145"], limitation="No management system", function="CMM/SM Auditor", external_org=None, training_date="2023-11-30", status="active", expiry_note="NIL (Postholder)",
  decision="yes", decided_on="2024-04-01", decided_by="Pierre-Franck Janssens (Deputy CMM)", list_ref=AJD_LIST, source_url=u(MT, "GFE.xlsx"),
  checklist={"criteria": {"auditor_training": C("yes", "SOFEMA (30/11/2023), approved external organisation"), "cm_sms": C("yes", "AIR FORMATION (12/11/2022), proven knowledge of CM"), "hf": C("yes", "AIR FORMATION (12/11/2022)"), "experience": C("yes", "Proof of experience"), "knowledge": C("yes", "OPS, CAMO, PART 145")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "PART 145": "yes"}, "scope": ajd_scope("OPS", "CAMO", "PART 145"), "limitations": "Does not audit the management system (CMM/SM postholder)."})))
ACC.append(("PJS", "ASJMT", "auditor", dict(domains=["OPS", "CAMO", "PART 145"], limitation="No management system", function="Deputy CMM/SM Auditor", external_org=None, training_date="2021-07-30", status="active", expiry_note="NIL",
  decision="yes", decided_on="2024-01-30", decided_by="Guillaume Fournié (CMM)", list_ref=AJD_LIST, source_url=u(MT, "PJS.xlsx"),
  checklist={"criteria": {"auditor_training": C("yes", "CEMAX Consultants, 28-30 July 2021 (approved external organisation)"), "cm_sms": C("yes", "Internal + proven knowledge of CM", "See MSM certificate and Competency Assessment"), "hf": C("yes"), "experience": C("yes", "Dual audit + proof of experience", "Auditor for Ryanair for 2,5 years, more than 90 audits"), "knowledge": C("yes", "OPS, CAMO, PART 145", "Experience for OPS, training and dual audit for CAMO and Part 145")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "PART 145": "yes"}, "scope": ajd_scope("OPS", "CAMO", "PART 145"), "limitations": "Cannot audit the management system (not independent)."})))
ACC.append(("ETA", "ASJMT", "auditor", dict(domains=["OPS", "CAMO", "Management system"], limitation=None, function="Subcontracted auditor", external_org="Bizav", training_date="2022-06-13", status="active", expiry_note="NA",
  decision="yes", decided_on="2025-02-03", decided_by="Guillaume Fournié (CMM)", list_ref=AJD_LIST, source_url=u(MT, "BIZAV/Elizabeth Tabone/Internal auditor checklist - Tabone.xlsx"),
  checklist={"third_party": {"name": "BIZAV", "contract": "Verified", "impartiality": "Verified"}, "criteria": {"auditor_training": C("yes", "BIZAV (13/06/2022)"), "cm_sms": C("yes", "LRTT Ltd (30/03/2025)"), "hf": C("yes", "LRTT Ltd (30/10/2024)"), "experience": C("yes", "Proof of experience"), "knowledge": C("yes", "OPS, CAMO, Management system")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "Management system": "yes"}, "scope": ajd_scope("OPS", "CAMO", "Management system")})))
ACC.append(("DFA", "ASJMT", "auditor", dict(domains=["OPS", "CAMO", "Management system"], limitation=None, function="Subcontracted auditor", external_org="Bizav", training_date="2025-08-21", status="active", expiry_note="NA",
  decision="yes", decided_on="2026-03-09", decided_by="Guillaume Fournié (CMM)", list_ref=AJD_LIST, source_url=u(MT, "BIZAV/Dean Farrugia/Internal auditor Farrugia.xlsx"),
  checklist={"third_party": {"name": "Bizav", "contract": "Verified", "impartiality": "Verified"}, "criteria": {"auditor_training": C("yes", "IOSA auditor training (21/08/2025), approved external organisation"), "cm_sms": C("yes", "Proven knowledge of CM"), "hf": C("yes", "Safety Training (plus Human Factors) Refresher, expires 09/02/2028", "Included in Safety training"), "experience": C("yes", "Proof of experience"), "knowledge": C("yes", "OPS, CAMO, Management system")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "PART 145": "na", "Management system": "yes"}, "scope": ajd_scope("OPS", "CAMO", "Management system")})))
ACC.append(("SBR", "ASJMT", "auditor", dict(domains=["OPS", "CAMO", "Management system"], limitation=None, function="Subcontracted auditor", external_org="Bizav", training_date="2022-06-03", status="withdrawn", expiry_note=None,
  decision="yes", decided_on="2025-02-03", decided_by="Guillaume Fournié (CMM)", list_ref=None, source_url=u(MT, "BIZAV/Steve Bridgman/Internal auditor checklist - Bridgman.xlsx"),
  note="Accredited 03/02/2025 but no longer on ENR-CM-09 Iss 01 Rev 04 (18/02/2026), replaced by Dean Farrugia: shown as withdrawn.",
  checklist={"third_party": {"name": "BIZAV", "contract": "Verified", "impartiality": "Verified"}, "criteria": {"auditor_training": C("yes", "BIZAV (13/06/2022)"), "cm_sms": C("yes", "SOFEMA (07/01/2024)"), "hf": C("yes", "SOFEMA (10/04/2024)"), "experience": C("yes", "Proof of experience"), "knowledge": C("yes", "OPS, CAMO, Management system")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "Management system": "yes"}, "scope": ajd_scope("OPS", "CAMO", "Management system")})))
ACC.append(("GFE", "ASJMT", "investigator", dict(domains=["OPS", "CAMO", "PART 145"], function="CMM/SM", training_date="2019-09-25", status="active", expiry_note="NIL (Postholder)", list_ref=AJD_LIST)))
ACC.append(("DRU", "ASJMT", "investigator", dict(domains=["OPS", "CAMO", "PART 145"], function="Deputy SM", training_date="2024-11-15", status="active", expiry_note="NIL", list_ref=AJD_LIST)))
# ---------- ASTONJET SAS (ASJFR) — ENR-CM-09 Rev 07 + checklists (FR folder) ----------
ACC.append(("GFE", "ASJFR", "auditor", dict(domains=["OPS", "CAMO", "PART 145"], limitation="No management system", function="CMM/SM Auditor", training_date="2023-11-30", status="active", expiry_note="NIL (Postholder)",
  decision="yes", decided_on="2024-04-01", decided_by="Pierre-Franck Janssens (Deputy CMM)", list_ref=ASJ_LIST, source_url=u(MT, "GFE.xlsx"),
  checklist={"criteria": {"auditor_training": C("yes", "SOFEMA (30/11/2023)"), "cm_sms": C("yes", "AIR FORMATION (12/11/2022)"), "hf": C("yes", "AIR FORMATION (12/11/2022)"), "experience": C("yes", "Proof of experience"), "knowledge": C("yes", "OPS, CAMO, PART 145")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "PART 145": "yes"}, "scope": ajd_scope("OPS", "CAMO", "PART 145"), "limitations": "Does not audit the management system (CMM/SM postholder)."})))
ACC.append(("PJS", "ASJFR", "auditor", dict(domains=["OPS", "CAMO", "PART 145"], limitation="No management system", function="Deputy CMM/SM Auditor", training_date="2021-07-30", status="active", expiry_note="NIL (Currently auditing)",
  decision="yes", decided_on="2024-01-30", decided_by="Guillaume Fournié (CMM)", list_ref=ASJ_LIST, source_url=u(MT, "PJS.xlsx"),
  checklist={"criteria": {"auditor_training": C("yes", "CEMAX Consultants, 28-30 July 2021"), "cm_sms": C("yes", "Sensibilisation au système de gestion ASTONJET (2024)"), "hf": C("yes"), "experience": C("yes", "Ryanair auditor 2,5 years, more than 90 audits"), "knowledge": C("yes", "OPS, CAMO (CAME training), PART 145")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "PART 145": "yes"}, "scope": ajd_scope("OPS", "CAMO", "PART 145"), "limitations": "Cannot audit the management system (not independent)."})))
ACC.append(("ETA", "ASJFR", "auditor", dict(domains=["OPS", "CAMO", "Management system"], function="Subcontracted auditor", external_org="Bizav", training_date="2022-06-13", status="active", expiry_note="NA",
  decision="yes", decided_on="2025-02-03", decided_by="Guillaume Fournié (CMM)", list_ref=ASJ_LIST, source_url=u(FR, "BIZAV/Elizabeth Tabone/Internal auditor checklist - Tabone.xlsx"),
  checklist={"third_party": {"name": "BIZAV", "contract": "Verified", "impartiality": "Verified"}, "criteria": {"auditor_training": C("yes", "BIZAV (13/06/2022)"), "cm_sms": C("yes", "LRTT Ltd (30/03/2025)"), "hf": C("yes", "LRTT Ltd (30/10/2024)"), "experience": C("yes", "Proof of experience"), "knowledge": C("yes", "OPS, CAMO, Management system")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "Management system": "yes"}, "scope": ajd_scope("OPS", "CAMO", "Management system")})))
ACC.append(("SBR", "ASJFR", "auditor", dict(domains=["OPS", "CAMO", "Management system"], function="Subcontracted auditor", external_org="Bizav", training_date="2022-06-03", status="active", expiry_note="NIL",
  decision="yes", decided_on="2025-02-03", decided_by="Guillaume Fournié (CMM)", list_ref=ASJ_LIST, source_url=u(FR, "BIZAV/Steve Bridgman/Internal auditor checklist - Bridgman.xlsx"),
  checklist={"third_party": {"name": "BIZAV", "contract": "Verified", "impartiality": "Verified"}, "criteria": {"auditor_training": C("yes", "BIZAV (13/06/2022)"), "cm_sms": C("yes", "SOFEMA (07/01/2024)"), "hf": C("yes", "SOFEMA (10/04/2024)"), "experience": C("yes", "Proof of experience"), "knowledge": C("yes", "OPS, CAMO, Management system")},
             "knowledge": {"OPS": "yes", "CAMO": "yes", "Management system": "yes"}, "scope": ajd_scope("OPS", "CAMO", "Management system")})))
ACC.append(("AKJ", "ASJFR", "auditor", dict(domains=["OPS", "Management system"], function="Deputy CMM/SM", training_date=None, status="in_qualification", expiry_note=None,
  decision=None, decided_on=None, decided_by=None, list_ref=None, source_url=u(FR, "AKR/Internal auditor checklist - Kalwar.xlsx"),
  note="Checklist started, not on ENR-CM-09 yet: auditor training due (Centrik), dual audit with the CMM to do, SMS recurrent expired 05/11/2026.",
  checklist={"criteria": {"auditor_training": C("", None, "TO DO - Centrik: Auditor training « Due ». Internal training by CMM (1 h) or external course, certificate to be filed"), "cm_sms": C("yes", "SMS initial 06/11/2024 (Centrik); Deputy CMM/SM ASJ & AJD", "SMS recurrent expired 05/11/2026 - to be renewed"), "hf": C("yes", "25/08/2025 (valid until 25/08/2027)", "Required for CAMO audits only (GM2 CAMO.A.305(g))"), "experience": C("", None, "TO DO - dual audit with CMM"), "knowledge": C("yes", "OPS (ENR-COMP-01 OPS 11/03/2026), Management system (Deputy CMM/SM)", "Independence: Deputy NPFO ASJ/AJD - may not audit flight operations he is responsible for")},
             "knowledge": {"OPS": "yes", "Management system": "yes"}, "scope": {}, "limitations": "May not audit flight operations he is responsible for (Deputy NPFO)."})))
ACC.append(("GFE", "ASJFR", "investigator", dict(domains=["OPS", "CAMO", "PART 145"], function="CMM/SM", training_date="2019-09-25", status="active", expiry_note="NIL (Postholder)", list_ref=ASJ_LIST)))
ACC.append(("DRU", "ASJFR", "investigator", dict(domains=["OPS", "CAMO", "PART 145"], function="Deputy SM", training_date="2024-11-15", status="active", expiry_note="NIL", list_ref=ASJ_LIST)))
# ---------- ASTONFLY (ASFFR) — ENR-CM-09 Rev 01 + accreditation sheets (ASF folder) ----------
ASF_SCOPE = ["ATO-ORG", "ATO-SG", "ATO-NCO", "FSTD-ORG", "FSTD-ENT", "SUB"]
ACC.append(("GFE", "ASFFR", "auditor", dict(domains=["ATO", "FSTD"], limitation="Does not audit Compliance Monitoring and Safety Management (CMM/SM function)", function="Auditor", training_date="2018-07-02", status="active", expiry_note="NIL (Postholder)",
  decision="yes", decided_on="2023-02-09", decided_by="DSAC acceptance of the CMM-SM nomination", list_ref=ASF_LIST, source_url=u(FLY, "Fournie Guillaume - CMM (interne)/Fournie - 2023-02-09 Nomination CMM-SM.pdf"),
  note="No PRO-CM-04 accreditation sheet in the ASF file: the DSAC acceptance of the CMM-SM nomination stands as attestation (FDGATO6).",
  checklist={"criteria": {"auditor_training": C("yes", "Jetmagic Internal Inspector course; SOFEMA (30/11/2023)"), "cm_sms": C("yes", "FH & SGS initial (11/2022)"), "hf": C("yes", "FH & SGS initial (11/2022)"), "experience": C("yes", "CMM-SM since 2023, audits AJD / ASJ"), "knowledge": C("yes", "CV"), "independence": C("yes", "ENR-CM-09", "Does not audit the compliance monitoring and safety management (ATO-SG)"), "external_file": C("na")},
             "scope": {k: ("no" if k == "ATO-SG" else "yes") for k in ASF_SCOPE}, "scope_note": {"ATO-SG": "Not independent (CMM/SM)"}, "limitations": "Exclu : ATO-SG (CMM/SM)."})))
ACC.append(("PJS", "ASFFR", "auditor", dict(domains=["ATO", "FSTD"], limitation="Does not audit Compliance Monitoring (CMM deputy function)", function="Auditor", training_date="2021-07-30", status="active", expiry_note="NIL (Currently auditing)",
  decision="yes", decided_on="2026-10-06", decided_by="Guillaume Fournié (CMM)", list_ref=ASF_LIST, source_url=u(FLY, "Janssens Pierre-Franck (interne)/ASF - Accreditation auditeur (PRO-CM-04) - Janssens.xlsx"),
  checklist={"criteria": {"auditor_training": C("yes", "CEMAX Consultants « Auditing Techniques for Aviation » (28-30/07/2021)"), "cm_sms": C("yes", "SMS Principles (03/02/2021) ; sensibilisation au système de gestion ASTONJET (05/10/2023)"), "hf": C("yes", "Human Performance (02/04/2026, valide jusqu'au 30/04/2028)"), "experience": C("yes", "Expérience d'auditeur Ryanair (2,5 ans, plus de 90 audits) ; rapport d'audit Flight Package du 21/06/2024"), "knowledge": C("yes", "Expérience opérations aériennes ; formations Air Operations et Nominated Persons", "OPS"), "independence": C("yes", "Liste ENR-CM-09", "Adjoint du CMM : n'audite pas le système de gestion (ATO-SG)"), "external_file": C("na", None, "Auditeur interne au groupe")},
             "scope": {k: ("no" if k == "ATO-SG" else "yes") for k in ASF_SCOPE}, "scope_note": {"ATO-SG": "Non indépendant (CMM adjoint)", "SUB": "Revues documentaires ENR-CM-10"}, "limitations": "Exclu : ATO-SG (système de gestion conformité / sécurité)."})))
ACC.append(("LRU", "ASFFR", "auditor", dict(domains=["ATO", "FSTD", "Management System"], limitation=None, function="Subcontracted auditor", external_org="Aero Services EI", training_date="2018-05-14", status="active", expiry="2028-09-30", expiry_note="09/2028",
  decision="yes", decided_on="2026-10-06", decided_by="Guillaume Fournié (CMM)", list_ref=ASF_LIST, source_url=u(FLY, "Rudelle Loic - Aero Services EI/ASF - Accreditation auditeur (PRO-CM-04) - Rudelle.xlsx"),
  checklist={"criteria": {"auditor_training": C("yes", "Techniques d'audit (TTF, 2018) ; Responsable Qualité – Surveillance de la conformité (TTF, 2018)"), "cm_sms": C("yes", "Système de gestion (TTF, 16/05/2018) ; AIR-OPS (TTF, 15/05/2018)"), "hf": C("yes", "—"), "experience": C("yes", "Suivi des audits réalisés 2018-2020 (ATO, CAT, SPO, dont audits en binôme) ; audits ASTONFLY ATO/NCO/FSTD 02/2025 et FSTD 13/11/2025"), "knowledge": C("yes", "ATPL(A) ; consultant ATO / CAT / NCC depuis 2018 (CV)"), "independence": C("yes", "Liste ENR-CM-09", "Externe, aucune fonction à ASTONFLY ; audite la surveillance de la conformité (ATO-SG)"), "external_file": C("yes", "CV (12/2018) ; METEOR 225315 (AR DSAC nomination CMM-SM) ; compte auditeur interne ATO 2 (METEOR 09/01/2026) ; devis OAS-CLA-1026")},
             "scope": {k: "yes" for k in ASF_SCOPE}, "limitations": "Aucune."})))

# documents: person, entity, name, kind, issued_on, valid_until, url
D = [
 ("GFE", "ASFFR", "Nomination CMM-SM (DSAC, 09/02/2023)", "approval", "2023-02-09", None, u(FLY, "Fournie Guillaume - CMM (interne)/Fournie - 2023-02-09 Nomination CMM-SM.pdf")),
 ("GFE", "ASFFR", "CV", "other", None, None, u(FLY, "Fournie Guillaume - CMM (interne)/Fournie - CV.pdf")),
 ("GFE", "ASFFR", "FH & SGS initial (11/2022)", "training", "2022-11-12", None, u(FLY, "Fournie Guillaume - CMM (interne)/Fournie - FH & SGS Initial (11-2022).pdf")),
 ("GFE", "ASFFR", "Inspection certificate (Jetmagic internal inspector course)", "training", None, None, u(FLY, "Fournie Guillaume - CMM (interne)/Fournie - Inspection certificate JMK.pdf")),
 ("GFE", "ASJMT", "Internal auditor accreditation checklist (GFE)", "approval", "2024-04-01", None, u(MT, "GFE.xlsx")),
 ("PJS", "ASJMT", "Internal auditor accreditation checklist (PJS)", "approval", "2024-01-30", None, u(MT, "PJS.xlsx")),
 ("PJS", "ASFFR", "Accréditation auditeur PRO-CM-04 (PDF)", "approval", "2026-10-06", None, u(FLY, "Janssens Pierre-Franck (interne)/ASF - Accreditation auditeur (PRO-CM-04) - Janssens.pdf")),
 ("PJS", "ASFFR", "Auditing Techniques for Aviation (CEMAX, 28-30/07/2021)", "training", "2021-07-30", None, u(FLY, "Janssens Pierre-Franck (interne)/Janssens - Auditing Techniques for Aviation.pdf")),
 ("PJS", "ASFFR", "SMS Principles (03/02/2021)", "training", "2021-02-03", None, u(FLY, "Janssens Pierre-Franck (interne)/Janssens - SMS Principles.pdf")),
 ("PJS", "ASFFR", "Human Performance (02/04/2026)", "training", "2026-04-02", "2028-04-30", u(FLY, "Janssens Pierre-Franck (interne)/Janssens - Human Performance Cert (2026-04-02).pdf")),
 ("PJS", "ASFFR", "Human Factors certificate", "training", None, None, u(FLY, "Janssens Pierre-Franck (interne)/Janssens - Human Factors Cert.pdf")),
 ("PJS", "ASFFR", "Sensibilisation au système de gestion (ASJ 2024)", "training", "2023-10-05", None, u(FLY, "Janssens Pierre-Franck (interne)/Janssens - Attestation sensibilisation systeme de gestion (ASJ 2024).pdf")),
 ("PJS", "ASFFR", "Preuve d'audit réalisé (Flight Package 21/06/2024)", "other", "2024-06-21", None, u(FLY, "Janssens Pierre-Franck (interne)/Janssens - Preuve audit realise (Flight Package 2024-06-21).pdf")),
 ("PJS", "ASJFR", "CAME training certificate", "training", None, None, u(FR, "PJS/JANSSENS training certificate CAME.pdf")),
 ("PJS", "ASJFR", "Attestation de formation système de gestion", "training", None, None, u(FR, "PJS/Attestation de formation sys gestion.pdf")),
 ("PJS", "ASJFR", "ENR-COMP-01 ASJ OPS Competence Assessment", "other", None, None, u(FR, "PJS/ENR-COMP-01 ASJ OPS Competence Assessment.xlsx")),
 ("ETA", "ASJMT", "Internal auditor checklist - Tabone", "approval", "2025-02-03", None, u(MT, "BIZAV/Elizabeth Tabone/Internal auditor checklist - Tabone.xlsx")),
 ("ETA", "ASJMT", "Auditor training AIA2205 (BIZAV, 13/06/2022)", "training", "2022-06-13", None, u(MT, "BIZAV/Elizabeth Tabone/220613_AIA2205_TABELI.pdf")),
 ("ETA", "ASJMT", "Human Factors (LRTT, 30/10/2024)", "training", "2024-10-30", None, u(MT, "BIZAV/Elizabeth Tabone/241030_ET_Human Factors.pdf")),
 ("ETA", "ASJMT", "SMS CAMO (LRTT, 30/03/2025)", "training", "2025-03-30", None, u(MT, "BIZAV/Elizabeth Tabone/250330_ET - SMS CAMO.pdf")),
 ("ETA", "ASJMT", "EASA Air Ops CAT certificate", "training", None, None, u(MT, "BIZAV/Elizabeth Tabone/EAB_EASA_AirOps_CAT_Cert.pdf")),
 ("ETA", "ASJMT", "Part M / CAMO (25-26/11/2020)", "training", "2020-11-26", None, u(MT, "BIZAV/Elizabeth Tabone/Part M_CAMO cert - 25-26 Nov -2020 - ET.pdf")),
 ("ETA", "ASJFR", "Internal auditor checklist - Tabone", "approval", "2025-02-03", None, u(FR, "BIZAV/Elizabeth Tabone/Internal auditor checklist - Tabone.xlsx")),
 ("DFA", "ASJMT", "Internal auditor checklist - Farrugia", "approval", "2026-03-09", None, u(MT, "BIZAV/Dean Farrugia/Internal auditor Farrugia.xlsx")),
 ("DFA", "ASJMT", "IOSA auditor training (21/08/2025)", "training", "2025-08-21", None, u(MT, "BIZAV/Dean Farrugia/250821_IOSA250820_FARDEA_RKH.pdf")),
 ("DFA", "ASJMT", "Auditor training AIA2305 (26/06/2023)", "training", "2023-06-26", None, u(MT, "BIZAV/Dean Farrugia/230626_AIA2305_FARDEA (1).pdf")),
 ("DFA", "ASJMT", "Safety Training (plus Human Factors) Refresher", "training", None, "2028-02-09", u(MT, "BIZAV/Dean Farrugia/Safety Training (plus Human Factors) Refresher Course. Exp. 09 FEB 2028.pdf")),
 ("DFA", "ASJMT", "CV (02/2026)", "other", None, None, u(MT, "BIZAV/Dean Farrugia/DEAN-CV-FEB-2026.pdf")),
 ("SBR", "ASJMT", "Internal auditor checklist - Bridgman", "approval", "2025-02-03", None, u(MT, "BIZAV/Steve Bridgman/Internal auditor checklist - Bridgman.xlsx")),
 ("SBR", "ASJFR", "Internal auditor checklist - Bridgman", "approval", "2025-02-03", None, u(FR, "BIZAV/Steve Bridgman/Internal auditor checklist - Bridgman.xlsx")),
 ("SBR", "ASJFR", "Auditor recurrent (05/2022)", "training", "2022-05-01", None, u(FR, "BIZAV/Steve Bridgman/Auditor_Recurrent_May22.pdf")),
 ("SBR", "ASJFR", "HF recurrent (10/04/2024)", "training", "2024-04-10", None, u(FR, "BIZAV/Steve Bridgman/HF_Recurrent_100424.pdf")),
 ("SBR", "ASJFR", "Part-CAMO SMS (07/01/2024)", "training", "2024-01-07", None, u(FR, "BIZAV/Steve Bridgman/Part_CAMO_SMS_070124_SBR.pdf")),
 ("SBR", "ASJFR", "CV (18/08/2023)", "other", None, None, u(FR, "BIZAV/Steve Bridgman/S.Bridgman_CV_180823.pdf")),
 ("AKJ", "ASJFR", "Internal auditor checklist - Kalwar (in progress)", "approval", None, None, u(FR, "AKR/Internal auditor checklist - Kalwar.xlsx")),
 ("AKJ", "ASJFR", "MSM initial (05/11/2024)", "training", "2024-11-05", None, u(FR, "AKR/AKR_-_MSM_initial_-_2024-11-05.pdf")),
 ("AKJ", "ASJFR", "Human Performance (25/06/2025)", "training", "2025-06-25", None, u(FR, "AKR/certification-human-performance-akrit-jaiswal-2025-06-25.pdf")),
 ("AKJ", "ASJFR", "CV", "other", None, None, u(FR, "AKR/CV_Akrit_Jaiswal.pdf")),
 ("LRU", "ASFFR", "Accréditation auditeur PRO-CM-04 (PDF)", "approval", "2026-10-06", None, u(FLY, "Rudelle Loic - Aero Services EI/ASF - Accreditation auditeur (PRO-CM-04) - Rudelle.pdf")),
 ("LRU", "ASFFR", "Techniques d'audit (TTF, 2018)", "training", "2018-05-14", None, u(FLY, "Rudelle Loic - Aero Services EI/Rudelle - Attestation.pdf")),
 ("LRU", "ASFFR", "Responsable Qualité – Surveillance de la conformité (TTF)", "training", "2018-05-14", None, u(FLY, "Rudelle Loic - Aero Services EI/Rudelle - Attestation formation Responsable Qualite - Surveillance de la conformite (TTF).pdf")),
 ("LRU", "ASFFR", "Système de gestion (TTF, 16/05/2018)", "training", "2018-05-16", None, u(FLY, "Rudelle Loic - Aero Services EI/Rudelle - Attestation formation Systeme de Gestion (TTF).pdf")),
 ("LRU", "ASFFR", "AIR-OPS (TTF, 15/05/2018)", "training", "2018-05-15", None, u(FLY, "Rudelle Loic - Aero Services EI/Rudelle - Attestation formation AIR-OPS (TTF).pdf")),
 ("LRU", "ASFFR", "CV (04/12/2018)", "other", None, None, u(FLY, "Rudelle Loic - Aero Services EI/CV Loïc RUDELLE 04122018.pdf")),
 ("LRU", "ASFFR", "METEOR 225315, AR DSAC nomination CMM-SM", "approval", "2026-04-07", None, u(FLY, "Rudelle Loic - Aero Services EI/2026-04-07 METEOR 225315 - DSAC accuse reception nomination CMM-SM L. Rudelle.png")),
 ("LRU", "ASFFR", "METEOR, compte auditeur interne ATO 2 (09/01/2026)", "approval", "2026-01-09", None, u(FLY, "Rudelle Loic - Aero Services EI/Rudelle - 2026-01-09 METEOR compte auditeur interne ATO 2.png")),
 ("LRU", "ASFFR", "Suivi des audits réalisés", "other", None, None, u(FLY, "Rudelle Loic - Aero Services EI/Rudelle - Suivi des audits realises (LRE).png")),
 ("LRU", "ASFFR", "Devis OAS-CLA-1026, audits ATO nov. 2026", "other", "2026-09-25", None, u(FLY, "Rudelle Loic - Aero Services EI/Rudelle - Devis OAS-CLA-1026 audits ATO nov 2026 (en approbation interne).pdf")),
]

out = ["""-- 07/12 · Internal auditors as in our manuals (Guillaume): ENR-CM-09 per entity and the PRO-CM-04 accreditation checklist of each auditor.
-- Generated by scripts/seeds/auditors-wm-sharepoint-2026-12-07.py from Web Manuals and the SharePoint auditor files (read 07/12/2026).
create table if not exists auditor_accreditations (
  id uuid primary key default gen_random_uuid(),
  auditor_id uuid not null references auditors(id) on delete cascade,
  entity entity_code not null,
  kind text not null default 'auditor' check (kind in ('auditor','investigator')),
  domains text[] not null default '{}',          -- as written in ENR-CM-09 (OPS, CAMO, PART 145, Management system / ATO, FSTD…)
  limitation text,                               -- « No management system », « does not audit CM… »
  function text,                                 -- CMM/SM Auditor, Subcontracted auditor…
  external_org text,                             -- Bizav, Aero Services EI (null = internal)
  training_date date,
  status text not null default 'active' check (status in ('active','in_qualification','suspended','withdrawn')),
  expiry date, expiry_note text,                 -- NIL (Postholder), NA, 09/2028
  checklist jsonb not null default '{}',         -- PRO-CM-04 accreditation checklist (criteria, third party, knowledge, scope, limitations)
  decision text check (decision in ('yes','no')), decided_on date, decided_by text,
  list_ref text,                                 -- edition of ENR-CM-09 where the line appears
  source_url text, note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (auditor_id, entity, kind)
);
alter table auditor_accreditations enable row level security;
alter table auditor_docs add column if not exists url text;            -- document kept on SharePoint (link)
alter table auditor_docs add column if not exists entity entity_code;   -- file of which entity

create or replace function pg_temp.aud(p_name text, p_like text[], p_ext text) returns uuid language plpgsql as $$
declare pid uuid; aid uuid;
begin
  select id into pid from people p where (select bool_and(p.display_name ilike pat) from unnest(p_like) pat) order by created_at limit 1;
  if pid is not null then select id into aid from auditors where person_id = pid limit 1; end if;
  if aid is null then select id into aid from auditors a where a.person_id is null and ((select bool_and(coalesce(a.name,'') ilike pat) from unnest(p_like) pat) or lower(coalesce(a.name,'')) = lower(p_name)) limit 1; end if;
  if aid is null then
    insert into auditors (person_id, name, external, status, lead) values (pid, case when pid is null then p_name end, p_ext, 'in_qualification', true) returning id into aid;
    insert into auditor_items (auditor_id, ord, label) select aid, i - 1, l from unnest(array['Auditor training (ISO 19011 / EASA auditing course)','Regulatory knowledge of the domains authorised','Practical experience — 2 audits as observer, 2 as co-auditor','Independence declared from the audited departments','Recurrent training ≤ 36 months','Approved by the Accountable Manager']) with ordinality as t(l, i);
  elsif pid is null then update auditors set name = p_name, external = coalesce(external, p_ext) where id = aid;
  end if;
  return aid;
end $$;
"""]
for k, (nm, pats, ext) in P.items():
    out.append(f"create temp table if not exists _aud (k text primary key, id uuid);")
    break
for k, (nm, pats, ext) in P.items():
    out.append(f"insert into _aud values ({q(k)}, pg_temp.aud({q(nm)}, {q(pats)}, {q(ext)})) on conflict (k) do update set id = excluded.id;")
for who, ent, kind, f in ACC:
    cols = ["auditor_id", "entity", "kind", "domains", "limitation", "function", "external_org", "training_date", "status", "expiry", "expiry_note", "checklist", "decision", "decided_on", "decided_by", "list_ref", "source_url", "note"]
    vals = [f"(select id from _aud where k = {q(who)})", q(ent), q(kind), q(f.get("domains", [])), q(f.get("limitation")), q(f.get("function")), q(f.get("external_org")), q(f.get("training_date")), q(f.get("status", "active")), q(f.get("expiry")), q(f.get("expiry_note")), q(f.get("checklist", {})), q(f.get("decision")), q(f.get("decided_on")), q(f.get("decided_by")), q(f.get("list_ref")), q(f.get("source_url")), q(f.get("note"))]
    upd = ", ".join(f"{c} = excluded.{c}" for c in cols[3:]) + ", updated_at = now()"
    out.append(f"insert into auditor_accreditations ({', '.join(cols)}) values ({', '.join(vals)}) on conflict (auditor_id, entity, kind) do update set {upd};")
for who, ent, nm, kind, iss, until, url in D:
    out.append(f"insert into auditor_docs (auditor_id, entity, name, kind, issued_on, valid_until, url) select id, {q(ent)}, {q(nm)}, {q(kind)}, {q(iss)}, {q(until)}, {q(url)} from _aud where k = {q(who)} and not exists (select 1 from auditor_docs d where d.auditor_id = _aud.id and d.url = {q(url)});")
out.append("""
-- the register row follows its accreditations: entities, domains, exclusions, external company, status (the check of an audit's lead reads them)
update auditors a set
  entities = coalesce((select array_agg(distinct x.entity) from auditor_accreditations x where x.auditor_id = a.id and x.kind = 'auditor' and x.status in ('active','in_qualification')), a.entities),
  domains = coalesce((select array_agg(distinct m.d) from auditor_accreditations x, jsonb_each_text(x.checklist->'scope') s(k, v),
      lateral (select case s.k when 'OPS' then 'OPS' when 'CAMO' then 'CAMO' when 'PART 145' then 'Part-145' when 'Management system' then 'Management system' when 'ATO-ORG' then 'ATO' when 'ATO-NCO' then 'ATO' when 'ATO-SG' then 'Management system' when 'FSTD-ORG' then 'FSTD' when 'FSTD-ENT' then 'FSTD' when 'SUB' then 'Subcontractors' else s.k end as d) m
      where x.auditor_id = a.id and x.kind = 'auditor' and x.status = 'active' and s.v = 'yes'), a.domains),
  exclusions = coalesce((select array_agg(distinct x.limitation) from auditor_accreditations x where x.auditor_id = a.id and x.kind = 'auditor' and x.status = 'active' and x.limitation is not null), '{}'),
  external = coalesce((select max(x.external_org) from auditor_accreditations x where x.auditor_id = a.id), a.external),
  status = case when exists (select 1 from auditor_accreditations x where x.auditor_id = a.id and x.kind = 'auditor' and x.status = 'active') then 'approved'
                when exists (select 1 from auditor_accreditations x where x.auditor_id = a.id and x.kind = 'auditor' and x.status = 'in_qualification') then 'in_qualification'
                when exists (select 1 from auditor_accreditations x where x.auditor_id = a.id and x.kind = 'auditor') then 'withdrawn' else a.status end,
  approved_on = coalesce((select max(x.decided_on) from auditor_accreditations x where x.auditor_id = a.id and x.kind = 'auditor' and x.status = 'active'), a.approved_on),
  valid_until = null
where exists (select 1 from auditor_accreditations x where x.auditor_id = a.id);
""")
sys.stdout.write("\n".join(out) + "\n")
