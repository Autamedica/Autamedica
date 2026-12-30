"""
Verified pharmacological families (7 new: FAM-SERM-ONCOLOGICOS, FAM-SERD,
FAM-INHIBIDORES-AROMATASA, FAM-AGONISTAS-GNRH, FAM-ANTAGONISTAS-GNRH,
FAM-ANTIANDROGENOS-AR, FAM-INHIBIDORES-CYP17A1; reuses existing
FAM-MODULADORES-UTERINOS-PROGESTAGENOS from CH-48) and 25 new active ingredients
extracted from Goodman & Gilman 14e, Chapter 73: Hormonas, antagonistas de
receptor hormonal y fármacos relacionados para el tratamiento del cáncer
(pp. PDF 2689-2717, Claudine Isaacs; Kerry L. Burnstein; Anna T. Riegel; with
explicit cross-references to APP-01 pp. 2959-2960, Cap. 18 p. 629, Cap. 46,
Cap. 48, Cap. 49, Cap. 50, Cap. 52, Cap. 61 and Cap. 71).

Strict non-fabrication & source-precedence rules:
- Zero pre-existing CH-73 records existed; zero existing records from other
  chapters are modified (updated = 0).
- Existing drugs from other primary chapters referenced in CH-73
  (DRG-PREDNISONA [CH-50], DRG-DEXAMETASONA [CH-50], DRG-HIDROCORTISONA [CH-50],
  DRG-KETOCONAZOL [CH-61], DRG-FINASTERIDA [CH-49], DRG-EVEROLIMUS [CH-39],
  DRG-RIBOCICLIB [CH-71], DRG-WARFARINA [CH-36], DRG-RIFAMPICINA [CH-65],
  DRG-PAROXETINA [CH-18], DRG-FLUOXETINA [CH-18], DRG-CIMETIDINA [CH-53],
  DRG-ERITROMICINA [CH-60], DRG-GEMFIBROZILO [CH-37], DRG-PIOGLITAZONA [CH-51],
  DRG-ROSIGLITAZONA [CH-51], DRG-FENTANILO [CH-23], DRG-NIFEDIPINO [CH-31],
  DRG-QUETIAPINA [CH-19], DRG-QUINIDINA [CH-34], DRG-FEXOFENADINA [CH-43],
  DRG-ROSUVASTATINA [CH-37], DRG-PRAZOSINA [CH-14], DRG-GLIBENCLAMIDA [CH-51],
  DRG-SULFASALAZINA [CH-55], DRG-RISPERIDONA [CH-19], DRG-METOPROLOL [CH-14],
  DRG-NEBIVOLOL [CH-14], DRG-IMIPRAMINA [CH-18], DRG-CODEINA [CH-23],
  DRG-TRAMADOL [CH-23], DRG-AMIODARONA [CH-34], DRG-DICLOFENACO [CH-42],
  DRG-IBUPROFENO [CH-42], DRG-ETANOL [CH-27], etc.) are reused without
  duplication.
- Cross-chapter drugs explicitly deferred to their primary chapters:
  Raloxifeno, Bazedoxifeno, Ospemifeno, Acetato de medroxiprogesterona (CH-48),
  Nafarelina (CH-46/CH-48), Dutasterida (CH-49), Palbociclib, Abemaciclib y
  Alpelisib (CH-71).
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (12 new drugs).
- Where Goodman 14e lacks a numeric adult prescribing regimen, official openFDA
  human prescription labels fill ONLY `guardia_adult_dosing` with exact `set_id`
  and publication date (8 new drugs: Toremifeno, Acetato de megestrol,
  Leuprolida, Goserelina, Triptorelina, Cetrorelix, Nilutamida, Flutamida).
- Discontinued, non-US, or pediatric-only-label agents lacking numeric adult
  dosing in Goodman 14e and lacking active adult monotherapy labels in
  openFDA/DailyMed remain explicitly blocked with `guardia_adult_dosing = None`
  and `dosing_source = None` (5 drugs: Histrelina, Buserelina, Abarelix,
  Aminoglutetimida, Formestano).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH73 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 73 (Claudine Isaacs; Kerry L. Burnstein; Anna T. Riegel)"
)


def _drug(
    did: str,
    inn_es: str,
    inn_en: str,
    dcb_pt: str | None,
    synonyms: list[str],
    family_id: str | None,
    category: str,
    pages: str,
    priority: str,
    indications: list[str],
    moa: str,
    bioavail: str | None,
    half_life: str | None,
    protein_binding: str | None,
    metabolism: str,
    elimination: str,
    adult_dosing: str | None,
    dosing_source: str | None,
    renal_adj: str,
    hepatic_adj: str,
    preg_lact: str,
    bib_extra: str = "",
    pk_classifier_families: list[str] | None = None,
) -> dict:
    bib = f"{REF_CH73}, {pages}."
    if bib_extra:
        bib = f"{REF_CH73}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-73",
        "source_pages": pages,
        "monograph_status": "validated_monograph",
        "guardia_priority": priority,
        "guardia_clinical_indications": indications,
        "mechanism_of_action": moa,
        "pk_oral_bioavailability": bioavail,
        "pk_half_life": half_life,
        "pk_protein_binding": protein_binding,
        "metabolism_pathway": metabolism,
        "elimination_route": elimination,
        "guardia_adult_dosing": adult_dosing,
        "dosing_source": dosing_source,
        "renal_adjustment_summary": renal_adj,
        "hepatic_adjustment_summary": hepatic_adj,
        "pregnancy_lactation_summary": preg_lact,
        "evidence_level": "clinical",
        "bibliographic_ref": bib,
        "validation_status": "validated",
    }


FAMILIES: list[dict] = [
    {
        "id": "FAM-SERM-ONCOLOGICOS",
        "name_es": "Moduladores selectivos de los receptores estrogénicos (SERM) en oncología",
        "parent_family_id": None,
        "source_chapter_id": "CH-73",
        "source_pages": "2691-2693, 2697-2700, 2710",
        "category": "Hormonoterapia oncológica - Antiestrógeno SERM",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Inhibidores competitivos de la unión de estrógenos (17β-estradiol) a los receptores "
            "estrogénicos ERα/ERβ que reacomodan la hélice 12 del dominio de unión al ligando: "
            "en el tejido mamario reclutan correpresores transcripcionales (antagonismo), mientras "
            "en endometrio, hueso, hígado y coagulación pueden reclutar coactivadores (agonismo "
            "estrogénico parcial dependiente de tejido) (pp. 2692-2693, 2697-2698)."
        ),
        "class_guardia_alerts": [
            "Efectos agonistas estrogénicos de clase: mayor riesgo de tromboembolia venosa (TVP/embolia pulmonar, acentuado con edad y cirugía) e hiperplasia/carcinoma endometrial (2 a 3 veces con tamoxifeno >2 años en posmenopáusicas) (pp. 2698-2699, 2710).",
            "Interacciones críticas sobre CYP3A4 (inductores potentes reducen AUC/Cmáx) y anticoagulantes cumarínicos (warfarina: potenciación del INR por CYP2C9); toremifeno prolonga además el intervalo QT (pp. 2698, 2700, 2710).",
            "Efectos adversos frecuentes por antagonismo mamario/sistémico: bochornos, secreción/sangrado vaginal, irregularidades menstruales y cataratas; suspender temporalmente antes de cirugía programada (pp. 2699, 2710).",
        ],
        "cross_reactivity_notes": (
            "Tamoxifeno y toremifeno son trifeniletilenos con perfil farmacológico y efectos "
            "adversos similares (salvo prolongación del intervalo QT documentada en toremifeno); "
            "la progresión bajo un SERM suele mostrar resistencia cruzada entre trifeniletilenos "
            "y motiva cambio a IA o SERD (pp. 2699-2700, 2710)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH73}, pp. 2691-2693, 2697-2700, 2710.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-SERD",
        "name_es": "Reductores selectivos de los receptores estrogénicos (SERD / antiestrógenos puros)",
        "parent_family_id": None,
        "source_chapter_id": "CH-73",
        "source_pages": "2691-2693, 2700, 2710",
        "category": "Hormonoterapia oncológica - Antiestrógeno puro SERD",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Antiestrógenos puros esteroideos (prototipo: fulvestrant) que se unen a los receptores "
            "estrogénicos con afinidad >100 veces superior al tamoxifeno, bloquean la dimerización "
            "del ER y exponen una región que dirige al receptor a degradación proteasómica, "
            "suprimiendo la transcripción dependiente de estrógenos sin actividad agonista en "
            "ningún tejido (pp. 2692, 2700, 2710)."
        ),
        "class_guardia_alerts": [
            "Carece de efectos agonistas estrogénicos en endometrio; mantiene sensibilidad parcial en tumores metastásicos resistentes con mutaciones adquiridas de ERα (pp. 2700, 2710).",
            "Administración exclusivamente intramuscular con esquema de impregnación en el primer mes (días 1, 15, 29 y luego mensual); la inyección lenta reduce reacciones en el sitio de aplicación (~10%) (pp. 2692, 2700).",
            "Metabolismo hepático con participación principal de CYP3A4 y t1/2 plasmática ~40 días; no se han documentado interacciones medicamentosas mayores en Goodman 14e (pp. 2700, 2710).",
        ],
        "cross_reactivity_notes": (
            "Fulvestrant es el único SERD aprobado por la FDA en Goodman 14e y carece de "
            "actividad agonista uterina propia de los SERM (p. 2700)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH73}, pp. 2691-2693, 2700, 2710.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-AROMATASA",
        "name_es": "Inhibidores de la aromatasa (CYP19A1) esteroideos y no esteroideos",
        "parent_family_id": None,
        "source_chapter_id": "CH-73",
        "source_pages": "2691-2692, 2700-2704, 2711",
        "category": "Hormonoterapia oncológica - Inhibidor de la síntesis de estrógenos",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Bloquean la enzima aromatasa (CYP19A1) responsable de convertir androstenediona y "
            "testosterona en estrona y estradiol en tejidos periféricos y tumorales (>95% de "
            "reducción en la aromatización corporal total tras 1 mes): tipo 1 esteroideos "
            "(exemestano, formestano) se unen covalentemente e inactivan de manera irreversible "
            "el sitio del sustrato; tipo 2 no esteroideos (anastrozol, letrozol) se unen "
            "reversiblemente al grupo hem de CYP19A1 (pp. 2701-2703)."
        ),
        "class_guardia_alerts": [
            "CONTRAINDICADOS como monoterapia en mujeres premenopáusicas con función ovárica intacta: aumentan gonadotropinas y pierden eficacia si no se asocian a supresión ovárica (agonista GnRH u ooforectomía) (pp. 2702, 2711).",
            "Depleción estrogénica profunda: causan pérdida significativa de densidad mineral ósea (columna lumbar y cadera), osteoporosis, fracturas, artralgias, sequedad vaginal y disfunción sexual; considerar bisfosfonatos (pp. 2703, 2711).",
            "No coadministrar con estrógenos exógenos (reducen la eficacia del IA) ni simultáneamente con tamoxifeno (reduce 27% niveles de anastrozol); tóxicos para el feto en embarazo (pp. 2703-2704, 2711).",
        ],
        "cross_reactivity_notes": (
            "Los IA no esteroideos tipo 2 (anastrozol, letrozol) y el inactivador esteroideo "
            "irreversible tipo 1 (exemestano) comparten eficacia clínica y toxicidad ósea/articular; "
            "tras progresión con un IA tipo 2 no esteroideo puede existir respuesta a exemestano "
            "combinado con everolimús (pp. 2703-2704)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH73}, pp. 2691-2692, 2700-2704, 2711.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-AGONISTAS-GNRH",
        "name_es": "Agonistas de la hormona liberadora de gonadotropinas (GnRH / LHRH)",
        "parent_family_id": None,
        "source_chapter_id": "CH-73",
        "source_pages": "2692-2696, 2711-2712",
        "category": "Hormonoterapia oncológica - Castración médica / Supresión ovárica",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Análogos sintéticos de acción prolongada 100 veces más potentes que la GnRH natural "
            "que, tras una liberación inicial transitoria de LH/FSH (destello hormonal de 1-2 "
            "semanas), inducen desensibilización y regulación a la baja de los receptores de GnRH "
            "en la adenohipófisis, logrando niveles de castración de testosterona (≤50 ng/100 mL) "
            "en varones a las 3-4 semanas o supresión estrogénica posmenopáusica en mujeres "
            "(pp. 2694-2696, 2711-2712)."
        ),
        "class_guardia_alerts": [
            "FENÓMENO DEL PICO DE TESTOSTERONA (tumor flare): en varones con cáncer prostático metastásico puede desencadenar dolor óseo agudo, compresión medular u obstrucción vesical durante 2-3 semanas; cubrir con antagonista AR oral durante 2-4 semanas o preferir antagonista de GnRH (pp. 2695-2696, 2711).",
            "Aumento pequeño pero significativo del riesgo de diabetes mellitus y cardiopatía coronaria (bajo advertencia de la FDA desde 2010), además de osteoporosis, fracturas, pérdida de masa muscular, anemia, bochornos y disfunción sexual (pp. 2696, 2711).",
            "En mujeres premenopáusicas con cáncer mamario ER+ se combinan con tamoxifeno, IA o fulvestrant; no presentan interacciones metabólicas CYP mayores documentadas (pp. 2692, 2696, 2711-2712).",
        ],
        "cross_reactivity_notes": (
            "Todos los agonistas de GnRH de depósito (leuprolida, goserelina, triptorelina, "
            "histrelina, buserelina) comparten el mecanismo de regulación a la baja hipofisaria, "
            "el pico inicial de testosterona y el perfil de toxicidad por hipogonadismo "
            "(pp. 2695-2696, 2711-2712)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH73}, pp. 2692-2696, 2711-2712.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTAGONISTAS-GNRH",
        "name_es": "Antagonistas del receptor de GnRH (LHRH)",
        "parent_family_id": None,
        "source_chapter_id": "CH-73",
        "source_pages": "2693-2694, 2696-2697, 2712",
        "category": "Hormonoterapia oncológica - Antagonista directo de GnRH",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Antagonistas competitivos reversibles del receptor hipofisario de GnRH que bloquean "
            "de forma inmediata la secreción de LH y FSH sin estimular liberación inicial, "
            "reduciendo rápidamente la testosterona sérica a niveles de castración sin fenómeno "
            "de pico hormonal (pp. 2694, 2696-2697, 2712)."
        ),
        "class_guardia_alerts": [
            "Evitan el pico inicial de testosterona y la reactivación tumoral aguda; suprimen más eficazmente la FSH y muestran menor incidencia de eventos cardiovasculares mayores que los agonistas de GnRH (pp. 2697, 2712).",
            "Riesgo de prolongación del intervalo QT/QTc por privación androgénica (documentado en degarelix y relugolix); evaluar ECG basal y electrolitos (pp. 2697, 2712).",
            "Los antagonistas peptídicos antiguos (abarelix retirado, cetrorelix) se asocian a reacciones alérgicas sistémicas graves, ausentes en degarelix y en el antagonista oral no peptídico relugolix (p. 2697).",
        ],
        "cross_reactivity_notes": (
            "Relugolix es no peptídico oral (metabolizado por CYP3A4 y sustrato de P-gp) mientras "
            "degarelix es peptídico subcutáneo (hidrólisis hepatobiliar sin CYP/P-gp); no existe "
            "reactividad alérgica cruzada con los péptidos antiguos retirados (p. 2697)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH73}, pp. 2693-2694, 2696-2697, 2712.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTIANDROGENOS-AR",
        "name_es": "Antagonistas no esteroideos del receptor androgénico (AR) de 1.ª y 2.ª generación",
        "parent_family_id": None,
        "source_chapter_id": "CH-73",
        "source_pages": "2693-2695, 2705-2707, 2712-2713",
        "category": "Hormonoterapia oncológica - Antiandrógeno bloqueador del receptor AR",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Antagonistas competitivos no esteroideos que impiden la unión de testosterona y "
            "dihidrotestosterona (DHT) al receptor androgénico (AR), reduciendo su translocación "
            "nuclear, reclutamiento de coactivadores y transcripción génica dependiente de "
            "andrógenos; los agentes de 2.ª generación (enzalutamida, apalutamida, darolutamida) "
            "tienen 5 a 8 veces mayor afinidad que los de 1.ª generación (bicalutamida, flutamida, "
            "nilutamida) y se indican junto a ADT (pp. 2693-2695, 2705-2707)."
        ),
        "class_guardia_alerts": [
            "Indicación estándar en combinación con ADT (castración médica o quirúrgica); bicalutamida en monoterapia es significativamente inferior a la castración (pp. 2694, 2705, 2707).",
            "Interacciones PK críticas y divergentes dentro de la clase: enzalutamida y apalutamida son potentes inductores de CYP3A4/CYP2C19 (y CYP2C9 en enzalutamida) capaces de afectar hasta 50% de los fármacos; darolutamida no induce CYP pero inhibe BCRP/OATP1B1/1B3; bicalutamida inhibe CYP3A4 y desplaza cumarínicos (pp. 2706-2707, 2712-2713).",
            "Toxicidades específicas de clase: convulsiones en enzalutamida (0.5%-2.2%) y apalutamida (0.2%, no observadas con exceso en darolutamida que no cruza BHE); QT prolongado en apalutamida; hepatotoxicidad letal rara en flutamida; neumonitis intersticial e intolerancia al alcohol en nilutamida (pp. 2706-2707).",
        ],
        "cross_reactivity_notes": (
            "La resistencia en CRPC suele ocurrir por amplificación, variantes de empalme (sin "
            "dominio ligando) o mutaciones somáticas del AR que generan resistencia cruzada "
            "parcial entre antiandrógenos y abiraterona; en cambio, los perfiles de toxicidad "
            "neurológica, hepática y de interacciones CYP difieren sustancialmente entre "
            "moléculas (pp. 2694-2695, 2706-2708)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH73}, pp. 2693-2695, 2705-2707, 2712-2713.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-CYP17A1",
        "name_es": "Inhibidores de la síntesis de andrógenos (inhibidores de CYP17A1)",
        "parent_family_id": "FAM-INHIBIDORES-ESTEROIDOGENESIS",
        "source_chapter_id": "CH-73",
        "source_pages": "2693-2695, 2707-2708, 2713",
        "category": "Hormonoterapia oncológica - Inhibidor de esteroidogénesis androgénica",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Inhibición irreversible y selectiva de las actividades 17α-hidroxilasa y 17,20-liasa "
            "de la enzima CYP17A1 en testículo, glándula suprarrenal y tejido tumoral prostático, "
            "bloqueando la conversión de pregnenolona y progesterona en precursores androgénicos "
            "(DHEA, androstenediona) hasta llevar la testosterona circulante a niveles casi "
            "indetectables (pp. 2693, 2707-2708)."
        ),
        "class_guardia_alerts": [
            "EXCESO MINERALOCORTICOIDE POR ELEVACIÓN DE ACTH: administrar siempre junto con prednisona (o dexametasona) para compensar la supresión de cortisol y mitigar hipertensión, hipopotasemia, retención hídrica y arritmias (pp. 2694, 2708, 2713).",
            "Efecto alimentario marcado: tomar en ayunas (1000 mg/día) porque los alimentos elevan intensamente Cmáx y AUC; alternativa NCCN avalada en Goodman: 250 mg/día con desayuno bajo en grasa (p. 2708).",
            "Interacciones CYP múltiples: sustrato de CYP3A4 (evitar inductores potentes) e inhibidor de CYP2D6 y CYP2C8 (vigilar o ajustar β-bloqueantes, opioides profármacos, antidepresivos, amiodarona, AINE y glitazonas); hepatotoxicidad y mayor mortalidad a corto plazo en ancianos con cardiopatía preexistente (pp. 2708, 2713).",
        ],
        "cross_reactivity_notes": (
            "Acetato de abiraterona posee mayor potencia, selectividad por CYP17A1 y beneficio "
            "en supervivencia que el ketoconazol fuera de etiqueta (CH-61), con menor toxicidad "
            "general aunque comparte el requerimiento de reemplazo glucocorticoide (p. 2708)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH73}, pp. 2693-2695, 2707-2708, 2713.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # =========================================================================
    # 1. SERM ONCOLÓGICOS (2)
    # =========================================================================
    _drug(
        did="DRG-TAMOXIFENO",
        inn_es="Tamoxifeno",
        inn_en="Tamoxifen",
        dcb_pt="citrato de tamoxifeno",
        synonyms=["Tamoxifeno citrato", "Nolvadex", "Tamoxifen citrate", "4-hidroxitamoxifeno profármaco"],
        family_id="FAM-SERM-ONCOLOGICOS",
        category="Hormonoterapia oncológica - SERM",
        pages="2691-2693, 2697-2699, 2710",
        priority="high",
        indications=[
            "Tratamiento adyuvante de cáncer mamario ER+/PR+ en mujeres premenopáusicas (5 a 10 años, solo o con agonista GnRH) y posmenopáusicas (2 a 5 años antes de IA o alternativa a IA) (pp. 2692, 2699, 2710).",
            "Tratamiento de cáncer mamario ER+/PR+ avanzado o metastásico en mujeres pre/posmenopáusicas y en varones (p. 2691, 2692, 2699, 2710).",
            "Quimioprevención del cáncer mamario ER+ en mujeres premenopáusicas y posmenopáusicas de alto riesgo (5 años; reduce incidencia 40%-50%) (pp. 2692, 2697, 2699, 2710).",
            "Carcinoma endometrial metastásico de baja malignidad (uso ocasional) (pp. 2695, 2710).",
        ],
        moa=(
            "Modulador selectivo de los receptores estrogénicos (SERM) que inhibe competitivamente "
            "la unión de 17β-estradiol a ERα/ERβ; su metabolito activo 4-hidroxitamoxifeno y "
            "endoxifeno reacomodan la hélice 12 reclutando correpresores en mama (efecto "
            "antagonista antiproliferativo) y coactivadores en endometrio, coagulación, hueso e "
            "hígado (agonismo parcial) (pp. 2692-2693, 2697-2698)."
        ),
        bioavail="Absorción oral fácil; Tmáx 3 a 7 h; estado de equilibrio en 4 a 6 semanas (3 a 4 semanas en Cuadro resumen; p. 2698, 2710; APP-01 p. 2960).",
        half_life="t1/2 terminal ~7 días (4 a 11 días en fase de acumulación; APP-01 p. 2960; p. 2698).",
        protein_binding=">98% (APP-01 p. 2960).",
        metabolism=(
            "Metabolismo hepático extenso por CYP3A4/5 y CYP2D6 hacia N-desmetiltamoxifeno y por "
            "CYP2D6 hacia los metabolitos de alta afinidad 4-hidroxitamoxifeno y endoxifeno "
            "(4-hidroxi-N-desmetiltamoxifeno), seguido de glucuronidación y circulación "
            "enterohepática (p. 2698; APP-01 p. 2960)."
        ),
        elimination="Excreción predominante en heces como glucurónidos y metabolitos tras circulación enterohepática; excreción renal mínima (<1% sin cambios; p. 2698; APP-01 p. 2960).",
        adult_dosing="20 mg VO una vez al día (adyuvancia 5 a 10 años, quimioprevención 5 años o enfermedad metastásica hasta progresión o toxicidad) (Cuadro 73-1 p. 2692; p. 2698).",
        dosing_source="Goodman 14e",
        renal_adj="Excreción urinaria mínima (<1%); Goodman 14e no reporta ajuste por insuficiencia renal (p. 2698; APP-01 p. 2960).",
        hepatic_adj="Metabolismo hepático extenso y asociación con hígado graso (rara vez clínicamente relevante); vigilar función hepática en hepatopatía crónica (pp. 2698-2699).",
        preg_lact="Induce ovulación y está contraindicado en el embarazo por riesgo fetal de SERM; requiere anticoncepción no hormonal eficaz en mujeres premenopáusicas (pp. 2697, 2699).",
        bib_extra="APP-01 pp. 2959-2960; Cap. 18 p. 629",
    ),
    _drug(
        did="DRG-TOREMIFENO",
        inn_es="Toremifeno",
        inn_en="Toremifene",
        dcb_pt="citrato de toremifeno",
        synonyms=["Toremifeno citrato", "Fareston", "Toremifene citrate"],
        family_id="FAM-SERM-ONCOLOGICOS",
        category="Hormonoterapia oncológica - SERM",
        pages="2697, 2699-2700, 2710",
        priority="medium",
        indications=[
            "Tratamiento del cáncer mamario metastásico ER+ o con receptor desconocido en mujeres posmenopáusicas (pp. 2700, 2710).",
            "Tratamiento de tumores desmoides (uso descrito en Goodman 14e p. 2700).",
        ],
        moa=(
            "Derivado trifeniletileno del tamoxifeno (SERM) con unión competitiva a receptores "
            "estrogénicos y perfil farmacológico, eficacia antitumoral y efectos agonistas/"
            "antagonistas tisulares similares a los del tamoxifeno (pp. 2697, 2700, 2710)."
        ),
        bioavail="Administración oral una vez al día; biodisponibilidad no cuantificada en Goodman 14e (pp. 2700, 2710).",
        half_life="No especificada en Goodman 14e (perfil farmacológico similar a tamoxifeno; p. 2700).",
        protein_binding="No especificada en Goodman 14e (p. 2700).",
        metabolism="Metabolismo hepático dependiente de CYP3A4 (inductores e inhibidores de CYP3A4 modifican AUC y Cmáx) e interacción con sustratos de CYP2C9 (warfarina, fenitoína) (p. 2710).",
        elimination="Eliminación predominantemente metabólica hepática (pp. 2700, 2710).",
        adult_dosing=(
            "60 mg VO una vez al día en mujeres posmenopáusicas con cáncer mamario metastásico "
            "hasta progresión de la enfermedad (openFDA Fareston, set_id 2cab8dd1-3a10-48e6-86ce-0e5275ed49e5, 2024-11-13; Goodman 14e sin dosis numérica)."
        ),
        dosing_source="FDA label",
        renal_adj="Goodman 14e no reporta ajuste renal; vigilar electrolitos (K+/Mg2+) por riesgo de prolongación QT (pp. 2700, 2710).",
        hepatic_adj="Metabolismo principalmente hepático (CYP3A4); vigilar función hepática y evitar acumulación que incrementa riesgo de prolongación del intervalo QT (p. 2710).",
        preg_lact="Indicado únicamente en mujeres posmenopáusicas; evitar en embarazo y lactancia (pp. 2700, 2710).",
        bib_extra="openFDA Fareston set_id 2cab8dd1-3a10-48e6-86ce-0e5275ed49e5 (2024-11-13) solo para dosis adulta NULL en Goodman 14e",
    ),

    # =========================================================================
    # 2. SERD (1)
    # =========================================================================
    _drug(
        did="DRG-FULVESTRANT",
        inn_es="Fulvestrant",
        inn_en="Fulvestrant",
        dcb_pt="fulvestranto",
        synonyms=["Faslodex", "Fulvestranto", "ICI 182780"],
        family_id="FAM-SERD",
        category="Hormonoterapia oncológica - SERD (antiestrógeno puro)",
        pages="2691-2692, 2697, 2700, 2705, 2710",
        priority="high",
        indications=[
            "Cáncer mamario ER+/PR+ avanzado o metastásico en mujeres posmenopáusicas (monoterapia o combinado con inhibidores de CDK4/6 o inhibidor de PI3K alpelisib) tras progresión con antiestrógenos (pp. 2692, 2700, 2705, 2710).",
            "Cáncer mamario ER+/PR+ metastásico en mujeres premenopáusicas combinado con agonista de GnRH (pp. 2692, 2696, 2700).",
        ],
        moa=(
            "Antiestrógeno puro esteroideo (SERD) que se une a ER con afinidad >100 veces mayor "
            "que tamoxifeno, inhibe su dimerización y promueve su degradación en el proteasoma, "
            "disminuyendo el contenido celular de ER sin ninguna actividad agonista estrogénica "
            "(pp. 2692, 2700, 2710)."
        ),
        bioavail="Administración intramuscular de depósito; Cpmáx ~7 días tras inyección IM; estado de equilibrio en el primer mes con esquema de impregnación (p. 2700).",
        half_life="t1/2 plasmática aproximada de 40 días (p. 2700).",
        protein_binding="Unión extensa a proteínas plasmáticas (molécula muy lipófila; p. 2700).",
        metabolism=(
            "Metabolismo hepático por múltiples vías análogas a esteroides (oxidación, "
            "hidroxilación aromática y conjugación), con CYP3A4 como principal isoenzima "
            "implicada; metabolito 17-ceto conserva solo 22% de actividad antiestrogénica (p. 2700)."
        ),
        elimination="Eliminación metabólica hepatobiliar; <1% del fármaco original se excreta en orina (p. 2700).",
        adult_dosing=(
            "500 mg IM los días 1, 15 y 29 (impregnación inicial en el primer mes), seguidos de "
            "500 mg IM una vez al mes (aplicación lenta para disminuir reacciones locales) "
            "(Cuadro 73-1 p. 2692; p. 2700)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Excreción renal <1% del fármaco original; no se reporta ajuste en disfunción renal leve a moderada en Goodman 14e (p. 2700).",
        hepatic_adj="Metabolismo hepático principal (vías esteroideas/CYP3A4); vigilar exposición en insuficiencia hepática moderada a grave (p. 2700).",
        preg_lact="Contraindicado en el embarazo; en mujeres premenopáusicas requiere supresión ovárica (agonista GnRH) y anticoncepción efectiva (pp. 2692, 2700).",
    ),

    # =========================================================================
    # 3. INHIBIDORES DE LA AROMATASA (5: 3 de 3.ª gen + 2 históricos bloqueados)
    # =========================================================================
    _drug(
        did="DRG-ANASTROZOL",
        inn_es="Anastrozol",
        inn_en="Anastrozole",
        dcb_pt="anastrozol",
        synonyms=["Arimidex", "Anastrozole"],
        family_id="FAM-INHIBIDORES-AROMATASA",
        category="Hormonoterapia oncológica - Inhibidor de la aromatasa no esteroideo (tipo 2)",
        pages="2692, 2700-2703, 2711",
        priority="high",
        indications=[
            "Tratamiento adyuvante inicial (5 a 10 años) o secuencial tras tamoxifeno del cáncer mamario ER+ en etapa temprana en mujeres posmenopáusicas o premenopáusicas de alto riesgo con supresión ovárica (pp. 2692, 2703, 2711).",
            "Tratamiento de primera línea del cáncer mamario ER+/PR+ avanzado o metastásico (solo o con inhibidor CDK4/6; en premenopáusicas siempre con agonista GnRH) (pp. 2692, 2703, 2711).",
            "Quimioprevención del cáncer mamario en mujeres posmenopáusicas de alto riesgo (5 años) (pp. 2692, 2703, 2711).",
        ],
        moa=(
            "Inhibidor competitivo triazólico no esteroideo de tercera generación (tipo 2) que se "
            "une reversiblemente al grupo hem de la aromatasa (CYP19A1), reduciendo >95% la "
            "aromatización periférica y tumoral de andrógenos a estrógenos tras 1 mes (pp. 2701-2703)."
        ),
        bioavail="Absorción oral rápida; los alimentos reducen la velocidad pero no la magnitud total; estado de equilibrio en 7 días (p. 2703).",
        half_life="t1/2 de eliminación ~50 h (p. 2703).",
        protein_binding="No especificada en Goodman 14e (p. 2703).",
        metabolism=(
            "Metabolismo hepático (85% de la dosis) por N-desalquilación, hidroxilación "
            "(principalmente CYP3A4) y glucuronidación (UGT1A4) hacia metabolito triazol inactivo; "
            "sustrato de P-gp/ABCB1 pero no de BCRP/ABCG2 (p. 2703)."
        ),
        elimination="85% como metabolitos hepáticos por bilis y heces; ~10% en orina como fármaco original sin metabolizar (p. 2703).",
        adult_dosing="1 mg VO una vez al día (adyuvancia 5 a 10 años, quimioprevención 5 años o enfermedad metastásica) (Cuadro 73-1 p. 2692; p. 2703).",
        dosing_source="Goodman 14e",
        renal_adj="Solo ~10% se excreta sin cambios en orina; Goodman 14e no reporta ajuste en insuficiencia renal (p. 2703).",
        hepatic_adj="Eliminación 85% por metabolismo hepático/biliar (CYP3A4/UGT1A4); cautela en insuficiencia hepática grave (p. 2703).",
        preg_lact="Contraindicado en embarazo y en mujeres premenopáusicas con función ovárica intacta sin supresión ovárica (pp. 2702, 2704, 2711).",
    ),
    _drug(
        did="DRG-LETROZOL",
        inn_es="Letrozol",
        inn_en="Letrozole",
        dcb_pt="letrozol",
        synonyms=["Femara", "Letrozole"],
        family_id="FAM-INHIBIDORES-AROMATASA",
        category="Hormonoterapia oncológica - Inhibidor de la aromatasa no esteroideo (tipo 2)",
        pages="2692, 2701-2704, 2711",
        priority="high",
        indications=[
            "Tratamiento adyuvante inicial o extendido (5 a 10 años, antes o después de tamoxifeno) del cáncer mamario ER+ en mujeres posmenopáusicas o premenopáusicas con supresión ovárica (pp. 2692, 2703-2704, 2711).",
            "Tratamiento de primera línea del cáncer mamario ER+/PR+ avanzado o metastásico en monoterapia o combinado con inhibidor de CDK4/6 (mejora supervivencia libre de progresión) (pp. 2692, 2704, 2711).",
        ],
        moa=(
            "Inhibidor competitivo no esteroideo de tercera generación (tipo 2) que se une "
            "reversiblemente al grupo hem de la aromatasa (CYP19A1), suprimiendo >95% la síntesis "
            "periférica y tumoral de estrógenos en mujeres posmenopáusicas (pp. 2701-2704)."
        ),
        bioavail="Absorción oral rápida con biodisponibilidad de 99.9%; estado de equilibrio en 2 a 6 semanas (p. 2704).",
        half_life="t1/2 aproximada de 41 h (p. 2704).",
        protein_binding="No especificada en Goodman 14e (p. 2704).",
        metabolism="Metabolismo hepático mediado por CYP2A6 y CYP3A4 hacia metabolito inactivo (p. 2704).",
        elimination="Eliminación principalmente por vía renal como metabolito inactivo (p. 2704).",
        adult_dosing="2.5 mg VO una vez al día (adyuvancia 5 a 10 años o enfermedad metastásica) (Cuadro 73-1 p. 2692; pp. 2703-2704).",
        dosing_source="Goodman 14e",
        renal_adj="Se excreta principalmente por orina como metabolito inactivo; Goodman 14e no reporta ajuste específico en enfermedad renal leve a moderada (p. 2704).",
        hepatic_adj="Metabolismo hepático por CYP2A6 y CYP3A4; vigilar exposición y toxicidad en cirrosis o insuficiencia hepática grave (p. 2704).",
        preg_lact="Contraindicado en embarazo y en mujeres premenopáusicas con función ovárica intacta sin supresión ovárica (pp. 2702, 2704, 2711).",
    ),
    _drug(
        did="DRG-EXEMESTANO",
        inn_es="Exemestano",
        inn_en="Exemestane",
        dcb_pt="exemestano",
        synonyms=["Aromasin", "Exemestane"],
        family_id="FAM-INHIBIDORES-AROMATASA",
        category="Hormonoterapia oncológica - Inactivador esteroideo irreversible de la aromatasa (tipo 1)",
        pages="2692, 2701-2705, 2711",
        priority="high",
        indications=[
            "Tratamiento adyuvante (5 a 10 años, antes o después de tamoxifeno) y quimioprevención (5 años) del cáncer mamario ER+ en mujeres posmenopáusicas (pp. 2692, 2703-2704, 2711).",
            "Cáncer mamario ER+ avanzado/metastásico tras progresión con IA no esteroideos tipo 2, en combinación con el inhibidor de mTOR everolimús (pp. 2704-2705, 2711).",
            "Tratamiento adyuvante o metastásico en mujeres premenopáusicas combinado con agonista de GnRH (pp. 2692, 2703, 2711).",
        ],
        moa=(
            "Análogo esteroideo de androstenediona (IA tipo 1 de tercera generación) que actúa "
            "como sustrato suicida uniéndose de forma covalente e irreversible al sitio del "
            "sustrato de CYP19A1 (desactivador de la aromatasa), reduciendo >95% la aromatización "
            "corporal total (pp. 2701-2704)."
        ),
        bioavail="Absorción oral rápida; aumenta 40% después de una comida rica en grasa (p. 2704).",
        half_life="t1/2 terminal aproximada de 24 h (p. 2704).",
        protein_binding="No especificada en Goodman 14e (p. 2704).",
        metabolism=(
            "Metabolismo hepático extenso (con participación de CYP3A4; inductores de CYP3A4 "
            "reducen exposición) hasta metabolitos inactivos y 17-hidroxiexemestano con actividad "
            "androgénica débil (pp. 2704, 2711)."
        ),
        elimination="Metabolitos excretados en orina (y heces); Goodman 14e indica recomendar ajuste de dosis en falla renal (p. 2704).",
        adult_dosing="25 mg VO una vez al día (preferiblemente tras alimento; adyuvancia 5 a 10 años, quimioprevención 5 años o enfermedad metastásica) (Cuadro 73-1 p. 2692; p. 2704).",
        dosing_source="Goodman 14e",
        renal_adj="Goodman 14e p. 2704 señala explícitamente que, aunque los metabolitos se excretan en orina, se recomienda evaluar/ajustar dosis en pacientes con falla renal.",
        hepatic_adj="Metabolismo hepático extenso (CYP3A4); vigilar exposición en insuficiencia hepática moderada a grave (pp. 2704, 2711).",
        preg_lact="CONTRAINDICADO en embarazo: causa toxicidad fetal y aborto en estudios animales; mujeres con capacidad reproductiva deben usar anticoncepción durante el tratamiento y 1 mes después (p. 2704).",
    ),
    _drug(
        did="DRG-AMINOGLUTETIMIDA",
        inn_es="Aminoglutetimida",
        inn_en="Aminoglutethimide",
        dcb_pt="aminoglutetimida",
        synonyms=["Cytadren", "Aminoglutethimide"],
        family_id="FAM-INHIBIDORES-AROMATASA",
        category="Hormonoterapia oncológica - Inhibidor de la aromatasa de 1.ª generación (en desuso)",
        pages="2703",
        priority="low",
        indications=[
            "Inhibidor de la aromatasa de primera generación históricamente empleado en cáncer mamario; actualmente en desuso por efectos adversos frente a IA de tercera generación (p. 2703).",
        ],
        moa=(
            "Inhibidor no selectivo de la aromatasa (CYP19A1) y de otras enzimas del citocromo "
            "P450 implicadas en la esteroidogénesis suprarrenal; reemplazado en clínica por IA "
            "selectivos de tercera generación (p. 2703)."
        ),
        bioavail="No especificada en Goodman 14e Cap. 73 (p. 2703).",
        half_life="No especificada en Goodman 14e Cap. 73 (p. 2703).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2703).",
        metabolism="Metabolismo hepático (inductor enzimático histórico; en desuso en Cap. 73 p. 2703).",
        elimination="No especificada en Goodman 14e Cap. 73 (p. 2703).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin posología adulta vigente en Goodman 14e ni etiqueta activa en openFDA/DailyMed; fármaco en desuso (p. 2703).",
        hepatic_adj="Fármaco en desuso por toxicidad; sustituido por anastrozol, letrozol o exemestano (p. 2703).",
        preg_lact="Contraindicado en embarazo (inhibición de esteroidogénesis y toxicidad fetal de clase; pp. 2703-2704).",
    ),
    _drug(
        did="DRG-FORMESTANO",
        inn_es="Formestano",
        inn_en="Formestane",
        dcb_pt="formestano",
        synonyms=["Lentaron", "4-hidroxiandrostenediona", "Formestane"],
        family_id="FAM-INHIBIDORES-AROMATASA",
        category="Hormonoterapia oncológica - Inhibidor esteroideo de la aromatasa de 2.ª generación (en desuso)",
        pages="2703-2704",
        priority="low",
        indications=[
            "Inhibidor esteroideo de la aromatasa de segunda generación predecesor de exemestano; ya no se usa en cáncer mamario por efectos secundarios y menor potencia frente a exemestano (pp. 2703-2704).",
        ],
        moa=(
            "Inactivador esteroideo de la aromatasa (tipo 1) de segunda generación, predecesor "
            "del exemestano, desplazado de la práctica clínica por los IA orales de tercera "
            "generación (pp. 2703-2704)."
        ),
        bioavail="No especificada en Goodman 14e Cap. 73 (no oral como exemestano; pp. 2703-2704).",
        half_life="No especificada en Goodman 14e Cap. 73 (pp. 2703-2704).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (pp. 2703-2704).",
        metabolism="Metabolismo esteroideo hepático; sin detalle cuantitativo en Goodman 14e Cap. 73 (pp. 2703-2704).",
        elimination="No especificada en Goodman 14e Cap. 73 (pp. 2703-2704).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin posología adulta en Goodman 14e ni aprobación/etiqueta activa en openFDA/DailyMed; en desuso (pp. 2703-2704).",
        hepatic_adj="Reemplazado en clínica por exemestano, anastrozol y letrozol (pp. 2703-2704).",
        preg_lact="Contraindicado en embarazo por inhibición de aromatasa (pp. 2703-2704).",
    ),

    # =========================================================================
    # 4. PROGESTÁGENOS ONCOLÓGICOS (1 — reutiliza FAM-MODULADORES-UTERINOS-PROGESTAGENOS)
    # =========================================================================
    _drug(
        did="DRG-MEGESTROL",
        inn_es="Megestrol, acetato de",
        inn_en="Megestrol acetate",
        dcb_pt="acetato de megestrol",
        synonyms=["Megestrol", "Acetato de megestrol", "Megace", "Megestrol acetate"],
        family_id="FAM-MODULADORES-UTERINOS-PROGESTAGENOS",
        category="Hormonoterapia oncológica - Agonista del receptor de progesterona",
        pages="2704, 2711",
        priority="medium",
        indications=[
            "Tratamiento paliativo del carcinoma endometrial avanzado o metastásico (beneficio en ~30% de pacientes) (pp. 2704, 2711).",
            "Tratamiento hormonal secundario (rara vez usado actualmente) del cáncer mamario ER+/PR+ metastásico y cáncer prostático (pp. 2704, 2711).",
            "Estimulante del apetito en anorexia/caquexia asociada a cáncer avanzado o SIDA (pp. 2704, 2711).",
        ],
        moa=(
            "Progestágeno sintético oral que activa el receptor de progesterona (PR), ejerciendo "
            "acción antiproliferativa sobre el endometrio y respuesta hormonal dosis-dependiente "
            "en cáncer mamario ER+/PR+; estimula además el apetito y ganancia ponderal en "
            "caquexia (p. 2704)."
        ),
        bioavail="Disponible para administración oral (comprimidos y suspensión); biodisponibilidad no cuantificada en Goodman 14e Cap. 73 (p. 2704).",
        half_life="No especificada en Goodman 14e Cap. 73 (p. 2704).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2704).",
        metabolism="Metabolismo hepático esteroideo; reduce exposición del inhibidor de proteasa del VIH indinavir (p. 2711).",
        elimination="Eliminación metabólica renal y fecal (p. 2704).",
        adult_dosing=(
            "Cáncer de mama avanzado: 160 mg/día VO (40 mg c/6 h); carcinoma endometrial: 40 a "
            "320 mg/día VO en dosis divididas (openFDA Megestrol Acetate tablets, set_id "
            "2c755c6b-32e9-4029-8b70-855007f7375b, 2026-11-16); anorexia/caquexia por SIDA: "
            "suspensión oral 800 mg/día [400 a 800 mg/día] (openFDA set_id "
            "01119031-9943-4afb-8b45-cb71682f0482, 2026-07-09; Goodman 14e sin dosis numérica)."
        ),
        dosing_source="FDA label",
        renal_adj="Cautela en insuficiencia renal y ancianos por retención hídrica/edema (p. 2711).",
        hepatic_adj="Metabolismo hepático; precaución en hepatopatía grave y vigilar tromboflebitis/embolia pulmonar (p. 2711).",
        preg_lact="Contraindicado en el embarazo y lactancia; riesgo de daño fetal por progestágenos a dosis oncológicas (pp. 2704, 2711).",
        bib_extra="openFDA set_id 2c755c6b-32e9-4029-8b70-855007f7375b (2026-11-16) y 01119031-9943-4afb-8b45-cb71682f0482 (2026-07-09) solo para dosis adulta NULL en Goodman 14e",
    ),

    # =========================================================================
    # 5. AGONISTAS DE GnRH (5: 3 openFDA + 2 bloqueados NULL)
    # =========================================================================
    _drug(
        did="DRG-LEUPROLIDA",
        inn_es="Leuprolida",
        inn_en="Leuprolide",
        dcb_pt="acetato de leuprorrelina",
        synonyms=["Leuprolida acetato", "Leuprorrelina", "Lupron", "Lupron Depot", "Eligard", "Leuprolide acetate"],
        family_id="FAM-AGONISTAS-GNRH",
        category="Hormonoterapia oncológica - Agonista de GnRH/LHRH",
        pages="2692, 2694-2696, 2711-2712",
        priority="high",
        indications=[
            "Tratamiento de privación androgénica (ADT) en cáncer prostático avanzado, metastásico o localizado de riesgo intermedio/alto junto a radioterapia, cirugía, antiandrógenos o abiraterona (pp. 2694-2696, 2711-2712).",
            "Supresión ovárica en mujeres premenopáusicas y perimenopáusicas con cáncer mamario ER+ adyuvante o metastásico junto a tamoxifeno, IA o fulvestrant (pp. 2692, 2695-2696, 2712).",
        ],
        moa=(
            "Decapéptido sintético agonista de GnRH ~100 veces más potente que la GnRH natural; "
            "tras un pico inicial de LH/FSH y testosterona, desensibiliza y reduce los receptores "
            "hipofisarios de GnRH suprimiendo esteroides gonadales a niveles de castración en "
            "3-4 semanas (pp. 2695-2696)."
        ),
        bioavail="Inyección parenteral de depósito (IM/SC cada 1, 3, 4 o 6 meses); descenso sostenido de LH/estrógenos/testosterona tras 14 a 21 días (pp. 2695-2696).",
        half_life="Liberación sostenida por formulación de depósito (1 a 6 meses; p. 2695).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2695).",
        metabolism="Degradación peptídica enzimática reducida por sustituciones de aminoácidos; sin interacciones CYP mayores documentadas (pp. 2695, 2711-2712).",
        elimination="Degradación peptídica y eliminación de fragmentos (p. 2695).",
        adult_dosing=(
            "Cáncer prostático avanzado (Lupron Depot IM): 7.5 mg c/mes, 22.5 mg c/3 meses, "
            "30 mg c/4 meses o 45 mg c/6 meses (openFDA Lupron Depot, set_id "
            "cbc8f94e-7330-4465-05ad-16d64493a5dd, 2026-03-15; Goodman 14e describe intervalos "
            "de 1, 3, 4 o 6 meses sin cifra en mg)."
        ),
        dosing_source="FDA label",
        renal_adj="Goodman 14e no reporta ajuste renal; vigilar obstrucción urinaria durante el pico inicial de testosterona (pp. 2695-2696).",
        hepatic_adj="Goodman 14e no reporta ajuste hepático ni interacciones CYP mayores (pp. 2711-2712).",
        preg_lact="Contraindicado en el embarazo y lactancia; produce amenorrea e hipoestrogenismo (pp. 2695-2696, 2712).",
        bib_extra="openFDA Lupron Depot set_id cbc8f94e-7330-4465-05ad-16d64493a5dd (2026-03-15) solo para dosis adulta NULL en Goodman 14e",
    ),
    _drug(
        did="DRG-GOSERELINA",
        inn_es="Goserelina",
        inn_en="Goserelin",
        dcb_pt="acetato de gosserrelina",
        synonyms=["Goserelina acetato", "Gosserrelina", "Zoladex", "Goserelin acetate"],
        family_id="FAM-AGONISTAS-GNRH",
        category="Hormonoterapia oncológica - Agonista de GnRH/LHRH",
        pages="2692, 2695-2696, 2711-2712",
        priority="high",
        indications=[
            "ADT en cáncer prostático avanzado y localizado de riesgo moderado/alto (combinado con radioterapia, antiandrógeno o abiraterona) (pp. 2695-2696, 2711-2712).",
            "Supresión de la producción ovárica de estrógenos en cáncer mamario ER+ en mujeres premenopáusicas y perimenopáusicas junto a tamoxifeno, IA o fulvestrant (pp. 2692, 2695-2696, 2712).",
        ],
        moa=(
            "Análogo sintético agonista de GnRH de acción prolongada que induce regulación a la "
            "baja de receptores hipofisarios de GnRH tras estimulación inicial transitoria, "
            "suprimiendo LH/FSH, testosterona testicular y estrógenos ováricos (pp. 2695-2696)."
        ),
        bioavail="Implante subcutáneo de depósito administrado cada mes o cada 3 meses; supresión sostenida tras 14 a 21 días (pp. 2695-2696).",
        half_life="Liberación prolongada por implante subcutáneo (28 días o 12 semanas; p. 2695).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2695).",
        metabolism="Hidrólisis peptídica sin interacciones CYP mayores documentadas (pp. 2711-2712).",
        elimination="Eliminación de fragmentos peptídicos y renal (p. 2695).",
        adult_dosing=(
            "3.6 mg SC en pared abdominal anterior cada 28 días (cáncer prostático y cáncer "
            "mamario pre/perimenopáusico) o 10.8 mg SC cada 12 semanas (cáncer prostático) "
            "(openFDA Zoladex, set_id 294b168b-6e5f-4db9-bf70-d599271458b3 y "
            "e4cb3c20-2738-400a-b522-3f36f71fe6c5, 2026-03-24; Goodman 14e sin dosis numérica)."
        ),
        dosing_source="FDA label",
        renal_adj="Goodman 14e no reporta ajuste renal específico; vigilar obstrucción urinaria en pico inicial (p. 2696).",
        hepatic_adj="Goodman 14e no reporta ajuste hepático ni interacciones mayores (pp. 2711-2712).",
        preg_lact="Contraindicado en el embarazo y lactancia; produce hipoestrogenismo y amenorrea (pp. 2696, 2712).",
        bib_extra="openFDA Zoladex set_id 294b168b-6e5f-4db9-bf70-d599271458b3 y e4cb3c20-2738-400a-b522-3f36f71fe6c5 (2026-03-24) solo para dosis adulta NULL en Goodman 14e",
    ),
    _drug(
        did="DRG-TRIPTORELINA",
        inn_es="Triptorelina",
        inn_en="Triptorelin",
        dcb_pt="pamoato de triptorrelina",
        synonyms=["Triptorelina pamoato", "Triptorrelina", "Trelstar", "Decapeptyl", "Triptorelin pamoate"],
        family_id="FAM-AGONISTAS-GNRH",
        category="Hormonoterapia oncológica - Agonista de GnRH/LHRH",
        pages="2695-2696, 2711-2712",
        priority="medium",
        indications=[
            "Tratamiento de privación androgénica (ADT) en cáncer prostático avanzado y en bloqueo androgénico combinado (pp. 2695, 2711-2712).",
            "Supresión ovárica adyuvante/metastásica en mujeres premenopáusicas con cáncer mamario ER+ (pp. 2695-2696).",
        ],
        moa=(
            "Análogo sintético agonista de GnRH de liberación sostenida que reduce los receptores "
            "hipofisarios de GnRH tras pico inicial transitorio de LH/FSH, suprimiendo la síntesis "
            "testicular de testosterona y ovárica de estrógenos (pp. 2695-2696)."
        ),
        bioavail="Inyección intramuscular de depósito cada 1, 3 o 6 meses; supresión sostenida a partir de 14-21 días (pp. 2695-2696).",
        half_life="Liberación sostenida por microesferas IM (4, 12 o 24 semanas; p. 2695).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2695).",
        metabolism="Hidrólisis peptídica sin interacciones CYP mayores reportadas (p. 2711).",
        elimination="Eliminación metabólica peptídica y renal (p. 2695).",
        adult_dosing=(
            "Cáncer prostático avanzado (Trelstar IM glúteo): 3.75 mg cada 4 semanas, 11.25 mg "
            "cada 12 semanas o 22.5 mg cada 24 semanas (presentaciones no intercambiables ni "
            "aditivas) (openFDA Trelstar, set_id b1b84d62-a369-a4b7-5c41-dd1f553a18f3, "
            "2026-06-30; Goodman 14e sin dosis numérica)."
        ),
        dosing_source="FDA label",
        renal_adj="Goodman 14e no reporta ajuste renal específico; vigilar obstrucción urinaria en pico inicial (p. 2696).",
        hepatic_adj="Goodman 14e no reporta ajuste hepático ni interacciones mayores (p. 2711).",
        preg_lact="Contraindicado en el embarazo y lactancia (pp. 2696, 2711).",
        bib_extra="openFDA Trelstar set_id b1b84d62-a369-a4b7-5c41-dd1f553a18f3 (2026-06-30) solo para dosis adulta NULL en Goodman 14e",
    ),
    _drug(
        did="DRG-HISTRELINA",
        inn_es="Histrelina",
        inn_en="Histrelin",
        dcb_pt="acetato de histrelina",
        synonyms=["Histrelina acetato", "Vantas", "Histrelin acetate"],
        family_id="FAM-AGONISTAS-GNRH",
        category="Hormonoterapia oncológica - Agonista de GnRH/LHRH",
        pages="2695, 2711",
        priority="low",
        indications=[
            "Tratamiento paliativo de privación androgénica (ADT) en cáncer prostático avanzado (pp. 2695, 2711; Cap. 49 p. 1871).",
        ],
        moa=(
            "Agonista sintético de GnRH de acción prolongada que induce regulación a la baja de "
            "receptores hipofisarios de GnRH tras pico inicial transitorio, suprimiendo LH, FSH "
            "y testosterona (pp. 2695, 2711)."
        ),
        bioavail="Implante subcutáneo de liberación prolongada; sin cifra posológica adulta en Goodman 14e (pp. 2695, 2711).",
        half_life="No especificada en Goodman 14e Cap. 73 (pp. 2695, 2711).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (pp. 2695, 2711).",
        metabolism="Hidrólisis peptídica sin interacciones CYP mayores reportadas (p. 2711).",
        elimination="Degradación peptídica (pp. 2695, 2711).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin posología adulta en Goodman 14e ni etiqueta adulta activa en openFDA/DailyMed (implante adulto Vantas discontinuado; única etiqueta activa Supprelin LA es exclusivamente pediátrica).",
        hepatic_adj="Sin interacciones CYP mayores documentadas en Goodman 14e (p. 2711).",
        preg_lact="Contraindicado en el embarazo (hipogonadismo hipogonadotrópico de clase; pp. 2695-2696).",
    ),
    _drug(
        did="DRG-BUSERELINA",
        inn_es="Buserelina",
        inn_en="Buserelin",
        dcb_pt="acetato de busserrelina",
        synonyms=["Buserelina acetato", "Busserrelina", "Suprefact", "Buserelin acetate"],
        family_id="FAM-AGONISTAS-GNRH",
        category="Hormonoterapia oncológica - Agonista de GnRH/LHRH",
        pages="2695, 2711",
        priority="low",
        indications=[
            "Supresión química de la función hipofisaria (ADT) en cáncer prostático avanzado (no disponible en Estados Unidos) (pp. 2695, 2711; Cap. 49 p. 1871).",
        ],
        moa=(
            "Análogo sintético agonista de GnRH de acción prolongada que reduce receptores "
            "hipofisarios de GnRH y lleva la testosterona sérica a niveles de castración tras "
            "destello inicial (pp. 2695, 2711)."
        ),
        bioavail="Administración parenteral de depósito; sin posología numérica en Goodman 14e (p. 2695).",
        half_life="No especificada en Goodman 14e Cap. 73 (p. 2695).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2695).",
        metabolism="Hidrólisis peptídica sin interacciones CYP mayores reportadas (p. 2711).",
        elimination="Degradación peptídica (pp. 2695, 2711).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin dosis adulta en Goodman 14e y no comercializada en EE. UU. (Cap. 49 p. 1871; HTTP 404 en openFDA); bloqueada en NULL.",
        hepatic_adj="Sin interacciones CYP mayores reportadas en Goodman 14e (p. 2711).",
        preg_lact="Contraindicado en el embarazo (hipogonadismo de clase; pp. 2695-2696).",
        bib_extra="Cap. 49 p. 1871 (no disponible en Estados Unidos)",
    ),

    # =========================================================================
    # 6. ANTAGONISTAS DE GnRH (4: 2 Goodman + 1 openFDA + 1 bloqueado retirado)
    # =========================================================================
    _drug(
        did="DRG-DEGARELIX",
        inn_es="Degarelix",
        inn_en="Degarelix",
        dcb_pt="degarelix",
        synonyms=["Firmagon", "Degarelix acetate", "Degarelix acetato"],
        family_id="FAM-ANTAGONISTAS-GNRH",
        category="Hormonoterapia oncológica - Antagonista peptídico de GnRH",
        pages="2696-2697, 2712",
        priority="high",
        indications=[
            "Tratamiento de privación androgénica (ADT) en todas las formas de cáncer prostático avanzado y metastásico, con supresión rápida de testosterona sin pico hormonal inicial (pp. 2696-2697, 2712).",
        ],
        moa=(
            "Péptido antagonista competitivo reversible del receptor hipofisario de GnRH que "
            "suprime de inmediato la secreción de LH y FSH y reduce rápidamente la testosterona "
            "testicular a niveles de castración sin fenómeno de pico inicial (pp. 2696-2697)."
        ),
        bioavail="Depósito subcutáneo con distribución lenta hacia agua corporal total; Cmáx a los 2 días (pp. 2696-2697).",
        half_life="Liberación prolongada desde depósito subcutáneo mensual (pp. 2696-2697).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (pp. 2696-2697).",
        metabolism=(
            "No interactúa con P-gp ni se metaboliza mediante enzimas CYP hepáticas; sufre "
            "hidrólisis hepatobiliar hacia fragmentos peptídicos (p. 2697)."
        ),
        elimination="Excreción principal hepatobiliar/fecal (~75% como fragmentos peptídicos) y ~25% del fármaco original en orina (pp. 2696-2697).",
        adult_dosing=(
            "Dosis inicial de impregnación de 240 mg SC (administrada como dos inyecciones de "
            "120 mg), seguida de mantenimiento de 80 mg SC una vez al mes (p. 2696)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="~25% se excreta sin cambios en orina; cautela en insuficiencia renal grave (p. 2697).",
        hepatic_adj="Eliminación principal (~75%) por hidrólisis hepatobiliar; vigilar en insuficiencia hepática grave (pp. 2696-2697).",
        preg_lact="Indicado exclusivamente en varones con cáncer prostático; no indicado en mujeres ni en embarazo (pp. 2696-2697).",
    ),
    _drug(
        did="DRG-RELUGOLIX",
        inn_es="Relugolix",
        inn_en="Relugolix",
        dcb_pt="relugolix",
        synonyms=["Orgovyx", "Relugolix oral"],
        family_id="FAM-ANTAGONISTAS-GNRH",
        category="Hormonoterapia oncológica - Antagonista oral no peptídico de GnRH",
        pages="2696-2697, 2712",
        priority="high",
        indications=[
            "Tratamiento oral de privación androgénica (ADT) en cáncer prostático avanzado y metastásico, con supresión rápida de testosterona sin pico inicial y menos eventos cardiovasculares mayores que leuprolida (pp. 2696-2697, 2712).",
        ],
        moa=(
            "Antagonista no peptídico oral, competitivo y reversible del receptor de GnRH en "
            "adenohipófisis que bloquea directamente la liberación de LH y FSH y reduce de "
            "inmediato la testosterona sérica a niveles de castración (pp. 2696-2697)."
        ),
        bioavail="Oral; estado de equilibrio alcanzado en 7 días; el alimento puede disminuir la biodisponibilidad oral en 50% (p. 2696).",
        half_life="No especificada numéricamente en Goodman 14e Cap. 73 (estado de equilibrio a los 7 días; p. 2696).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2696).",
        metabolism=(
            "Metabolismo principal mediado por CYP3A4 y transporte de expulsión por glucoproteína P "
            "(P-gp); sensible a inhibidores de P-gp e inductores de P-gp/CYP3A4 (pp. 2697, 2712)."
        ),
        elimination="Metabolitos excretados principalmente en las heces (p. 2697).",
        adult_dosing=(
            "Dosis inicial de impregnación de 360 mg VO el día 1, seguida de mantenimiento de "
            "120 mg VO (1 tableta) una vez al día (p. 2696)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Eliminación predominante fecal de metabolitos; Goodman 14e no reporta ajuste en enfermedad renal leve a moderada (p. 2697).",
        hepatic_adj="Puede elevar enzimas hepáticas y depende de metabolismo CYP3A4; vigilar hepatograma y evitar en insuficiencia hepática grave (p. 2697).",
        preg_lact=(
            "Causa daño reproductivo y fetal en estudios animales; varones con parejas femeninas "
            "con capacidad reproductiva deben usar anticoncepción eficaz durante el tratamiento "
            "y 2 semanas después de la última dosis (p. 2697)."
        ),
    ),
    _drug(
        did="DRG-CETRORELIX",
        inn_es="Cetrorelix",
        inn_en="Cetrorelix",
        dcb_pt="acetato de cetrorrelix",
        synonyms=["Cetrorelix acetato", "Cetrorrelix", "Cetrotide", "Cetrorelix acetate"],
        family_id="FAM-ANTAGONISTAS-GNRH",
        category="Hormonoterapia oncológica / Reproductiva - Antagonista peptídico de GnRH de 1.ª generación",
        pages="2697, 2712",
        priority="low",
        indications=[
            "Antagonista de GnRH de generación anterior rara vez usado en cáncer prostático (requiere inyección más frecuente, mayor costo y riesgo de reacciones alérgicas sistémicas graves) (pp. 2697, 2712).",
            "Inhibición de picos prematuros de LH en mujeres sometidas a estimulación ovárica controlada (Cap. 46 p. 1755; Cap. 48 p. 1845).",
        ],
        moa=(
            "Antagonista peptídico competitivo reversible del receptor de GnRH que suprime "
            "rápidamente la secreción hipofisaria de LH y FSH sin pico inicial (pp. 2696-2697)."
        ),
        bioavail="Inyección subcutánea (requiere administración más frecuente que degarelix; p. 2712).",
        half_life="No especificada en Goodman 14e Cap. 73 (pp. 2697, 2712).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (pp. 2697, 2712).",
        metabolism="Hidrólisis peptídica por peptidasas; sin metabolismo CYP mayor reportado en Cap. 73 (p. 2697).",
        elimination="Eliminación de péptidos/metabolitos (p. 2697).",
        adult_dosing=(
            "0.25 mg SC una vez al día durante fase folicular temprana a media en estimulación "
            "ovárica controlada (openFDA Cetrorelix Acetate, set_id "
            "9b3057ac-6cac-4509-a355-df76247b992c, 2026-09-17; sin régimen adulto aprobado por "
            "FDA para cáncer prostático; Goodman 14e sin dosis numérica)."
        ),
        dosing_source="FDA label",
        renal_adj="Cautela en insuficiencia renal moderada a grave; uso oncológico desplazado por degarelix y relugolix (pp. 2697, 2712).",
        hepatic_adj="Cautela en hepatopatía grave; vigilar reacciones alérgicas sistémicas graves descritas en antagonistas antiguos (p. 2697).",
        preg_lact="Contraindicado en embarazo establecido y lactancia (supresión de gonadotropinas; pp. 2697, 2712).",
        bib_extra="Cap. 46 p. 1755; Cap. 48 p. 1845; openFDA set_id 9b3057ac-6cac-4509-a355-df76247b992c (2026-09-17) solo para dosis adulta NULL en Goodman 14e",
    ),
    _drug(
        did="DRG-ABARELIX",
        inn_es="Abarelix",
        inn_en="Abarelix",
        dcb_pt="abarelix",
        synonyms=["Plenaxis", "Abarelix depot"],
        family_id="FAM-ANTAGONISTAS-GNRH",
        category="Hormonoterapia oncológica - Antagonista peptídico de GnRH (retirado)",
        pages="2697",
        priority="low",
        indications=[
            "Antagonista de GnRH de primera generación históricamente usado en cáncer prostático avanzado; ya no comercializado por riesgo de reacciones alérgicas sistémicas graves (p. 2697).",
        ],
        moa=(
            "Péptido antagonista competitivo de primera generación del receptor de GnRH que "
            "suprimía LH/FSH sin pico inicial de testosterona; retirado por anafilaxia/reacciones "
            "alérgicas sistémicas graves (p. 2697)."
        ),
        bioavail="No especificada en Goodman 14e (fármaco ya no comercializado; p. 2697).",
        half_life="No especificada en Goodman 14e (p. 2697).",
        protein_binding="No especificada en Goodman 14e (p. 2697).",
        metabolism="Hidrólisis peptídica; retirado del mercado (p. 2697).",
        elimination="No especificada en Goodman 14e (p. 2697).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Fármaco retirado del comercio (Goodman 14e p. 2697; HTTP 404 openFDA, 0 registros DailyMed); bloqueado en NULL.",
        hepatic_adj="Reemplazado por degarelix y relugolix sin riesgo de anafilaxia sistémica de clase antigua (p. 2697).",
        preg_lact="No indicado en mujeres ni en embarazo; fármaco retirado (p. 2697).",
    ),

    # =========================================================================
    # 7. ANTIANDRÓGENOS BLOQUEADORES DEL RECEPTOR AR (6: 4 Goodman + 2 openFDA)
    # =========================================================================
    _drug(
        did="DRG-ENZALUTAMIDA",
        inn_es="Enzalutamida",
        inn_en="Enzalutamide",
        dcb_pt="enzalutamida",
        synonyms=["Xtandi", "MDV3100", "Enzalutamide"],
        family_id="FAM-ANTIANDROGENOS-AR",
        pk_classifier_families=["FAM-INDUCTORES-FUERTES-CYP"],
        category="Hormonoterapia oncológica - Antagonista del receptor androgénico de 2.ª generación",
        pages="2693-2695, 2705-2706, 2709, 2712",
        priority="high",
        indications=[
            "Cáncer prostático resistente a la castración (CRPC) metastásico (previo o posterior a docetaxel) y no metastásico con PSA en rápido ascenso, combinado con ADT (pp. 2694, 2705, 2712).",
            "Cáncer prostático metastásico sensible a la castración en combinación con ADT (pp. 2694, 2705, 2712).",
        ],
        moa=(
            "Antagonista competitivo no esteroideo del receptor androgénico (AR) de segunda "
            "generación con afinidad 5 a 8 veces mayor que bicalutamida; impide la unión de DHT/"
            "testosterona, reduce la interacción con coactivadores y elementos de respuesta "
            "androgénica (ARE) y bloquea la transcripción mediada por AR (pp. 2693, 2705)."
        ),
        bioavail="Oral una vez al día; mediana de Tmáx 1 h; estado de equilibrio en 28 días (p. 2705).",
        half_life="t1/2 aproximada de 6 días (p. 2705).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2705).",
        metabolism=(
            "Metabolizada por CYP2C8 y CYP3A4; es un inductor potente de múltiples CYP hepáticos "
            "(CYP3A4, CYP2C9 y CYP2C19) capaz de modificar el metabolismo de hasta 50% de los "
            "fármacos (pp. 2705-2706, 2712)."
        ),
        elimination="Eliminación predominantemente metabólica hepática (pp. 2705-2706).",
        adult_dosing="160 mg VO cada 24 h (4 tabletas de 40 mg una vez al día) en combinación con ADT (Cuadro 73-2 p. 2694; p. 2705).",
        dosing_source="Goodman 14e",
        renal_adj="Goodman 14e no reporta ajuste en enfermedad renal leve a moderada; vigilar comorbilidad cardiovascular y presión arterial (pp. 2705-2706).",
        hepatic_adj="Metabolizada por CYP2C8/CYP3A4; revisar exhaustivamente interacciones CYP y vigilar función hepática (pp. 2705-2706).",
        preg_lact="Indicado exclusivamente en varones con cáncer prostático; no indicado en mujeres ni en embarazo (pp. 2694, 2705).",
    ),
    _drug(
        did="DRG-APALUTAMIDA",
        inn_es="Apalutamida",
        inn_en="Apalutamide",
        dcb_pt="apalutamida",
        synonyms=["Erleada", "ARN-509", "Apalutamide"],
        family_id="FAM-ANTIANDROGENOS-AR",
        pk_classifier_families=["FAM-INDUCTORES-FUERTES-CYP"],
        category="Hormonoterapia oncológica - Antagonista del receptor androgénico de 2.ª generación",
        pages="2694, 2705-2706, 2712-2713",
        priority="high",
        indications=[
            "Cáncer prostático resistente a la castración (CRPC) no metastásico en combinación con ADT (pp. 2694, 2706, 2713).",
            "Cáncer prostático metastásico sensible a la castración en combinación con ADT (pp. 2694, 2706, 2713).",
        ],
        moa=(
            "Antagonista no esteroideo del receptor androgénico (AR) de segunda generación que "
            "inhibe competitivamente la unión de andrógenos al AR, bloquea su translocación "
            "nuclear y suprime la transcripción génica andrógeno-dependiente (pp. 2705-2706)."
        ),
        bioavail="Biodisponibilidad oral absoluta media cercana a 100% (con o sin alimento); Tmáx mediana 2 h (puede aumentar con comida rica en grasa); equilibrio en ~4 semanas (p. 2706).",
        half_life="t1/2 media de eliminación de 3 a 4 días (p. 2706).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2706).",
        metabolism=(
            "Inductor potente de CYP3A4 y CYP2C19, inductor débil de CYP2C9 e inductor de UGT, "
            "P-gp, BCRP y OATP1B1, reduciendo la exposición a múltiples fármacos concomitantes "
            "(pp. 2706, 2713)."
        ),
        elimination="Eliminación metabólica hepática predominante (p. 2706).",
        adult_dosing="240 mg VO cada 24 h (4 tabletas de 60 mg una vez al día, con o sin alimento) en combinación con ADT (Cuadro 73-2 p. 2694; p. 2706).",
        dosing_source="Goodman 14e",
        renal_adj="Goodman 14e no reporta ajuste en enfermedad renal leve a moderada; vigilar edema, hipertensión y QT (p. 2706).",
        hepatic_adj="Revisión obligatoria de interacciones CYP3A4/2C19/2C9/UGT/transportadores y vigilancia de función tiroidea y hepática (p. 2706).",
        preg_lact="Indicado exclusivamente en varones con cáncer prostático; no indicado en mujeres ni en embarazo (pp. 2694, 2706).",
    ),
    _drug(
        did="DRG-DAROLUTAMIDA",
        inn_es="Darolutamida",
        inn_en="Darolutamide",
        dcb_pt="darolutamida",
        synonyms=["Nubeqa", "ODM-201", "Darolutamide"],
        family_id="FAM-ANTIANDROGENOS-AR",
        category="Hormonoterapia oncológica - Antagonista del receptor androgénico de 2.ª generación",
        pages="2694, 2705-2707, 2713",
        priority="high",
        indications=[
            "Cáncer prostático resistente a la castración (CRPC) no metastásico en combinación con ADT (prolonga significativamente la supervivencia libre de metástasis) (pp. 2694, 2706, 2713).",
        ],
        moa=(
            "Antagonista no esteroideo del receptor androgénico (AR) de segunda generación con "
            "estructura química distinta que no cruza significativamente la barrera "
            "hematoencefálica ni induce enzimas CYP, inhibiendo competitivamente la señalización "
            "del AR (pp. 2706-2707)."
        ),
        bioavail="Oral cada 12 h con alimento; Cpmáx ~4 h tras dosis oral única de 600 mg (p. 2706).",
        half_life="t1/2 cercana a 20 h (p. 2706).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2706).",
        metabolism=(
            "A diferencia de enzalutamida y apalutamida, no induce enzimas CYP; su exposición "
            "depende de P-gp y CYP3A4 e inhibe los transportadores BCRP, OATP1B1 y OATP1B3 "
            "(pp. 2706-2707, 2713)."
        ),
        elimination="Eliminación metabólica hepática y renal (pp. 2706-2707).",
        adult_dosing="600 mg VO cada 12 h (2 tabletas de 300 mg cada 12 h con alimento; total 1200 mg/día) en combinación con ADT (Cuadro 73-2 p. 2694; p. 2706).",
        dosing_source="Goodman 14e",
        renal_adj="Vigilar función renal y retención urinaria/hematuria; considerar ajuste según ficha técnica en insuficiencia renal grave (pp. 2706-2707).",
        hepatic_adj="Exposición sensible a P-gp/CYP3A4; vigilar eventos cardiovasculares y función hepática en insuficiencia hepática moderada (pp. 2706-2707).",
        preg_lact="Indicado exclusivamente en varones con cáncer prostático; no indicado en mujeres ni en embarazo (pp. 2694, 2706).",
    ),
    _drug(
        did="DRG-BICALUTAMIDA",
        inn_es="Bicalutamida",
        inn_en="Bicalutamide",
        dcb_pt="bicalutamida",
        synonyms=["Casodex", "Bicalutamide"],
        family_id="FAM-ANTIANDROGENOS-AR",
        category="Hormonoterapia oncológica - Antagonista del receptor androgénico de 1.ª generación",
        pages="2694, 2705, 2707, 2713",
        priority="high",
        indications=[
            "Bloqueo androgénico combinado con agonista de GnRH en cáncer prostático avanzado, principalmente para prevenir o aminorar el pico inicial de testosterona (tumor flare) durante 2 a 4 semanas (pp. 2694, 2696, 2707, 2713).",
        ],
        moa=(
            "Antagonista competitivo no esteroideo del receptor androgénico (AR) de primera "
            "generación con mejor perfil farmacocinético y tolerabilidad que flutamida y "
            "nilutamida; bloquea la unión de testosterona/DHT al AR (pp. 2705, 2707, 2713)."
        ),
        bioavail="Oral una vez al día (pp. 2694, 2707).",
        half_life="t1/2 de 5 a 6 días (aumenta en insuficiencia hepática grave; p. 2707).",
        protein_binding="Unión elevada a proteínas plasmáticas (puede desplazar anticoagulantes cumarínicos; pp. 2707, 2713).",
        metabolism=(
            "Sufre glucuronidación hepática hacia metabolitos inactivos; inhibe CYP3A4 y desplaza "
            "anticoagulantes cumarínicos de sus sitios de unión a proteínas (pp. 2707, 2713)."
        ),
        elimination="El compuesto original y sus metabolitos se eliminan por bilis y orina (p. 2707).",
        adult_dosing=(
            "50 mg VO una vez al día (1 tableta de 50 mg/día) en combinación con ADT (no usar "
            "como monoterapia en cáncer prostático por inferioridad frente a castración) "
            "(Cuadro 73-2 p. 2694; p. 2707)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="La t1/2 no se modifica en la insuficiencia renal; no requiere ajuste renal según Goodman 14e (p. 2707).",
        hepatic_adj="La t1/2 aumenta en la insuficiencia hepática grave; usar con precaución y monitorizar transaminasas (p. 2707).",
        preg_lact="Indicado exclusivamente en varones con cáncer prostático; contraindicado en mujeres y embarazo (pp. 2694, 2707).",
    ),
    _drug(
        did="DRG-NILUTAMIDA",
        inn_es="Nilutamida",
        inn_en="Nilutamide",
        dcb_pt="nilutamida",
        synonyms=["Nilandron", "Anandron", "Nilutamide"],
        family_id="FAM-ANTIANDROGENOS-AR",
        category="Hormonoterapia oncológica - Antagonista del receptor androgénico de 1.ª generación",
        pages="2705, 2707",
        priority="low",
        indications=[
            "Antagonista no esteroideo del AR de primera generación combinado con castración quirúrgica en cáncer prostático metastásico (desplazado en gran medida por bicalutamida y agentes de 2.ª generación) (pp. 2705, 2707).",
        ],
        moa=(
            "Antagonista competitivo no esteroideo del receptor androgénico (AR) de primera "
            "generación que inhibe la acción androgénica en tejido prostático (pp. 2705, 2707)."
        ),
        bioavail="Administración oral una vez al día (p. 2707).",
        half_life="t1/2 de eliminación de 45 h (p. 2707).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2707).",
        metabolism="Metabolismo hepático hacia cinco metabolitos (p. 2707).",
        elimination="Metabolitos excretados en la orina (p. 2707).",
        adult_dosing=(
            "300 mg VO una vez al día durante 30 días, seguido de 150 mg VO una vez al día "
            "(con o sin alimentos, en combinación con castración quirúrgica) (openFDA Nilutamide, "
            "set_id d5740b8f-fbb3-4023-9133-9e359a9ab980, 2026-06-26; Goodman 14e sin dosis numérica)."
        ),
        dosing_source="FDA label",
        renal_adj="Excreción urinaria de cinco metabolitos; vigilar función renal y síntomas pulmonares/visuales (p. 2707).",
        hepatic_adj="Metabolismo hepático a cinco metabolitos; vigilar transaminasas y evitar en insuficiencia hepática grave (p. 2707).",
        preg_lact="Indicado exclusivamente en varones con cáncer prostático; no indicado en mujeres ni embarazo (p. 2707).",
        bib_extra="openFDA Nilutamide set_id d5740b8f-fbb3-4023-9133-9e359a9ab980 (2026-06-26) solo para dosis adulta NULL en Goodman 14e",
    ),
    _drug(
        did="DRG-FLUTAMIDA",
        inn_es="Flutamida",
        inn_en="Flutamide",
        dcb_pt="flutamida",
        synonyms=["Eulexin", "Flutamide", "Hidroxiflutamida profármaco"],
        family_id="FAM-ANTIANDROGENOS-AR",
        category="Hormonoterapia oncológica - Antagonista del receptor androgénico de 1.ª generación",
        pages="2705, 2707",
        priority="medium",
        indications=[
            "Antagonista no esteroideo del AR de primera generación combinado con agonista de GnRH en cáncer prostático (uso poco frecuente por perfil adverso desfavorable frente a bicalutamida y agentes de 2.ª generación) (pp. 2705, 2707).",
        ],
        moa=(
            "Antagonista competitivo no esteroideo del receptor androgénico (AR) de primera "
            "generación que actúa mediante su metabolito biológicamente activo hidroxiflutamida "
            "(pp. 2705, 2707)."
        ),
        bioavail="Administración oral tres veces al día (p. 2707).",
        half_life="t1/2 de 5 h (p. 2707).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2707).",
        metabolism="Metabolismo hepático rápido hacia su principal metabolito activo, hidroxiflutamida (p. 2707).",
        elimination="Eliminación metabólica renal/fecal (p. 2707).",
        adult_dosing=(
            "250 mg VO cada 8 h (2 cápsulas de 125 mg tres veces al día; total 750 mg/día en "
            "combinación con agonista de GnRH) (openFDA Eulexin, set_id "
            "0a905e25-42b6-4937-a689-f01a8f22e644, 2025-02-04; Goodman 14e indica tres veces "
            "al día sin cifra en mg)."
        ),
        dosing_source="FDA label",
        renal_adj="Goodman 14e no reporta ajuste renal específico; vigilar diarrea e hidratación (p. 2707).",
        hepatic_adj="Riesgo documentado de hepatotoxicidad rara potencialmente letal; monitorizar transaminasas basales y periódicas y suspender ante elevación o ictericia (p. 2707).",
        preg_lact="Indicado exclusivamente en varones con cáncer prostático; no indicado en mujeres ni embarazo (p. 2707).",
        bib_extra="openFDA Eulexin set_id 0a905e25-42b6-4937-a689-f01a8f22e644 (2025-02-04) solo para dosis adulta NULL en Goodman 14e",
    ),

    # =========================================================================
    # 8. INHIBIDORES DE LA SÍNTESIS DE ANDRÓGENOS / CYP17A1 (1)
    # =========================================================================
    _drug(
        did="DRG-ABIRATERONA",
        inn_es="Abiraterona, acetato de",
        inn_en="Abiraterone acetate",
        dcb_pt="acetato de abiraterona",
        synonyms=["Abiraterona", "Acetato de abiraterona", "Zytiga", "Abiraterone", "Abiraterone acetate"],
        family_id="FAM-INHIBIDORES-CYP17A1",
        category="Hormonoterapia oncológica - Inhibidor irreversible de CYP17A1",
        pages="2693-2696, 2707-2709, 2713",
        priority="high",
        indications=[
            "Cáncer prostático metastásico resistente a la castración (mCRPC), antes o después de quimioterapia con docetaxel, en combinación con prednisona y ADT (pp. 2694, 2708, 2713).",
            "Cáncer prostático metastásico sensible a la castración (mCSPC) en combinación con prednisona y ADT (prolonga supervivencia general) (pp. 2694, 2696, 2708, 2713).",
        ],
        moa=(
            "Profármaco hidrolizado a abiraterona, inhibidor irreversible de 17α-hidroxilasa y "
            "17,20-liasa (CYP17A1) en testículo, suprarrenal y tumor prostático que bloquea la "
            "conversión de pregnenolona/progesterona a DHEA y androstenediona reduciendo "
            "testosterona a niveles casi indetectables; posee además leve antagonismo AR (pp. 2693, 2708)."
        ),
        bioavail="Oral; los alimentos aumentan intensamente Cmáx y AUC, por lo que debe tomarse en ayunas (o 250 mg/día con desayuno bajo en grasa según alternativa NCCN citada en Goodman 14e p. 2708).",
        half_life="No especificada numéricamente en Goodman 14e Cap. 73 (p. 2708).",
        protein_binding="No especificada en Goodman 14e Cap. 73 (p. 2708).",
        metabolism=(
            "Hidrólisis a abiraterona activa y metabolismo hepático vía CYP3A4 (evitar inductores "
            "potentes de CYP3A4); inhibe CYP2D6 y CYP2C8 (pp. 2708, 2713)."
        ),
        elimination="Eliminación metabólica hepática/fecal predominante (p. 2708).",
        adult_dosing=(
            "1000 mg VO una vez al día con el estómago vacío (4 tabletas de 250 mg o 2 de 500 mg) "
            "junto con prednisona 5 mg VO c/24 h (cáncer prostático metastásico sensible a la "
            "castración) o 5 mg VO c/12 h (CRPC metastásico); alternativa NCCN citada en Goodman: "
            "250 mg/día con desayuno bajo en grasa (Cuadro 73-2 p. 2694; p. 2708)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Goodman 14e no reporta ajuste renal específico; vigilar hipopotasemia, retención hídrica e hipertensión (pp. 2708, 2713).",
        hepatic_adj="Hepatotoxicidad documentada y metabolismo por CYP3A4; monitorizar AST/ALT/bilirrubina basal y periódicamente y evitar en insuficiencia hepática grave (p. 2713).",
        preg_lact="Indicado exclusivamente en varones con cáncer prostático; contraindicado en embarazo y mujeres en edad fértil (pp. 2694, 2708).",
    ),
]
