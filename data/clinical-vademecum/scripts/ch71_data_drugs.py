"""
Verified pharmacological families (15 new; reusing existing
FAM-INHIBIDORES-CINASA-ONCO [CH-71] as parent of kinase subfamilies and
FAM-INMUNOSUPRESORES-CNI-MTOR [CH-39] for DRG-TEMSIROLIMUS) and 88 new primary
active ingredients extracted from Goodman & Gilman 14e, Chapter 71: Inhibidores
de la proteína cinasa y moléculas pequeñas dirigidas a esta vía (pp. PDF
2587-2651, Anton Wellstein; Giuseppe Giaccone), plus Appendix I PK entries
(pp. 2909, 2921, 2950, 2954, 2957-2959, 2961).

Strict non-fabrication & source-precedence rules:
- Existing pre-loaded CH-71 records (1 family: FAM-INHIBIDORES-CINASA-ONCO;
  3 drugs: DRG-MIDOSTAURINA, DRG-RIBOCICLIB, DRG-VENETOCLAX; 5 interactions;
  1 context rule; 3 ADRs) are preserved untouched (updated = 0).
- Existing drugs from other primary chapters referenced in CH-71
  (DRG-EVEROLIMUS, DRG-SIROLIMUS [CH-39]) are reused untouched without
  duplication.
- Cross-chapter drugs referenced in CH-71 (monoclonal antibodies trastuzumab,
  pertuzumab, cetuximab, panitumumab, bevacizumab, ramucirumab, rituximab,
  pembrolizumab, nivolumab -> CH-72; cytotoxic chemotherapy gemcitabine,
  capecitabine, cytarabine, daunorubicin, azacitidine, decitabine, paclitaxel,
  oxaliplatin, 5-FU, doxorubicin, etoposide, topotecan, hydroxyurea -> CH-70;
  hormone therapy letrozole, anastrozole, exemestane, fulvestrant, enzalutamide,
  abiraterone -> CH-73; retinoid tretinoin -> CH-75; G-CSF filgrastim -> CH-45)
  remain deferred to their primary chapters with zero stubs created.
- Goodman & Gilman 14e is the primary source for monographs, PK, warnings, and
  adult dosing when a numeric dose + unit is stated (7 new drugs: Bortezomib,
  Talidomida, Lenalidomida, Temsirolimús, Imatinib, Regorafenib, Rucaparib).
- Where Goodman 14e Chapter 71 omits numeric adult regimens (as explicitly
  stated on p. 2590, referring to FDA/NCCN), live official openFDA monotherapy
  labels fill ONLY `guardia_adult_dosing` with exact `set_id` and effective
  date (75 new drugs).
- Agents without numeric adult dosing in Goodman 14e and without active
  monotherapy labels in openFDA/DailyMed remain explicitly blocked in NULL
  (`guardia_adult_dosing = None`, `dosing_source = None`; 6 drugs:
  Mobocertinib, Infigratinib, Copanlisib, Umbralisib, Panobinostat,
  Omacetaxina).
"""

from __future__ import annotations

REF_CH71 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 71 (Anton Wellstein; Giuseppe Giaccone)"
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
    bib = f"{REF_CH71}, {pages}."
    if bib_extra:
        bib = f"{REF_CH71}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-71",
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


def _fda_dose(text: str, brand: str, set_id: str, eff_date: str) -> str:
    return f"{text} [FDA label: {brand}, set_id {set_id}, {eff_date}]."


def _fda_bib(drug_en: str, set_id: str, eff_date: str) -> str:
    return (
        f"openFDA label {drug_en} (set_id: {set_id}, {eff_date}) "
        "solo para dosis adulta NULL en Goodman"
    )


FAMILIES: list[dict] = [
    {
        "id": "FAM-TKI-EGFR-HER2",
        "name_es": "Inhibidores de tirosina cinasa de EGFR (HER1) y HER2",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2593-2600, 2641",
        "category": "Antineoplásico dirigido - TKI de EGFR/HER2",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Moléculas pequeñas orales reversibles o covalentes (irreversibles) que bloquean el "
            "dominio intracelular de tirosina cinasa de EGFR (HER1) y/o HER2 (ErbB2), impidiendo "
            "la autofosforilación y las cascadas MAPK y PI3K/Akt en NSCLC con mutación EGFR y "
            "cáncer de mama HER2+ (pp. 2593-2600)."
        ),
        "class_guardia_alerts": [
            "Erupción acneiforme/cutánea, diarrea (grave grado 3-4 en >30% con neratinib), estomatitis y riesgo de neumopatía intersticial potencialmente letal (pp. 2595-2599).",
            "Interacciones críticas por CYP3A4 (mayoría), P-gp (afatinib), elevación del pH gástrico por IBP/antiácidos (erlotinib, gefitinib) y prolongación QTc/disfunción VI (osimertinib, lapatinib) (pp. 2595-2599, 2641).",
        ],
        "cross_reactivity_notes": (
            "La resistencia adquirida T790M tras TKI de 1.ª/2.ª generación (erlotinib, gefitinib, "
            "afatinib, dacomitinib) se supera con osimertinib (3.ª generación); las inserciones del "
            "exón 20 requieren agentes específicos (pp. 2594, 2596-2598)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2593-2600, 2641.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-TKI-ALK-ROS1-TRK",
        "name_es": "Inhibidores de tirosina cinasa de ALK, ROS1 y NTRK/TRK",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2600-2602, 2643",
        "category": "Antineoplásico dirigido - TKI de ALK/ROS1/TRK",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhibidores orales selectivos de proteínas de fusión oncógenas constitutivamente activas "
            "de ALK (EML4-ALK, NPM-ALK), ROS1 y receptores de tropomiosina TRKA/B/C (fusiones NTRK), "
            "con alta penetración en SNC en generaciones avanzadas (pp. 2600-2602)."
        ),
        "class_guardia_alerts": [
            "Riesgo de bradicardia, prolongación del intervalo QTc (crizotinib, alectinib, ceritinib, entrectinib), insuficiencia cardiaca (entrectinib), neumonitis/ILD, hepatotoxicidad y neurotoxicidad del SNC (lorlatinib, larotrectinib, entrectinib) (pp. 2600-2602).",
            "Metabolismo predominante por CYP3A4/5: vigilar o evitar inhibidores e inductores fuertes de CYP3A (pp. 2600-2602).",
        ],
        "cross_reactivity_notes": (
            "Alectinib, ceritinib, brigatinib y lorlatinib superan resistencias a crizotinib y "
            "ofrecen mayor control en metástasis cerebrales (pp. 2600-2601)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2600-2602, 2643.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-TKI-FGFR-MET-RET-KIT",
        "name_es": "Inhibidores de tirosina cinasa de FGFR, MET, RET y PDGFR/KIT",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2602-2604",
        "category": "Antineoplásico dirigido - TKI de receptores FGFR/MET/RET/KIT",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhibidores orales de receptores de tirosina cinasa impulsados por fusiones o "
            "mutaciones activadoras en PDGFR/KIT (GIST, mastocitosis), FGFR1-3 (urotelial, "
            "colangiocarcinoma), MET exón 14 (NSCLC) y RET (NSCLC, cáncer medular de tiroides) "
            "(pp. 2602-2604)."
        ),
        "class_guardia_alerts": [
            "Hiperfosfatemia (76% con erdafitinib), mineralización tisular y toxicidad ocular en inhibidores FGFR; hemorragia intracraneal y deterioro cognitivo (avapritinib); hipertensión, hepatotoxicidad, QTc (selpercatinib) y neumonitis (pralsetinib) (pp. 2602-2604).",
            "Metabolismo principal por CYP3A4 (y CYP2C9 en erdafitinib): alto riesgo de interacciones farmacocinéticas (pp. 2602-2604).",
        ],
        "cross_reactivity_notes": (
            "Cada subgrupo se selecciona según alteración genómica específica (PDGFRA/KIT, FGFR2/3, "
            "MET exón 14, RET); comparten toxicidad embriofetal y dependencia de CYP3A4 (pp. 2602-2604)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2602-2604.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-HEDGEHOG",
        "name_es": "Inhibidores de la vía de señalización Hedgehog (SMO y GLI)",
        "parent_family_id": None,
        "source_chapter_id": "CH-71",
        "source_pages": "2604-2605",
        "category": "Antineoplásico dirigido - Inhibidor de vía Hedgehog",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Antagonistas competitivos de la proteína transmembrana SMO (vismodegib, sonidegib, "
            "glasdegib) o inhibidor de factores de transcripción GLI1/2 (trióxido de arsénico), "
            "que bloquean la transcripción de genes Hedgehog implicados en carcinoma basocelular "
            "y leucemias agudas (pp. 2604-2605)."
        ),
        "class_guardia_alerts": [
            "TERATOGENICIDAD EXTREMA Y MUERTE EMBRIOFETAL: contraindicados en embarazo; evitar donación de sangre (24 meses tras vismodegib) y semen (3 meses) (p. 2605).",
            "Prolongación del intervalo QTc con glasdegib y trióxido de arsénico (bloqueo AV completo, torsades de pointes, síndrome de diferenciación y encefalopatía de Wernicke con ATO) (p. 2605).",
        ],
        "cross_reactivity_notes": (
            "Los inhibidores de SMO comparten espasmos musculares, alopecia y disgeusia; sonidegib "
            "y glasdegib se metabolizan por CYP3A4 (p. 2605)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2604-2605.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-RAS-RAF-MEK",
        "name_es": "Inhibidores de la vía RAS-RAF-MEK-ERK (KRAS G12C, BRAF y MEK1/2)",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2605-2610, 2641-2642",
        "category": "Antineoplásico dirigido - Inhibidor de vía MAPK (RAS/RAF/MEK)",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhibidores orales covalentes de KRAS G12C (sotorasib, adagrasib), inhibidores de "
            "BRAF mutante V600E/K (vemurafenib, dabrafenib, encorafenib) e inhibidores alostéricos "
            "de MEK1/2 (trametinib, cobimetinib, binimetinib, selumetinib) que bloquean la cascada "
            "oncógena RAS-RAF-MEK-ERK (pp. 2605-2610)."
        ),
        "class_guardia_alerts": [
            "Carcinoma cutáneo espinocelular (cuSCC) por activación paradójica de BRAF silvestre con inhibidores BRAF en monoterapia (reducido al combinar con inhibidor MEK); nunca usar inhibidores BRAF en melanoma BRAF silvestre (pp. 2607-2609).",
            "Prolongación QTc (vemurafenib, encorafenib), miocardiopatía/disfunción VI, hemorragia, toxicidad ocular e ILD (inhibidores MEK); interacciones CYP3A4, CYP2C8, CYP1A2 (vemurafenib + tizanidina) y P-gp (pp. 2606-2610).",
        ],
        "cross_reactivity_notes": (
            "La combinación BRAF + MEK (dabrafenib+trametinib, vemurafenib+cobimetinib, "
            "encorafenib+binimetinib) retrasa resistencia y reduce cuSCC; trametinib carece de "
            "eficacia en pacientes ya resistentes a inhibidores de BRAF (pp. 2607-2610)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2605-2610, 2641-2642.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-JAK-ONCO",
        "name_es": "Inhibidores de cinasas asociadas a Janus (JAK1/2) oncohematológicos",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2610-2611, 2642",
        "category": "Antineoplásico hematológico - Inhibidor de JAK1/2",
        "clinical_domain": "hematology",
        "mechanism_of_action": (
            "Análogos competitivos del ATP orales que inhiben JAK1 y/o JAK2 (bloqueando el "
            "reclutamiento y activación nuclear de STAT) en neoplasias mieloproliferativas como "
            "mielofibrosis y policitemia vera (pp. 2610-2611)."
        ),
        "class_guardia_alerts": [
            "Trombocitopenia y anemia frecuentes (requieren ajuste o interrupción); resolver infecciones previas antes de iniciar ruxolitinib (p. 2611).",
            "Encefalopatía grave y potencialmente letal (Wernicke) con fedratinib: vigilar y reponer tiamina; metabolismo por CYP3A4 con aumento marcado de exposición ante inhibidores fuertes (p. 2611).",
        ],
        "cross_reactivity_notes": (
            "Ambos agentes son sustratos de CYP3A4 y producen citopenias hematológicas; "
            "ruxolitinib requiere ajuste en insuficiencia renal o hepática y suspender lactancia (p. 2611)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2610-2611, 2642.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-CDK4-6",
        "name_es": "Inhibidores de las cinasas dependientes de ciclina CDK4 y CDK6",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2611-2614, 2642",
        "category": "Antineoplásico dirigido - Inhibidor de CDK4/6",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhiben selectivamente CDK4 y CDK6 impidiendo la fosforilación e inactivación de la "
            "proteína supresora Rb, reprimiendo la transcripción mediada por E2F y provocando "
            "detención del ciclo celular en fase G1 (pp. 2611-2614)."
        ),
        "class_guardia_alerts": [
            "Neutropenia grado 3-4 (>60% con palbociclib), leucopenia, infecciones y diarrea prominente (abemaciclib); evitar lactancia (pp. 2613-2614).",
            "Sustratos de CYP3A4 (palbociclib y ribociclib también inhiben CYP3A): evitar inhibidores/inductores fuertes de CYP3A y jugo de toronja; ribociclib prolonga QTc (pp. 2612-2614).",
        ],
        "cross_reactivity_notes": (
            "Palbociclib no mostró prolongación QTc a diferencia de ribociclib; trilaciclib se "
            "administra IV antes de quimioterapia en cáncer pulmonar microcítico para mieloprotección "
            "(pp. 2613-2614)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2611-2614, 2642.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-BTK",
        "name_es": "Inhibidores covalentes de la tirosina cinasa de Bruton (BTK)",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2614-2616, 2642",
        "category": "Antineoplásico hematológico - Inhibidor de BTK",
        "clinical_domain": "hematology",
        "mechanism_of_action": (
            "Inhibidores orales que forman un enlace covalente irreversible con un residuo de "
            "cisteína (Cys481) próximo al sitio activo de BTK, interrumpiendo la señalización "
            "oncógena del receptor de linfocitos B (BCR) en LLC, SLL, linfoma de células del manto "
            "y macroglobulinemia de Waldenström (pp. 2614-2616)."
        ),
        "class_guardia_alerts": [
            "Riesgo de hemorragia mayor, fibrilación auricular/arritmias cardiacas (hasta 7% con ibrutinib), hipertensión arterial (inicio 1 mes a 2 años), citopenias, infecciones y segundas neoplasias cutáneas (pp. 2615-2616).",
            "Metabolismo por CYP3A: inhibidores fuertes/moderados aumentan AUC exigiendo reducción de dosis o evitación; inductores reducen eficacia (p. 2615).",
        ],
        "cross_reactivity_notes": (
            "Acalabrutinib y zanubrutinib (2.ª generación) presentan mayor selectividad por BTK "
            "frente a EGFR/ITK que ibrutinib, reduciendo efectos fuera del objetivo (pp. 2615-2616)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2614-2616, 2642.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-TKI-BCR-ABL",
        "name_es": "Inhibidores de la tirosina cinasa BCR-ABL",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2616-2619, 2643",
        "category": "Antineoplásico hematológico - TKI de BCR-ABL",
        "clinical_domain": "hematology",
        "mechanism_of_action": (
            "Moléculas pequeñas orales que inhiben la tirosina cinasa constitutivamente activa "
            "BCR-ABL t(9;22) en LMC y LLA Ph+ (y también KIT/PDGFR en GIST o Src según agente), "
            "bloqueando la unión del ATP y la proliferación clonal (pp. 2616-2619)."
        ),
        "class_guardia_alerts": [
            "Prolongación del intervalo QT (nilotinib, dasatinib), eventos vasculares/trombosis arterial y pancreatitis (ponatinib, nilotinib), derrame pleural e hipertensión pulmonar (dasatinib), hepatotoxicidad y retención de líquidos (pp. 2618-2619).",
            "Sustratos de CYP3A4 (rifampicina ↓ AUC de imatinib 70%; imatinib ↑ AUC de simvastatina 3.5x); antiácidos/H2/IBP reducen absorción de dasatinib y ponatinib; alimentos ↑ biodisponibilidad de nilotinib (pp. 2617-2618).",
        ],
        "cross_reactivity_notes": (
            "Dasatinib, nilotinib y bosutinib (2.ª generación) superan la mayoría de mutaciones "
            "resistentes a imatinib, pero solo ponatinib (3.ª generación) es activo frente a la "
            "mutación gatekeeper T315I (pp. 2616-2618)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2616-2619, 2643.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-PI3K",
        "name_es": "Inhibidores de fosfatidilinositol 3-cinasa (PI3Kα/δ/γ)",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2619-2622, 2643-2644",
        "category": "Antineoplásico dirigido - Inhibidor de PI3K",
        "clinical_domain": "hematology",
        "mechanism_of_action": (
            "Inhibidores de isoformas catalíticas p110 de clase I de PI3K (PI3Kδ/γ en neoplasias "
            "de linfocitos B recidivantes: idelalisib, copanlisib, duvelisib, umbralisib; PI3Kα en "
            "cáncer de mama PIK3CA+: alpelisib) que bloquean la generación de PIP3 y la vía Akt/mTOR "
            "(pp. 2619-2622)."
        ),
        "class_guardia_alerts": [
            "Toxicidades graves y potencialmente letales en inhibidores PI3Kδ: hepatotoxicidad (16-18%), diarrea/colitis (14-20%), perforación intestinal, neumonitis (4-5%) e infecciones graves (21-48%) (pp. 2621, 2643-2644).",
            "Hiperglucemia grave frecuente con alpelisib (36%) y copanlisib; sustratos de CYP3A4 (idelalisib además inhibe CYP3A y eleva midazolam) (pp. 2620-2622).",
        ],
        "cross_reactivity_notes": (
            "Idelalisib no está indicado en primera línea y está contraindicado en lactancia; "
            "copanlisib y umbralisib fueron retirados posteriormente del mercado estadounidense "
            "(pp. 2621-2622)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2619-2622, 2643-2644.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-TKI-VEGFR-MULTICINASA",
        "name_es": "Inhibidores multicinasa y antiangiógenos de la vía VEGFR",
        "parent_family_id": "FAM-INHIBIDORES-CINASA-ONCO",
        "source_chapter_id": "CH-71",
        "source_pages": "2623-2627, 2644-2645",
        "category": "Antineoplásico dirigido - TKI antiangiógeno/multicinasa",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhibidores orales de múltiples receptores tirosina cinasa (VEGFR1-3, PDGFR, KIT, "
            "FGFR, RET, MET, FLT3, TIE2, RAF1) que bloquean la angiogénesis tumoral endotelial "
            "y vías proliferativas en CCR, CHC, GIST, cáncer tiroideo, CCRm y LMA FLT3+ "
            "(pp. 2623-2627)."
        ),
        "class_guardia_alerts": [
            "Toxicidades vasculares de clase anti-VEGF: hipertensión arterial, proteinuria, hemorragias graves, eventos tromboembólicos arteriales, perforación gastrointestinal, fístulas y deterioro de cicatrización quirúrgica (pp. 2623-2627).",
            "Prolongación QTc/torsades/muerte súbita (vandetanib, pazopanib, lenvatinib, regorafenib), hepatotoxicidad potencialmente letal (pazopanib, regorafenib), hipotiroidismo (40-60% sunitinib) y síndrome de diferenciación/PRES (gilteritinib) (pp. 2623-2627).",
        ],
        "cross_reactivity_notes": (
            "Todos se metabolizan predominantemente por CYP3A4; pazopanib y vandetanib no deben "
            "usarse en hepatopatía significativa y vandetanib está contraindicado en síndrome de QT "
            "largo congénito (pp. 2624, 2626, 2644)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2623-2627, 2644-2645.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-PARP",
        "name_es": "Inhibidores de la poli(ADP-ribosa) polimerasa (PARP1/2)",
        "parent_family_id": None,
        "source_chapter_id": "CH-71",
        "source_pages": "2628-2630, 2646",
        "category": "Antineoplásico dirigido - Inhibidor de PARP",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Compiten con NAD+ en el sitio catalítico de PARP1/2 y atrapan la enzima sobre el DNA, "
            "induciendo letalidad sintética por acumulación de roturas de doble cadena en tumores "
            "deficientes en recombinación homóloga o con mutaciones BRCA1/2 (pp. 2628-2630)."
        ),
        "class_guardia_alerts": [
            "Riesgo de síndrome mielodisplásico (MDS) y leucemia mieloide aguda (AML) potencialmente letales (hasta 1.5% con olaparib; 0.3% con talazoparib) y mielosupresión profunda (anemia mayor con talazoparib) (p. 2630).",
            "Neumonitis (olaparib), tromboembolia venosa, hipertensión/PRES (niraparib), toxicidad embriofetal e interacciones CYP3A4 (olaparib) o CYP2C9/warfarina (rucaparib) (p. 2630).",
        ],
        "cross_reactivity_notes": (
            "Difieren en metabolismo: olaparib por CYP3A4, rucaparib por CYP2D6/1A2/3A4 (inhibe "
            "CYP2C9), niraparib por carboxilesterasas y talazoparib con excreción renal predominante "
            "(p. 2630)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2628-2630, 2646.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-IMIDS-CEREBLON",
        "name_es": "Imidas inmunomoduladoras (IMiD) moduladoras del cereblón",
        "parent_family_id": None,
        "source_chapter_id": "CH-71",
        "source_pages": "2631-2635, 2646",
        "category": "Antineoplásico hematológico - Inmunomodulador degradador (IMiD)",
        "clinical_domain": "hematology",
        "mechanism_of_action": (
            "Actúan como adhesivos moleculares que se unen al cereblón (CRBN) de la ubiquitina "
            "ligasa E3 CRL4-CRBN, reclutando factores de transcripción Ikaros (IKZF1/3) y CK1α "
            "para su ubiquitinación y degradación proteasómica en mieloma múltiple y MDS del(5q) "
            "(pp. 2631-2635)."
        ),
        "class_guardia_alerts": [
            "TERATOGENICIDAD GRAVE (focomelia/dismelia con talidomida y pomalidomida): programas estrictos de prevención de embarazo y anticoncepción obligatoria (pp. 2633-2635).",
            "Alto riesgo de tromboembolismo venoso y arterial (TVP, ACV, IAM), potenciado por glucocorticoides y antraciclinas: requiere tromboprofilaxis; neuropatía periférica sensitiva (10-30% con talidomida) y reacción de exacerbación tumoral/SLT en LLC con lenalidomida (pp. 2634-2635).",
        ],
        "cross_reactivity_notes": (
            "Lenalidomida produce menor neuropatía y sedación que talidomida pero requiere ajuste "
            "renal (70% excreción urinaria intacta) y provoca leucopenia (20%) (pp. 2634-2635)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2631-2635, 2646.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-PROTEASOMA",
        "name_es": "Inhibidores del proteasoma 20S/26S",
        "parent_family_id": None,
        "source_chapter_id": "CH-71",
        "source_pages": "2635-2636, 2646",
        "category": "Antineoplásico hematológico - Inhibidor del proteasoma",
        "clinical_domain": "hematology",
        "mechanism_of_action": (
            "Inhiben la actividad quimotríptica de la subunidad β5 (PSMB5) del núcleo 20S del "
            "proteasoma 26S, bloqueando la degradación de IκB (inhibiendo NF-κB), p21, p27 y p53 "
            "y desencadenando la respuesta a proteínas no plegadas y apoptosis en mieloma múltiple "
            "y linfoma de células del manto (pp. 2635-2636)."
        ),
        "class_guardia_alerts": [
            "Neuropatía periférica (12% con bortezomib; agravada por diabetes o talidomida previa), trombocitopenia (28%), hipotensión ortostática (con antihipertensivos o hipovolemia) (p. 2636).",
            "Toxicidad cardiaca (insuficiencia cardiaca congestiva, prolongación QT con bortezomib; cardiotoxicidad, hipertensión y toxicidad renal/pulmonar/hepática con carfilzomib) e interacciones CYP3A4 (p. 2636).",
        ],
        "cross_reactivity_notes": (
            "Carfilzomib (epoxicetona IV de 2.ª generación) e ixazomib (análogo peptídico oral "
            "semanal) amplían opciones en mieloma en recaída con distintos perfiles de neuropatía "
            "y cardiotoxicidad (p. 2636)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2635-2636, 2646.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-MODULADORES-EPIGENETICOS-ONCO",
        "name_es": "Moduladores epigenéticos antineoplásicos (HDAC, HMT/EZH2 e IDH1/2)",
        "parent_family_id": None,
        "source_chapter_id": "CH-71",
        "source_pages": "2636-2638, 2647",
        "category": "Antineoplásico dirigido - Modulador epigenético",
        "clinical_domain": "hematology",
        "mechanism_of_action": (
            "Inhibidores de histona desacetilasas (HDAC: panobinostat, romidepsina, vorinostat, "
            "belinostat), inhibidor de la histona metiltransferasa EZH2 (tazemetostat) e inhibidores "
            "de isocitrato deshidrogenasas mutantes IDH1/IDH2 (ivosidenib, enasidenib) que corrigen "
            "la represión transcripcional o la producción oncógena de 2-hidroxiglutarato (pp. 2636-2638)."
        ),
        "class_guardia_alerts": [
            "Arritmias graves, isquemia cardiaca letal y alteraciones ECG/QTc (panobinostat, romidepsina, ivosidenib), exacerbadas por hipopotasemia/hipomagnesemia (pp. 2637-2638).",
            "Síndrome de diferenciación potencialmente letal con enasidenib e ivosidenib (requiere corticoides y vigilancia hemodinámica) y síndrome de Guillain-Barré (ivosidenib); mielosupresión y daño fetal (pp. 2637-2638).",
        ],
        "cross_reactivity_notes": (
            "Panobinostat, romidepsina y tazemetostat son sustratos de CYP3A4; vorinostat se "
            "elimina por glucuronidación/hidrólisis y se excluye en insuficiencia hepática grave "
            "(pp. 2637-2638)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH71}, pp. 2636-2638, 2647.",
        "validation_status": "validated",
    },
]

# =============================================================================
# 88 NEW CH-71 PRIMARY ACTIVE INGREDIENTS
# (7 Goodman 14e numeric + 75 verified openFDA label + 6 blocked NULL)
# =============================================================================
INGREDIENTS: list[dict] = [
    # -------------------------------------------------------------------------
    # SECCIÓN I.1: EGFR / HER1 TKIs (6)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-ERLOTINIB",
        inn_es="Erlotinib",
        inn_en="Erlotinib",
        dcb_pt="cloridrato de erlotinibe",
        synonyms=["Tarceva", "Erlotinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI de EGFR (1.ª generación)",
        pages="2594-2595, 2641, 2909",
        priority="high",
        indications=[
            "NSCLC metastásico con mutaciones activadoras de EGFR (deleción del exón 19 o L858R en exón 21)",
            "Cáncer de páncreas localmente avanzado, irresecable o metastásico en combinación con gemcitabina",
        ],
        moa=(
            "Inhibidor oral reversible y competitivo del sitio de unión al ATP de la tirosina "
            "cinasa de EGFR (IC50 = 2 nM), bloqueando autofosforilación y señalización MAPK/PI3K "
            "(pp. 2594-2595)."
        ),
        bioavail="60% oral en ayuno (Tmáx 4 h; los alimentos elevan biodisponibilidad hasta ~100% de forma variable; IBP reducen biodisponibilidad 50%; pp. 2595, 2909).",
        half_life="36 h (p. 2595).",
        protein_binding="No especificada en texto Cap. 71 (alta unión plasmática, Apéndice I p. 2909).",
        metabolism="Metabolismo hepático predominante por CYP3A4 y en menor grado CYP1A2 y CYP1A1; el tabaquismo induce CYP1A1/1A2 y acelera su eliminación (p. 2595).",
        elimination="Metabólica/biliar predominante (<2% inalterado en orina; pp. 2595, 2909).",
        adult_dosing=_fda_dose(
            "NSCLC con mutación EGFR: 150 mg VO una vez al día en ayuno; cáncer de páncreas (con gemcitabina): 100 mg VO una vez al día en ayuno",
            "Erlotinib",
            "3ecafc1e-979a-4aff-a276-18fc0b110491",
            "2022-06-06",
        ),
        dosing_source="FDA label",
        renal_adj="Eliminación renal <2%; vigilar función renal por riesgo poco frecuente de insuficiencia renal (pp. 2595, 2909).",
        hepatic_adj="Riesgo de insuficiencia hepática letal, especialmente con disfunción hepática basal; monitorizar PFH estrechamente y suspender ante hepatotoxicidad grave (p. 2595).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y hasta 1 mes después; evitar lactancia (p. 2647).",
        bib_extra="Apéndice I p. 2909; " + _fda_bib("erlotinib", "3ecafc1e-979a-4aff-a276-18fc0b110491", "2022-06-06"),
    ),
    _drug(
        did="DRG-GEFITINIB",
        inn_es="Gefitinib",
        inn_en="Gefitinib",
        dcb_pt="gefitinibe",
        synonyms=["Iressa", "Gefitinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI de EGFR (1.ª generación)",
        pages="2595-2596, 2641",
        priority="high",
        indications=[
            "NSCLC metastásico de primera línea con mutaciones activadoras de EGFR (deleción exón 19 o L858R)",
        ],
        moa=(
            "Antagonista competitivo oral de la unión al ATP en la tirosina cinasa de EGFR "
            "(IC50 = 15-57 nM) que suprime señalización mitógena y supervivencia en NSCLC EGFR+ "
            "(p. 2595)."
        ),
        bioavail="~60% oral (Tmáx 3-7 h; no afectada por alimentos; p. 2595 observa alteración por elevación del pH gástrico, aunque Cuadro p. 2641 refiere menor impacto de IBP que erlotinib).",
        half_life="41 h (terminal; p. 2595).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante por CYP3A4; sensible a inductores e inhibidores de CYP3A4 (pp. 2595-2596).",
        elimination="Metabólica hepática predominante (p. 2595).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico EGFR+: 250 mg VO una vez al día con o sin alimentos",
            "Gefitinib",
            "1a3c0ce7-06a1-4e04-9106-14ddb2a866a5",
            "2026-03-10",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico referido en Goodman 14e CH-71.",
        hepatic_adj="Elevaciones asintomáticas de transaminasas hepáticas pueden requerir interrupción temporal o suspensión (pp. 2595-2596).",
        preg_lact="Toxicidad embriofetal de clase: anticoncepción efectiva durante y 1 mes tras suspender; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("gefitinib", "1a3c0ce7-06a1-4e04-9106-14ddb2a866a5", "2026-03-10"),
    ),
    _drug(
        did="DRG-AFATINIB",
        inn_es="Afatinib",
        inn_en="Afatinib",
        dcb_pt="dimaleato de afatinibe",
        synonyms=["Gilotrif", "Giotrif", "Afatinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI irreversible de EGFR/HER2 (2.ª generación)",
        pages="2596, 2641",
        priority="high",
        indications=[
            "NSCLC metastásico de primera línea con mutaciones de EGFR",
            "NSCLC epidermoide metastásico con progresión tras quimioterapia basada en platino",
        ],
        moa=(
            "Inhibidor oral covalente e irreversible de segunda generación de las tirosina cinasas "
            "de EGFR (HER1, IC50 = 0.5 nM) y HER2 (IC50 = 14 nM) (p. 2596)."
        ),
        bioavail="Biodisponibilidad oral; administrar en ayuno (≥1 h antes o ≥2 h después de comidas) (pp. 2596, 2641).",
        half_life="37 h tras dosis repetidas (p. 2596).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="No depende de CYP3A4 (no afectado por modulación de CYP3A4); sustrato de glucoproteína P (P-gp) (pp. 2596, 2641).",
        elimination="Eliminación no dependiente de CYP con contribución afectada en insuficiencia renal grave (p. 2596).",
        adult_dosing=_fda_dose(
            "NSCLC: 40 mg VO una vez al día al menos 1 h antes o 2 h después de una comida (reducir a 30 mg VO una vez al día en insuficiencia renal grave)",
            "Gilotrif",
            "fd638e5e-8032-e7ca-0179-95e96ab5d387",
            "2025-11-13",
        ),
        dosing_source="FDA label",
        renal_adj="Se recomienda reducción de dosis en pacientes con insuficiencia renal grave (pp. 2596, 2641; FDA label: 30 mg/día).",
        hepatic_adj="Vigilar anomalías de función hepática; puede causar hepatotoxicidad (pp. 2596, 2641).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("afatinib", "fd638e5e-8032-e7ca-0179-95e96ab5d387", "2025-11-13"),
    ),
    _drug(
        did="DRG-DACOMITINIB",
        inn_es="Dacomitinib",
        inn_en="Dacomitinib",
        dcb_pt="dacomitinibe",
        synonyms=["Vizimpro", "Dacomitinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI irreversible de EGFR (2.ª generación)",
        pages="2596",
        priority="medium",
        indications=[
            "NSCLC metastásico de primera línea con deleción del exón 19 o sustitución L858R del exón 21 de EGFR",
        ],
        moa=(
            "Inhibidor oral irreversible de segunda generación del dominio tirosina cinasa de EGFR "
            "que bloquea la señalización oncógena en NSCLC EGFR+ (p. 2596)."
        ),
        bioavail="Biodisponible por vía oral (p. 2596).",
        half_life="70 h (plasmática; p. 2596).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático como principal vía de eliminación (p. 2596).",
        elimination="Metabólica hepática predominante (p. 2596).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico EGFR+: 45 mg VO una vez al día con o sin alimentos",
            "Vizimpro",
            "4ab27d2f-e385-4e9c-b324-fa69c10b855a",
            "2026-06-23",
        ),
        dosing_source="FDA label",
        renal_adj="Sin impacto de la insuficiencia renal sobre la eliminación del fármaco según Goodman 14e (p. 2596).",
        hepatic_adj="Sin impacto de la insuficiencia hepática sobre la eliminación referido en Goodman 14e (p. 2596).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("dacomitinib", "4ab27d2f-e385-4e9c-b324-fa69c10b855a", "2026-06-23"),
    ),
    _drug(
        did="DRG-MOBOCERTINIB",
        inn_es="Mobocertinib",
        inn_en="Mobocertinib",
        dcb_pt="mobocertinibe",
        synonyms=["Exkivity", "Mobocertinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI irreversible de EGFR exón 20 (retirado en EE. UU.)",
        pages="2596",
        priority="low",
        indications=[
            "NSCLC avanzado con mutaciones de inserción en el exón 20 de EGFR tras progresión a quimioterapia (aprobación 2021; retirado posteriormente del mercado estadounidense)",
        ],
        moa=(
            "Inhibidor oral irreversible de la cinasa EGFR diseñado para mutaciones de inserción en "
            "el exón 20 (~2% de NSCLC), insensibles a TKI de 1.ª a 3.ª generación (p. 2596)."
        ),
        bioavail="Biodisponible por vía oral (p. 2596).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático (sin detalle cuantitativo en Goodman 14e CH-71 p. 2596).",
        elimination="No especificada en Goodman 14e CH-71.",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin pauta activa: sin dosis adulta en Goodman 14e ni etiqueta activa en openFDA/DailyMed tras retiro voluntario.",
        hepatic_adj="Sin pauta activa: bloqueado explícitamente en NULL (dose gate intacto).",
        preg_lact="Toxicidad embriofetal de clase; evitar embarazo y lactancia (p. 2647).",
    ),
    _drug(
        did="DRG-OSIMERTINIB",
        inn_es="Osimertinib",
        inn_en="Osimertinib",
        dcb_pt="mesilato de osimertinibe",
        synonyms=["Tagrisso", "AZD9291", "Osimertinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI irreversible de EGFR (3.ª generación, activo en T790M)",
        pages="2594, 2597-2598, 2641",
        priority="high",
        indications=[
            "NSCLC metastásico EGFR+ (deleción exón 19 o L858R) en primera línea y adyuvancia tras resección",
            "NSCLC metastásico EGFR T790M+ tras progresión a TKI de 1.ª o 2.ª generación",
        ],
        moa=(
            "Inhibidor oral covalente e irreversible de tercera generación dirigido a mutaciones "
            "sensibilizantes de EGFR y a la mutación de resistencia gatekeeper T790M (IC50 = 10 nM) "
            "con menor inhibición del EGFR silvestre; resistencia adquirida vía C797S o amplificación MET "
            "(pp. 2597-2598)."
        ),
        bioavail="Biodisponible por vía oral (p. 2597).",
        half_life="48 h (p. 2598).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Sustrato de CYP3A; los inductores de CYP3A4 reducen exposición y pueden requerir ajuste (p. 2598).",
        elimination="Excreción predominante en heces y menor en orina (p. 2598).",
        adult_dosing=_fda_dose(
            "NSCLC EGFR+ (adyuvante, estadio III tras quimiorradioterapia o metastásico): 80 mg VO una vez al día con o sin alimentos",
            "TAGRISSO",
            "5e81b4a7-b971-45e1-9c31-29cea8c87ce7",
            "2026-09-14",
        ),
        dosing_source="FDA label",
        renal_adj="Eliminación urinaria minoritaria; sin ajuste específico en Goodman 14e CH-71 (p. 2598).",
        hepatic_adj="Sustrato CYP3A con eliminación hepática/fecal; vigilar toxicidad pulmonar y QTc (p. 2598).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("osimertinib", "5e81b4a7-b971-45e1-9c31-29cea8c87ce7", "2026-09-14"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN I.2: HER2 TKIs (3)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-LAPATINIB",
        inn_es="Lapatinib",
        inn_en="Lapatinib",
        dcb_pt="ditosilato de lapatinibe",
        synonyms=["Tykerb", "Tyverb", "Lapatinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI dual EGFR/HER2",
        pages="2599, 2641",
        priority="high",
        indications=[
            "Cáncer de mama metastásico HER2+ resistente a trastuzumab en combinación con capecitabina",
            "Cáncer de mama metastásico HR+/HER2+ en posmenopáusicas en combinación con letrozol",
        ],
        moa=(
            "Inhibidor oral de moléculas pequeñas de las tirosina cinasas intracelulares de EGFR "
            "y HER2 (IC50 = 10 nM para ambas) (p. 2599)."
        ),
        bioavail="Biodisponible por vía oral (p. 2599).",
        half_life="14 h (plasmática; p. 2599).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático por CYP3A4; inductores e inhibidores de CYP3A4 requieren ajuste de dosis (p. 2599).",
        elimination="Metabólica hepática predominante vía CYP3A4 (p. 2599).",
        adult_dosing=_fda_dose(
            "Cáncer de mama avanzado/metastásico HER2+ con capecitabina: 1250 mg VO una vez al día días 1-21 continuo; con letrozol: 1500 mg VO una vez al día",
            "TYKERB",
            "eee37f88-ec6a-4c30-b8aa-e2c71f93088c",
            "2026-01-27",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Se ha observado hepatotoxicidad que puede ser grave; monitorizar PFH y ajustar/suspender en daño hepático (p. 2599).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("lapatinib", "eee37f88-ec6a-4c30-b8aa-e2c71f93088c", "2026-01-27"),
    ),
    _drug(
        did="DRG-NERATINIB",
        inn_es="Neratinib",
        inn_en="Neratinib",
        dcb_pt="maleato de neratinibe",
        synonyms=["Nerlynx", "Neratinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI irreversible de HER2/EGFR",
        pages="2599, 2641",
        priority="medium",
        indications=[
            "Cáncer de mama HER2+ temprano en adyuvancia extendida tras trastuzumab (monoterapia)",
            "Cáncer de mama HER2+ avanzado/metastásico tras ≥2 regímenes anti-HER2 en combinación con capecitabina",
        ],
        moa=(
            "Inhibidor oral irreversible de las tirosina cinasas HER2 (IC50 = 59 nM) y EGFR "
            "(IC50 = 92 nM) (p. 2599)."
        ),
        bioavail="Biodisponible por vía oral (administrar con alimentos; p. 2599).",
        half_life="7-17 h (p. 2599).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático por CYP3A; ketoconazol (inhibidor fuerte CYP3A4 y P-gp) aumenta Cmáx >2x (p. 2599).",
        elimination="Metabólica hepática vía CYP3A (p. 2599).",
        adult_dosing=_fda_dose(
            "Cáncer de mama HER2+ adyuvante extendido o metastásico (con capecitabina): 240 mg VO una vez al día con alimentos (con profilaxis antidiarreica de loperamida durante los primeros 56 días si no se usa escalado)",
            "Nerlynx",
            "d1e41dcf-e82a-47c2-a0ad-6c6eef621834",
            "2026-07-02",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo hepático predominante vía CYP3A; vigilar toxicidad y evitar inhibidores fuertes CYP3A (p. 2599).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("neratinib", "d1e41dcf-e82a-47c2-a0ad-6c6eef621834", "2026-07-02"),
    ),
    _drug(
        did="DRG-TUCATINIB",
        inn_es="Tucatinib",
        inn_en="Tucatinib",
        dcb_pt="tucatinibe",
        synonyms=["Tukysa", "Tucatinibe"],
        family_id="FAM-TKI-EGFR-HER2",
        category="Antineoplásico dirigido - TKI altamente selectivo de HER2",
        pages="2599-2600",
        priority="medium",
        indications=[
            "Cáncer de mama HER2+ irresecable o metastásico (incluyendo metástasis cerebrales) previamente tratado, en combinación con trastuzumab y capecitabina",
        ],
        moa=(
            "Inhibidor oral reversible y muy selectivo de la tirosina cinasa HER2 con inhibición "
            "mínima de EGFR (HER1), reduciendo la toxicidad cutánea limitante asociada a EGFR "
            "(pp. 2599-2600)."
        ),
        bioavail="Biodisponible por vía oral (p. 2599).",
        half_life="8.5 h (p. 2600).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP2C8 y en menor grado por CYP3A (p. 2600).",
        elimination="Metabólica hepática vía CYP2C8/CYP3A (p. 2600).",
        adult_dosing=_fda_dose(
            "Cáncer de mama HER2+ irresecable/metastásico (o CCR HER2+/RAS silvestre): 300 mg VO dos veces al día con o sin alimentos",
            "TUKYSA",
            "f27eb1b9-b7fc-424e-988f-84dd7bb195a3",
            "2026-10-14",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Hepatotoxicidad entre los efectos adversos más frecuentes; monitorizar transaminasas y bilirrubina (p. 2600).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("tucatinib", "f27eb1b9-b7fc-424e-988f-84dd7bb195a3", "2026-10-14"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN I.3: ALK y ROS1 TKIs (5)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-CRIZOTINIB",
        inn_es="Crizotinib",
        inn_en="Crizotinib",
        dcb_pt="crizotinibe",
        synonyms=["Xalkori", "Crizotinibe"],
        family_id="FAM-TKI-ALK-ROS1-TRK",
        category="Antineoplásico dirigido - TKI de ALK/ROS1/MET (1.ª generación)",
        pages="2600, 2643",
        priority="high",
        indications=[
            "NSCLC localmente avanzado o metastásico con reordenamientos de ALK o ROS1",
        ],
        moa=(
            "Inhibidor oral de receptores tirosina cinasa ROS1 (IC50 = 0.6 nM), HGFR/cMET "
            "(IC50 = 11 nM) y ALK (IC50 = 24 nM) (p. 2600)."
        ),
        bioavail="Biodisponible por vía oral (p. 2600).",
        half_life="42 h (terminal; p. 2600).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A4/5 (p. 2600).",
        elimination="Metabólica hepática vía CYP3A4/5; eliminación afectada en insuficiencia renal grave (p. 2600).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico ALK+ o ROS1+ (o IMT irresecable adulto): 250 mg VO dos veces al día (reducir a 250 mg VO una vez al día si ClCr <30 mL/min, p. 2600)",
            "Xalkori",
            "2a51b0de-47d6-455e-a94c-d2c737b04ff7",
            "2026-10-29",
        ),
        dosing_source="FDA label",
        renal_adj="En insuficiencia renal grave (depuración de creatinina <30 mL/min), reducir la dosis típica de dos veces al día a una vez al día (p. 2600).",
        hepatic_adj="Efectos hepáticos frecuentes; vigilar PFH y evitar inhibidores/inductores fuertes CYP3A (p. 2600).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("crizotinib", "2a51b0de-47d6-455e-a94c-d2c737b04ff7", "2026-10-29"),
    ),
    _drug(
        did="DRG-ALECTINIB",
        inn_es="Alectinib",
        inn_en="Alectinib",
        dcb_pt="cloridrato de alectinibe",
        synonyms=["Alecensa", "Alectinibe"],
        family_id="FAM-TKI-ALK-ROS1-TRK",
        category="Antineoplásico dirigido - TKI selectivo de ALK (2.ª generación)",
        pages="2601, 2643",
        priority="high",
        indications=[
            "NSCLC avanzado o recurrente ALK+ en primera línea",
            "NSCLC ALK+ con progresión o intolerancia a crizotinib",
        ],
        moa=(
            "Inhibidor oral selectivo de la tirosina cinasa ALK (IC50 = 1.9 nM), activo frente a "
            "mutantes de resistencia a crizotinib (p. 2601)."
        ),
        bioavail="Biodisponible por vía oral (administrar con alimentos; p. 2601).",
        half_life="33 h (p. 2601).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A4; inhibidores e inductores de CYP3A alteran sus concentraciones plasmáticas (p. 2601).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2601).",
        adult_dosing=_fda_dose(
            "NSCLC ALK+ (adyuvante o metastásico): 600 mg VO dos veces al día con alimentos",
            "ALECENSA",
            "42c49deb-713b-427a-9670-08af08adcffb",
            "2026-08-21",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico referido en Goodman 14e CH-71.",
        hepatic_adj="Riesgo de hepatotoxicidad; monitorizar PFH, frecuencia cardiaca y QTc (p. 2601).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("alectinib", "42c49deb-713b-427a-9670-08af08adcffb", "2026-08-21"),
    ),
    _drug(
        did="DRG-CERITINIB",
        inn_es="Ceritinib",
        inn_en="Ceritinib",
        dcb_pt="ceritinibe",
        synonyms=["Zykadia", "Ceritinibe"],
        family_id="FAM-TKI-ALK-ROS1-TRK",
        category="Antineoplásico dirigido - TKI de ALK (2.ª generación)",
        pages="2601, 2643",
        priority="medium",
        indications=[
            "NSCLC metastásico ALK+ sin respuesta o con progresión tras crizotinib",
        ],
        moa=(
            "Inhibidor oral competitivo de la cinasa ALK (IC50 = 0.2 nM), 40 veces más selectivo "
            "frente a IGF1R (p. 2601)."
        ),
        bioavail="Biodisponible por vía oral (administrar con alimentos; p. 2601).",
        half_life="41 h (p. 2601).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A (p. 2601).",
        elimination="Metabólica hepática vía CYP3A (p. 2601).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico ALK+: 450 mg VO una vez al día con alimentos",
            "ZYKADIA",
            "fff5d805-4ffd-4e8e-8e63-6f129697563e",
            "2026-10-28",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Hepatotoxicidad frecuente; monitorizar transaminasas, bilirrubina, FC y QTc (p. 2601).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("ceritinib", "fff5d805-4ffd-4e8e-8e63-6f129697563e", "2026-10-28"),
    ),
    _drug(
        did="DRG-BRIGATINIB",
        inn_es="Brigatinib",
        inn_en="Brigatinib",
        dcb_pt="brigatinibe",
        synonyms=["Alunbrig", "Brigatinibe"],
        family_id="FAM-TKI-ALK-ROS1-TRK",
        category="Antineoplásico dirigido - TKI de ALK/ROS1 (2.ª generación)",
        pages="2601",
        priority="medium",
        indications=[
            "NSCLC metastásico ALK+ en primera línea (alta respuesta intracraneal del 78%)",
        ],
        moa=(
            "Inhibidor oral de tirosina cinasas ALK y ROS1 (IC50 = 0.9 nM) y en menor potencia "
            "IGF1R y FLT3, con elevada penetración sobre metástasis cerebrales (p. 2601)."
        ),
        bioavail="Biodisponible por vía oral (p. 2601).",
        half_life="25 h (p. 2601).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (p. 2601).",
        elimination="Excreción urinaria de metabolitos/fármaco; afectada por insuficiencia renal o hepática (p. 2601).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico ALK+: 90 mg VO una vez al día los primeros 7 días, luego incrementar a 180 mg VO una vez al día con o sin alimentos",
            "Alunbrig",
            "0fe9ff20-d402-41f3-bc1e-7002ea7007db",
            "2026-01-12",
        ),
        dosing_source="FDA label",
        renal_adj="Se recomienda reducir la dosis en caso de insuficiencia renal (p. 2601).",
        hepatic_adj="Se recomienda reducir la dosis en caso de insuficiencia hepática (p. 2601).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("brigatinib", "0fe9ff20-d402-41f3-bc1e-7002ea7007db", "2026-01-12"),
    ),
    _drug(
        did="DRG-LORLATINIB",
        inn_es="Lorlatinib",
        inn_en="Lorlatinib",
        dcb_pt="lorlatinibe",
        synonyms=["Lorbrena", "Lorviqua", "PF-06463922", "Lorlatinibe"],
        family_id="FAM-TKI-ALK-ROS1-TRK",
        category="Antineoplásico dirigido - TKI de ALK/ROS1 (3.ª generación)",
        pages="2601",
        priority="medium",
        indications=[
            "NSCLC metastásico ALK+ en primera línea",
            "NSCLC metastásico ALK+ tras fracaso de 1 o 2 inhibidores previos de ALK",
        ],
        moa=(
            "Inhibidor oral de tercera generación de las cinasas ALK y ROS1 (IC50 <1 nM) diseñado "
            "para penetrar SNC y superar mutaciones de resistencia a TKI previos (p. 2601)."
        ),
        bioavail="Biodisponible por vía oral (p. 2601).",
        half_life="24 h (p. 2601).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A4 (p. 2601).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2601).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico ALK+: 100 mg VO una vez al día (insuficiencia renal grave: 75 mg/día; insuficiencia hepática grave: 50 mg/día)",
            "Lorbrena",
            "2b34d62d-e02a-4af3-bc0d-1571dd4ee76d",
            "2026-06-26",
        ),
        dosing_source="FDA label",
        renal_adj="Ajustar dosis en insuficiencia renal grave (FDA label: 75 mg/día).",
        hepatic_adj="Riesgo de hepatotoxicidad; monitorizar PFH y reducir dosis en insuficiencia hepática grave (p. 2601).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("lorlatinib", "2b34d62d-e02a-4af3-bc0d-1571dd4ee76d", "2026-06-26"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN I.4: NTRK/TRK TKIs (2)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-LAROTRECTINIB",
        inn_es="Larotrectinib",
        inn_en="Larotrectinib",
        dcb_pt="sulfato de larotrectinibe",
        synonyms=["Vitrakvi", "Larotrectinibe"],
        family_id="FAM-TKI-ALK-ROS1-TRK",
        category="Antineoplásico dirigido agnóstico de tumor - TKI de TRKA/B/C",
        pages="2602",
        priority="medium",
        indications=[
            "Tumores sólidos avanzados con fusiones del gen NTRK (TRKA/B/C) sin mutación de resistencia",
        ],
        moa=(
            "Inhibidor oral selectivo de las cinasas TRKA, TRKB y TRKC (IC50 = 5-11 nM) activo "
            "contra proteínas de fusión quiméricas TRK constitutivamente activas (inactivo frente a "
            "mutaciones de resistencia TRKA/C) (p. 2602)."
        ),
        bioavail="Biodisponible por vía oral (p. 2602).",
        half_life="2.9 h (p. 2602).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (p. 2602).",
        elimination="Metabólica hepática vía CYP3A (p. 2602).",
        adult_dosing=_fda_dose(
            "Tumores sólidos con fusión NTRK (adultos y SC ≥1 m2): 100 mg VO dos veces al día",
            "VITRAKVI",
            "0c8ca614-58b2-4aa4-83d3-0387a8f782fd",
            "2026-05-22",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico referido en Goodman 14e CH-71.",
        hepatic_adj="Riesgo de hepatotoxicidad; vigilar transaminasas y neurotoxicidad periódicamente (p. 2602).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("larotrectinib", "0c8ca614-58b2-4aa4-83d3-0387a8f782fd", "2026-05-22"),
    ),
    _drug(
        did="DRG-ENTRECTINIB",
        inn_es="Entrectinib",
        inn_en="Entrectinib",
        dcb_pt="entrectinibe",
        synonyms=["Rozlytrek", "Entrectinibe"],
        family_id="FAM-TKI-ALK-ROS1-TRK",
        category="Antineoplásico dirigido - TKI de TRK/ROS1/ALK",
        pages="2602",
        priority="medium",
        indications=[
            "Tumores sólidos avanzados con fusiones NTRK sin mutación de resistencia",
            "NSCLC metastásico ROS1+",
        ],
        moa=(
            "Inhibidor oral potente de las tirosina cinasas TRKA, TRKB, TRKC, ROS1 y ALK "
            "(IC50 = 0.1-2 nM) (p. 2602)."
        ),
        bioavail="Biodisponible por vía oral (p. 2602).",
        half_life="~20 h (p. 2602).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (p. 2602).",
        elimination="Metabólica hepática vía CYP3A (p. 2602).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico ROS1+ y tumores sólidos con fusión NTRK en adultos: 600 mg VO una vez al día con o sin alimentos",
            "Rozlytrek",
            "c7c71b0c-2549-4495-86b6-c2807fa54908",
            "2026-11-13",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico referido en Goodman 14e CH-71.",
        hepatic_adj="Riesgo de hepatotoxicidad; vigilar PFH, FEVI (insuficiencia cardiaca congestiva), deterioro cognitivo y QTc (p. 2602).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("entrectinib", "c7c71b0c-2549-4495-86b6-c2807fa54908", "2026-11-13"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN I.5: PDGFR / KIT TKIs (2)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-RIPRETINIB",
        inn_es="Ripretinib",
        inn_en="Ripretinib",
        dcb_pt="ripretinibe",
        synonyms=["Qinlock", "Ripretinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI de KIT/PDGFR/VEGFR2",
        pages="2602",
        priority="medium",
        indications=[
            "Tumor del estroma gastrointestinal (GIST) avanzado tras ≥3 inhibidores de cinasa previos incluido imatinib",
        ],
        moa=(
            "Inhibidor oral de PDGFR, KIT silvestre y mutante, VEGFR2 y TIE2 (IC50 = 4-18 nM) "
            "para GIST refractario a múltiples líneas (p. 2602)."
        ),
        bioavail="Biodisponible por vía oral (p. 2602).",
        half_life="14.8 h (p. 2602).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (p. 2602).",
        elimination="Metabólica hepática vía CYP3A (p. 2602).",
        adult_dosing=_fda_dose(
            "GIST avanzado (≥4.ª línea): 150 mg VO una vez al día con o sin alimentos (tragar enteros)",
            "QINLOCK",
            "9f18e462-03dd-4296-a02a-a0577e3ee78d",
            "2025-05-12",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo por CYP3A; monitorizar presión arterial, función cardiaca y PPES (p. 2602).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("ripretinib", "9f18e462-03dd-4296-a02a-a0577e3ee78d", "2025-05-12"),
    ),
    _drug(
        did="DRG-AVAPRITINIB",
        inn_es="Avapritinib",
        inn_en="Avapritinib",
        dcb_pt="avapritinibe",
        synonyms=["Ayvakit", "Ayvakyt", "Avapritinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI de KIT/PDGFRA mutante",
        pages="2602",
        priority="medium",
        indications=[
            "GIST metastásico con mutaciones del exón 18 de PDGFRA",
            "Mastocitosis sistémica avanzada y leucemia de mastocitos",
        ],
        moa=(
            "Inhibidor oral potente de las cinasas mutantes KIT y PDGFRA (IC50 <25 nM) (p. 2602)."
        ),
        bioavail="Biodisponible por vía oral (p. 2602).",
        half_life="20-57 h (p. 2602).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A (p. 2602).",
        elimination="Metabólica hepática vía CYP3A (p. 2602).",
        adult_dosing=_fda_dose(
            "GIST con mutación PDGFRA exón 18: 300 mg VO una vez al día; mastocitosis sistémica avanzada: 200 mg VO una vez al día",
            "Ayvakit",
            "645c887c-8cd4-4623-8da9-ac223d71a8b9",
            "2026-10-20",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo CYP3A; vigilar hemorragia intracraneal y deterioro cognitivo (p. 2602).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("avapritinib", "645c887c-8cd4-4623-8da9-ac223d71a8b9", "2026-10-20"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN I.6: FGFR TKIs (3)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-ERDAFITINIB",
        inn_es="Erdafitinib",
        inn_en="Erdafitinib",
        dcb_pt="erdafitinibe",
        synonyms=["Balversa", "Erdafitinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI pan-FGFR",
        pages="2603",
        priority="medium",
        indications=[
            "Carcinoma urotelial localmente avanzado o metastásico con alteraciones FGFR2/FGFR3 tras progresión a quimioterapia",
        ],
        moa=(
            "Inhibidor oral selectivo pan-FGFR (con actividad adicional sobre RET, CSF1R, PDGFR, "
            "KIT y VEGFR2) que bloquea la señalización constitutiva de FGFR en cáncer urotelial "
            "(p. 2603)."
        ),
        bioavail="Biodisponible por vía oral (p. 2603).",
        half_life="59 h (p. 2603).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP2C9 y CYP3A4 (p. 2603).",
        elimination="Metabólica hepática vía CYP2C9/CYP3A4 (p. 2603).",
        adult_dosing=_fda_dose(
            "Carcinoma urotelial FGFR3+: inicio 8 mg VO una vez al día (tragar entero con o sin alimentos), escalable a 9 mg/día si cumple criterios de fosfatemia y tolerabilidad",
            "BALVERSA",
            "2a8aa5c0-6c92-4566-8c45-e8f4d1fc20ee",
            "2025-10-24",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar fosfato sérico (hiperfosfatemia en 76%, mediana 20 días; ~30% requiere quelantes de fósforo) y control oftalmológico mensual (p. 2603).",
        hepatic_adj="Metabolismo por CYP2C9 y CYP3A4; precaución en disfunción hepática y con moduladores de CYP2C9/3A4 (p. 2603).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("erdafitinib", "2a8aa5c0-6c92-4566-8c45-e8f4d1fc20ee", "2025-10-24"),
    ),
    _drug(
        did="DRG-PEMIGATINIB",
        inn_es="Pemigatinib",
        inn_en="Pemigatinib",
        dcb_pt="pemigatinibe",
        synonyms=["Pemazyre", "Pemigatinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI selectivo de FGFR1-3",
        pages="2603",
        priority="medium",
        indications=[
            "Colangiocarcinoma localmente avanzado o metastásico previamente tratado con fusión o reordenamiento de FGFR2",
        ],
        moa=(
            "Inhibidor oral selectivo de las cinasas FGFR1-3 (IC50 <1.2 nM; FGFR4 IC50 = 30 nM) "
            "(p. 2603)."
        ),
        bioavail="Biodisponible por vía oral (p. 2603).",
        half_life="15.4 h (p. 2603).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (p. 2603).",
        elimination="Metabólica hepática vía CYP3A (p. 2603).",
        adult_dosing=_fda_dose(
            "Colangiocarcinoma con fusión FGFR2: 13.5 mg VO una vez al día durante 14 días consecutivos seguidos de 7 días de descanso en ciclos de 21 días",
            "PEMAZYRE",
            "9e1f2222-1d89-4e63-989c-ccebe2ab1eb4",
            "2026-06-09",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar hiperfosfatemia (riesgo de mineralización de tejidos blandos y calcificación vascular/miocárdica) y toxicidad ocular (p. 2603).",
        hepatic_adj="Metabolismo vía CYP3A; vigilar en colangiocarcinoma con colestasis/disfunción hepática (p. 2603).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("pemigatinib", "9e1f2222-1d89-4e63-989c-ccebe2ab1eb4", "2026-06-09"),
    ),
    _drug(
        did="DRG-INFIGRATINIB",
        inn_es="Infigratinib",
        inn_en="Infigratinib",
        dcb_pt="infigratinibe",
        synonyms=["Truseltiq", "BGJ398", "Infigratinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI de FGFR1-3 (retirado en EE. UU.)",
        pages="2603",
        priority="low",
        indications=[
            "Colangiocarcinoma localmente avanzado o metastásico previamente tratado con fusión o reordenamiento de FGFR2 (aprobación 2021; retirado posteriormente en EE. UU.)",
        ],
        moa=(
            "Inhibidor oral selectivo de las cinasas FGFR1-3 (IC50 <2 nM) que bloquea la "
            "señalización oncógena de fusiones FGFR2 (p. 2603)."
        ),
        bioavail="Biodisponible por vía oral (p. 2603).",
        half_life="33.5 h (p. 2603).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (p. 2603).",
        elimination="Metabólica hepática vía CYP3A (p. 2603).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin pauta activa: sin dosis numérica en Goodman 14e ni etiqueta activa en openFDA/DailyMed tras retiro comercial.",
        hepatic_adj="Sin pauta activa: bloqueado explícitamente en NULL (dose gate intacto).",
        preg_lact="Toxicidad embriofetal de clase; evitar embarazo y lactancia (p. 2647).",
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN I.7: MET / HGFR TKIs (2)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-CAPMATINIB",
        inn_es="Capmatinib",
        inn_en="Capmatinib",
        dcb_pt="cloridrato de capmatinibe",
        synonyms=["Tabrecta", "Capmatinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI selectivo de MET/HGFR",
        pages="2603",
        priority="medium",
        indications=[
            "NSCLC metastásico con mutación que causa omisión del exón 14 de MET",
        ],
        moa=(
            "Inhibidor oral selectivo de la tirosina cinasa MET/HGFR (IC50 = 0.13 nM), activo en "
            "tumores con omisión del exón 14 que pierden el sitio de degradación CBL (p. 2603)."
        ),
        bioavail="Biodisponible por vía oral (p. 2603).",
        half_life="6.5 h (p. 2603).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A4 (p. 2603).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2603).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico con omisión del exón 14 de MET: 400 mg VO dos veces al día con o sin alimentos",
            "TABRECTA",
            "455892c3-d144-4ba8-9ab4-79cabff9876d",
            "2026-10-26",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo CYP3A4; vigilar edema periférico, dispepsia y función hepática (p. 2603).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("capmatinib", "455892c3-d144-4ba8-9ab4-79cabff9876d", "2026-10-26"),
    ),
    _drug(
        did="DRG-TEPOTINIB",
        inn_es="Tepotinib",
        inn_en="Tepotinib",
        dcb_pt="cloridrato de tepotinibe",
        synonyms=["Tepmetko", "Tepotinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI selectivo de MET/HGFR",
        pages="2603-2604",
        priority="medium",
        indications=[
            "NSCLC metastásico con mutación de omisión del exón 14 de MET",
        ],
        moa=(
            "Inhibidor oral selectivo de la tirosina cinasa MET (IC50 = 4 nM) (p. 2604)."
        ),
        bioavail="Biodisponible por vía oral (administrar con alimentos; p. 2604).",
        half_life="32 h (p. 2604).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A4 (p. 2604).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2604).",
        adult_dosing=_fda_dose(
            "NSCLC metastásico con omisión del exón 14 de MET: 450 mg VO una vez al día con alimentos",
            "TEPMETKO",
            "80a0f1b9-071a-47f5-9e67-32d638a669dc",
            "2026-12-15",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo por CYP3A4; vigilar edema periférico, dispepsia y función hepática (p. 2604).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("tepotinib", "80a0f1b9-071a-47f5-9e67-32d638a669dc", "2026-12-15"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN I.8: RET TKIs (2)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-SELPERCATINIB",
        inn_es="Selpercatinib",
        inn_en="Selpercatinib",
        dcb_pt="selpercatinibe",
        synonyms=["Retevmo", "Retsevmo", "Selpercatinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI selectivo de RET",
        pages="2604",
        priority="high",
        indications=[
            "NSCLC metastásico con fusión RET+",
            "Cáncer medular de tiroides avanzado o metastásico con mutación RET",
        ],
        moa=(
            "Inhibidor oral de isoformas RET silvestres y mutadas/fusionadas (IC50 = 1-4 nM; "
            "inhibe VEGFR y FGFR a mayores concentraciones) (p. 2604)."
        ),
        bioavail="Biodisponible por vía oral (p. 2604).",
        half_life="32 h (p. 2604).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A4 (p. 2604).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2604).",
        adult_dosing=_fda_dose(
            "NSCLC/tiroides/tumores sólidos con alteración RET (adultos y ≥12 años): peso <50 kg: 120 mg VO dos veces al día; peso ≥50 kg: 160 mg VO dos veces al día",
            "RETEVMO",
            "7fa848ba-a59c-4144-9f52-64d090f4d828",
            "2026-11-16",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71; vigilar síndrome de lisis tumoral (p. 2604).",
        hepatic_adj="Riesgo de hepatotoxicidad que requiere monitorización estrecha cada 2 semanas; vigilar HTA, QTc y cicatrización posquirúrgica (p. 2604).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("selpercatinib", "7fa848ba-a59c-4144-9f52-64d090f4d828", "2026-11-16"),
    ),
    _drug(
        did="DRG-PRALSETINIB",
        inn_es="Pralsetinib",
        inn_en="Pralsetinib",
        dcb_pt="pralsetinibe",
        synonyms=["Gavreto", "Pralsetinibe"],
        family_id="FAM-TKI-FGFR-MET-RET-KIT",
        category="Antineoplásico dirigido - TKI selectivo de RET",
        pages="2604",
        priority="medium",
        indications=[
            "NSCLC metastásico con fusión RET+",
            "Cáncer medular de tiroides avanzado o metastásico con mutación RET",
        ],
        moa=(
            "Inhibidor oral muy selectivo (>10x frente a otras cinasas) de fusiones y mutaciones "
            "oncógenas de RET (IC50 <0.5 nM) (p. 2604)."
        ),
        bioavail="Biodisponible por vía oral (administrar en ayuno; p. 2604).",
        half_life="15.7 h (p. 2604).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (p. 2604).",
        elimination="Metabólica hepática vía CYP3A (p. 2604).",
        adult_dosing=_fda_dose(
            "NSCLC o cáncer de tiroides con fusión RET (adultos y ≥12 años): 400 mg VO una vez al día en ayuno (sin alimentos ≥2 h antes ni ≥1 h después)",
            "Gavreto",
            "16edd46e-28b8-f06d-e063-6394a90ae31b",
            "2026-11-19",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico referido en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo vía CYP3A; vigilar neumopatía intersticial/neumonitis grave (10%, 0.5% letal) e hipertensión (29%, 14% grado 3) (p. 2604).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("pralsetinib", "16edd46e-28b8-f06d-e063-6394a90ae31b", "2026-11-19"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN I.9: VÍA HEDGEHOG (SMO y GLI) (4)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-VISMODEGIB",
        inn_es="Vismodegib",
        inn_en="Vismodegib",
        dcb_pt="vismodegibe",
        synonyms=["Erivedge", "Vismodegibe"],
        family_id="FAM-INHIBIDORES-HEDGEHOG",
        category="Antineoplásico dirigido - Inhibidor de SMO (vía Hedgehog)",
        pages="2604-2605",
        priority="medium",
        indications=[
            "Carcinoma basocelular metastásico o recidivante en adultos no candidatos a cirugía ni radioterapia",
        ],
        moa=(
            "Antagonista oral competitivo del receptor transmembrana SMO de la vía Hedgehog que "
            "bloquea la activación transcripcional mediada por GLI (pp. 2604-2605)."
        ),
        bioavail="32% oral (p. 2605).",
        half_life="4 días tras dosificación continua (p. 2605).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Eliminación lenta con vida media de 4 días en estado estacionario (p. 2605).",
        elimination="Metabólica/fecal predominante (p. 2605).",
        adult_dosing=_fda_dose(
            "Carcinoma basocelular avanzado/metastásico: 150 mg VO una vez al día con o sin alimentos (verificar prueba de embarazo negativa en los 7 días previos)",
            "ERIVEDGE",
            "eb368bb6-80e3-4df9-8a85-91df0a2ada6a",
            "2026-11-12",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Sin ajuste hepático específico en Goodman 14e CH-71.",
        preg_lact="CONTRAINDICADO en embarazo (muerte embrionaria y malformaciones graves): prohibido donar sangre durante 24 meses tras la última dosis y semen durante 3 meses (p. 2605).",
        bib_extra=_fda_bib("vismodegib", "eb368bb6-80e3-4df9-8a85-91df0a2ada6a", "2026-11-12"),
    ),
    _drug(
        did="DRG-SONIDEGIB",
        inn_es="Sonidegib",
        inn_en="Sonidegib",
        dcb_pt="fosfato de sonidegibe",
        synonyms=["Odomzo", "Sonidegibe"],
        family_id="FAM-INHIBIDORES-HEDGEHOG",
        category="Antineoplásico dirigido - Inhibidor de SMO (vía Hedgehog)",
        pages="2593, 2605",
        priority="medium",
        indications=[
            "Carcinoma basocelular localmente avanzado recurrente tras cirugía o radioterapia",
        ],
        moa=(
            "Inhibidor oral de la proteína transmembrana SMO de la vía Hedgehog con perfil similar "
            "a vismodegib (p. 2605)."
        ),
        bioavail="<10% oral (tomar en ayuno; p. 2605).",
        half_life="~28 días (p. 2605).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A (p. 2605).",
        elimination="Metabólica hepática muy prolongada (t1/2 ~28 días; p. 2605).",
        adult_dosing=_fda_dose(
            "Carcinoma basocelular localmente avanzado: 200 mg VO una vez al día en ayuno (≥1 h antes o ≥2 h después de comidas)",
            "Odomzo",
            "028312dc-d155-4fd5-8abd-6bb9f011d3cc",
            "2024-12-31",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo predominante por CYP3A; evitar inhibidores/inductores fuertes CYP3A (p. 2605).",
        preg_lact="CONTRAINDICADO en embarazo (muerte embriofetal y teratogenicidad grave; vida media ~28 días exige anticoncepción prolongada y no donar sangre/semen; p. 2605).",
        bib_extra=_fda_bib("sonidegib", "028312dc-d155-4fd5-8abd-6bb9f011d3cc", "2024-12-31"),
    ),
    _drug(
        did="DRG-GLASDEGIB",
        inn_es="Glasdegib",
        inn_en="Glasdegib",
        dcb_pt="maleato de glasdegibe",
        synonyms=["Daurismo", "Glasdegibe"],
        family_id="FAM-INHIBIDORES-HEDGEHOG",
        category="Antineoplásico hematológico - Inhibidor de SMO (vía Hedgehog)",
        pages="2605",
        priority="medium",
        indications=[
            "Leucemia mieloide aguda (AML) recién diagnosticada en adultos ≥75 años o no candidatos a inducción intensiva, en combinación con citarabina a dosis bajas",
        ],
        moa=(
            "Inhibidor oral de la proteína SMO de la vía Hedgehog que induce diferenciación de "
            "células madre leucémicas en combinación con citarabina (pp. 2604-2605)."
        ),
        bioavail="77% oral (p. 2605).",
        half_life="17.4 h (p. 2605).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A4 (p. 2605).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2605).",
        adult_dosing=_fda_dose(
            "AML recién diagnosticada (≥75 años o comorbilidades): 100 mg VO una vez al día días 1-28 en ciclos de 28 días combinado con citarabina 20 mg SC c/12h días 1-10",
            "Daurismo",
            "204a6f7e-c9a4-472b-abd2-9527bda64d17",
            "2025-12-12",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71; vigilar electrolitos y ECG por prolongación QTc (p. 2605).",
        hepatic_adj="Metabolismo CYP3A4; evitar inhibidores/inductores fuertes CYP3A4 y vigilar QTc (p. 2605).",
        preg_lact="CONTRAINDICADO en embarazo (teratogenicidad de clase Hedgehog); evitar lactancia y donación de sangre/semen (p. 2605).",
        bib_extra=_fda_bib("glasdegib", "204a6f7e-c9a4-472b-abd2-9527bda64d17", "2025-12-12"),
    ),
    _drug(
        did="DRG-TRIOXIDO-ARSENICO",
        inn_es="Trióxido de arsénico",
        inn_en="Arsenic trioxide",
        dcb_pt="trióxido de arsênio",
        synonyms=["Trisenox", "ATO", "Trióxido de arsênio"],
        family_id="FAM-INHIBIDORES-HEDGEHOG",
        category="Antineoplásico hematológico - Inhibidor de GLI1/2 (vía Hedgehog / APL)",
        pages="2605",
        priority="critical",
        indications=[
            "Leucemia promielocítica aguda (APML) con translocación t(15;17) recién diagnosticada de bajo riesgo en combinación con tretinoína",
            "APML en recaída o refractaria a retinoides o quimioterapia",
        ],
        moa=(
            "Administrado por vía IV, se une a los factores de transcripción GLI1 y GLI2 inhibiendo "
            "la expresión génica de la vía Hedgehog e induciendo diferenciación y apoptosis en "
            "células promielocíticas t(15;17) (p. 2605)."
        ),
        bioavail="Administración intravenosa (biodisponibilidad 100% IV; p. 2605).",
        half_life="10-14 h (p. 2605).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metilación hepática y biotransformación inorgánica (ver también Cap. 76; p. 2605).",
        elimination="Excreción urinaria y metabólica (t1/2 10-14 h; p. 2605).",
        adult_dosing=_fda_dose(
            "APML de bajo riesgo recién diagnosticada (con tretinoína): inducción 0.15 mg/kg/día IV hasta remisión medular (máx. 60 días); consolidación 0.15 mg/kg/día IV 5 días/semana durante semanas 1-4 de cada ciclo de 8 semanas",
            "Arsenic Trioxide",
            "2cb52683-1e74-4831-a771-55a78536cfe5",
            "2026-12-09",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar estrechamente electrolitos (K+, Mg2+) y ECG; toxicidad aumentada en disfunción renal (p. 2605).",
        hepatic_adj="Vigilar función hepática por potencial hepatotoxicidad; excluir pacientes con arritmias ventriculares o QTc prolongado basal (p. 2605).",
        preg_lact="Alto riesgo embriofetal y carcinógeno; anticoncepción eficaz obligatoria y suspender lactancia (p. 2605).",
        bib_extra=_fda_bib("arsenic trioxide", "2cb52683-1e74-4831-a771-55a78536cfe5", "2026-12-09"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.1: RAS (KRAS G12C) (2)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-SOTORASIB",
        inn_es="Sotorasib",
        inn_en="Sotorasib",
        dcb_pt="sotorasibe",
        synonyms=["Lumakras", "Lumykras", "AMG-510", "Sotorasibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        category="Antineoplásico dirigido - Inhibidor covalente de KRAS G12C",
        pages="2606",
        priority="medium",
        indications=[
            "NSCLC localmente avanzado o metastásico con mutación KRAS G12C tras al menos un tratamiento sistémico previo",
        ],
        moa=(
            "Primer inhibidor covalente irreversible de la GTPasa KRAS mutante G12C: se une a la "
            "cisteína mutante bloqueando la proteína en el estado inactivo ligado a GDP (p. 2606)."
        ),
        bioavail="Biodisponible por vía oral (p. 2606).",
        half_life="5 h (p. 2606).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Conjugación no enzimática y metabolismo por CYP3A (p. 2606).",
        elimination="Metabólica y conjugación no enzimática (p. 2606).",
        adult_dosing=_fda_dose(
            "NSCLC KRAS G12C+ (monoterapia) o CCRm (con panitumumab): 960 mg VO una vez al día con o sin alimentos (tragar enteros)",
            "LUMAKRAS",
            "c80a362c-7ac3-4894-a076-0691e68ef8c1",
            "2026-11-03",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Riesgo de hepatotoxicidad (generalmente de baja intensidad, monitorizar PFH) y neumonitis rara (p. 2606).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("sotorasib", "c80a362c-7ac3-4894-a076-0691e68ef8c1", "2026-11-03"),
    ),
    _drug(
        did="DRG-ADAGRASIB",
        inn_es="Adagrasib",
        inn_en="Adagrasib",
        dcb_pt="adagrasibe",
        synonyms=["Krazati", "MRTX849", "Adagrasibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        category="Antineoplásico dirigido - Inhibidor covalente de KRAS G12C",
        pages="2606-2607",
        priority="medium",
        indications=[
            "NSCLC localmente avanzado o metastásico con mutación KRAS G12C previamente tratado (en investigación clínica al cierre de Goodman 14e; aprobación FDA posterior)",
        ],
        moa=(
            "Inhibidor oral covalente de la GTPasa mutante KRAS G12C que bloquea su activación "
            "dependiente de GTP en NSCLC y cáncer colorrectal (pp. 2606-2607)."
        ),
        bioavail="Biodisponible por vía oral (pp. 2606-2607).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (Goodman 14e pp. 2606-2607 destaca resistencia por mutaciones secundarias/amplificación KRAS y transformación histológica).",
        elimination="Metabólica hepática (sin detalle cuantitativo en Goodman 14e CH-71).",
        adult_dosing=_fda_dose(
            "NSCLC KRAS G12C+ localmente avanzado o metastásico: 600 mg VO dos veces al día con o sin alimentos (tragar enteros)",
            "KRAZATI",
            "0b8bf078-34c2-4f45-9012-38a8ac082b01",
            "2026-08-31",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71.",
        hepatic_adj="Monitorizar PFH y QTc según protocolo oncológico (Goodman 14e pp. 2606-2607).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("adagrasib", "0b8bf078-34c2-4f45-9012-38a8ac082b01", "2026-08-31"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.2: BRAF TKIs (3)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-VEMURAFENIB",
        inn_es="Vemurafenib",
        inn_en="Vemurafenib",
        dcb_pt="vemurafenibe",
        synonyms=["Zelboraf", "Vemurafenibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        pk_classifier_families=["FAM-INHIBIDORES-PGP"],
        category="Antineoplásico dirigido - Inhibidor de BRAF V600E/K",
        pages="2593, 2607-2608, 2641",
        priority="high",
        indications=[
            "Melanoma metastásico con mutación activadora BRAF V600E/K (monoterapia o con cobimetinib; NO en BRAF silvestre)",
            "Enfermedad de Erdheim-Chester con mutación BRAF V600",
        ],
        moa=(
            "Inhibidor oral selectivo de la serina/treonina cinasa BRAF con mutaciones V600E y "
            "V600K; no inhibe BRAF silvestre (donde induce activación paradójica de MAPK causante "
            "de carcinoma espinocelular cutáneo) (pp. 2607-2608)."
        ),
        bioavail="Biodisponible por vía oral (p. 2607).",
        half_life="57 h (p. 2607).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Sustrato de CYP3A4; inhibidor de CYP1A2 (evitar tizanidina); sustrato e inhibidor del transportador P-gp (pp. 2607, 2641).",
        elimination="Metabólica/fecal predominante (p. 2607).",
        adult_dosing=_fda_dose(
            "Melanoma metastásico o enfermedad de Erdheim-Chester BRAF V600E+: 960 mg VO cada 12 h con o sin alimentos",
            "ZELBORAF",
            "38eea320-7e0c-485a-bc30-98c3c45e2763",
            "2026-08-28",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; controlar electrolitos y ECG por prolongación QT (p. 2608).",
        hepatic_adj="Sustrato CYP3A4; monitorizar PFH, ECG/QTc y lesiones cutáneas (cuSCC en >20%) (pp. 2607-2608).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("vemurafenib", "38eea320-7e0c-485a-bc30-98c3c45e2763", "2026-08-28"),
    ),
    _drug(
        did="DRG-DABRAFENIB",
        inn_es="Dabrafenib",
        inn_en="Dabrafenib",
        dcb_pt="mesilato de dabrafenibe",
        synonyms=["Tafinlar", "Dabrafenibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        category="Antineoplásico dirigido - Inhibidor de BRAF V600E/K",
        pages="2607-2609, 2641-2642",
        priority="high",
        indications=[
            "Melanoma irresecable o metastásico con mutación BRAF V600E/K (en combinación con trametinib o monoterapia en V600E; NO en BRAF silvestre)",
            "NSCLC metastásico con mutación BRAF V600E en combinación con trametinib",
        ],
        moa=(
            "Inhibidor oral de BRAF mutante (IC50: V600E 0.65 nM, V600K 0.5 nM, V600D 1.84 nM; "
            "a 5x mayor concentración inhibe BRAF silvestre y cRAF) (p. 2608)."
        ),
        bioavail="Biodisponible por vía oral (administrar en ayuno: ≥1 h antes o ≥2 h después de comida; p. 2608).",
        half_life="8 h (terminal media; p. 2608).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP2C8 y CYP3A4; inductores de CYP2C8/CYP3A4 comprometen eficacia (pp. 2608, 2642).",
        elimination="Metabólica hepática vía CYP2C8/CYP3A4 (p. 2608).",
        adult_dosing=_fda_dose(
            "Melanoma/NSCLC/tumores sólidos BRAF V600E+ en adultos: 150 mg VO dos veces al día al menos 1 h antes o 2 h después de las comidas",
            "Tafinlar",
            "fee1e6b1-e1a5-4254-9f2e-a70e0f8dbdea",
            "2026-05-20",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo CYP2C8/CYP3A4; vigilar pirexia, miocardiopatía y carcinoma espinocelular (10% solo, 3% con trametinib) (pp. 2608-2609).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("dabrafenib", "fee1e6b1-e1a5-4254-9f2e-a70e0f8dbdea", "2026-05-20"),
    ),
    _drug(
        did="DRG-ENCORAFENIB",
        inn_es="Encorafenib",
        inn_en="Encorafenib",
        dcb_pt="encorafenibe",
        synonyms=["Braftovi", "Encorafenibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        category="Antineoplásico dirigido - Inhibidor de BRAF V600E/K",
        pages="2607, 2609",
        priority="medium",
        indications=[
            "Melanoma irresecable o metastásico BRAF V600E/K en combinación con binimetinib",
            "Cáncer colorrectal metastásico BRAF V600E+ en combinación con cetuximab",
        ],
        moa=(
            "Inhibidor oral de proteína cinasa dirigido contra BRAF V600E (y BRAF silvestre/CRAF) "
            "que prolonga la supervivencia en combinación con binimetinib o cetuximab (p. 2609)."
        ),
        bioavail="Biodisponible por vía oral (p. 2609).",
        half_life="3.5 h (p. 2609).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A4 (p. 2609).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2609).",
        adult_dosing=_fda_dose(
            "Melanoma BRAF V600E/K (con binimetinib): 450 mg VO una vez al día; CCR metastásico BRAF V600E+ (con cetuximab): 300 mg VO una vez al día",
            "BRAFTOVI",
            "235dfc38-0f0b-4037-b501-7a9f4294740c",
            "2026-02-26",
        ),
        dosing_source="FDA label",
        renal_adj="Goodman 14e (p. 2609) señala precaución/ajuste en insuficiencia renal o hepática de leve a moderada; monitorizar QTc dependiente de dosis.",
        hepatic_adj="Ajustar dosis en insuficiencia hepática leve a moderada; evitar moduladores fuertes de CYP3A4 (p. 2609).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("encorafenib", "235dfc38-0f0b-4037-b501-7a9f4294740c", "2026-02-26"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.3: MEK1/2 INHIBITORS (4)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-TRAMETINIB",
        inn_es="Trametinib",
        inn_en="Trametinib",
        dcb_pt="dimetilsulfóxido de trametinibe",
        synonyms=["Mekinist", "Trametinibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        category="Antineoplásico dirigido - Inhibidor alostérico de MEK1/2",
        pages="2607-2610, 2642",
        priority="high",
        indications=[
            "Melanoma irresecable o metastásico BRAF V600E/K (en combinación con dabrafenib o monoterapia; ineficaz tras resistencia a inhibidor BRAF)",
            "NSCLC metastásico BRAF V600E y cáncer anaplásico de tiroides metastásico (con dabrafenib)",
        ],
        moa=(
            "Inhibidor oral alostérico reversible de la unión de ATP a las serina/treonina cinasas "
            "MEK1/2 (IC50 ~2 nM), bloqueando la vía MAPK aguas abajo de RAF (pp. 2609-2610)."
        ),
        bioavail="72% oral (Tmáx 1.5 h; una comida rica en calorías reduce su absorción; pp. 2609, 2642).",
        half_life="4-5 días (p. 2609).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="NO es sustrato de las enzimas del CYP (ventaja frente a cobimetinib; p. 2609).",
        elimination="Metabólica no dependiente de CYP con t1/2 larga de 4-5 días (p. 2609).",
        adult_dosing=_fda_dose(
            "Melanoma/NSCLC/tiroides BRAF V600E/K en adultos: 2 mg VO una vez al día (en ayuno, ≥1 h antes o ≥2 h después de comidas)",
            "Mekinist",
            "0002ad27-779d-42ab-83b5-bc65453412a1",
            "2026-05-07",
        ),
        dosing_source="FDA label",
        renal_adj="La insuficiencia renal leve no afecta de forma significativa la exposición (p. 2609).",
        hepatic_adj="La insuficiencia hepática leve no afecta significativamente la exposición; vigilar miocardiopatía, HTA, hemorragia, ILD y toxicidad ocular (p. 2609).",
        preg_lact="Puede causar daño fetal grave en embarazo; sopesar riesgo-beneficio y evitar embarazo/lactancia (pp. 2609-2610, 2647).",
        bib_extra=_fda_bib("trametinib", "0002ad27-779d-42ab-83b5-bc65453412a1", "2026-05-07"),
    ),
    _drug(
        did="DRG-COBIMETINIB",
        inn_es="Cobimetinib",
        inn_en="Cobimetinib",
        dcb_pt="hemifumarato de cobimetinibe",
        synonyms=["Cotellic", "Cobimetinibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        category="Antineoplásico dirigido - Inhibidor reversible de MEK1/2",
        pages="2607, 2610, 2642",
        priority="medium",
        indications=[
            "Melanoma irresecable o metastásico BRAF V600E/K en combinación con vemurafenib",
        ],
        moa=(
            "Inhibidor oral reversible de las cinasas MEK1/2 (IC50 ~4 nM) que retrasa resistencia "
            "combinado con vemurafenib (p. 2610)."
        ),
        bioavail="Biodisponible por vía oral (p. 2610).",
        half_life="1-3 días (p. 2610).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Sustrato de CYP3A; inhibidores aumentan e inductores reducen la exposición sistémica (pp. 2610, 2642).",
        elimination="Metabólica hepática vía CYP3A (p. 2610).",
        adult_dosing=_fda_dose(
            "Melanoma BRAF V600E/K (con vemurafenib): 60 mg VO una vez al día durante los primeros 21 días de cada ciclo de 28 días",
            "Cotellic",
            "c387579e-cee0-4334-bd1e-73f93ac1bde6",
            "2026-12-09",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Sustrato CYP3A; vigilar hemorragias mayores, miocardiopatía (seguridad no establecida con FEVI reducida) y fotosensibilidad (p. 2610).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("cobimetinib", "c387579e-cee0-4334-bd1e-73f93ac1bde6", "2026-12-09"),
    ),
    _drug(
        did="DRG-BINIMETINIB",
        inn_es="Binimetinib",
        inn_en="Binimetinib",
        dcb_pt="binimetinibe",
        synonyms=["Mektovi", "Binimetinibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        category="Antineoplásico dirigido - Inhibidor de MEK1/2",
        pages="2607, 2609-2610",
        priority="medium",
        indications=[
            "Melanoma irresecable o metastásico BRAF V600E/K en combinación con encorafenib",
        ],
        moa=(
            "Inhibidor oral de las proteína cinasas MEK1/2 (IC50 = 12 nM) aprobado en combinación "
            "con encorafenib (p. 2610)."
        ),
        bioavail="Biodisponible por vía oral (p. 2610).",
        half_life="3.5 h (p. 2610).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (AUC se duplica en insuficiencia hepática moderada a grave; p. 2610).",
        elimination="Metabólica hepática; el deterioro renal no afecta su eliminación (p. 2610).",
        adult_dosing=_fda_dose(
            "Melanoma BRAF V600E/K (con encorafenib): 45 mg VO dos veces al día con o sin alimentos (reducir dosis en insuficiencia hepática moderada o grave)",
            "MEKTOVI",
            "6c3408ac-d401-4925-8a03-26591afbc240",
            "2026-12-23",
        ),
        dosing_source="FDA label",
        renal_adj="El deterioro de la función renal no afecta la eliminación del fármaco (p. 2610).",
        hepatic_adj="En deterioro hepático moderado a grave, el AUC se multiplica por 2: requiere reducción de dosis (p. 2610).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("binimetinib", "6c3408ac-d401-4925-8a03-26591afbc240", "2026-12-23"),
    ),
    _drug(
        did="DRG-SELUMETINIB",
        inn_es="Selumetinib",
        inn_en="Selumetinib",
        dcb_pt="sulfato de selumetinibe",
        synonyms=["Koselugo", "Selumetinibe"],
        family_id="FAM-INHIBIDORES-RAS-RAF-MEK",
        category="Antineoplásico dirigido - Inhibidor selectivo de MEK1",
        pages="2610",
        priority="low",
        indications=[
            "Neurofibromatosis tipo 1 (NF1) con neurofibromas plexiformes sintomáticos inoperables (aprobado inicialmente en pediatría y posteriormente en adultos y niños ≥1 año)",
        ],
        moa=(
            "Inhibidor oral de MEK1 (IC50 = 14 nM) con menor afinidad sobre MEK2 (IC50 = 530 nM) "
            "(p. 2610)."
        ),
        bioavail="Biodisponible por vía oral (p. 2610).",
        half_life="6.2 h (p. 2610).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A4 (p. 2610).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2610).",
        adult_dosing=_fda_dose(
            "NF1 con neurofibroma plexiforme sintomático inoperable (adultos y pediatría ≥1 año): 25 mg/m2 VO dos veces al día con o sin alimentos (Child-Pugh B: 20 mg/m2 c/12h)",
            "KOSELUGO",
            "7d042c61-f28f-4ab5-ab10-d7558c0d49ff",
            "2026-05-26",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo CYP3A4; reducir a 20 mg/m2 c/12h en Child-Pugh B y no establecida en Child-Pugh C; evaluar FEVI basal y toxicidad ocular/GI (p. 2610).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("selumetinib", "7d042c61-f28f-4ab5-ab10-d7558c0d49ff", "2026-05-26"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.4: JAK1/2 INHIBITORS (2)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-RUXOLITINIB",
        inn_es="Ruxolitinib",
        inn_en="Ruxolitinib",
        dcb_pt="fosfato de ruxolitinibe",
        synonyms=["Jakafi", "Jakavi", "Ruxolitinibe"],
        family_id="FAM-INHIBIDORES-JAK-ONCO",
        category="Antineoplásico hematológico - Inhibidor de JAK1/JAK2",
        pages="2610-2611, 2642",
        priority="high",
        indications=[
            "Mielofibrosis de riesgo intermedio o alto",
            "Policitemia vera con respuesta inadecuada o intolerancia a hidroxiurea",
            "Enfermedad de injerto contra hospedador aguda resistente a esteroides (>12 años)",
        ],
        moa=(
            "Análogo oral del ATP que inhibe JAK1 y JAK2 (IC50 = 3 nM; >100x selectividad sobre "
            "JAK3), interrumpiendo la señalización JAK-STAT de citocinas hematopoyéticas (p. 2611)."
        ),
        bioavail="95% oral (p. 2611).",
        half_life="~3 h (se prolonga a 6 h con inhibidores potentes de CYP3A4 como ketoconazol o fluconazol; p. 2611).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático extenso por CYP3A4 (p. 2611).",
        elimination="Excreción predominante de metabolitos en orina (p. 2611).",
        adult_dosing=_fda_dose(
            "Mielofibrosis según plaquetas basales: >200×10^9/L: 20 mg VO c/12h; 100-200×10^9/L: 15 mg VO c/12h; 50-<100×10^9/L: 5 mg VO c/12h | Policitemia vera: 10 mg VO c/12h | EICH aguda: 5 mg VO c/12h",
            "JAKAFI",
            "f1c82580-87ae-11e0-bc84-0002a5d5c51b",
            "2026-12-17",
        ),
        dosing_source="FDA label",
        renal_adj="Se recomienda reducir la dosis en pacientes con insuficiencia renal (pp. 2611, 2642).",
        hepatic_adj="Se recomienda reducir la dosis en pacientes con insuficiencia hepática (pp. 2611, 2642).",
        preg_lact="Interrumpir la lactancia durante el tratamiento por efectos hematopoyéticos; evitar embarazo (pp. 2611, 2647).",
        bib_extra=_fda_bib("ruxolitinib", "f1c82580-87ae-11e0-bc84-0002a5d5c51b", "2026-12-17"),
    ),
    _drug(
        did="DRG-FEDRATINIB",
        inn_es="Fedratinib",
        inn_en="Fedratinib",
        dcb_pt="dicloridrato de fedratinibe",
        synonyms=["Inrebic", "Fedratinibe"],
        family_id="FAM-INHIBIDORES-JAK-ONCO",
        category="Antineoplásico hematológico - Inhibidor selectivo de JAK2",
        pages="2611",
        priority="medium",
        indications=[
            "Mielofibrosis de riesgo intermedio-2 o alto en adultos",
        ],
        moa=(
            "Inhibidor oral selectivo de JAK2 silvestre y mutante (IC50 = 3 nM; >35x selectivo "
            "frente a JAK1/JAK3), con actividad adicional sobre FLT3 (15 nM) y RET (48 nM) (p. 2611)."
        ),
        bioavail="Biodisponible por vía oral (p. 2611).",
        half_life="114 h (terminal; p. 2611).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (p. 2611).",
        elimination="Metabólica hepática lenta vía CYP3A (t1/2 114 h; p. 2611).",
        adult_dosing=_fda_dose(
            "Mielofibrosis (plaquetas basales ≥50×10^9/L): 400 mg VO una vez al día con o sin alimentos (evaluar y reponer tiamina antes de iniciar y periódicamente)",
            "Inrebic",
            "f0f55a2a-4e0c-4cba-8571-03e1424486d7",
            "2026-12-17",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71; vigilar hemograma y niveles de tiamina (p. 2611).",
        hepatic_adj="Riesgo de toxicidad hepática y encefalopatía grave/letal por déficit de tiamina (p. 2611).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("fedratinib", "f0f55a2a-4e0c-4cba-8571-03e1424486d7", "2026-12-17"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.5: CDK4/6 INHIBITORS (3 new; Ribociclib already in CH-71)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-PALBOCICLIB",
        inn_es="Palbociclib",
        inn_en="Palbociclib",
        dcb_pt="palbociclibe",
        synonyms=["Ibrance", "Palbociclibe"],
        family_id="FAM-INHIBIDORES-CDK4-6",
        category="Antineoplásico dirigido - Inhibidor de CDK4/6",
        pages="2593, 2612-2613, 2642",
        priority="high",
        indications=[
            "Cáncer de mama avanzado o metastásico ER+/HER2- en combinación con inhibidor de aromatasa (letrozol) o con fulvestrant",
        ],
        moa=(
            "Primer inhibidor oral de CDK4 (IC50 = 11 nM) y CDK6 (IC50 = 16 nM) sin inhibir "
            "CDK1/2/5; bloquea la fosforilación de Rb deteniendo el ciclo celular en G1 (pp. 2612-2613)."
        ),
        bioavail="Biodisponible por vía oral (p. 2612).",
        half_life="29 h (plasmática media; p. 2612).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Sustrato e inhibidor de CYP3A y metabolizado por SULT2A1; itraconazol aumenta exposición ~87%; aumenta sustratos CYP3A de índice estrecho (pp. 2612-2613, 2642).",
        elimination="Metabólica hepática vía CYP3A y SULT2A1 (pp. 2612-2613).",
        adult_dosing=_fda_dose(
            "Cáncer de mama avanzado/metastásico HR+/HER2-: 125 mg VO una vez al día durante 21 días consecutivos seguidos de 7 días de descanso (ciclos de 28 días) con o sin alimentos",
            "Ibrance",
            "89a142d5-7e61-48bf-9e77-e2cd124c4792",
            "2026-11-30",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71; vigilar biometría hemática por neutropenia grado 3-4 (>60%) (p. 2613).",
        hepatic_adj="Sustrato e inhibidor de CYP3A; evitar inhibidores/inductores fuertes CYP3A y jugo de toronja; sin prolongación QTc observada (pp. 2612-2613).",
        preg_lact="Evitar lactancia materna durante el tratamiento y evitar embarazo por riesgo fetal de clase (pp. 2613, 2647).",
        bib_extra=_fda_bib("palbociclib", "89a142d5-7e61-48bf-9e77-e2cd124c4792", "2026-11-30"),
    ),
    _drug(
        did="DRG-ABEMACICLIB",
        inn_es="Abemaciclib",
        inn_en="Abemaciclib",
        dcb_pt="abemaciclibe",
        synonyms=["Verzenio", "Verzenios", "Abemaciclibe"],
        family_id="FAM-INHIBIDORES-CDK4-6",
        category="Antineoplásico dirigido - Inhibidor de CDK4/6",
        pages="2612-2613, 2642",
        priority="high",
        indications=[
            "Cáncer de mama avanzado o metastásico ER+/HER2- con inhibidor de aromatasa, con fulvestrant o en monoterapia tras progresión a terapia endocrina y quimioterapia",
        ],
        moa=(
            "Inhibidor oral continuo de las cinasas dependientes de ciclina CDK4/6 que bloquea la "
            "fosforilación de Rb y detiene el ciclo celular en G1 (pp. 2612-2613)."
        ),
        bioavail="Biodisponible por vía oral (p. 2613).",
        half_life="18.3 h (p. 2613).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A; evitar inhibidores e inductores fuertes de CYP3A (p. 2613).",
        elimination="Metabólica hepática vía CYP3A (p. 2613).",
        adult_dosing=_fda_dose(
            "Cáncer de mama HR+/HER2- en combinación con terapia endocrina: 150 mg VO dos veces al día; en monoterapia: 200 mg VO dos veces al día con o sin alimentos",
            "Verzenio",
            "be4bc0de-0fdc-4d46-8d25-be43c79e6a06",
            "2026-09-18",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; vigilar deshidratación por diarrea (≥20%) (p. 2613).",
        hepatic_adj="Metabolismo vía CYP3A; evitar moduladores fuertes de CYP3A y vigilar neutropenia y diarrea (p. 2613).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("abemaciclib", "be4bc0de-0fdc-4d46-8d25-be43c79e6a06", "2026-09-18"),
    ),
    _drug(
        did="DRG-TRILACICLIB",
        inn_es="Trilaciclib",
        inn_en="Trilaciclib",
        dcb_pt="dicloridrato de trilaciclibe",
        synonyms=["Cosela", "Trilaciclibe"],
        family_id="FAM-INHIBIDORES-CDK4-6",
        category="Mieloprotector oncológico - Inhibidor IV transitorio de CDK4/6",
        pages="2612, 2614",
        priority="low",
        indications=[
            "Reducción de mielosupresión inducida por quimioterapia (platino/etopósido o topotecán) en cáncer pulmonar microcítico en etapa avanzada",
        ],
        moa=(
            "Inhibidor IV de CDK4/6 que induce una detención transitoria en G1 (hasta 32 h) de "
            "células madre y progenitoras hematopoyéticas e inmunitarias para proteger la médula "
            "ósea durante la quimioterapia citotóxica (p. 2614)."
        ),
        bioavail="Administración intravenosa en infusión de 30 min dentro de las 4 h previas a la quimioterapia (p. 2614).",
        half_life="~14 h (p. 2614).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (reducir dosis en insuficiencia hepática moderada o grave; p. 2614).",
        elimination="Metabólica con t1/2 ~14 h (p. 2614).",
        adult_dosing=_fda_dose(
            "Mieloprotección en SCLC extenso: 240 mg/m2 en infusión IV de 30 min completada dentro de las 4 h previas al inicio de quimioterapia cada día que se administre",
            "COSELA",
            "b3179c19-78f3-4bf1-b73e-7f7638522ab1",
            "2025-08-31",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Reducir dosis en insuficiencia hepática moderada o grave (FDA label COSELA).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("trilaciclib", "b3179c19-78f3-4bf1-b73e-7f7638522ab1", "2025-08-31"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.6: BTK INHIBITORS (3)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-IBRUTINIB",
        inn_es="Ibrutinib",
        inn_en="Ibrutinib",
        dcb_pt="ibrutinibe",
        synonyms=["Imbruvica", "Ibrutinibe"],
        family_id="FAM-INHIBIDORES-BTK",
        category="Antineoplásico hematológico - Inhibidor covalente de BTK (1.ª generación)",
        pages="2614-2615, 2642",
        priority="high",
        indications=[
            "Leucemia linfocítica crónica (CLL) y linfoma linfocítico pequeño (SLL)",
            "Linfoma de células del manto (MCL) y linfoma de zona marginal previamente tratados",
            "Macroglobulinemia de Waldenström y EICH crónica refractaria",
        ],
        moa=(
            "Inhibidor oral que inactiva de forma covalente la tirosina cinasa de Bruton (BTK) "
            "mediante unión irreversible a Cys481 cerca del sitio ATP, bloqueando la señalización "
            "del receptor de linfocitos B (p. 2615)."
        ),
        bioavail="Biodisponible por vía oral; los alimentos casi duplican la absorción frente a ayuno (p. 2615).",
        half_life="4-6 h (p. 2615).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Sustrato principal de CYP3A (CYP2D6 menor); NO es sustrato de P-gp; inhibidores fuertes/moderados CYP3A aumentan AUC (p. 2615).",
        elimination="Excreción predominante de metabolitos en heces; excreción renal menor (p. 2615).",
        adult_dosing=_fda_dose(
            "CLL/SLL, macroglobulinemia de Waldenström y EICH crónica (≥12 años): 420 mg VO una vez al día (tragar enteros con agua)",
            "Imbruvica",
            "0dfd0279-ff17-4ea9-89be-9803c71bab44",
            "2025-10-21",
        ),
        dosing_source="FDA label",
        renal_adj="Excreción renal menor; sin ajuste renal específico en Goodman 14e CH-71 (p. 2615).",
        hepatic_adj="El deterioro hepático aumenta la exposición a ibrutinib; vigilar hemorragia, FA (hasta 7%) e hipertensión (p. 2615).",
        preg_lact="Puede causar daño fetal grave; informar riesgo y evitar embarazo y lactancia (pp. 2615, 2647).",
        bib_extra=_fda_bib("ibrutinib", "0dfd0279-ff17-4ea9-89be-9803c71bab44", "2025-10-21"),
    ),
    _drug(
        did="DRG-ACALABRUTINIB",
        inn_es="Acalabrutinib",
        inn_en="Acalabrutinib",
        dcb_pt="acalabrutinibe",
        synonyms=["Calquence", "Acalabrutinibe"],
        family_id="FAM-INHIBIDORES-BTK",
        category="Antineoplásico hematológico - Inhibidor covalente de BTK (2.ª generación)",
        pages="2615",
        priority="high",
        indications=[
            "Leucemia linfocítica crónica (CLL) y linfoma linfocítico pequeño (SLL)",
            "Linfoma de células del manto (MCL) previamente tratado",
        ],
        moa=(
            "Inhibidor oral irreversible de segunda generación de BTK por enlace covalente a cisteína "
            "del sitio activo, con mayor selectividad frente a EGFR e ITK que ibrutinib; ocupación "
            "de BTK ≥95% cada 12 h (p. 2615)."
        ),
        bioavail="Biodisponible por vía oral (comprimidos con o sin alimentos; p. 2615).",
        half_life="1 h (fármaco original) y 3.5 h (metabolito activo) (p. 2615).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático a metabolito activo (ocupación covalente prolongada de BTK; p. 2615).",
        elimination="Metabólica con semivida corta y bloqueo covalente sostenido (p. 2615).",
        adult_dosing=_fda_dose(
            "CLL/SLL y MCL: 100 mg VO cada 12 h (tragar comprimidos enteros con agua, con o sin alimentos)",
            "CALQUENCE",
            "b1409184-3267-4d8c-8f17-4e01f69828b1",
            "2026-02-19",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Vigilar infecciones, hemorragias, citopenias, arritmias cardiacas y neoplasias cutáneas (p. 2615).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("acalabrutinib", "b1409184-3267-4d8c-8f17-4e01f69828b1", "2026-02-19"),
    ),
    _drug(
        did="DRG-ZANUBRUTINIB",
        inn_es="Zanubrutinib",
        inn_en="Zanubrutinib",
        dcb_pt="zanubrutinibe",
        synonyms=["Brukinsa", "Zanubrutinibe"],
        family_id="FAM-INHIBIDORES-BTK",
        category="Antineoplásico hematológico - Inhibidor covalente de BTK (2.ª generación)",
        pages="2615-2616",
        priority="high",
        indications=[
            "Linfoma de células del manto (MCL) previamente tratado y otras neoplasias de linfocitos B (CLL/SLL, WM)",
        ],
        moa=(
            "Inhibidor oral covalente de BTK de segunda generación con mayor selectividad frente a "
            "ITK y EGFR que ibrutinib, manteniendo ocupación de BTK de 94-100% durante 24 h en "
            "sangre periférica y ganglios linfáticos (pp. 2615-2616)."
        ),
        bioavail="Biodisponible por vía oral (p. 2615).",
        half_life="2-4 h (p. 2615).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (reducir dosis en insuficiencia hepática grave; pp. 2615-2616).",
        elimination="Metabólica hepática (p. 2615).",
        adult_dosing=_fda_dose(
            "Neoplasias de linfocitos B (MCL/CLL/SLL/WM): 160 mg VO dos veces al día o 320 mg VO una vez al día con o sin alimentos",
            "BRUKINSA",
            "3e08fe23-d70e-424c-bc51-1222e320f902",
            "2026-09-04",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Reducir dosis en insuficiencia hepática grave; vigilar hemorragias, arritmias y cáncer cutáneo secundario (pp. 2615-2616).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("zanubrutinib", "3e08fe23-d70e-424c-bc51-1222e320f902", "2026-09-04"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.7: BCR-ABL TKIs (5)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-IMATINIB",
        inn_es="Imatinib",
        inn_en="Imatinib",
        dcb_pt="mesilato de imatinibe",
        synonyms=["Gleevec", "Glivec", "STI 571", "Imatinibe"],
        family_id="FAM-TKI-BCR-ABL",
        category="Antineoplásico hematológico/dirigido - TKI de BCR-ABL/KIT/PDGFR (1.ª generación)",
        pages="2616-2618, 2643, 2921",
        priority="critical",
        indications=[
            "Leucemia mieloide crónica (CML) Ph+ en fase crónica (medicamento esencial OMS)",
            "Tumor del estroma gastrointestinal (GIST) c-KIT+ metastásico y adyuvante",
            "Síndrome hipereosinofílico (FIP1L1-PDGFR), dermatofibrosarcoma protuberans, LMMC (ETV6-PDGFR) y melanoma acral/mucoso KIT+",
        ],
        moa=(
            "Primer TKI aprobado contra una mutación impulsora oncógena: fija el dominio cinasa "
            "BCR-ABL (IC50 = 100 nM), c-KIT y PDGFR en conformación cerrada inactiva, impidiendo "
            "la unión de ATP (pp. 2616-2617)."
        ),
        bioavail="Buena absorción oral (Tmáx 2-4 h); los alimentos no alteran su perfil farmacocinético (p. 2617).",
        half_life="18 h (imatinib) y 40 h (metabolito activo N-desmetilo) (p. 2617).",
        protein_binding="No especificada en texto Cap. 71 (alta unión plasmática, Apéndice I p. 2921).",
        metabolism="Metabolismo hepático predominante por CYP3A4 (rifampicina ↓ AUC 70%; inhibe competitivamente CYP3A4 elevando AUC de simvastatina 3.5x; pp. 2617, 2921).",
        elimination="Metabólica hepática vía CYP3A4 (pp. 2617, 2921).",
        adult_dosing=(
            "400 mg VO una vez al día en LMC fase crónica y GIST (dosis >300 mg/día alcanzan "
            "concentraciones mínimas de 1 µM activas contra BCR-ABL; en GIST dosis mayores pueden "
            "mejorar la tasa de respuesta; Cap. 71 p. 2617; Apéndice I p. 2921)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste específico en insuficiencia renal leve en Goodman 14e CH-71; vigilar retención de líquidos y edema periorbitario (p. 2618).",
        hepatic_adj="Riesgo de hepatotoxicidad y metabolismo dependiente de CYP3A4; monitorizar PFH y hemograma (pp. 2617-2618).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra="Apéndice I p. 2921",
    ),
    _drug(
        did="DRG-DASATINIB",
        inn_es="Dasatinib",
        inn_en="Dasatinib",
        dcb_pt="dasatinibe",
        synonyms=["Sprycel", "Dasatinibe"],
        family_id="FAM-TKI-BCR-ABL",
        category="Antineoplásico hematológico - TKI dual BCR-ABL/Src (2.ª generación)",
        pages="2616-2618, 2643",
        priority="high",
        indications=[
            "CML Ph+ recién diagnosticada o resistente/intolerante a imatinib (fase crónica o avanzada)",
            "Leucemia linfoblástica aguda (ALL) Ph+ resistente o intolerante a tratamientos previos",
        ],
        moa=(
            "Inhibidor oral de segunda generación de BCR-ABL (IC50 = 1 nM) y cinasa Src que se "
            "une tanto a la conformación activa (abierta) como inactiva (cerrada) de BCR-ABL "
            "(inactivo frente a T315I) (pp. 2616, 2618)."
        ),
        bioavail="Buena absorción oral no afectada por alimentos; pH gástrico neutro por antiácidos, bloqueadores H2 o IBP reduce significativamente su biodisponibilidad (pp. 2617, 2643).",
        half_life="3-5 h (p. 2617).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo principal por CYP3A4 (contribuciones menores FMO3 y UGT); sensible a inductores e inhibidores CYP3A4 (p. 2617).",
        elimination="Metabólica hepática lineal en intervalo 15-240 mg/día (p. 2617).",
        adult_dosing=_fda_dose(
            "CML fase crónica en adultos: 100 mg VO una vez al día; CML fase acelerada/blástica o ALL Ph+: 140 mg VO una vez al día con o sin alimentos (no triturar)",
            "Dasatinib",
            "2ed87763-f018-abdb-c0ab-daa5e441b397",
            "2026-11-20",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Riesgo de hepatotoxicidad, derrame pleural, hipertensión pulmonar y prolongación QT (p. 2618).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("dasatinib", "2ed87763-f018-abdb-c0ab-daa5e441b397", "2026-11-20"),
    ),
    _drug(
        did="DRG-NILOTINIB",
        inn_es="Nilotinib",
        inn_en="Nilotinib",
        dcb_pt="cloridrato de nilotinibe",
        synonyms=["Tasigna", "Nilotinibe"],
        family_id="FAM-TKI-BCR-ABL",
        pk_classifier_families=["FAM-INHIBIDORES-PGP"],
        category="Antineoplásico hematológico - TKI selectivo de BCR-ABL (2.ª generación)",
        pages="2616-2618, 2643",
        priority="high",
        indications=[
            "CML Ph+ recién diagnosticada en fase crónica",
            "CML Ph+ en fase crónica o acelerada resistente o intolerante a imatinib",
        ],
        moa=(
            "Inhibidor oral de segunda generación más potente y selectivo que imatinib contra "
            "BCR-ABL (IC50 = 20 nM), fijando la enzima en conformación cerrada y superando la "
            "mayoría de mutaciones resistentes salvo T315I (pp. 2616, 2618)."
        ),
        bioavail="~30% oral (Tmáx 3 h; los ALIMENTOS AUMENTAN significativamente su biodisponibilidad y riesgo de toxicidad QTc — administrar en ayuno; pp. 2617, 2643).",
        half_life="~17 h (estado estacionario en 8 días; p. 2617).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A4; sustrato e inhibidor de glucoproteína P (P-gp) (pp. 2617, 2643).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2617).",
        adult_dosing=_fda_dose(
            "CML Ph+ fase crónica recién diagnosticada: 300 mg VO cada 12 h en ayuno; CML resistente/intolerante (crónica/acelerada): 400 mg VO cada 12 h en ayuno",
            "Nilotinib",
            "8283672c-619f-fe60-3d25-040f95ac1440",
            "2026-12-14",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; corregir hipopotasemia/hipomagnesemia antes de iniciar (p. 2618).",
        hepatic_adj="Riesgo de hepatotoxicidad, prolongación QT y eventos vasculares isquémicos; monitorizar ECG y PFH (p. 2618).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("nilotinib", "8283672c-619f-fe60-3d25-040f95ac1440", "2026-12-14"),
    ),
    _drug(
        did="DRG-BOSUTINIB",
        inn_es="Bosutinib",
        inn_en="Bosutinib",
        dcb_pt="bosutinibe",
        synonyms=["Bosulif", "Bosutinibe"],
        family_id="FAM-TKI-BCR-ABL",
        category="Antineoplásico hematológico - TKI dual BCR-ABL/Src (2.ª generación)",
        pages="2618, 2643",
        priority="medium",
        indications=[
            "CML Ph+ en fase crónica, acelerada o blástica resistente o intolerante a tratamiento previo (y recién diagnosticada)",
        ],
        moa=(
            "Inhibidor oral de segunda generación de las tirosina cinasas BCR-ABL (IC50 = 1.2 nM) "
            "y familia Src (IC50 = 1 nM); inactivo frente a T315I (p. 2618)."
        ),
        bioavail="Biodisponible por vía oral (administrar con alimentos; p. 2618).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (p. 2618).",
        elimination="Metabólica/fecal predominante (p. 2618).",
        adult_dosing=_fda_dose(
            "CML Ph+ fase crónica recién diagnosticada: 400 mg VO una vez al día con alimentos; CML resistente/intolerante: 500 mg VO una vez al día con alimentos",
            "Bosutinib",
            "8f3e9739-8ec1-4ea9-b1bc-185fd07d84e4",
            "2026-11-30",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71; vigilar deshidratación por diarrea (>20%) (p. 2618).",
        hepatic_adj="Vigilar transaminasas y trombocitopenia (>20%) (p. 2618).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("bosutinib", "8f3e9739-8ec1-4ea9-b1bc-185fd07d84e4", "2026-11-30"),
    ),
    _drug(
        did="DRG-PONATINIB",
        inn_es="Ponatinib",
        inn_en="Ponatinib",
        dcb_pt="cloridrato de ponatinibe",
        synonyms=["Iclusig", "Ponatinibe"],
        family_id="FAM-TKI-BCR-ABL",
        category="Antineoplásico hematológico - TKI pan-BCR-ABL (3.ª generación, activo en T315I)",
        pages="2618-2619, 2643",
        priority="high",
        indications=[
            "CML resistente/intolerante y ALL Ph+, incluyendo pacientes con mutación gatekeeper T315I",
        ],
        moa=(
            "Inhibidor oral de tercera generación activo contra todas las mutaciones únicas de "
            "BCR-ABL incluida T315I (IC50: ABL 0.37 nM, PDGFR 1.1 nM, VEGFR2 1.5 nM, FGFR1 2.2 nM, "
            "Src 5.4 nM) (p. 2618)."
        ),
        bioavail="Tmáx 6 h sin efecto de alimentos; solubilidad dependiente del pH gástrico (IBP, antagonistas H2 y antiácidos reducen biodisponibilidad; pp. 2618, 2643).",
        half_life="~24 h (p. 2618).",
        protein_binding="99% (p. 2618).",
        metabolism="Metabolismo principal por CYP3A4 (menor CYP2C8, CYP2D6, CYP3A5, esterasas/amidasas); sustrato débil de P-gp y ABCG2 (p. 2618).",
        elimination="87% fecal y 5% urinaria (p. 2618).",
        adult_dosing=_fda_dose(
            "CML fase crónica o ALL Ph+ monoterapia (incluida T315I): inicio 45 mg VO una vez al día (reducir a 15 mg/día al lograr BCR::ABL1 ≤1% en LMC crónica); ALL Ph+ recién diagnosticada con quimioterapia: inicio 30 mg VO una vez al día",
            "Iclusig",
            "16d804b6-4957-43ee-b18c-3b36ec37c5ac",
            "2026-08-14",
        ),
        dosing_source="FDA label",
        renal_adj="Excreción urinaria de 5%; sin ajuste renal específico en Goodman 14e CH-71 (p. 2618).",
        hepatic_adj="Hepatotoxicidad, trombosis arterial oclusiva y pancreatitis son toxicidades graves que exigen vigilancia, reducción o suspensión (pp. 2618-2619).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("ponatinib", "16d804b6-4957-43ee-b18c-3b36ec37c5ac", "2026-08-14"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.8: PI3K INHIBITORS (5)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-IDELALISIB",
        inn_es="Idelalisib",
        inn_en="Idelalisib",
        dcb_pt="idelalisibe",
        synonyms=["Zydelig", "Idelalisibe"],
        family_id="FAM-INHIBIDORES-PI3K",
        pk_classifier_families=["FAM-INHIBIDORES-CYP3A4"],
        category="Antineoplásico hematológico - Inhibidor selectivo de PI3Kδ",
        pages="2593, 2619-2621, 2643-2644",
        priority="high",
        indications=[
            "CLL en recaída en combinación con rituximab (no indicado en primera línea)",
            "Linfoma folicular (FL) y SLL recidivantes o refractarios tras ≥2 líneas sistémicas previas",
        ],
        moa=(
            "Inhibidor oral selectivo de la isoforma PI3Kδ (IC50 ~19 nM; >200x frente a PI3Kα/β), "
            "bloqueando señalización de BCR y CXCR4/5 e induciendo apoptosis de linfocitos B "
            "malignos (p. 2620)."
        ),
        bioavail="Biodisponible por vía oral; los alimentos no afectan su absorción (p. 2620).",
        half_life="8.2 h (p. 2620).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por aldehído oxidasa, CYP3A y UGT1A4; INHIBE CYP3A (eleva concentraciones plasmáticas de midazolam); sustrato de P-gp y BCRP/ABCG2 sin alterar digoxina ni rosuvastatina (pp. 2620-2621).",
        elimination="Metabólica hepática (daño hepático incrementa exposición sistémica; p. 2621).",
        adult_dosing=_fda_dose(
            "Neoplasias de linfocitos B en recaída (CLL con rituximab): 150 mg VO dos veces al día con o sin alimentos",
            "Zydelig",
            "efbdafa9-d18c-4e85-b4a2-1e620fc74e50",
            "2026-12-16",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Hepatotoxicidad grave/letal en 16-18%: el daño hepático aumenta exposición y deben evitarse otros fármacos hepatotóxicos (p. 2621).",
        preg_lact="Toxicidad embriofetal; LACTANCIA CONTRAINDICADA durante el tratamiento (p. 2621).",
        bib_extra=_fda_bib("idelalisib", "efbdafa9-d18c-4e85-b4a2-1e620fc74e50", "2026-12-16"),
    ),
    _drug(
        did="DRG-COPANLISIB",
        inn_es="Copanlisib",
        inn_en="Copanlisib",
        dcb_pt="dicloridrato de copanlisibe",
        synonyms=["Aliqopa", "Copanlisibe"],
        family_id="FAM-INHIBIDORES-PI3K",
        category="Antineoplásico hematológico - Inhibidor IV de PI3Kα/δ (retirado en EE. UU.)",
        pages="2619, 2621",
        priority="low",
        indications=[
            "Linfoma folicular en recaída tras ≥2 líneas sistémicas previas (aprobación 2017; retirado posteriormente del mercado estadounidense)",
        ],
        moa=(
            "Inhibidor parenteral (IV) de las isoformas PI3Kα (IC50 = 0.5 nM) y PI3Kδ (IC50 = 0.7 nM) "
            "que suprime señalización NF-κB y liberación de IL-6/IL-10 (p. 2621)."
        ),
        bioavail="Administración parenteral intravenosa (p. 2621).",
        half_life="39.1 h (p. 2621).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Sustrato de CYP3A (p. 2621).",
        elimination="Metabólica hepática vía CYP3A (p. 2621).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin pauta activa: sin dosis adulta en Goodman 14e ni etiqueta activa en openFDA/DailyMed tras retiro comercial.",
        hepatic_adj="Sin pauta activa: bloqueado explícitamente en NULL (dose gate intacto).",
        preg_lact="Toxicidad embriofetal de clase; evitar embarazo y lactancia (p. 2647).",
    ),
    _drug(
        did="DRG-DUVELISIB",
        inn_es="Duvelisib",
        inn_en="Duvelisib",
        dcb_pt="duvelisibe",
        synonyms=["Copiktra", "Duvelisibe"],
        family_id="FAM-INHIBIDORES-PI3K",
        category="Antineoplásico hematológico - Inhibidor dual de PI3Kδ/γ",
        pages="2619, 2621",
        priority="medium",
        indications=[
            "CLL o SLL recidivante o refractaria tras al menos dos tratamientos previos",
        ],
        moa=(
            "Inhibidor oral de PI3Kδ (IC50 = 2.5 nM) y PI3Kγ (IC50 = 27 nM) expresadas en "
            "linfocitos B normales y malignos (p. 2621)."
        ),
        bioavail="Biodisponible por vía oral (p. 2621).",
        half_life="4.7 h (p. 2621).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A4 (p. 2621).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2621).",
        adult_dosing=_fda_dose(
            "CLL/SLL en recaída/refractaria: 25 mg VO dos veces al día con o sin alimentos en ciclos de 28 días (tragar cápsulas enteras)",
            "COPIKTRA",
            "e3c5ac56-e1f6-473a-bc73-687836534780",
            "2025-12-18",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo por CYP3A4; vigilar infecciones graves (31%), diarrea/colitis (18%) y neumonitis (5%) (p. 2621).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("duvelisib", "e3c5ac56-e1f6-473a-bc73-687836534780", "2025-12-18"),
    ),
    _drug(
        did="DRG-UMBRALISIB",
        inn_es="Umbralisib",
        inn_en="Umbralisib",
        dcb_pt="umbralisibe",
        synonyms=["Ukoniq", "Umbralisibe"],
        family_id="FAM-INHIBIDORES-PI3K",
        category="Antineoplásico hematológico - Inhibidor de PI3Kδ/CK1ε (aprobación FDA retirada)",
        pages="2619, 2621",
        priority="low",
        indications=[
            "Linfoma de zona marginal y linfoma folicular refractarios (aprobado en 2021; aprobación FDA retirada por seguridad en 2022)",
        ],
        moa=(
            "Inhibidor oral selectivo de PI3Kδ (IC50 = 6.2 nM, >100x frente a α/β/γ) y caseína "
            "cinasa 1ε (p. 2621)."
        ),
        bioavail="Biodisponible por vía oral (p. 2621).",
        half_life="91 h (p. 2621).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP2C9, CYP3A4 y CYP1A2 (p. 2621).",
        elimination="Metabólica hepática lenta (t1/2 91 h; p. 2621).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin pauta activa: aprobación retirada por seguridad; sin dosis en Goodman 14e ni etiqueta en openFDA/DailyMed.",
        hepatic_adj="Sin pauta activa: bloqueado explícitamente en NULL (dose gate intacto).",
        preg_lact="Toxicidad embriofetal de clase; evitar embarazo y lactancia (p. 2647).",
    ),
    _drug(
        did="DRG-ALPELISIB",
        inn_es="Alpelisib",
        inn_en="Alpelisib",
        dcb_pt="alpelisibe",
        synonyms=["Piqray", "Alpelisibe"],
        family_id="FAM-INHIBIDORES-PI3K",
        category="Antineoplásico dirigido - Inhibidor selectivo de PI3Kα",
        pages="2619, 2621-2622",
        priority="high",
        indications=[
            "Cáncer de mama avanzado HR+/HER2- con mutación PIK3CA en mujeres posmenopáusicas y varones en combinación con fulvestrant tras progresión a terapia endocrina",
        ],
        moa=(
            "Inhibidor oral selectivo de la isoforma PI3Kα (IC50 = 4.6 nM, >50x selectividad sobre "
            "otras isoformas) que supera la resistencia endocrina mediada por mutaciones PIK3CA "
            "(pp. 2621-2622)."
        ),
        bioavail="Biodisponible por vía oral (administrar con alimentos; p. 2621).",
        half_life="8-9 h (p. 2622).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo vía CYP3A (p. 2622).",
        elimination="Metabólica hepática vía CYP3A (p. 2622).",
        adult_dosing=_fda_dose(
            "Cáncer de mama avanzado HR+/HER2- con mutación PIK3CA (con fulvestrant): 300 mg VO una vez al día con alimentos",
            "PIQRAY",
            "b20b4e18-7a4b-4500-a08f-06c6dab0ee5b",
            "2026-10-28",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; monitorizar glucemia estrechamente (hiperglucemia grado alto en 36%; p. 2622).",
        hepatic_adj="Metabolismo por CYP3A; vigilar hiperglucemia, exantema grave y diarrea (p. 2622).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("alpelisib", "b20b4e18-7a4b-4500-a08f-06c6dab0ee5b", "2026-10-28"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.9: mTOR INHIBITOR (1 new; Everolimús & Sirolimús already in CH-39)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-TEMSIROLIMUS",
        inn_es="Temsirolimús",
        inn_en="Temsirolimus",
        dcb_pt="tensirolimo",
        synonyms=["Torisel", "Temsirolimus", "Tensirolimo"],
        family_id="FAM-INMUNOSUPRESORES-CNI-MTOR",
        category="Antineoplásico dirigido - Inhibidor IV de mTORC1 (análogo de rapamicina)",
        pages="2619, 2622-2623, 2644, 2961",
        priority="high",
        indications=[
            "Adenocarcinoma renal (RCC) avanzado",
        ],
        moa=(
            "Éster hidrosoluble análogo de rapamicina que se asocia a FKBP12 e inhibe mTORC1 "
            "(también se convierte in vivo en sirolimús, cuyo AUC en sangre es 3 veces mayor y "
            "contribuye de forma predominante a la actividad antitumoral; pp. 2622, 2961)."
        ),
        bioavail="Administración intravenosa semanal (biodisponibilidad 100% IV; pp. 2622, 2961).",
        half_life="30 h (temsirolimús) y 53 h (metabolito activo sirolimús) (p. 2622).",
        protein_binding="Unión importante a proteínas plasmáticas y amplia distribución en células sanguíneas (p. 2961).",
        metabolism="Metabolismo oxidativo hepático por CYP3A4 a metabolito activo sirolimús (evitar inhibidores/inductores CYP3A4 y jugo de toronja; pp. 2622, 2644, 2961).",
        elimination="Metabólica/fecal independiente de la función renal; no dializable por hemodiálisis (p. 2622).",
        adult_dosing=(
            "25 mg en infusión IV semanal para adenocarcinoma renal avanzado (Cap. 71 p. 2622; "
            "Apéndice I p. 2961; vigilar neumonitis intersticial, mucositis, hiperglucemia e "
            "hipertrigliceridemia)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Su farmacocinética no depende de la función renal y la hemodiálisis no acelera su eliminación (p. 2622).",
        hepatic_adj="Metabolismo por CYP3A4; Goodman 14e señala que no se han establecido guías claras en insuficiencia hepática moderada (p. 2622).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra="Apéndice I p. 2961",
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN II.10: MULTICINASA (3 new; Midostaurina already in CH-71)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-CABOZANTINIB",
        inn_es="Cabozantinib",
        inn_en="Cabozantinib",
        dcb_pt="malato de cabozantinibe",
        synonyms=["Cabometyx", "Cometriq", "Cabozantinibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico dirigido - Inhibidor multicinasa (VEGFR2/MET/RET/KIT/AXL/FLT3)",
        pages="2623, 2644",
        priority="high",
        indications=[
            "Adenocarcinoma renal avanzado (monoterapia o 1.ª línea con nivolumab)",
            "Carcinoma hepatocelular previamente tratado con sorafenib",
            "Cáncer medular de tiroides progresivo y metastásico",
        ],
        moa=(
            "Inhibidor oral multicinasa de VEGFR2 (IC50 0.035 nM), MET (1.3 nM), RET (4 nM), "
            "KIT (4.6 nM), AXL (7 nM), FLT3 (11.3 nM), VEGFR1 (12 nM) y TIE2 (14.3 nM) (p. 2623)."
        ),
        bioavail="Biodisponible por vía oral (administrar en ayuno; tabletas y cápsulas NO son intercambiables mg a mg; p. 2623).",
        half_life="~99 h (p. 2623).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Sustrato de CYP3A4: reducir dosis con inhibidores fuertes de CYP3A4 y aumentar si inductores potentes son inevitables (p. 2623).",
        elimination="Metabólica hepática muy lenta (t1/2 ~99 h; p. 2623).",
        adult_dosing=_fda_dose(
            "Adenocarcinoma renal avanzado (tabletas CABOMETYX, no sustituibles por cápsulas): 60 mg VO una vez al día en ayuno (o 40 mg/día con nivolumab); suspender ≥3 semanas antes de cirugía programada",
            "CABOMETYX",
            "3850cce2-6137-42e5-a792-d318c4a4b3b5",
            "2026-11-30",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; vigilar HTA, hemorragias, trombosis y perforación/fístula GI (p. 2623).",
        hepatic_adj="Reducir dosis en insuficiencia hepática leve a moderada (pp. 2623, 2644).",
        preg_lact="Daño fetal grave: mujeres en edad fértil deben usar anticoncepción durante el tratamiento y durante los 4 meses siguientes; evitar lactancia (pp. 2623, 2647).",
        bib_extra=_fda_bib("cabozantinib", "3850cce2-6137-42e5-a792-d318c4a4b3b5", "2026-11-30"),
    ),
    _drug(
        did="DRG-VANDETANIB",
        inn_es="Vandetanib",
        inn_en="Vandetanib",
        dcb_pt="vandetanibe",
        synonyms=["Caprelsa", "Vandetanibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico dirigido - Inhibidor multicinasa (VEGFR/EGFR/RET)",
        pages="2623-2624, 2644",
        priority="critical",
        indications=[
            "Cáncer medular de tiroides sintomático o progresivo irresecable, localmente avanzado o metastásico",
        ],
        moa=(
            "Inhibidor oral multicinasa de VEGFR, familia EGFR/HER, RET, BRK, TIE2 y familias "
            "efrina/SRC (p. 2623)."
        ),
        bioavail="Biodisponible por vía oral (p. 2623).",
        half_life="19 días (p. 2624).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Sustrato de CYP3A4 (p. 2624).",
        elimination="Metabólica hepática extremadamente lenta (t1/2 19 días; p. 2624).",
        adult_dosing=_fda_dose(
            "Cáncer medular de tiroides progresivo/sintomático: 300 mg VO una vez al día con o sin alimentos (no triturar comprimidos; t1/2 19 días)",
            "CAPRELSA",
            "e5721cb8-4185-47b9-bbb3-1c587e558a03",
            "2026-10-30",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar electrolitos (K+, Mg2+, Ca2+) y función renal por riesgo de prolongación QT, torsades de pointes y muerte súbita (pp. 2624, 2644).",
        hepatic_adj="NO UTILIZAR en pacientes con insuficiencia hepática ni en síndrome de QT largo congénito (pp. 2624, 2644).",
        preg_lact="Toxicidad embriofetal grave (t1/2 19 días): anticoncepción prolongada y evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("vandetanib", "e5721cb8-4185-47b9-bbb3-1c587e558a03", "2026-10-30"),
    ),
    _drug(
        did="DRG-GILTERITINIB",
        inn_es="Gilteritinib",
        inn_en="Gilteritinib",
        dcb_pt="fumarato de gilteritinibe",
        synonyms=["Xospata", "Gilteritinibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico hematológico - Inhibidor de FLT3/AXL",
        pages="2624",
        priority="high",
        indications=[
            "Leucemia mieloide aguda (AML) en recaída o refractaria con mutación FLT3",
        ],
        moa=(
            "Inhibidor oral potente de múltiples receptores tirosina cinasa, especialmente FLT3 "
            "silvestre y mutante (IC50 = 0.29 nM) (p. 2624)."
        ),
        bioavail="Biodisponible por vía oral (p. 2624).",
        half_life="113 h (p. 2624).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A; itraconazol aumenta significativamente su AUC (p. 2624).",
        elimination="Metabólica hepática lenta vía CYP3A (t1/2 113 h; p. 2624).",
        adult_dosing=_fda_dose(
            "AML en recaída/refractaria con mutación FLT3: 120 mg VO una vez al día con o sin alimentos",
            "Xospata",
            "b5ff59aa-9c0d-49a8-9053-1f179b482383",
            "2026-10-01",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71.",
        hepatic_adj="Metabolismo CYP3A; vigilar síndrome de diferenciación (3%, tratar con corticoides), PRES (1%) y QTc (p. 2624).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("gilteritinib", "b5ff59aa-9c0d-49a8-9053-1f179b482383", "2026-10-01"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN III: ANGIOGÉNESIS TUMORAL — VEGFR TKIs (7) + HIF-2α (1)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-SUNITINIB",
        inn_es="Sunitinib",
        inn_en="Sunitinib",
        dcb_pt="malato de sunitinibe",
        synonyms=["Sutent", "Sunitinibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico antiangiógeno - TKI multicinasa (VEGFR2/KIT/PDGFR)",
        pages="2625-2626, 2645",
        priority="high",
        indications=[
            "Adenocarcinoma renal (RCC) metastásico",
            "GIST tras resistencia o intolerancia a imatinib (mayor respuesta en mutaciones exón 9 de c-KIT)",
            "Tumores neuroendocrinos pancreáticos (PNET)",
        ],
        moa=(
            "Inhibidor oral de múltiples tirosina cinasas incluidas VEGFR2 y KIT que bloquea la "
            "angiogénesis endotelial y la señalización tumoral (p. 2625)."
        ),
        bioavail="Biodisponible por vía oral; los alimentos no alteran su farmacocinética (p. 2625).",
        half_life="4 días (~80-110 h para el metabolito activo SU12662; estado estacionario en 2 semanas; pp. 2625, 2645).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático por CYP3A4 al metabolito activo SU12662 y posterior inactivación (p. 2625).",
        elimination="Metabólica hepática lenta vía CYP3A4 (p. 2625).",
        adult_dosing=_fda_dose(
            "GIST y RCC avanzado: 50 mg VO una vez al día durante 4 semanas seguidas de 2 semanas de descanso (esquema 4/2; también se emplea 2/1 mejor tolerado, p. 2625); PNET: 37.5 mg VO continuo una vez al día",
            "Sunitinib Malate",
            "04d34bce-1296-d2b9-e063-6394a90a7018",
            "2026-11-30",
        ),
        dosing_source="FDA label",
        renal_adj="Monitorizar proteinuria, presión arterial, hemograma y TSH (hipotiroidismo en 40-60%) (pp. 2625-2626).",
        hepatic_adj="Riesgo de hepatotoxicidad e insuficiencia cardiaca; realizar ecocardiogramas periódicos y evitar moduladores fuertes CYP3A4 (pp. 2625-2626).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("sunitinib", "04d34bce-1296-d2b9-e063-6394a90a7018", "2026-11-30"),
    ),
    _drug(
        did="DRG-SORAFENIB",
        inn_es="Sorafenib",
        inn_en="Sorafenib",
        dcb_pt="tosilato de sorafenibe",
        synonyms=["Nexavar", "Sorafenibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico antiangiógeno - TKI multicinasa (VEGFR/RAF/PDGFR)",
        pages="2626, 2645, 2957-2958",
        priority="high",
        indications=[
            "Carcinoma hepatocelular irresecable",
            "Carcinoma diferenciado de tiroides refractario a yodo radiactivo",
            "Adenocarcinoma renal metastásico (sunitinib o pazopanib preferidos en 1.ª línea)",
        ],
        moa=(
            "Inhibidor oral multicinasa de VEGFR, PDGFR y cinasas RAF con efecto antiangiógeno y "
            "antiproliferativo (p. 2626)."
        ),
        bioavail="Biodisponibilidad absoluta desconocida; administrar sin alimentos (≥1 h antes o ≥2 h después de comida; pp. 2626, 2957).",
        half_life="20-27 h (estado estacionario en 1 semana; p. 2626).",
        protein_binding="No especificada en texto Cap. 71 (alta unión plasmática, Apéndice I pp. 2957-2958).",
        metabolism="Metabolismo hepático por CYP3A4 y glucuronidación por UGT1A9 a productos inactivos (pp. 2626, 2957).",
        elimination="Excreción biliar/fecal predominante con recuperación de fármaco inalterado en heces (pp. 2626, 2957).",
        adult_dosing=_fda_dose(
            "Carcinoma hepatocelular, RCC y cáncer diferenciado de tiroides: 400 mg VO cada 12 h sin alimentos (≥1 h antes o ≥2 h después de las comidas)",
            "sorafenib",
            "06f442d6-071e-4081-b7f7-40f3b803ab3f",
            "2026-12-03",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; vigilar HTA y eventos vasculares/hemorrágicos (p. 2626).",
        hepatic_adj="Metabolismo por CYP3A4 y UGT1A9; vigilar PPES, diarrea, perforación GI y miocardiopatía (pp. 2626, 2957).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra="Apéndice I pp. 2957-2958; " + _fda_bib("sorafenib", "06f442d6-071e-4081-b7f7-40f3b803ab3f", "2026-12-03"),
    ),
    _drug(
        did="DRG-PAZOPANIB",
        inn_es="Pazopanib",
        inn_en="Pazopanib",
        dcb_pt="cloridrato de pazopanibe",
        synonyms=["Votrient", "Pazopanibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico antiangiógeno - TKI multicinasa (VEGFR1-3/FGFR/KIT/PDGFR)",
        pages="2593, 2626, 2645",
        priority="high",
        indications=[
            "Adenocarcinoma renal avanzado (tratamiento preferido de primera línea con menor toxicidad y eficacia equivalente a sunitinib)",
            "Sarcoma de tejidos blandos avanzado tras quimioterapia previa",
        ],
        moa=(
            "Inhibidor oral de tirosina cinasas VEGFR1-3, FGFR, KIT, LCK y PDGFR implicadas en "
            "angiogénesis patológica y progresión tumoral (p. 2626)."
        ),
        bioavail="Biodisponible por vía oral (administrar sin alimentos, ≥1 h antes o ≥2 h después de comidas; p. 2626).",
        half_life="31 h (p. 2626).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A (pp. 2626, 2645).",
        elimination="Metabólica hepática vía CYP3A (p. 2626).",
        adult_dosing=_fda_dose(
            "RCC avanzado y sarcoma de tejidos blandos: 800 mg VO una vez al día sin alimentos (insuficiencia hepática moderada: 200 mg VO una vez al día)",
            "VOTRIENT",
            "eeaaaf38-fb86-4d9f-a19d-0f61daac2fd7",
            "2026-11-20",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar hipertensión, proteinuria, eventos trombóticos/hemorrágicos y QTc (p. 2626).",
        hepatic_adj="ALERTA DE HEPATOTOXICIDAD GRAVE Y POTENCIALMENTE LETAL: evitar en pacientes de edad avanzada con riesgo o con anomalías basales de PFH; monitorización hepática estricta (p. 2626).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("pazopanib", "eeaaaf38-fb86-4d9f-a19d-0f61daac2fd7", "2026-11-20"),
    ),
    _drug(
        did="DRG-AXITINIB",
        inn_es="Axitinib",
        inn_en="Axitinib",
        dcb_pt="axitinibe",
        synonyms=["Inlyta", "Axitinibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico antiangiógeno - TKI selectivo de VEGFR1-3",
        pages="2626, 2645",
        priority="high",
        indications=[
            "Adenocarcinoma renal avanzado tras fracaso de un tratamiento sistémico previo (y en combinaciones 1.ª línea)",
        ],
        moa=(
            "Inhibidor oral selectivo de las tirosina cinasas VEGFR1, VEGFR2 y VEGFR3 implicadas "
            "en angiogénesis tumoral (p. 2626)."
        ),
        bioavail="Biodisponible por vía oral (p. 2626).",
        half_life="2.5-6.1 h (variable; p. 2626).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A4/5 (pp. 2626, 2645).",
        elimination="Metabólica hepática vía CYP3A4/5 (p. 2626).",
        adult_dosing=_fda_dose(
            "Adenocarcinoma renal avanzado (monoterapia): inicio 5 mg VO cada 12 h con o sin alimentos (ajustar según tolerabilidad y presión arterial)",
            "Axitinib",
            "60937c4a-dda2-a77b-e063-6294a90a929b",
            "2026-11-18",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar hipertensión, eventos trombóticos/hemorrágicos y perforación GI (p. 2626).",
        hepatic_adj="Sustrato CYP3A4/5; evitar inhibidores e inductores fuertes de CYP3A4/5 (pp. 2626, 2645).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("axitinib", "60937c4a-dda2-a77b-e063-6294a90a929b", "2026-11-18"),
    ),
    _drug(
        did="DRG-TIVOZANIB",
        inn_es="Tivozanib",
        inn_en="Tivozanib",
        dcb_pt="cloridrato de tivozanibe",
        synonyms=["Fotivda", "Tivozanibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico antiangiógeno - TKI selectivo de VEGFR1-3",
        pages="2626-2627",
        priority="medium",
        indications=[
            "Adenocarcinoma renal avanzado recidivante o refractario tras ≥2 tratamientos sistémicos previos",
        ],
        moa=(
            "Inhibidor oral de VEGFR1, VEGFR2 y VEGFR3 (con actividad sobre c-KIT y PDGFR) "
            "(p. 2626)."
        ),
        bioavail="Biodisponible por vía oral (p. 2626).",
        half_life="111 h (p. 2627).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por CYP3A4 (p. 2627).",
        elimination="Metabólica hepática lenta vía CYP3A4 (t1/2 111 h; p. 2627).",
        adult_dosing=_fda_dose(
            "Adenocarcinoma renal avanzado refractario (≥3.ª línea): 1.34 mg VO una vez al día con o sin alimentos durante 21 días seguidos de 7 días de descanso (ciclos de 28 días)",
            "FOTIVDA",
            "de77155c-ecf2-4f15-9758-21d271449d83",
            "2026-11-11",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar presión arterial, función cardiaca y eventos tromboembólicos/hemorrágicos (p. 2626).",
        hepatic_adj="Aumento del AUC incluso con deterioro leve de la función hepática; monitorizar y ajustar según gravedad (p. 2627).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("tivozanib", "de77155c-ecf2-4f15-9758-21d271449d83", "2026-11-11"),
    ),
    _drug(
        did="DRG-LENVATINIB",
        inn_es="Lenvatinib",
        inn_en="Lenvatinib",
        dcb_pt="mesilato de lenvatinibe",
        synonyms=["Lenvima", "Kisplyx", "Lenvatinibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico antiangiógeno - TKI multicinasa (VEGFR/FGFR/PDGFR/KIT/RET)",
        pages="2625, 2627, 2645",
        priority="high",
        indications=[
            "Cáncer diferenciado de tiroides recurrente o metastásico",
            "Carcinoma hepatocelular irresecable en primera línea",
            "Adenocarcinoma renal avanzado (con everolimús) y carcinoma endometrial (con pembrolizumab)",
        ],
        moa=(
            "Inhibidor oral de tirosina cinasas VEGFR1-3, FGFR, PDGFR, KIT y RET implicadas en "
            "angiogénesis patológica y progresión maligna (p. 2627)."
        ),
        bioavail="Biodisponible por vía oral (p. 2627).",
        half_life="28 h (p. 2627).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A (pp. 2627, 2645).",
        elimination="Metabólica hepática vía CYP3A (p. 2627).",
        adult_dosing=_fda_dose(
            "Cáncer diferenciado de tiroides: 24 mg VO una vez al día | Carcinoma hepatocelular: 12 mg VO/día (≥60 kg) u 8 mg VO/día (<60 kg) | RCC con everolimús: 18 mg VO/día | Endometrio con pembrolizumab: 20 mg VO/día",
            "Lenvima",
            "f4bedd21-efde-44c6-9d9c-b48b78d7ed1e",
            "2026-10-14",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar hipertensión, proteinuria, disfunción cardiaca, tromboembolia, cicatrización y osteonecrosis mandibular rara (p. 2627).",
        hepatic_adj="Riesgo de hepatotoxicidad y prolongación del intervalo QT; ajustar según función hepática y vigilar PFH/ECG (pp. 2627, 2645).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("lenvatinib", "f4bedd21-efde-44c6-9d9c-b48b78d7ed1e", "2026-10-14"),
    ),
    _drug(
        did="DRG-REGORAFENIB",
        inn_es="Regorafenib",
        inn_en="Regorafenib",
        dcb_pt="regorafenibe",
        synonyms=["Stivarga", "Regorafenibe"],
        family_id="FAM-TKI-VEGFR-MULTICINASA",
        category="Antineoplásico antiangiógeno - TKI multicinasa (VEGFR1-3/PDGFR/KIT/RET/RAF1)",
        pages="2627, 2645, 2950",
        priority="high",
        indications=[
            "Cáncer colorrectal metastásico tras quimioterapia previa y terapia anti-VEGF/anti-EGFR",
            "Carcinoma hepatocelular tras tratamiento previo con sorafenib",
            "GIST avanzado tras imatinib y sunitinib",
        ],
        moa=(
            "Inhibidor oral nanomolar de VEGFR1-3, PDGFR, KIT, RET, RAF1, FGFR1/2, TIE2 y ABL "
            "con metabolitos activos M2 y M5 (pp. 2627, 2950)."
        ),
        bioavail="Biodisponibilidad absoluta desconocida; administrar con comida baja en grasas; presenta circulación enterohepática (p. 2950).",
        half_life="28 h (con metabolitos activos M2 y M5 en plasma comparables al original; pp. 2627, 2950).",
        protein_binding="No especificada en texto Cap. 71 (alta unión plasmática, Apéndice I p. 2950).",
        metabolism="Metabolismo hepático por CYP3A y glucuronidación por UGT1A9 con formación de metabolitos activos M2 y M5 (pp. 2627, 2950).",
        elimination="Excreción biliar/fecal con circulación enterohepática (p. 2950).",
        adult_dosing=(
            "160 mg VO una vez al día después de una comida baja en grasas (Apéndice I p. 2950; "
            "esquema estándar días 1-21 de ciclos de 28 días; vigilar hepatotoxicidad, HTA, "
            "perforación GI y QTc, Cap. 71 pp. 2627, 2645)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Vigilar hipertensión, eventos trombóticos/hemorrágicos, perforación GI y cicatrización de heridas (p. 2627).",
        hepatic_adj="Hepatotoxicidad es uno de los principales efectos adversos; monitorizar PFH estrechamente y evitar moduladores fuertes CYP3A (pp. 2627, 2950).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra="Apéndice I p. 2950",
    ),
    _drug(
        did="DRG-BELZUTIFAN",
        inn_es="Belzutifan",
        inn_en="Belzutifan",
        dcb_pt="belzutifano",
        synonyms=["Welireg", "Belzutifano"],
        family_id=None,
        category="Antineoplásico dirigido - Inhibidor de HIF-2α",
        pages="2625, 2627-2628, 2644",
        priority="medium",
        indications=[
            "Enfermedad de von Hippel-Lindau (VHL) con adenocarcinoma renal asociado, hemangioblastomas del SNC o tumores neuroendocrinos pancreáticos",
        ],
        moa=(
            "Inhibidor oral de molécula pequeña que se une a HIF-2α, induce cambio conformacional "
            "y bloquea su heterodimerización con HIF-1β (ARNT), suprimiendo la transcripción de "
            "genes de hipoxia como VEGF y eritropoyetina (pp. 2627-2628)."
        ),
        bioavail="Biodisponible por vía oral (p. 2627).",
        half_life="14 h (p. 2627).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo predominante por UGT2B17 y CYP2C19 y en menor medida CYP3A4 (p. 2627).",
        elimination="Metabólica hepática vía UGT2B17/CYP2C19/CYP3A4 (p. 2627).",
        adult_dosing=_fda_dose(
            "Enfermedad de VHL / RCC avanzado en adultos: 120 mg VO una vez al día con o sin alimentos (vigilar hemoglobina ≥9 g/dL por descenso de eritropoyetina, p. 2627)",
            "WELIREG",
            "13e15ee0-d679-4fa9-9430-e2e2170474da",
            "2026-11-06",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; controlar hemoglobina basal y durante el tratamiento para mantener ≥9 g/dL (p. 2627).",
        hepatic_adj="Metabolismo por UGT2B17/CYP2C19/CYP3A4; vigilar anemia, hipoxia e hipertensión (pp. 2627, 2644).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("belzutifan", "13e15ee0-d679-4fa9-9430-e2e2170474da", "2026-11-06"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN IV: PARP INHIBITORS (4)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-OLAPARIB",
        inn_es="Olaparib",
        inn_en="Olaparib",
        dcb_pt="olaparibe",
        synonyms=["Lynparza", "Olaparibe"],
        family_id="FAM-INHIBIDORES-PARP",
        category="Antineoplásico dirigido - Inhibidor de PARP1/2/3",
        pages="2593, 2629-2630, 2646",
        priority="high",
        indications=[
            "Cáncer de ovario con mutación BRCA o déficit de recombinación homóloga tras quimioterapia basada en platino",
            "Cáncer de mama metastásico HER2- con mutación BRCA, cáncer de páncreas metastásico BRCA+ y cáncer de próstata metastásico resistente a castración",
        ],
        moa=(
            "Inhibidor oral competitivo con NAD+ de PARP1, PARP2 y PARP3 que atrapa PARP sobre el "
            "DNA e induce letalidad sintética en células deficientes en BRCA1/2 (pp. 2629-2630)."
        ),
        bioavail="Absorción oral rápida (p. 2630).",
        half_life="14.9 h (p. 2630).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A4: la exposición aumenta o se reduce con inhibidores o inductores de CYP3A4 (p. 2630).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2630).",
        adult_dosing=_fda_dose(
            "Cáncer de ovario, mama, páncreas y próstata (comprimidos): 300 mg VO dos veces al día con o sin alimentos",
            "Lynparza",
            "741ff3e3-dc1a-45a6-84e5-2481b27131aa",
            "2025-07-10",
        ),
        dosing_source="FDA label",
        renal_adj="Controlar hemograma basal y periódico (riesgo de MDS/AML letal en ~1.5%), neumonitis (0.8%) y TEV (p. 2630).",
        hepatic_adj="Sustrato CYP3A4; evitar inhibidores e inductores fuertes de CYP3A4 (p. 2630).",
        preg_lact="Riesgo fetal comprobado: anticoncepción eficaz obligatoria durante el tratamiento y 1 mes después; evitar lactancia (pp. 2630, 2647).",
        bib_extra=_fda_bib("olaparib", "741ff3e3-dc1a-45a6-84e5-2481b27131aa", "2025-07-10"),
    ),
    _drug(
        did="DRG-RUCAPARIB",
        inn_es="Rucaparib",
        inn_en="Rucaparib",
        dcb_pt="cansilato de rucaparibe",
        synonyms=["Rubraca", "Rucaparibe"],
        family_id="FAM-INHIBIDORES-PARP",
        category="Antineoplásico dirigido - Inhibidor de PARP1/2/3",
        pages="2629-2630, 2954",
        priority="high",
        indications=[
            "Cáncer de ovario avanzado con mutación BRCA (mantenimiento tras respuesta a platino)",
            "Cáncer de próstata metastásico resistente a castración BRCA+ tras terapia endocrina y taxanos",
        ],
        moa=(
            "Inhibidor oral de PARP1-3 que induce letalidad sintética en tumores con mutaciones "
            "BRCA1/2 (p. 2630)."
        ),
        bioavail="Biodisponible por vía oral en comprimidos de liberación inmediata (pp. 2630, 2954).",
        half_life="25.9 h (terminal; p. 2630).",
        protein_binding="No especificada en texto Cap. 71 (Apéndice I p. 2954).",
        metabolism="Metabolismo predominante por CYP2D6 (y menor CYP1A2/CYP3A4); inhibe el metabolismo de sustratos de CYP1A2, CYP3A, CYP2C9 (warfarina) y CYP2C19 (p. 2630).",
        elimination="Metabólica y excreción biliar/renal (pp. 2630, 2954).",
        adult_dosing=(
            "600 mg VO dos veces al día (Apéndice I p. 2954; Cap. 71 p. 2630; vigilar hemograma "
            "por riesgo de MDS/AML e INR si coadministrado con warfarina)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Monitorizar hemograma y creatinina; riesgo de MDS/AML y mielosupresión (p. 2630).",
        hepatic_adj="Metabolismo por CYP2D6/1A2/3A4 con inhibición de múltiples CYP (CYP1A2/2C9/2C19/3A); vigilar interacciones (p. 2630).",
        preg_lact="Toxicidad embriofetal de clase: anticoncepción efectiva obligatoria y evitar lactancia (pp. 2630, 2647).",
        bib_extra="Apéndice I p. 2954",
    ),
    _drug(
        did="DRG-NIRAPARIB",
        inn_es="Niraparib",
        inn_en="Niraparib",
        dcb_pt="tosilato de niraparibe",
        synonyms=["Zejula", "Niraparibe"],
        family_id="FAM-INHIBIDORES-PARP",
        category="Antineoplásico dirigido - Inhibidor de PARP1/2",
        pages="2629-2630",
        priority="high",
        indications=[
            "Cáncer de ovario avanzado en mantenimiento tras quimioterapia de primera línea basada en platino (BRCA+ o déficit de recombinación homóloga)",
        ],
        moa=(
            "Inhibidor oral de PARP1 y PARP2 que induce letalidad sintética en tumores con déficit "
            "de recombinación homóloga; también inhibe transportadores de dopamina, norepinefrina "
            "y serotonina explicando hipertensión y efectos cardiovasculares (p. 2630)."
        ),
        bioavail="Biodisponible por vía oral (p. 2630).",
        half_life="36 h (p. 2630).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolizado e inactivado por carboxilesterasas (no depende de CYP3A4; p. 2630).",
        elimination="Metabólica vía carboxilesterasas (p. 2630).",
        adult_dosing=_fda_dose(
            "Mantenimiento de primera línea en cáncer de ovario avanzado: peso <77 kg o plaquetas <150000/µL: 200 mg VO una vez al día; peso ≥77 kg y plaquetas ≥150000/µL: 300 mg VO una vez al día",
            "ZEJULA",
            "b7f675e2-159c-490c-b6f4-3f16d9492b7d",
            "2026-07-28",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; vigilar trombocitopenia, anemia, PA, FC y PRES (p. 2630).",
        hepatic_adj="Metabolismo por carboxilesterasas; vigilar toxicidad hematológica y cardiovascular (p. 2630).",
        preg_lact="Puede causar daño fetal grave; evitar embarazo y lactancia (pp. 2630, 2647).",
        bib_extra=_fda_bib("niraparib", "b7f675e2-159c-490c-b6f4-3f16d9492b7d", "2026-07-28"),
    ),
    _drug(
        did="DRG-TALAZOPARIB",
        inn_es="Talazoparib",
        inn_en="Talazoparib",
        dcb_pt="tosilato de talazoparibe",
        synonyms=["Talzenna", "Talazoparibe"],
        family_id="FAM-INHIBIDORES-PARP",
        category="Antineoplásico dirigido - Inhibidor potente de PARP1/2",
        pages="2629-2630",
        priority="medium",
        indications=[
            "Cáncer de mama HER2- localmente avanzado o metastásico con mutación BRCA germinal",
        ],
        moa=(
            "Inhibidor oral de PARP1/2 con la mayor capacidad de atrapamiento de PARP sobre el DNA "
            "de la clase y la mayor tasa de anemia asociada (p. 2630)."
        ),
        bioavail="Biodisponible por vía oral (p. 2630).",
        half_life="90 h (p. 2630).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático mínimo (ventaja en interacciones CYP; p. 2630).",
        elimination="Excreción predominante inalterada por vía urinaria (t1/2 90 h; p. 2630).",
        adult_dosing=_fda_dose(
            "Cáncer de mama HER2- BRCA+: 1 mg VO una vez al día; cáncer de próstata (con enzalutamida): 0.5 mg VO una vez al día",
            "Talzenna",
            "b653221e-971f-4452-92d4-797924f1ff59",
            "2026-11-13",
        ),
        dosing_source="FDA label",
        renal_adj="Excreción urinaria predominante con mínimo metabolismo hepático: requiere vigilancia y ajuste en insuficiencia renal (p. 2630).",
        hepatic_adj="Metabolismo hepático mínimo; vigilar anemia profunda, neutropenia, trombocitopenia y MDS/AML (0.3%) (p. 2630).",
        preg_lact="Riesgo fetal comprobado: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (pp. 2630, 2647).",
        bib_extra=_fda_bib("talazoparib", "b653221e-971f-4452-92d4-797924f1ff59", "2026-11-13"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN V.1: IMiDs / CEREBLÓN (3)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-TALIDOMIDA",
        inn_es="Talidomida",
        inn_en="Thalidomide",
        dcb_pt="talidomida",
        synonyms=["Thalomid", "Thalidomide"],
        family_id="FAM-IMIDS-CEREBLON",
        category="Antineoplásico hematológico - Imida inmunomoduladora (IMiD)",
        pages="2631-2635, 2646, 2959",
        priority="critical",
        indications=[
            "Mieloma múltiple recién diagnosticado o recidivante/refractario",
            "Eritema nudoso leproso (referencia cruzada Cap. 65)",
        ],
        moa=(
            "Mezcla racémica S(-)/R(+) que se une al cereblón (CRBN) de la E3 ligasa CRL4-CRBN "
            "induciendo degradación proteasómica de IKZF1/3, inhibición de NF-κB e IL-6, efecto "
            "antiangiógeno y activación de linfocitos T/NK (enantiómero S teratógeno, R sedante; "
            "interconversión in vivo) (pp. 2631-2634)."
        ),
        bioavail="Absorción gastrointestinal lenta y muy variable; biodisponibilidad absoluta desconocida (pp. 2634, 2959).",
        half_life="~6 h (más prolongada a dosis altas de 1.2 g/día; p. 2634).",
        protein_binding="No se une significativamente a proteínas plasmáticas (p. 2634).",
        metabolism="Hidrólisis espontánea no enzimática en todos los fluidos corporales a metabolitos inactivos posteriormente metabolizados por CYP (pp. 2634, 2959).",
        elimination="Talidomida y productos de hidrólisis en orina; fracción no absorbida en heces (p. 2634).",
        adult_dosing=(
            "Mieloma múltiple: bien tolerada en dosis <200 mg VO diarios; escalado habitual en "
            "incrementos de 200 mg/día cada 2 semanas hasta aparición de toxicidad limitante "
            "(sedación, estreñimiento o neuropatía sensitiva; dosis estudiadas hasta 1.2 g/día; "
            "Cap. 71 p. 2634)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="No es necesario ajustar la dosis en pacientes con insuficiencia renal (p. 2634).",
        hepatic_adj="Hidrólisis espontánea no hepática principal; vigilar neuropatía periférica (10-30%), sedación y tromboembolia (pp. 2634-2635).",
        preg_lact="TERATÓGENO ABSOLUTO (dismelia/focomelia): CONTRAINDICADA en embarazo y mujeres sin programa estricto de anticoncepción; evitar lactancia (pp. 2633-2634, 2646).",
        bib_extra="Apéndice I p. 2959",
    ),
    _drug(
        did="DRG-LENALIDOMIDA",
        inn_es="Lenalidomida",
        inn_en="Lenalidomide",
        dcb_pt="lenalidomida",
        synonyms=["Revlimid", "Lenalidomide"],
        family_id="FAM-IMIDS-CEREBLON",
        category="Antineoplásico hematológico - Imida inmunomoduladora (2.ª generación)",
        pages="2631-2635, 2646",
        priority="critical",
        indications=[
            "Mieloma múltiple recién diagnosticado, mantenimiento y recidivante/refractario",
            "Síndrome mielodisplásico (MDS) con deleción 5q",
            "Leucemia linfocítica crónica (CLL) con escalado lento inicial y profilaxis de SLT",
        ],
        moa=(
            "Derivado inmunomodulador más potente que talidomida que actúa como adhesivo molecular "
            "sobre CRL4-CRBN degradando IKZF1/3 en mieloma múltiple y caseína cinasa 1A1 (CK1α) "
            "en MDS del(5q) (pp. 2631, 2634)."
        ),
        bioavail="Absorción oral rápida (p. 2634).",
        half_life="9 h (p. 2634).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo mínimo (~70% excretada intacta por vía renal; p. 2634).",
        elimination="~70% excreción renal inalterada (p. 2634).",
        adult_dosing=(
            "Leucemia linfocítica crónica (CLL): iniciar con dosis reducida de 10 mg VO al día "
            "incrementando según tolerancia con hidratación previa y alopurinol por riesgo de "
            "reacción de exacerbación tumoral/SLT; ajustar dosis obligatoriamente en reducción "
            "de depuración de creatinina (Cap. 71 pp. 2634-2635; mieloma múltiple estándar en "
            "etiqueta FDA: 25 mg/día días 1-21/28)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="OBLIGATORIO ajustar dosis cuando disminuye la depuración de creatinina (~70% excreción renal intacta); alto riesgo de reacción tumoral en CLL con disfunción renal (pp. 2634-2635, 2646).",
        hepatic_adj="Hepatotoxicidad rara; vigilar leucopenia (20%), mielosupresión y tromboembolia con corticoides/antraciclinas (p. 2635).",
        preg_lact="Análogo de talidomida con riesgo embriofetal de clase: aplicar programa estricto de anticoncepción y evitar embarazo/lactancia (p. 2647).",
    ),
    _drug(
        did="DRG-POMALIDOMIDA",
        inn_es="Pomalidomida",
        inn_en="Pomalidomide",
        dcb_pt="pomalidomida",
        synonyms=["Pomalyst", "Imnovid", "Pomalidomide"],
        family_id="FAM-IMIDS-CEREBLON",
        category="Antineoplásico hematológico - Imida inmunomoduladora (3.ª generación)",
        pages="2631, 2634-2635, 2646",
        priority="high",
        indications=[
            "Mieloma múltiple en recaída/refractario tras ≥2 tratamientos previos incluida lenalidomida (combinada con dexametasona)",
            "Sarcoma de Kaposi relacionado con sida",
        ],
        moa=(
            "Derivado de talidomida de tercera generación más potente modulador de CRL4-CRBN, "
            "activo incluso en mieloma resistente a lenalidomida (pp. 2631, 2635)."
        ),
        bioavail="Biodisponible por vía oral (p. 2635).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (perfil de seguridad similar a talidomida; p. 2635).",
        elimination="Metabólica/urinaria (p. 2635).",
        adult_dosing=_fda_dose(
            "Mieloma múltiple (con dexametasona): 4 mg VO una vez al día días 1-21 de ciclos de 28 días | Sarcoma de Kaposi: 5 mg VO una vez al día días 1-21 de ciclos de 28 días",
            "POMALIDOMIDE",
            "847ec456-e997-4d2c-9a97-2fa5236250d2",
            "2026-11-27",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71; vigilar neutropenia y tromboembolia con dexametasona (p. 2635).",
        hepatic_adj="Vigilar función hepática y citopenias (p. 2635).",
        preg_lact="CONTRAINDICADA en embarazo y mujeres en edad fértil sin sistema estricto de control de natalidad (teratógeno grave); evitar lactancia (pp. 2635, 2646).",
        bib_extra=_fda_bib("pomalidomide", "847ec456-e997-4d2c-9a97-2fa5236250d2", "2026-11-27"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN V.2: INHIBIDORES DEL PROTEASOMA (3)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-BORTEZOMIB",
        inn_es="Bortezomib",
        inn_en="Bortezomib",
        dcb_pt="bortezomibe",
        synonyms=["Velcade", "Bortezomibe"],
        family_id="FAM-INHIBIDORES-PROTEASOMA",
        category="Antineoplásico hematológico - Inhibidor del proteasoma (1.ª generación)",
        pages="2593, 2635-2636, 2646",
        priority="critical",
        indications=[
            "Mieloma múltiple en tratamiento inicial y en recaída",
            "Linfoma de células del manto recidivante o resistente",
        ],
        moa=(
            "Inhibidor reversible de la subunidad β5 del núcleo 20S del proteasoma 26S: impide la "
            "degradación de IκB (suprimiendo NF-κB), estabiliza p21/p27/p53 y desencadena la "
            "respuesta a proteínas no plegadas y apoptosis (p. 2635)."
        ),
        bioavail="Administración en bolo IV (o SC); inhibición máxima del proteasoma del 60% en 1 h (t1/2 farmacodinámica ~24 h; p. 2636).",
        half_life="5.5 h (terminal plasmática; p. 2636).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Desboronación (90%) seguida de hidroxilación por CYP3A4 y CYP2D6; precaución con inductores, inhibidores o sustratos potentes de CYP3A4 (p. 2636).",
        elimination="Metabólica hepática no dependiente de la función renal (p. 2636).",
        adult_dosing=(
            "1.3 mg/m2 en bolo IV los días 1, 4, 8 y 11 de cada ciclo de 21 días (con 10 días de "
            "descanso por ciclo; separar al menos 72 h entre dosis; suspender ante toxicidad no "
            "hematológica grado 3 o hematológica grado 4 y reducir 25% al reiniciar; Cap. 71 p. 2636)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="No es necesario ajustar la dosis en pacientes con falla renal (p. 2636).",
        hepatic_adj="Metabolismo secundario por CYP3A4/CYP2D6; vigilar neuropatía periférica (12%), hipotensión ortostática, ICC y prolongación QT (p. 2636).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
    ),
    _drug(
        did="DRG-CARFILZOMIB",
        inn_es="Carfilzomib",
        inn_en="Carfilzomib",
        dcb_pt="carfilzomibe",
        synonyms=["Kyprolis", "Carfilzomibe"],
        family_id="FAM-INHIBIDORES-PROTEASOMA",
        category="Antineoplásico hematológico - Inhibidor selectivo del proteasoma (2.ª generación)",
        pages="2636",
        priority="high",
        indications=[
            "Mieloma múltiple en recaída o resistente tras ≥1 ciclo previo (monoterapia o con dexametasona ± lenalidomida)",
        ],
        moa=(
            "Epoxicetona tetrapeptídica inhibidora selectiva de segunda generación del proteasoma "
            "(p. 2636)."
        ),
        bioavail="Administración intravenosa con hidratación y premedicación (p. 2636).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Escisión por peptidasas y epóxido hidrolasa (baja dependencia de CYP; p. 2636).",
        elimination="Metabólica extrahepática/peptidasa (p. 2636).",
        adult_dosing=_fda_dose(
            "Mieloma múltiple en recaída/refractario (IV con hidratación y premedicación): esquema semanal 20/70 mg/m2 en 30 min (Kd/DKd) o bisemanal 20/56 mg/m2 en 30 min (Kd) o 20/27 mg/m2 en 10 min (KRd)",
            "KYPROLIS",
            "ea66eb30-e665-4693-99a1-a9d3b4bbe2d6",
            "2025-06-18",
        ),
        dosing_source="FDA label",
        renal_adj="Existe riesgo de toxicidad renal; asegurar hidratación adecuada antes y después de la infusión (p. 2636).",
        hepatic_adj="Riesgo de toxicidad cardiaca, hipertensión, toxicidad pulmonar y hepatotoxicidad; monitorizar estrechamente (p. 2636).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("carfilzomib", "ea66eb30-e665-4693-99a1-a9d3b4bbe2d6", "2025-06-18"),
    ),
    _drug(
        did="DRG-IXAZOMIB",
        inn_es="Ixazomib",
        inn_en="Ixazomib",
        dcb_pt="citrato de ixazomibe",
        synonyms=["Ninlaro", "Ixazomibe"],
        family_id="FAM-INHIBIDORES-PROTEASOMA",
        category="Antineoplásico hematológico - Inhibidor oral del proteasoma (2.ª generación)",
        pages="2636",
        priority="medium",
        indications=[
            "Mieloma múltiple en combinación con lenalidomida y dexametasona tras ≥1 tratamiento previo",
        ],
        moa=(
            "Análogo peptídico oral inhibidor de segunda generación de la subunidad β5 (PSMB5) del "
            "complejo 20S del proteasoma (p. 2636)."
        ),
        bioavail="Biodisponible por vía oral (administrar ≥1 h antes o ≥2 h después de comidas; p. 2636).",
        half_life="9.5 días (p. 2636).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático lento (t1/2 9.5 días; p. 2636).",
        elimination="Metabólica/urinaria prolongada (p. 2636).",
        adult_dosing=_fda_dose(
            "Mieloma múltiple (con lenalidomida y dexametasona): 4 mg VO los días 1, 8 y 15 de cada ciclo de 28 días, ≥1 h antes o ≥2 h después de comidas",
            "NINLARO",
            "038f2461-834b-4488-9ebd-863c83eef5a7",
            "2026-08-11",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en Goodman 14e CH-71; vigilar diarrea y neuropatía periférica (p. 2636).",
        hepatic_adj="Puede causar hepatotoxicidad; monitorizar PFH (p. 2636).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("ixazomib", "038f2461-834b-4488-9ebd-863c83eef5a7", "2026-08-11"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN VI: MODULADORES EPIGENÉTICOS — HDAC (4), HMT (1), IDH1/2 (2)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-PANOBINOSTAT",
        inn_es="Panobinostat",
        inn_en="Panobinostat",
        dcb_pt="lactato de panobinostate",
        synonyms=["Farydak", "Panobinostate"],
        family_id="FAM-MODULADORES-EPIGENETICOS-ONCO",
        category="Antineoplásico hematológico - Inhibidor pan-HDAC (aprobación FDA retirada)",
        pages="2637, 2647",
        priority="low",
        indications=[
            "Mieloma múltiple tras ≥2 líneas previas incluidos bortezomib y un IMiD (aprobación FDA retirada posteriormente)",
        ],
        moa=(
            "Inhibidor oral no selectivo pan-HDAC que induce hiperacetilación de histonas y "
            "apoptosis tumoral a través de múltiples vías (p. 2637)."
        ),
        bioavail="~21% oral (p. 2637).",
        half_life="~37 h (p. 2637).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A; evitar inductores e inhibidores fuertes de CYP3A4 (p. 2637).",
        elimination="Metabólica hepática vía CYP3A (p. 2637).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin pauta activa: aprobación FDA retirada; sin dosis numérica en Goodman 14e ni etiqueta activa en openFDA.",
        hepatic_adj="Sin pauta activa: bloqueado explícitamente en NULL (dose gate intacto); alerta histórica de isquemia cardiaca letal, arritmias y QTc (pp. 2637, 2647).",
        preg_lact="Toxicidad embriofetal de clase; evitar embarazo y lactancia (p. 2647).",
    ),
    _drug(
        did="DRG-ROMIDEPSINA",
        inn_es="Romidepsina",
        inn_en="Romidepsin",
        dcb_pt="romidepsina",
        synonyms=["Istodax", "Depsipéptido", "Romidepsin"],
        family_id="FAM-MODULADORES-EPIGENETICOS-ONCO",
        category="Antineoplásico hematológico - Inhibidor IV de HDAC",
        pages="2637",
        priority="medium",
        indications=[
            "Linfoma cutáneo de linfocitos T (la indicación en linfoma periférico de linfocitos T fue retirada)",
        ],
        moa=(
            "Profármaco depsipéptido natural (Chromobacterium violaceum) reducido intracelularmente "
            "a un tiol que quela el zinc en el sitio catalítico de HDAC (p. 2637)."
        ),
        bioavail="Administración intravenosa en infusión de 4 h (p. 2637).",
        half_life="~3 h (terminal; p. 2637).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo principal por CYP3A4; evitar rifampicina/inductores fuertes CYP3A4 y vigilar con inhibidores fuertes CYP3A4 (p. 2637).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2637).",
        adult_dosing=_fda_dose(
            "Linfoma cutáneo de linfocitos T: 14 mg/m2 en infusión IV de 4 h los días 1, 8 y 15 de cada ciclo de 28 días",
            "Romidepsin",
            "7e306d8e-0e00-4f1c-b179-2027d44092ce",
            "2026-11-05",
        ),
        dosing_source="FDA label",
        renal_adj="Controlar electrolitos (K+, Mg2+) y ECG por riesgo de alteraciones electrocardiográficas y QT (p. 2637).",
        hepatic_adj="Metabolismo CYP3A4; vigilar mielosupresión y cambios en ECG (p. 2637).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("romidepsin", "7e306d8e-0e00-4f1c-b179-2027d44092ce", "2026-11-05"),
    ),
    _drug(
        did="DRG-VORINOSTAT",
        inn_es="Vorinostat",
        inn_en="Vorinostat",
        dcb_pt="vorinostate",
        synonyms=["Zolinza", "SAHA", "Vorinostate"],
        family_id="FAM-MODULADORES-EPIGENETICOS-ONCO",
        category="Antineoplásico hematológico - Inhibidor oral de HDAC (clase I y II)",
        pages="2637-2638",
        priority="medium",
        indications=[
            "Linfoma cutáneo de linfocitos T persistente o recurrente tras dos tratamientos sistémicos",
        ],
        moa=(
            "Ácido suberanilohidroxámico (SAHA) oral que quela el ion zinc en el sitio activo de "
            "HDAC1/2/3 (clase I) y HDAC6 (clase II) con IC50 <100 nM, induciendo hiperacetilación "
            "y detención del ciclo celular o apoptosis (pp. 2637-2638)."
        ),
        bioavail="Biodisponible por vía oral; mejora ligeramente con las comidas (p. 2638).",
        half_life="~2 h (p. 2638).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Glucuronidación e hidrólisis predominantes (baja dependencia de CYP; p. 2638).",
        elimination="Metabólica por glucuronidación e hidrólisis (p. 2638).",
        adult_dosing=_fda_dose(
            "Linfoma cutáneo de linfocitos T: 400 mg VO una vez al día con alimentos (reducir a 300 mg/día ante intolerancia)",
            "ZOLINZA",
            "cd86ee78-2781-468b-930c-3c4677bcc092",
            "2024-11-12",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; vigilar trombocitopenia y deshidratación por diarrea (p. 2638).",
        hepatic_adj="EXCLUIR pacientes con insuficiencia hepática grave; reducir dosis en insuficiencia hepática leve a moderada (p. 2638).",
        preg_lact="Informar daño potencial para el feto; evitar embarazo y lactancia (pp. 2638, 2647).",
        bib_extra=_fda_bib("vorinostat", "cd86ee78-2781-468b-930c-3c4677bcc092", "2024-11-12"),
    ),
    _drug(
        did="DRG-BELINOSTAT",
        inn_es="Belinostat",
        inn_en="Belinostat",
        dcb_pt="belinostate",
        synonyms=["Beleodaq", "Belinostate"],
        family_id="FAM-MODULADORES-EPIGENETICOS-ONCO",
        category="Antineoplásico hematológico - Inhibidor IV de HDAC",
        pages="2637-2638",
        priority="low",
        indications=[
            "Linfoma periférico de linfocitos T en recaída o refractario",
        ],
        moa=(
            "Inhibidor IV de histona desacetilasas (HDAC) que induce acumulación de histonas "
            "acetiladas y apoptosis en linfoma periférico de linfocitos T (pp. 2637-2638)."
        ),
        bioavail="Administración en infusión intravenosa de 30 min (p. 2638).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (p. 2638).",
        elimination="Metabólica hepática (p. 2638).",
        adult_dosing=_fda_dose(
            "Linfoma periférico de linfocitos T: 1000 mg/m2 en infusión IV de 30 min una vez al día los días 1 a 5 de cada ciclo de 21 días",
            "Beleodaq",
            "2e8ef36b-71fa-4492-a16f-577d5f7d111d",
            "2025-04-07",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; vigilar mielosupresión e infecciones (p. 2638).",
        hepatic_adj="Riesgo de hepatotoxicidad; monitorizar PFH antes y durante cada ciclo (p. 2638).",
        preg_lact="Puede causar daño fetal grave; evitar embarazo y lactancia (pp. 2638, 2647).",
        bib_extra=_fda_bib("belinostat", "2e8ef36b-71fa-4492-a16f-577d5f7d111d", "2025-04-07"),
    ),
    _drug(
        did="DRG-TAZEMETOSTAT",
        inn_es="Tazemetostat",
        inn_en="Tazemetostat",
        dcb_pt="bromidrato de tazemetostate",
        synonyms=["Tazverik", "Tazemetostate"],
        family_id="FAM-MODULADORES-EPIGENETICOS-ONCO",
        category="Antineoplásico dirigido - Inhibidor de histona metiltransferasa EZH2",
        pages="2638",
        priority="low",
        indications=[
            "Sarcoma epitelioide metastásico o localmente avanzado no elegible para resección completa",
            "Linfoma folicular en recaída/refractario con mutación EZH2",
        ],
        moa=(
            "Inhibidor oral competitivo con S-adenosilmetionina (SAM) de la histona "
            "metiltransferasa EZH2 silvestre y mutante, impidiendo la metilación de H3K27 (p. 2638)."
        ),
        bioavail="Biodisponible por vía oral (p. 2638).",
        half_life="3.1 h (p. 2638).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A; inhibidores de CYP3A aumentan su AUC (p. 2638).",
        elimination="Metabólica hepática vía CYP3A (p. 2638).",
        adult_dosing=_fda_dose(
            "Sarcoma epitelioide o linfoma folicular EZH2+: 800 mg VO dos veces al día con o sin alimentos",
            "TAZVERIK",
            "7db07b5f-4e22-467c-9c0a-f830b08dbb1d",
            "2026-04-29",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; vigilar riesgo de neoplasias secundarias (p. 2638).",
        hepatic_adj="Metabolismo vía CYP3A; evitar inhibidores/inductores fuertes CYP3A (p. 2638).",
        preg_lact="Riesgo de daño fetal; evitar embarazo durante el tratamiento y 1 mes después y evitar lactancia (pp. 2638, 2647).",
        bib_extra=_fda_bib("tazemetostat", "7db07b5f-4e22-467c-9c0a-f830b08dbb1d", "2026-04-29"),
    ),
    _drug(
        did="DRG-ENASIDENIB",
        inn_es="Enasidenib",
        inn_en="Enasidenib",
        dcb_pt="mesilato de enasidenibe",
        synonyms=["Idhifa", "Enasidenibe"],
        family_id="FAM-MODULADORES-EPIGENETICOS-ONCO",
        category="Antineoplásico hematológico - Inhibidor de IDH2 mutante",
        pages="2593, 2638",
        priority="medium",
        indications=[
            "Leucemia mieloide aguda (AML) en recaída o resistente con mutación de IDH2",
        ],
        moa=(
            "Inhibidor oral selectivo de la enzima mutante IDH2 que reduce la acumulación oncógena "
            "del metabolito 2-hidroxiglutarato (2-HG), revirtiendo el bloqueo de diferenciación "
            "epigenética en AML IDH2+ (p. 2638)."
        ),
        bioavail="Biodisponible por vía oral (p. 2638).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (p. 2638).",
        elimination="Metabólica/fecal (p. 2638).",
        adult_dosing=_fda_dose(
            "AML en recaída/refractaria con mutación IDH2: 100 mg VO una vez al día hasta progresión o toxicidad inaceptable",
            "Idhifa",
            "a5b4cdf0-3fa8-4c6c-80f6-8d8a00e3a5b6",
            "2025-01-16",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; vigilar síndrome de diferenciación (p. 2638).",
        hepatic_adj="Vigilar bilirrubina/PFH y síndrome de diferenciación potencialmente letal (tratar con corticoides y vigilancia hemodinámica; p. 2638).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("enasidenib", "a5b4cdf0-3fa8-4c6c-80f6-8d8a00e3a5b6", "2025-01-16"),
    ),
    _drug(
        did="DRG-IVOSIDENIB",
        inn_es="Ivosidenib",
        inn_en="Ivosidenib",
        dcb_pt="ivosidenibe",
        synonyms=["Tibsovo", "Ivosidenibe"],
        family_id="FAM-MODULADORES-EPIGENETICOS-ONCO",
        category="Antineoplásico dirigido - Inhibidor de IDH1 mutante",
        pages="2638",
        priority="high",
        indications=[
            "Leucemia mieloide aguda (AML) con mutación susceptible de IDH1",
            "Colangiocarcinoma avanzado/metastásico con mutación de IDH1",
        ],
        moa=(
            "Inhibidor oral selectivo de la enzima mutante IDH1 que suprime la sobreproducción "
            "del oncometabolito 2-hidroxiglutarato (2-HG) (p. 2638)."
        ),
        bioavail="Biodisponible por vía oral (evitar comida rica en grasas; p. 2638).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo hepático predominante (vigilar prolongación QTc; p. 2638).",
        elimination="Metabólica/fecal (p. 2638).",
        adult_dosing=_fda_dose(
            "AML y colangiocarcinoma con mutación IDH1: 500 mg VO una vez al día con o sin alimentos (evitar comidas ricas en grasas)",
            "TIBSOVO",
            "65d254c0-67ad-42c4-b972-ad463b755b2d",
            "2025-12-22",
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman 14e CH-71; controlar electrolitos y ECG por prolongación QTc (p. 2638).",
        hepatic_adj="Vigilar síndrome de diferenciación letal (requiere corticoides), QTc prolongado y síndrome de Guillain-Barré (p. 2638).",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("ivosidenib", "65d254c0-67ad-42c4-b972-ad463b755b2d", "2025-12-22"),
    ),
    # -------------------------------------------------------------------------
    # SECCIÓN VII: OTROS INHIBIDORES (3 new; Venetoclax already in CH-71)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-SELINEXOR",
        inn_es="Selinexor",
        inn_en="Selinexor",
        dcb_pt="selinexor",
        synonyms=["Xpovio", "Nexpovio"],
        family_id=None,
        category="Antineoplásico hematológico - Inhibidor de exportación nuclear (XPO1)",
        pages="2640",
        priority="medium",
        indications=[
            "Mieloma múltiple en recaída tras ≥1 tratamiento previo en combinación con bortezomib y dexametasona",
            "Linfoma difuso de linfocitos B grandes en recaída o resistente tras ≥2 líneas sistémicas",
        ],
        moa=(
            "Inhibidor oral reversible de la exportina 1 (XPO1), reteniendo proteínas supresoras "
            "de tumores y reguladoras en el núcleo celular (p. 2640)."
        ),
        bioavail="Biodisponible por vía oral (p. 2640).",
        half_life="6-8 h (p. 2640).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Metabolismo por CYP3A4 (p. 2640).",
        elimination="Metabólica hepática vía CYP3A4 (p. 2640).",
        adult_dosing=_fda_dose(
            "Mieloma múltiple con bortezomib y dexametasona (XVd): 100 mg VO una vez a la semana; con dexametasona (Xd): 80 mg VO días 1 y 3 de cada semana",
            "XPOVIO",
            "f6dd2682-75a6-4863-90a8-a3197f6f78a8",
            "2026-05-12",
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar hiponatremia, hidratación y recuentos hemáticos (trombocitopenia, neutropenia) (p. 2640).",
        hepatic_adj="Metabolismo CYP3A4; vigilar fatiga, náusea/vómito, neuropatía periférica y cataratas (p. 2640).",
        preg_lact="Riesgo de daño fetal; evitar embarazo durante el tratamiento y 1 mes después y evitar lactancia (pp. 2640, 2647).",
        bib_extra=_fda_bib("selinexor", "f6dd2682-75a6-4863-90a8-a3197f6f78a8", "2026-05-12"),
    ),
    _drug(
        did="DRG-OMACETAXINA",
        inn_es="Omacetaxina",
        inn_en="Omacetaxine mepesuccinate",
        dcb_pt="mepessuccinato de omacetaxina",
        synonyms=["Synribo", "Homoharringtonina", "Omacetaxine"],
        family_id=None,
        category="Antineoplásico hematológico - Inhibidor de la traducción proteica (sin etiqueta activa)",
        pages="2640",
        priority="low",
        indications=[
            "CML en fase crónica o acelerada con resistencia o intolerancia a ≥2 TKI previos (sin etiqueta activa vigente en openFDA/DailyMed)",
        ],
        moa=(
            "Administrada por vía subcutánea, impide el paso inicial de elongación de la síntesis "
            "proteica ribosomal, agotando proteínas de vida corta como BCR-ABL y MCL-1 (p. 2640)."
        ),
        bioavail="Administración por inyección subcutánea (p. 2640).",
        half_life="14.6 h (p. 2640).",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Hidrólisis por esterasas plasmáticas (independiente de CYP; p. 2640).",
        elimination="Hidrólisis plasmática (p. 2640).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin pauta activa: sin dosis numérica en Goodman 14e ni etiqueta activa en openFDA/DailyMed (discontinuada).",
        hepatic_adj="Sin pauta activa: bloqueada explícitamente en NULL (dose gate intacto); alerta histórica de mielosupresión y hemorragia (p. 2640).",
        preg_lact="Toxicidad fetal documentada; evitar embarazo y lactancia (pp. 2640, 2647).",
    ),
    _drug(
        did="DRG-PLERIXAFOR",
        inn_es="Plerixafor",
        inn_en="Plerixafor",
        dcb_pt="plerixafor",
        synonyms=["Mozobil", "AMD3100"],
        family_id=None,
        category="Movilizador hematopoyético - Antagonista del receptor CXCR4",
        pages="2640",
        priority="medium",
        indications=[
            "Movilización de células madre hematopoyéticas (HSC) a sangre periférica en combinación con G-CSF (filgrastim) para recolección y trasplante autólogo en linfoma no Hodgkin y mieloma múltiple",
        ],
        moa=(
            "Inhibidor de molécula pequeña del receptor de quimiocinas CXCR4 que bloquea la unión "
            "de SDF-1α, liberando células madre hematopoyéticas desde la médula ósea hacia la "
            "circulación periférica (p. 2640)."
        ),
        bioavail="Administración por inyección subcutánea tras 4 días de filgrastim (p. 2640).",
        half_life="No especificada en Goodman 14e CH-71.",
        protein_binding="No especificada en Goodman 14e CH-71.",
        metabolism="Eliminación renal predominante (ajustar en insuficiencia renal; etiqueta FDA).",
        elimination="Excreción renal predominante (etiqueta FDA).",
        adult_dosing=_fda_dose(
            "Movilización de HSC (tras 4 días de filgrastim, hasta 4 días consecutivos): peso ≤83 kg: 20 mg SC o 0.24 mg/kg/día SC; peso >83 kg: 0.24 mg/kg/día SC (máx. 40 mg/día)",
            "Plerixafor",
            "b42fda2a-80c8-4bdd-a91d-03d11bef064a",
            "2026-05-06",
        ),
        dosing_source="FDA label",
        renal_adj="Excreción predominantemente renal; reducir dosis si ClCr ≤50 mL/min según etiqueta regulatoria.",
        hepatic_adj="Sin ajuste hepático específico referido en Goodman 14e CH-71.",
        preg_lact="Toxicidad embriofetal de clase: evitar embarazo durante el tratamiento y 1 mes después; evitar lactancia (p. 2647).",
        bib_extra=_fda_bib("plerixafor", "b42fda2a-80c8-4bdd-a91d-03d11bef064a", "2026-05-06"),
    ),
]
