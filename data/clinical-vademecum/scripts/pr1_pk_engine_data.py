"""
Curated clinical data for PR 1 — PK Engine (multi-family classifiers, interaction_trigger
non-drugs) & Top-315 blocker adult dosing unlock.

Sources:
- Goodman & Gilman: Las bases farmacologicas de la terapeutica, 14a ed.
  (Apendice II Cuadros AII-1/AII-2 pp. 2977-2980, Cap. 20 Cuadro 20-3 p. 708,
   Cap. 36 pp. 1327/1348, Cap. 42 p. 1549, Cap. 49 pp. 1869-1871).
- openFDA drug labels (api.fda.gov/drug/label.json) with set_id + effective_time.
- ANVISA Bula Profissional Arcoxia / EMA SmPC Etoricoxib.
"""

from __future__ import annotations

PK_CLASSIFIER_ASSIGNMENTS: dict[str, dict] = {
    # Strong CYP3A4 inhibitors (AUCR >= 5x in Goodman 14e Appendix II Cuadros AII-1 & AII-2 pp. 2977-2979)
    "DRG-ITRACONAZOL": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4", "FAM-INHIBIDORES-PGP"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 10.8 midazolam · P-gp AUCR 6.9 dabigatran)",
    },
    "DRG-CLARITROMICINA": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 8.4 midazolam)",
    },
    "DRG-RITONAVIR": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 26.4 midazolam)",
    },
    "DRG-VORICONAZOL": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 9.6 midazolam)",
    },
    "DRG-POSACONAZOL": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 6.2 midazolam)",
    },
    "DRG-KETOCONAZOL": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-1 pp. 2977-2978 (CYP3A AUCR 5.9 eletriptan, 6.2 quetiapina, 7.9 venetoclax, 10.4 midostaurina, 10.9 sirolimus)",
    },
    "DRG-JUGO-TORONJA": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-1 p. 2978 (CYP3A AUCR 16.1 simvastatina, 200 mL c/8 h · interaction_trigger)",
    },
    # Pending strong CYP3A4 inhibitors documented in Cuadro AII-2 p. 2979 (remain pending_clinical_approval)
    "DRG-NELFINAVIR": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 5.3 midazolam)",
    },
    "DRG-RIBOCICLIB": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 5.2 midazolam)",
    },
    "DRG-TELITROMICINA": {
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 6.2 midazolam)",
    },
    # Strong CYP inducers (AUC reduction >= 80% in Goodman 14e Appendix II Cuadro AII-2 pp. 2979-2980 & Cap. 20 p. 708)
    "DRG-RIFAMPICINA": {
        "pk_classifier_families": ["FAM-INDUCTORES-FUERTES-CYP"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2980 (CYP3A AUCR 0.003 budesonida · CYP2C19 AUCR 0.07 omeprazol)",
    },
    "DRG-CARBAMAZEPINA": {
        "pk_classifier_families": ["FAM-INDUCTORES-FUERTES-CYP"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2979 (CYP3A AUCR 0.13 quetiapina · CYP2B6 AUCR 0.10 bupropion)",
    },
    "DRG-FENITOINA": {
        "pk_classifier_families": ["FAM-INDUCTORES-FUERTES-CYP"],
        "source_ref": "Goodman 14e Apendice II Cuadro AII-2 p. 2980 (CYP3A AUCR 0.10 nisoldipino) · Cap. 20 Cuadro 20-3 p. 708 (CYP2C9/3A4/1A2)",
    },
    "DRG-FENOBARBITAL": {
        "pk_classifier_families": ["FAM-INDUCTORES-FUERTES-CYP"],
        "source_ref": "Goodman 14e Cap. 20 Cuadro 20-3 p. 708 (inductor fuerte CYP2C9/3A4/1A2)",
    },
}

INTERACTION_TRIGGERS: list[dict] = [
    {
        "drug_id": "DRG-ETANOL",
        "monograph_status": "interaction_trigger",
        "pk_classifier_families": [],
        "approval_notes": (
            "Publicado como interaction_trigger no prescribible (sin posologia adulta ficticia): "
            "destraba 10 alertas de interaccion clinica (paracetamol, metformina, glibenclamida, "
            "cimetidina, teofilina, antihistaminicos H1 1ra gen, tizanidina, morfina, diazepam, warfarina) "
            "manteniendo la puerta numerica intacta para farmacos prescribibles."
        ),
    },
    {
        "drug_id": "DRG-JUGO-TORONJA",
        "monograph_status": "interaction_trigger",
        "pk_classifier_families": ["FAM-INHIBIDORES-CYP3A4"],
        "approval_notes": (
            "Publicado como interaction_trigger no prescribible e integrante de FAM-INHIBIDORES-CYP3A4 "
            "(Goodman 14e Apendice II Cuadro AII-1 p. 2978, AUCR 16.1 simvastatina): destraba 4 alertas "
            "directas publicadas (simvastatina, budesonida, albendazol, ciclosporina) y cruces de clase CYP3A4 "
            "sin posologia ficticia."
        ),
    },
]

BLOCKER_DOSING_UPDATES: list[dict] = [
    {
        "drug_id": "DRG-FENITOINA",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "0f94c791-8b07-4b41-927e-c9f28bec5f60",
        "published_date": "2024-10-15",
        "guardia_adult_dosing": (
            "Adultos (crisis focales/tonico-clonicas, VO): inicio 100 mg cada 8 h (fenitoina sodica de "
            "liberacion prolongada) · mantenimiento habitual 300 a 400 mg/dia en 3 a 4 tomas (o 300 mg "
            "una vez al dia tras estabilizar control · max. 600 mg/dia segun niveles sericos y cinetica "
            "no lineal) [FDA label: Phenytek (phenytoin sodium), setid 0f94c791-8b07-4b41-927e-c9f28bec5f60, "
            "pub. 2024-10-15]."
        ),
        "approval_notes": "PR1 desbloqueo (12 interacciones): dosis adulta completada desde openFDA Phenytek (setid 0f94c791-8b07-4b41-927e-c9f28bec5f60, 2024-10-15) · Goodman 14e Cap. 20 sin esquema numerico.",
    },
    {
        "drug_id": "DRG-KETOCONAZOL",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "1d598696-c6f3-4b7c-ad73-949d2089df35",
        "published_date": "2026-08-10",
        "guardia_adult_dosing": (
            "Micosis sistemicas graves refractarias en adultos (uso oral restringido por riesgo de "
            "hepatotoxicidad grave, insuficiencia suprarrenal e inhibicion potente de CYP3A4): inicio "
            "200 mg VO cada 24 h · puede aumentarse hasta 400 mg VO cada 24 h si respuesta clinica "
            "insuficiente [FDA label: Ketoconazole oral tablets, setid 1d598696-c6f3-4b7c-ad73-949d2089df35, "
            "pub. 2026-08-10]."
        ),
        "approval_notes": "PR1 desbloqueo (6 interacciones incl. INT-WIN-003 eplerenona): dosis adulta completada desde openFDA Ketoconazole (setid 1d598696-c6f3-4b7c-ad73-949d2089df35, 2026-08-10).",
    },
    {
        "drug_id": "DRG-HIDROXIDO-AL-MG",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "03358bc7-8819-4a05-bc13-27fbf486bd26",
        "published_date": "2025-11-20",
        "guardia_adult_dosing": (
            "Antiacido en adultos y >=12 anos (suspension oral 200 mg hidroxido de aluminio + 200 mg "
            "hidroxido de magnesio por cada 5 mL): 10 a 20 mL VO entre comidas y al acostarse (max. "
            "80 mL en 24 h y no superar 2 semanas a dosis maxima · separar >=2 h de fluoroquinolonas, "
            "tetraciclinas y levotiroxina por quelacion) [FDA label: Aluminum Hydroxide / Magnesium "
            "Hydroxide oral suspension, setid 03358bc7-8819-4a05-bc13-27fbf486bd26, pub. 2025-11-20]."
        ),
        "approval_notes": "PR1 desbloqueo (6 directas + 6 via FAM-CATIONES-ANTIACIDOS): dosis adulta completada desde openFDA Aluminum/Magnesium Hydroxide (setid 03358bc7-8819-4a05-bc13-27fbf486bd26, 2025-11-20).",
    },
    {
        "drug_id": "DRG-ETORICOXIB",
        "dosing_source": "ANVISA bula",
        "allow_replace_descriptive": True,
        "set_id": "ANVISA-ARCOXIA-EMA-SMPC",
        "published_date": "2025-01-01",
        "guardia_adult_dosing": (
            "Adultos VO (menor dosis eficaz por la menor duracion posible por riesgo cardiovascular, "
            "Goodman 14e Cap. 42 p. 1549): artrosis 30 mg VO cada 24 h (max. 60 mg/dia) · artritis "
            "reumatoide y espondilitis anquilosante 60 a 90 mg VO cada 24 h · artritis gotosa aguda "
            "120 mg VO cada 24 h por max. 8 dias · dolor agudo postoperatorio dental 90 mg VO cada 24 h "
            "por max. 3 dias [ANVISA Bula Profissional: Arcoxia (etoricoxibe 60/90/120 mg) · concordante "
            "con EMA SmPC Etoricoxib · openFDA 404 por no comercializacion en EE. UU.]."
        ),
        "approval_notes": "PR1 desbloqueo (4 interacciones): dosis numerica completada desde ANVISA Bula Profissional Arcoxia + EMA SmPC preservando advertencia CV de Goodman 14e Cap. 42 p. 1549 (texto previo sin cifra).",
    },
    {
        "drug_id": "DRG-FENOBARBITAL",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "057992c1-29a0-4229-9c30-d787cb632eac",
        "published_date": "2025-09-22",
        "guardia_adult_dosing": (
            "Adultos VO (individualizar por niveles sericos · reducir en adultos mayores, hepatopatia o "
            "insuficiencia renal): anticonvulsivo 60 a 200 mg/dia · sedacion diurna 30 a 120 mg/dia en "
            "2 a 3 tomas · hipnotico 100 a 200 mg · max. 400 mg en 24 h [FDA label: Phenobarbital oral, "
            "setid 057992c1-29a0-4229-9c30-d787cb632eac, pub. 2025-09-22]."
        ),
        "approval_notes": "PR1 desbloqueo (4 interacciones): dosis adulta completada desde openFDA Phenobarbital (setid 057992c1-29a0-4229-9c30-d787cb632eac, 2025-09-22).",
    },
    {
        "drug_id": "DRG-VARDENAFIL",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "083a3282-254f-4042-b0eb-70f76a279f10",
        "published_date": "2026-08-27",
        "guardia_adult_dosing": (
            "Disfuncion erectil en adultos VO (~60 min antes de actividad sexual · max. 1 toma/dia): "
            "inicio 10 mg (ajustar a 5 mg o 20 mg segun eficacia y tolerancia · considerar inicio 5 mg en "
            ">=65 anos · contraindicado con nitratos · max. 2,5 mg cada 72 h con ritonavir) [FDA label: "
            "Vardenafil Hydrochloride, setid 083a3282-254f-4042-b0eb-70f76a279f10, pub. 2026-08-27]."
        ),
        "approval_notes": "PR1 desbloqueo (3 interacciones incl. INT-WIN-008 nitroglicerina): dosis adulta completada desde openFDA Vardenafil (setid 083a3282-254f-4042-b0eb-70f76a279f10, 2026-08-27).",
    },
    {
        "drug_id": "DRG-TADALAFILO",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "00cbc656-768d-4995-bb6d-a0d4b32a248c",
        "published_date": "2024-10-16",
        "guardia_adult_dosing": (
            "Adultos VO (contraindicado con nitratos): disfuncion erectil a demanda inicio 10 mg "
            "(rango 5 a 20 mg · max. 1 toma/dia) · uso diario en DE 2,5 a 5 mg cada 24 h · hiperplasia "
            "prostatica benigna (HPB) o DE+HPB 5 mg cada 24 h [FDA label: Tadalafil oral, "
            "setid 00cbc656-768d-4995-bb6d-a0d4b32a248c, pub. 2024-10-16]."
        ),
        "approval_notes": "PR1 desbloqueo (3 interacciones incl. INT-T181-A2-054 nitroglicerina): dosis adulta completada desde openFDA Tadalafil (setid 00cbc656-768d-4995-bb6d-a0d4b32a248c, 2024-10-16).",
    },
    {
        "drug_id": "DRG-CLORURO-POTASIO",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "00615fad-ad3b-46e8-a89d-48290d937ae2",
        "published_date": "2025-09-23",
        "guardia_adult_dosing": (
            "Adultos VO (con comidas y abundante agua · tragar entero · monitorear K+ serico): prevencion "
            "de hipopotasemia 20 mEq/dia · tratamiento de hipopotasemia 40 a 100 mEq/dia en dosis "
            "divididas (max. 40 mEq por toma · usar via IV si K+ <2,5 mEq/L) [FDA label: Potassium "
            "Chloride ER oral, setid 00615fad-ad3b-46e8-a89d-48290d937ae2, pub. 2025-09-23]."
        ),
        "approval_notes": "PR1 desbloqueo (3 interacciones de hiperpotasemia): dosis adulta completada desde openFDA Potassium Chloride ER (setid 00615fad-ad3b-46e8-a89d-48290d937ae2, 2025-09-23).",
    },
    {
        "drug_id": "DRG-PREGABALINA",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "0101cd1f-4a95-40e9-86a8-ccde8d656e3d",
        "published_date": "2025-09-23",
        "guardia_adult_dosing": (
            "Adultos VO (ajustar en ClCr <60 mL/min): inicio 150 mg/dia en 2 a 3 tomas · dolor neuropatico "
            "diabetico max. 300 mg/dia en 3 tomas · neuralgia posherpetica o adyuvante en crisis focales "
            "150 a 300 mg/dia (max. 600 mg/dia en 2 a 3 tomas) · fibromialgia 300 a 450 mg/dia en 2 tomas "
            "[FDA label: Pregabalin oral, setid 0101cd1f-4a95-40e9-86a8-ccde8d656e3d, pub. 2025-09-23]."
        ),
        "approval_notes": "PR1 desbloqueo (2 interacciones + demanda diaria): dosis adulta completada desde openFDA Pregabalin (setid 0101cd1f-4a95-40e9-86a8-ccde8d656e3d, 2025-09-23).",
    },
    {
        "drug_id": "DRG-AMLODIPINO",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "003dd1ec-16f8-4f96-b6a8-c4689d35892a",
        "published_date": "2026-04-20",
        "guardia_adult_dosing": (
            "Hipertension arterial y angina en adultos VO: inicio 5 mg cada 24 h · max. 10 mg cada 24 h "
            "(iniciar con 2,5 mg cada 24 h en adultos mayores, pacientes fragiles o insuficiencia hepatica) "
            "[FDA label: Amlodipine Besylate oral, setid 003dd1ec-16f8-4f96-b6a8-c4689d35892a, "
            "pub. 2026-04-20]."
        ),
        "approval_notes": "PR1 desbloqueo (INT-T181-A2-010 simvastatina + Top 5 AR/BR): dosis adulta completada desde openFDA Amlodipine Besylate (setid 003dd1ec-16f8-4f96-b6a8-c4689d35892a, 2026-04-20).",
    },
    {
        "drug_id": "DRG-ENOXAPARINA",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": True,
        "set_id": "3d263380-4f44-4fd8-aa2a-e69702ab258f",
        "published_date": "2026-04-27",
        "guardia_adult_dosing": (
            "Adultos SC (ajustar si ClCr <30 mL/min · en obesidad usar posologia basada en peso, "
            "Goodman 14e Cap. 36 pp. 1327, 1348): profilaxis TEV medica o cirugia abdominal 40 mg SC "
            "cada 24 h (cirugia cadera/rodilla 30 mg SC cada 12 h o 40 mg SC cada 24 h) · tratamiento "
            "TVP/TEP o SCA (con AAS) 1 mg/kg SC cada 12 h (o 1,5 mg/kg SC cada 24 h en TVP hospitalaria) "
            "[FDA label: Lovenox (enoxaparin sodium), setid 3d263380-4f44-4fd8-aa2a-e69702ab258f, "
            "pub. 2026-04-27]."
        ),
        "approval_notes": "PR1 Top 315 HBPM estandar: dosis numerica completada desde openFDA Lovenox (setid 3d263380-4f44-4fd8-aa2a-e69702ab258f, 2026-04-27) preservando guia de peso/renal de Goodman 14e Cap. 36 pp. 1327, 1348.",
    },
    {
        "drug_id": "DRG-NISTATINA",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "0b4dfd5e-641e-40e9-e063-6294a90a3fda",
        "published_date": "2025-01-03",
        "guardia_adult_dosing": (
            "Candidiasis orofaringea en adultos: suspension oral 400.000 a 600.000 unidades (4 a 6 mL) "
            "4 veces al dia reteniendo en boca antes de tragar [FDA label: Nystatin Oral Suspension, "
            "setid 0b4dfd5e-641e-40e9-e063-6294a90a3fda, pub. 2025-01-03] · candidiasis intestinal "
            "500.000 a 1.000.000 unidades VO cada 8 h (continuar al menos 48 h tras resolucion clinica) "
            "[FDA label: Nystatin Oral Tablets, setid 04d795f3-aad7-4b79-8ebc-43c500afe39b, pub. 2021-08-01]."
        ),
        "approval_notes": "PR1 Top 315: dosis adulta completada desde openFDA Nystatin Oral Suspension (setid 0b4dfd5e-641e-40e9-e063-6294a90a3fda) y Oral Tablets (setid 04d795f3-aad7-4b79-8ebc-43c500afe39b).",
    },
    {
        "drug_id": "DRG-N-ACETILCISTEINA",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "472f158a-5ab9-4308-8e49-1116e6ea3d39",
        "published_date": "2025-04-30",
        "guardia_adult_dosing": (
            "Intoxicacion aguda por paracetamol en adultos (>40 kg, regimen IV 3 bolsas en 21 h): carga "
            "150 mg/kg IV en 1 h, luego 50 mg/kg IV en 4 h, luego 100 mg/kg IV en 16 h (tope >=100 kg: "
            "15.000 mg + 5.000 mg + 10.000 mg · regimen alternativo 2 bolsas: 200 mg/kg en 4 h + 100 mg/kg "
            "en 16 h) [FDA label: Acetadote IV, setid 472f158a-5ab9-4308-8e49-1116e6ea3d39, pub. 2025-04-30] "
            "· mucolitico nebulizado: 3 a 5 mL de solucion al 20% (o 6 a 10 mL al 10%) cada 6 a 8 h "
            "[FDA label: Acetylcysteine solution, setid 5558a5f5-e821-473b-7d8a-5d33d09f0586, pub. 2026-05-22]."
        ),
        "approval_notes": "PR1 Top 315 (antidoto paracetamol + mucolitico): dosis adulta completada desde openFDA Acetadote IV (setid 472f158a-5ab9-4308-8e49-1116e6ea3d39) y Acetylcysteine inhalatoria (setid 5558a5f5-e821-473b-7d8a-5d33d09f0586).",
    },
    {
        "drug_id": "DRG-FINASTERIDA",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "6f988153-fc74-4ca4-b29a-111f750c4a4b",
        "published_date": "2026-03-18",
        "guardia_adult_dosing": (
            "Adultos varones VO: hiperplasia prostatica benigna (HPB) 5 mg cada 24 h (monoterapia o "
            "combinada con alfabloqueante) [FDA label: Proscar 5 mg, setid 6f988153-fc74-4ca4-b29a-111f750c4a4b, "
            "pub. 2026-03-18] · alopecia androgenetica masculina 1 mg cada 24 h [FDA label: Finasteride 1 mg, "
            "setid 00e934bb-c15b-490a-a852-839689a1231a, pub. 2026-09-21]."
        ),
        "approval_notes": "PR1 Top 315: dosis adulta completada desde openFDA Proscar 5 mg (setid 6f988153-fc74-4ca4-b29a-111f750c4a4b) y Finasteride 1 mg (setid 00e934bb-c15b-490a-a852-839689a1231a).",
    },
    {
        "drug_id": "DRG-PRAMIPEXOL",
        "dosing_source": "FDA label",
        "allow_replace_descriptive": False,
        "set_id": "00699692-532a-68fd-8a51-3770a81b2208",
        "published_date": "2021-08-31",
        "guardia_adult_dosing": (
            "Enfermedad de Parkinson en adultos VO (discontinuar gradualmente · ajustar en insuficiencia "
            "renal): inicio 0,375 mg/dia (0,125 mg LI cada 8 h o 0,375 mg LP cada 24 h) · titular cada "
            "5 a 7 dias a 0,75 mg/dia y luego incrementos de 0,75 mg/dia hasta max. 4,5 mg/dia "
            "[FDA label: Pramipexole Dihydrochloride ER, setid 00699692-532a-68fd-8a51-3770a81b2208, "
            "pub. 2021-08-31]."
        ),
        "approval_notes": "PR1 Top 315: dosis adulta completada desde openFDA Pramipexole ER (setid 00699692-532a-68fd-8a51-3770a81b2208, 2021-08-31).",
    },
]
