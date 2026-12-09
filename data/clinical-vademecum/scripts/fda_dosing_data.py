"""
Verified adult dosing supplements from openFDA Drug Label API and DailyMed SPL
for validated monographs that had `guardia_adult_dosing IS NULL` in Goodman 14e.

Strict non-fabrication & non-override rules:
- ONLY targets `validated_monograph` + `validated` drugs where `guardia_adult_dosing`
  was explicitly `NULL` in Goodman 14e.
- NEVER modifies clinical mechanism, interactions, ADRs, context rules, or any
  existing Goodman 14e adult dosing.
- Every entry records the exact official label generic/brand name, SPL `setid`,
  publication/effective date, and standard adult regimen from `dosage_and_administration`.
- Drugs lacking an active FDA/DailyMed human adult standard regimen (8 total)
  remain `NULL` and are explicitly tracked under `REMAINING_NULL_HUECOS`.
"""

from __future__ import annotations


def _fda(
    drug_id: str,
    dosing_source: str,
    label_drug: str,
    set_id: str,
    published_date: str,
    adult_regimen_es: str,
    source_url: str,
) -> dict:
    dosing_with_citation = (
        f"{adult_regimen_es} "
        f"[{dosing_source}: {label_drug}, setid {set_id}, pub. {published_date}]."
    )
    return {
        "drug_id": drug_id,
        "dosing_source": dosing_source,
        "label_drug": label_drug,
        "set_id": set_id,
        "published_date": published_date,
        "guardia_adult_dosing": dosing_with_citation,
        "source_url": source_url,
    }


FDA_ADULT_DOSING_ENTRIES: list[dict] = [
    # --- CH-36 (1 of 3 NULLs resolved; Betrixaban & Ciraparantag remain NULL) ---
    _fda(
        "DRG-TICLOPIDINA",
        "DailyMed",
        "TICLOPIDINE HYDROCHLORIDE (tableta 250 mg)",
        "77d619f8-05a3-408a-a6f8-1511694b6a24",
        "2016-08-08",
        "Prevención de ACV en adultos: 250 mg VO cada 12 h administrados con alimentos",
        "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=77d619f8-05a3-408a-a6f8-1511694b6a24",
    ),

    # --- CH-57 (5 of 8 NULLs resolved; Nalidixic acid, Norfloxacin & SMX mono remain NULL) ---
    _fda(
        "DRG-DELAFLOXACINA",
        "FDA label",
        "BAXDELA (delafloxacina meglumina)",
        "fb77637a-88d9-4aea-958f-e270030ce30d",
        "2025-08-01",
        "Infecciones agudas de piel/tejidos blandos (ABSSSI, 5-14 días) o NAC (CABP, 5-10 días): 300 mg IV en infusión de 60 min cada 12 h o 450 mg VO cada 12 h",
        "https://api.fda.gov/drug/label.json?search=set_id:fb77637a-88d9-4aea-958f-e270030ce30d",
    ),
    _fda(
        "DRG-GATIFLOXACINA",
        "FDA label",
        "Gatifloxacin Ophthalmic Solution 0.5%",
        "2dc44fc5-b7fc-40ec-8e9b-d86fae1fc523",
        "2025-06-06",
        "Uso oftálmico exclusivo (conjuntivitis bacteriana): día 1 instilar 1 gota cada 2 h despierto (máx. 8 veces) | días 2 a 7 instilar 1 gota de 2 a 4 veces al día despierto",
        "https://api.fda.gov/drug/label.json?search=set_id:2dc44fc5-b7fc-40ec-8e9b-d86fae1fc523",
    ),
    _fda(
        "DRG-GEMIFLOXACINA",
        "DailyMed",
        "FACTIVE (gemifloxacina mesilato, tableta 320 mg)",
        "63f60426-e27f-4258-9bfc-b4a15ebdca83",
        "2016-08-10",
        "Exacerbación bacteriana de bronquitis crónica (5 días) o NAC leve a moderada (5-7 días): 320 mg VO cada 24 h",
        "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=63f60426-e27f-4258-9bfc-b4a15ebdca83",
    ),
    _fda(
        "DRG-SULFACETAMIDA",
        "FDA label",
        "Sulfacetamide Sodium Ophthalmic Solution 10%",
        "129d5dd9-32a4-4398-862d-820cd4468448",
        "2020-10-24",
        "Uso oftálmico (conjuntivitis e infecciones oculares superficiales): instilar 1 a 2 gotas en el ojo afectado cada 2 a 3 h al inicio (espaciando según respuesta) por 7 a 10 días",
        "https://api.fda.gov/drug/label.json?search=set_id:129d5dd9-32a4-4398-862d-820cd4468448",
    ),
    _fda(
        "DRG-TRIMETOPRIMA",
        "FDA label",
        "Trimethoprim oral",
        "5eb9dc80-229b-3581-e063-6394a90aa244",
        "2026-11-17",
        "ITU en adultos: 100 mg VO cada 12 h o 200 mg VO cada 24 h durante 10 días (CrCl 15-30 mL/min: 50 mg cada 12 h)",
        "https://api.fda.gov/drug/label.json?search=set_id:5eb9dc80-229b-3581-e063-6394a90aa244",
    ),

    # --- CH-58 (19 of 22 NULLs resolved; Bacitracin OTC smear, Cloxacillin vet-only & Teicoplanin remain NULL) ---
    _fda(
        "DRG-AMOXICILINA-CLAVULANATO",
        "FDA label",
        "Amoxicillin and Clavulanate Potassium oral",
        "00cf4429-e37c-4490-b22d-3cd796124296",
        "2024-04-30",
        "Adultos (>40 kg): infecciones graves o respiratorias 875/125 mg VO cada 12 h o 500/125 mg VO cada 8 h | infecciones menos graves 500/125 mg VO cada 12 h o 250/125 mg VO cada 8 h (al inicio de las comidas)",
        "https://api.fda.gov/drug/label.json?search=set_id:00cf4429-e37c-4490-b22d-3cd796124296",
    ),
    _fda(
        "DRG-AMPICILINA-SULBACTAM",
        "FDA label",
        "Ampicillin and Sulbactam IV/IM",
        "35606b43-5914-423c-9bc7-fa3957eb2563",
        "2024-11-18",
        "Adultos: 1.5 g (1 g ampicilina / 0.5 g sulbactam) a 3 g (2 g ampicilina / 1 g sulbactam) IV o IM cada 6 h (máx. 4 g/día de sulbactam)",
        "https://api.fda.gov/drug/label.json?search=set_id:35606b43-5914-423c-9bc7-fa3957eb2563",
    ),
    _fda(
        "DRG-AZTREONAM",
        "FDA label",
        "Aztreonam for Injection IV/IM",
        "302fd27d-0a22-44ea-91fb-1b1ffcf17a1f",
        "2022-04-30",
        "Adultos (máx. 8 g/día): ITU 500 mg a 1 g IV/IM cada 8-12 h | infecciones sistémicas moderadas 1 a 2 g IV/IM cada 8-12 h | infecciones graves/Pseudomonas aeruginosa 2 g IV cada 6-8 h",
        "https://api.fda.gov/drug/label.json?search=set_id:302fd27d-0a22-44ea-91fb-1b1ffcf17a1f",
    ),
    _fda(
        "DRG-CEFACLOR",
        "FDA label",
        "Cefaclor oral",
        "224af904-38f3-4210-a750-e21006db4c66",
        "2022-11-01",
        "Adultos: 250 mg VO cada 8 h (puede duplicarse hasta 500 mg cada 8 h en infecciones más graves como neumonía)",
        "https://api.fda.gov/drug/label.json?search=set_id:224af904-38f3-4210-a750-e21006db4c66",
    ),
    _fda(
        "DRG-CEFADROXILO",
        "FDA label",
        "Cefadroxil oral",
        "02566385-46f3-255a-e063-6294a90a1d1c",
        "2024-06-26",
        "Adultos: cistitis no complicada 1 a 2 g/día VO (en 1 o 2 tomas) | otras ITU 2 g/día VO divididos cada 12 h | infecciones de piel/estructuras cutáneas y faringitis/amigdalitis estreptocócica (10 d) 1 g/día VO en 1 o 2 tomas",
        "https://api.fda.gov/drug/label.json?search=set_id:02566385-46f3-255a-e063-6294a90a1d1c",
    ),
    _fda(
        "DRG-CEFDINIR",
        "FDA label",
        "Cefdinir cápsulas orales",
        "10bf69e7-5f7e-4448-9f22-777f137d9666",
        "2023-12-25",
        "Adultos (>=13 años, máx. 600 mg/día): NAC o infección no complicada de piel 300 mg VO cada 12 h por 10 días | exacerbación de bronquitis crónica, sinusitis maxilar o faringitis 300 mg VO cada 12 h o 600 mg cada 24 h por 5-10 días",
        "https://api.fda.gov/drug/label.json?search=set_id:10bf69e7-5f7e-4448-9f22-777f137d9666",
    ),
    _fda(
        "DRG-CEFDITOREN",
        "DailyMed",
        "SPECTRACEF (cefditoren pivoxilo)",
        "1c90b649-5536-417c-82cb-89663137f14f",
        "2013-06-06",
        "Adultos (>=12 años, con comidas): NAC (14 días) o exacerbación de bronquitis crónica (10 días) 400 mg VO cada 12 h | faringitis/amigdalitis o infección cutánea no complicada 200 mg VO cada 12 h",
        "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=1c90b649-5536-417c-82cb-89663137f14f",
    ),
    _fda(
        "DRG-CEFEPIMA",
        "FDA label",
        "Cefepime IV/IM",
        "02aa374f-37b4-456a-b5de-cfd3bbb6ce6e",
        "2023-05-10",
        "Adultos (CrCl >60 mL/min): neumonía moderada-grave 1-2 g IV cada 8-12 h (2 g IV c/8 h si P. aeruginosa) | neutropenia febril empírica 2 g IV cada 8 h | ITU grave, infección de piel o intraabdominal (con metronidazol) 2 g IV cada 12 h | ITU leve-moderada 0.5-1 g IV/IM cada 12 h",
        "https://api.fda.gov/drug/label.json?search=set_id:02aa374f-37b4-456a-b5de-cfd3bbb6ce6e",
    ),
    _fda(
        "DRG-CEFIDEROCOL",
        "FDA label",
        "Fetroja (cefiderocol sulfato tosilato)",
        "75c0c785-38e0-4049-a6fb-b77581f5b35c",
        "2026-02-24",
        "Adultos (CrCl 60-119 mL/min): 2 g IV en infusión de 3 h cada 8 h durante 7 a 14 días (requiere ajuste renal si CrCl <60 o >=120 mL/min)",
        "https://api.fda.gov/drug/label.json?search=set_id:75c0c785-38e0-4049-a6fb-b77581f5b35c",
    ),
    _fda(
        "DRG-CEFOTETAN",
        "FDA label",
        "Cefotetan IV/IM",
        "33b13b93-58ce-44c7-b9a2-af3b3a333f80",
        "2024-04-11",
        "Adultos (máx. 6 g/día): régimen habitual 1 a 2 g IV o IM cada 12 h (ITU: 500 mg a 2 g cada 12 h o 1-2 g cada 24 h | infecciones graves 2 g IV cada 12 h | riesgo vital 3 g IV cada 12 h | profilaxis quirúrgica 1-2 g IV dosis única preoperatoria)",
        "https://api.fda.gov/drug/label.json?search=set_id:33b13b93-58ce-44c7-b9a2-af3b3a333f80",
    ),
    _fda(
        "DRG-CEFOXITINA",
        "FDA label",
        "Cefoxitin Sodium IV",
        "2a9d1e7b-96ee-4e6c-a1e8-47b76b924422",
        "2023-07-10",
        "Adultos: 1 a 2 g IV cada 6 a 8 h según gravedad y susceptibilidad (ajustar mantenimiento en insuficiencia renal tras dosis de carga de 1-2 g)",
        "https://api.fda.gov/drug/label.json?search=set_id:2a9d1e7b-96ee-4e6c-a1e8-47b76b924422",
    ),
    _fda(
        "DRG-CEFPODOXIMA",
        "FDA label",
        "Cefpodoxime Proxetil oral",
        "1b405104-650b-c8e3-e063-6294a90a9e8a",
        "2024-06-19",
        "Adultos (>=12 años, con alimento): NAC, bronquitis crónica o sinusitis maxilar 200 mg VO cada 12 h (10-14 d) | faringitis o ITU no complicada 100 mg VO cada 12 h | infección piel/partes blandas 400 mg VO cada 12 h | gonorrea no complicada 200 mg VO dosis única",
        "https://api.fda.gov/drug/label.json?search=set_id:1b405104-650b-c8e3-e063-6294a90a9e8a",
    ),
    _fda(
        "DRG-CEFPROZILO",
        "FDA label",
        "Cefprozil oral",
        "14527f4a-ce99-449d-a5a5-9edd7fb28dee",
        "2025-10-10",
        "Adultos (>=13 años, por 10 días): faringitis/amigdalitis 500 mg VO cada 24 h | bronquitis crónica 500 mg VO cada 12 h | sinusitis aguda 250-500 mg VO cada 12 h | infección piel/estructuras cutáneas no complicada 250 mg c/12 h, 500 mg c/24 h o 500 mg c/12 h",
        "https://api.fda.gov/drug/label.json?search=set_id:14527f4a-ce99-449d-a5a5-9edd7fb28dee",
    ),
    _fda(
        "DRG-CEFTAZIDIMA",
        "FDA label",
        "Ceftazidime IV/IM",
        "112c5457-8d71-49f5-b531-9761d7d38c93",
        "2026-08-03",
        "Adultos: dosis habitual 1 g IV o IM cada 8 a 12 h (ITU no complicada 250 mg c/12 h | infección ósea/articular 2 g IV c/12 h | meningitis, infección intraabdominal/ginecológica grave o infección vital en inmunocomprometido 2 g IV cada 8 h)",
        "https://api.fda.gov/drug/label.json?search=set_id:112c5457-8d71-49f5-b531-9761d7d38c93",
    ),
    _fda(
        "DRG-CEFTAZIDIMA-AVIBACTAM",
        "FDA label",
        "AVYCAZ (ceftazidima y avibactam)",
        "d9c2803f-dc9c-4b19-b4a3-8303bc8c15fd",
        "2025-04-30",
        "Adultos (CrCl >50 mL/min): 2.5 g (2 g ceftazidima + 0.5 g avibactam) IV en infusión de 2 h cada 8 h para cIAI (asociado a metronidazol 500 mg IV c/8 h), cUTI/pielonefritis y HABP/VABP",
        "https://api.fda.gov/drug/label.json?search=set_id:d9c2803f-dc9c-4b19-b4a3-8303bc8c15fd",
    ),
    _fda(
        "DRG-CEFTIBUTENO",
        "DailyMed",
        "CEDAX (ceftibuteno dihidrato)",
        "2dd58c88-142f-41ad-bc31-0a4fff074970",
        "2010-01-15",
        "Adultos (>=12 años): 400 mg VO cada 24 h durante 10 días (exacerbación bacteriana de bronquitis crónica, faringitis/amigdalitis o otitis media aguda)",
        "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=2dd58c88-142f-41ad-bc31-0a4fff074970",
    ),
    _fda(
        "DRG-CEFTOLOZANO-TAZOBACTAM",
        "FDA label",
        "ZERBAXA (ceftolozano y tazobactam)",
        "70ac1d90-eff3-4f0b-9f46-5846c571b32f",
        "2026-05-12",
        "Adultos (infusión IV de 1 h cada 8 h): cIAI (con metronidazol 500 mg IV c/8 h, 4-14 días) y cUTI/pielonefritis (7 días): 1.5 g (1 g ceftolozano + 0.5 g tazobactam) IV cada 8 h | HABP/VABP (8-14 días): 3 g (2 g + 1 g) IV cada 8 h",
        "https://api.fda.gov/drug/label.json?search=set_id:70ac1d90-eff3-4f0b-9f46-5846c571b32f",
    ),
    _fda(
        "DRG-CEFUROXIMA",
        "FDA label",
        "Cefuroxime Sodium IV / Cefuroxime Axetil oral",
        "07170ee3-1a24-424f-a2a2-00bc92e98f85",
        "2020-12-05",
        "Adultos IV: 750 mg a 1.5 g IV cada 8 h por 5-10 días (hasta 1.5 g c/6 h en infecciones vitales, máx. 3 g c/8 h en meningitis, profilaxis quirúrgica 1.5 g IV pre-incisión) [FDA label, setid 07170ee3-1a24-424f-a2a2-00bc92e98f85, pub. 2020-12-05] | VO (cefuroxima axetilo): 250-500 mg VO cada 12 h por 7-10 días (Lyme temprano 500 mg c/12 h × 20 d, gonorrea no complicada 1 g dosis única) [FDA label, setid 119c4d09-2324-498f-9318-1f8db49ad4b6, pub. 2025-10-08]",
        "https://api.fda.gov/drug/label.json?search=set_id:07170ee3-1a24-424f-a2a2-00bc92e98f85",
    ),
    _fda(
        "DRG-IMIPENEM-CILASTATINA-RELEBACTAM",
        "FDA label",
        "RECARBRIO (imipenem, cilastatina y relebactam)",
        "be32f468-738b-40df-a425-591e12f65159",
        "2025-12-09",
        "Adultos (CrCl >=90 mL/min): 1.25 g (imipenem 500 mg, cilastatina 500 mg, relebactam 250 mg) IV en infusión de 30 min cada 6 h (ajustar en insuficiencia renal, contraindicado si CrCl <15 mL/min sin hemodiálisis en <48 h)",
        "https://api.fda.gov/drug/label.json?search=set_id:be32f468-738b-40df-a425-591e12f65159",
    ),
]


REMAINING_NULL_HUECOS: list[dict] = [
    {
        "drug_id": "DRG-BETRIXABAN",
        "chapter": "CH-36",
        "reason": "0 resultados en openFDA y DailyMed (Bevyxxa retirado del índice SPL activo).",
    },
    {
        "drug_id": "DRG-CIRAPARANTAG",
        "chapter": "CH-36",
        "reason": "0 resultados en openFDA y DailyMed (agente investigacional sin etiqueta FDA).",
    },
    {
        "drug_id": "DRG-ACIDO-NALIDIXICO",
        "chapter": "CH-57",
        "reason": "Solo pólvora API en DailyMed (setid 6de887f9-a7e8-4062-abd1-5ba77960c0f8) sin sección 34068-7 ni etiqueta clínica oral.",
    },
    {
        "drug_id": "DRG-NORFLOXACINA",
        "chapter": "CH-57",
        "reason": "0 etiquetas activas de norfloxacina en openFDA y DailyMed.",
    },
    {
        "drug_id": "DRG-SULFAMETOXAZOL",
        "chapter": "CH-57",
        "reason": "Sin etiquetas de monoterapia en openFDA/DailyMed (solo combinación TMP-SMX, ya cubierta en DRG-COTRIMOXAZOL).",
    },
    {
        "drug_id": "DRG-BACITRACINA",
        "chapter": "CH-58",
        "reason": "Solo pomada OTC tópica 500 U/g (setid 00747e3a-389c-46bc-b6b9-9b3d1d98dbcf) con indicación no numérica ('pequeña cantidad 1-3 veces/día') para cortes menores; 0 etiquetas oftálmicas/Rx sistémicas.",
    },
    {
        "drug_id": "DRG-CLOXACILINA",
        "chapter": "CH-58",
        "reason": "DailyMed solo devolvió suspensiones intramamarias veterinarias bovinas (ORBENIN-DC / DRY-CLOX); 0 etiquetas humanas.",
    },
    {
        "drug_id": "DRG-TEICOPLANINA",
        "chapter": "CH-58",
        "reason": "0 resultados en openFDA y DailyMed (no aprobada por FDA en EE.UU.).",
    },
]
