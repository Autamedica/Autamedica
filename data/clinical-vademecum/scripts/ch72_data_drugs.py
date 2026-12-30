"""
Verified pharmacological families (8 new: FAM-MAB-ANTI-EGFR-HER2-PDGFR,
FAM-ANTIANGIOGENICOS-VEGF, FAM-INHIBIDORES-CHECKPOINT-INMUNE,
FAM-CITOCINAS-INMUNO-ONCO, FAM-MAB-CITOLITICOS-ONCO,
FAM-CONJUGADOS-ADC-INMUNOTOXINAS, FAM-TERAPIAS-CELULARES-CAR-T,
FAM-ASPARAGINASAS) and 58 new active ingredients extracted from
Goodman & Gilman 14e, Chapter 72: Anticuerpos, linfocitos T CAR y proteínas
para tratar el cáncer (pp. 2652-2688, Anton Wellstein; Michael B. Atkins;
with explicit cross-reference to Cap. 38 Cuadro 38-2 pp. 1418-1419).

Strict non-fabrication & source-precedence rules:
- Zero pre-existing CH-72 records existed in the catalog; zero existing records
  from other chapters are mutated (updated = 0).
- Cross-chapter drugs explicitly deferred to their primary chapters without
  duplication: Ranibizumab y Brolucizumab (CH-74, p. 2663), Aflibercept
  intravítreo oftálmico (CH-74, p. 2663; aquí se modela Ziv-aflibercept IV
  oncológico, p. 2664), Tocilizumab e Interferón-α (CH-38/CH-39, pp. 2663,
  2671, 2681), Eritropoyetina, G-CSF y GM-CSF (CH-45, p. 2682), Quimioterapia
  citotóxica (CH-70) e Inhibidores de cinasa de molécula pequeña (CH-71).
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a complete numeric adult regimen + unit is
  stated (5 new drugs: Ipilimumab, Pembrolizumab, Ofatumumab, Alemtuzumab,
  Gemtuzumab ozogamicina).
- Where Goodman 14e lacks a complete numeric adult prescribing regimen,
  official openFDA monotherapy labels fill ONLY `guardia_adult_dosing` with
  verified `set_id` and publication date (39 new drugs, `dosing_source = 'FDA label'`).
- Withdrawn/discontinued agents, fixed-combination-only molecules without a
  monotherapy label, radioimmunoconjugates dosed in mCi/kg, and autologous
  cellular therapies dosed in viable cell counts remain explicitly blocked with
  `guardia_adult_dosing = None` and `dosing_source = None` (14 drugs) so the
  numeric adult dose gate remains 100% intact.
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH72 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 72 (Anton Wellstein; Michael B. Atkins)"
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
    bib = f"{REF_CH72}, {pages}."
    if bib_extra:
        bib = f"{REF_CH72}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-72",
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
        "id": "FAM-MAB-ANTI-EGFR-HER2-PDGFR",
        "name_es": "Anticuerpos monoclonales inhibidores de receptores de factores de crecimiento (EGFR, HER2, PDGFRα)",
        "parent_family_id": None,
        "source_chapter_id": "CH-72",
        "source_pages": "2657-2662, 2682-2683",
        "category": "Antineoplásico biológico - Anticuerpo monoclonal anti-receptor de factor de crecimiento",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Anticuerpos monoclonales IgG1 o IgG2 dirigidos contra dominios extracelulares de receptores "
            "tirosina cinasa transmembrana (EGFR/HER1, HER2/ErbB2, PDGFRα); bloquean la unión de ligando "
            "o la dimerización del receptor, inhiben vías MAPK y PI3K/Akt y, en isotipos IgG1, median "
            "citotoxicidad celular dependiente de anticuerpos (ADCC) (pp. 2653, 2657-2662)."
        ),
        "class_guardia_alerts": [
            "Anti-EGFR (cetuximab, panitumumab, necitumumab): exantema acneiforme muy frecuente (hasta 90%), reacciones infusionales (3%), neumopatía intersticial e hipomagnesemia (pp. 2659-2660).",
            "Anti-HER2 (trastuzumab, pertuzumab, margetuximab): riesgo de disfunción ventricular izquierda e insuficiencia cardiaca (hasta 20% con doxorrubicina); vigilar ECG y FEVI basal y periódica (pp. 2660-2661).",
            "Las IgG atraviesan la placenta y pueden causar daño embriofetal (pp. 2659-2662).",
        ],
        "cross_reactivity_notes": (
            "Reacciones infusionales e hipersensibilidad más frecuentes con anticuerpos quiméricos (cetuximab, "
            "margetuximab) que con humanizados o completamente humanos (panitumumab); en anti-HER2 no intercambiar "
            "anticuerpos no conjugados con ADC anti-HER2 (pp. 2655, 2659-2661, 2677-2678)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH72}, pp. 2657-2662, 2682-2683.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTIANGIOGENICOS-VEGF",
        "name_es": "Inhibidores biológicos de la angiogénesis tumoral (anti-VEGF, anti-VEGFR2 y trampa soluble VEGF)",
        "parent_family_id": None,
        "source_chapter_id": "CH-72",
        "source_pages": "2662-2664, 2683-2684",
        "category": "Antineoplásico biológico - Antiangiogénico vía VEGF/VEGFR",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Anticuerpos monoclonales IgG1 contra VEGF (bevacizumab) o VEGFR2 (ramucirumab) y proteínas "
            "de fusión señuelo soluble VEGFR1/2-Fc (ziv-aflibercept) que bloquean la activación endotelial "
            "mediada por VEGF, inhibiendo permeabilidad vascular patológica y neovascularización tumoral (pp. 2662-2664)."
        ),
        "class_guardia_alerts": [
            "Efectos cardiovasculares y vasculares de clase: hipertensión arterial, proteinuria, insuficiencia cardiaca congestiva, tromboembolia arterial (<4%) y leucoencefalopatía posterior reversible (pp. 2663-2664).",
            "Riesgo de hemorragia grave (contraindicado en hemoptisis, metástasis cerebrales o diátesis hemorrágica) y perforación gastrointestinal potencialmente mortal (hasta 11% en cáncer ovárico) (pp. 2663-2664).",
            "Alteración grave de la cicatrización (13% vs 3.4%): posponer cirugía programada y reanudación ≥4 semanas tras la última dosis o intervención (p. 2664).",
        ],
        "cross_reactivity_notes": (
            "Comparten toxicidad endotelial de clase (HTA, hemorragia, perforación GI y dehiscencia quirúrgica) "
            "entre anti-VEGF, anti-VEGFR2, trampa VEGF e inhibidores cinasa VEGFR de molécula pequeña (Cap. 71) (pp. 2662-2664)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH72}, pp. 2662-2664, 2683-2684.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        "name_es": "Inhibidores del punto de verificación inmunitaria (anti-CTLA-4, anti-PD-1, anti-PD-L1, anti-LAG3)",
        "parent_family_id": None,
        "source_chapter_id": "CH-72",
        "source_pages": "2665-2670, 2684",
        "category": "Inmunoterapia oncológica - Inhibidor de punto de verificación inmunitaria",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Anticuerpos monoclonales IgG1/IgG2/IgG4 que neutralizan receptores o ligandos coinhibidores "
            "(CTLA-4 durante el cebado de linfocitos T; PD-1/PD-L1 en el microambiente tumoral; LAG3 en "
            "agotamiento T), liberando la respuesta citotóxica antitumoral mediada por linfocitos T (pp. 2665-2670)."
        ),
        "class_guardia_alerts": [
            "Toxicidad inflamatoria autoinmune multiorgánica (irAE): dermatitis, colitis, hepatitis, neumonitis, nefritis, hipofisitis, distiroidismo, insuficiencia suprarrenal, diabetes tipo 1, miastenia grave, Guillain-Barré y miocarditis letal (pp. 2667-2670).",
            "Combinar anti-CTLA-4 + anti-PD-1 incrementa irAE grado 3-4 y eleva miocarditis fulminante (0.17% vs <0.01% en monoterapia anti-PD-1) (p. 2670).",
            "Pausar ante reacciones moderadas (grado 2), administrar corticoides sistémicos en dosis altas y suspender definitivamente en reacciones graves (pp. 2667-2670).",
        ],
        "cross_reactivity_notes": (
            "La toxicidad autoinmune es mecanismo-dependiente y compartida por toda la clase, mayor con "
            "anti-CTLA-4 (>70% de pacientes) y bloqueos duales que con monoterapia anti-PD-1/PD-L1 (pp. 2667-2670)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH72}, pp. 2665-2670, 2684.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-CITOCINAS-INMUNO-ONCO",
        "name_es": "Citocinas inmunoestimulantes antineoplásicas (interleucina-2 recombinante)",
        "parent_family_id": None,
        "source_chapter_id": "CH-72",
        "source_pages": "2671-2672",
        "category": "Inmunoterapia oncológica - Citocina recombinante",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Interleucina-2 recombinante (aldesleukina) que se une al receptor heterotrimérico IL-2R (α/CD25, "
            "β, γ) acoplado a Jak1/Jak3 y STAT5, estimulando proliferación de linfocitos T activados, "
            "secreción de citocinas y citólisis antitumoral mediada por linfocitos T y NK (pp. 2671-2672)."
        ),
        "class_guardia_alerts": [
            "Síndrome de fuga capilar potencialmente mortal: hipotensión grave, edema pulmonar, confusión, taquicardia, oliguria/insuficiencia renal y arritmias (p. 2672).",
            "Exige evaluación basal renal, hepática, cardiaca y respiratoria (FEV1 >2 L) y administración hospitalaria con capacidad de UCI (p. 2672).",
            "La mayoría de las toxicidades revierten 24-48 h tras suspender el tratamiento (p. 2672).",
        ],
        "cross_reactivity_notes": (
            "Toxicidad hemodinámica mediada por citocinas; no intercambiar dosis altas hospitalarias con "
            "esquemas ambulatorios no equivalentes (p. 2672)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH72}, pp. 2671-2672.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-MAB-CITOLITICOS-ONCO",
        "name_es": "Anticuerpos monoclonales citolíticos contra antígenos tumorales de superficie y biespecíficos",
        "parent_family_id": None,
        "source_chapter_id": "CH-72",
        "source_pages": "2672-2676, 2684-2685",
        "category": "Antineoplásico biológico - Anticuerpo monoclonal citolítico / biespecífico",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Anticuerpos monoclonales IgG1 no conjugados (anti-CD20, CD52, CD19, GD2, CD38, SLAMF7, CCR4) "
            "y biespecíficos (BiTE anti-CD19/CD3 y dual anti-EGFR/MET) que eliminan células neoplásicas por "
            "CDC, ADCC, ADCP o formación de sinapsis citotóxica directa con linfocitos T (pp. 2672-2676)."
        ),
        "class_guardia_alerts": [
            "Reacciones agudas a la infusión potencialmente mortales: requieren premedicación (antihistamínico, paracetamol y/o corticoides) e infusión escalonada lenta (pp. 2673-2676).",
            "Anti-CD20 y anti-CD52: depleción profunda de linfocitos B/T, reactivación de hepatitis B, virus JC (LMP) y CMV; exigir cribado VHB y profilaxis oportunista en alemtuzumab (pp. 2673-2675).",
            "Blinatumomab (BiTE): síndrome de liberación de citocinas, neurotoxicidad grave, fiebre neutropénica y septicemia; anti-GD2: dolor neuropático/neurotoxicidad grave (pp. 2675-2676).",
        ],
        "cross_reactivity_notes": (
            "Todos los anti-CD20 comparten riesgo de reactivación de VHB y síndrome de lisis tumoral; los "
            "anti-CD38 comparten neutropenia e infecciones respiratorias y los anti-GD2 comparten neurotoxicidad grave (pp. 2673-2675)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH72}, pp. 2672-2676, 2684-2685.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        "name_es": "Conjugados anticuerpo-fármaco (ADC), inmunotoxinas y radioinmunoconjugados oncológicos",
        "parent_family_id": None,
        "source_chapter_id": "CH-72",
        "source_pages": "2677-2679",
        "category": "Antineoplásico biológico - Conjugado anticuerpo-citotoxina / inmunotoxina / radioconjugado",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Anticuerpos monoclonales o citocinas unidos covalentemente a cargamentos citotóxicos de alta "
            "potencia (calicheamicina, maitansinoide DM1, auristatinas MMAE/MMAF, camptotecinas/topoisomerasa I, "
            "exotoxina bacteriana o radioisótopos 131I/90Y) que se internalizan tras unirse al antígeno tumoral "
            "y liberan la toxina intracelularmente, con posible efecto colateral sobre el microambiente (pp. 2677-2679)."
        ),
        "class_guardia_alerts": [
            "Mielosupresión grave (neutropenia, trombocitopenia) y toxicidades específicas del cargamento: enfermedad venooclusiva hepática (ozogamicinas), neumonitis intersticial mortal (deruxtecán), neuropatía periférica e interacciones CYP3A4 (MMAE), queratopatía corneal (MMAF), síndrome de fuga capilar (tagraxofusp) y leucemia secundaria (radioconjugados) (pp. 2677-2679).",
            "NUNCA sustituir un ADC por su anticuerpo desnudo ni intercambiar ADC anti-HER2 entre sí (pp. 2677-2678).",
        ],
        "cross_reactivity_notes": (
            "Los ADC con MMAE (brentuximab, polatuzumab, enfortumab) comparten metabolismo CYP3A4 y neuropatía "
            "sensitiva periférica; los ADC con ozogamicina (gemtuzumab, inotuzumab) comparten hepatotoxicidad "
            "y síndrome venooclusivo hepático (pp. 2677-2678)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH72}, pp. 2677-2679.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-TERAPIAS-CELULARES-CAR-T",
        "name_es": "Terapias celulares adoptivas (linfocitos T CAR, TIL, vacuna celular) y virus oncolítico",
        "parent_family_id": None,
        "source_chapter_id": "CH-72",
        "source_pages": "2679-2682",
        "category": "Inmunoterapia oncológica - Terapia celular adoptiva / linfocitos T CAR / virus oncolítico",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Linfocitos T autólogos modificados genéticamente para expresar receptores de antígeno quiméricos "
            "(CAR anti-CD19 o anti-BCMA) que reconocen células tumorales de modo independiente del MHC, "
            "linfocitos infiltrantes tumorales (TIL), inmunoterapia celular PAP-GM-CSF y virus herpes "
            "oncolítico intralesional productor de GM-CSF (T-VEC) (pp. 2679-2682)."
        ),
        "class_guardia_alerts": [
            "Linfocitos T CAR: síndrome de liberación de citocinas (fiebre, hipotensión, taquicardia, disnea) y neurotoxicidad potencialmente mortal; confirmar disponibilidad inmediata de tocilizumab (anti-IL-6R) y corticoides (p. 2681).",
            "Terapias T CAR no aprobadas para linfoma primario del SNC; usar solo infusión autóloga verificando identidad sin filtro leucorreductor (pp. 2680-2681).",
            "T-VEC es exclusivamente intralesional (nunca IV) y sensible a antivirales antiherpéticos como aciclovir (pp. 2681-2682).",
        ],
        "cross_reactivity_notes": (
            "Todos los productos T CAR anti-CD19 comparten síndrome de liberación de citocinas, neurotoxicidad "
            "y mecanismo de escape por pérdida de CD19 (pp. 2680-2681)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH72}, pp. 2679-2682.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ASPARAGINASAS",
        "name_es": "Asparaginasas antineoplásicas (depletoras enzimáticas de L-asparagina)",
        "parent_family_id": None,
        "source_chapter_id": "CH-72",
        "source_pages": "2682",
        "category": "Antineoplásico biológico - Enzima deplectora de aminoácido",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Enzimas bacterianas (E. coli nativa, pegilada o Erwinia chrysanthemi) que hidrolizan L-asparagina "
            "circulante (>90% de depleción), induciendo muerte selectiva de linfoblastos de LLA que carecen "
            "de asparagina sintasa y dependen de asparagina exógena (p. 2682)."
        ),
        "class_guardia_alerts": [
            "Reacciones de hipersensibilidad/anafilaxia (especialmente con derivados de E. coli; cambiar a Erwinia chrysanthemi si ocurre alergia) (p. 2682).",
            "Toxicidad hepática y pancreatitis aguda potencialmente graves; vigilar amilasa/lipasa, transaminasas, bilirrubina y coagulación (p. 2682).",
        ],
        "cross_reactivity_notes": (
            "Baja reactividad cruzada inmunológica entre asparaginasas derivadas de E. coli y la enzima "
            "de Erwinia chrysanthemi, permitiendo sustitución segura tras hipersensibilidad a E. coli (p. 2682)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH72}, p. 2682.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # ------------------------------------------------------------------
    # SECCIÓN I: INHIBICIÓN DE RECEPTORES PARA FACTORES DE CRECIMIENTO (7)
    # ------------------------------------------------------------------
    _drug(
        did="DRG-CETUXIMAB",
        inn_es="Cetuximab",
        inn_en="Cetuximab",
        dcb_pt="cetuximabe",
        synonyms=["Erbitux", "anti-EGFR quimérico"],
        family_id="FAM-MAB-ANTI-EGFR-HER2-PDGFR",
        category="Anticuerpo monoclonal IgG1 quimérico anti-EGFR (HER1)",
        pages="pp. 2655, 2657-2659, 2682",
        priority="high",
        indications=[
            "Cáncer colorrectal metastásico EGFR+ con KRAS tipo silvestre (con FOLFIRI o monoterapia)",
            "Carcinoma epidermoide de cabeza y cuello (HNSCC) con radioterapia, platino o monoterapia",
        ],
        moa=(
            "Anticuerpo IgG1 quimérico humano/murino que se une al dominio extracelular III de EGFR (HER1), "
            "bloquea señalización dependiente de ligando y dimerización del receptor, e induce ADCC en células "
            "tumorales con alta expresión de EGFR (pp. 2657-2659)."
        ),
        bioavail="No aplica (administración IV exclusivamente)",
        half_life="Aproximadamente 5 días (estado de equilibrio a la 3.ª dosis semanal; PK no lineal) (p. 2659)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa; Vd próximo al espacio intravascular) (pp. 2653, 2659)",
        metabolism="Catabolismo proteolítico intracelular y aclaramiento mediado por receptor EGFR; PK no lineal (p. 2659).",
        elimination="Degradación mediada por diana y sistema reticuloendotelial; sin excreción renal significativa (p. 2659).",
        adult_dosing=(
            "Premedicar con antagonista H1. Carga inicial 400 mg/m² IV en 120 min, seguida de 250 mg/m² IV en 60 min "
            "semanalmente (o 500 mg/m² IV cada 2 semanas en CCRm KRAS silvestre/HNSCC) (FDA label Erbitux, "
            "set_id 8bc6397e-4bd8-4d37-a007-a327e4da34d9, 2026-04-16)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal en Goodman; vigilar electrolitos séricos (hipomagnesemia) (p. 2659).",
        hepatic_adj="Sin ajuste hepático específico en Goodman; eliminación no dependiente de enzimas CYP (p. 2659).",
        preg_lact="Atraviesa la placenta y puede causar daño fetal durante el embarazo; evitar en gestación (p. 2659).",
        bib_extra="FDA label ERBITUX (set_id 8bc6397e-4bd8-4d37-a007-a327e4da34d9, 2026-04-16)",
    ),
    _drug(
        did="DRG-PANITUMUMAB",
        inn_es="Panitumumab",
        inn_en="Panitumumab",
        dcb_pt="panitumumabe",
        synonyms=["Vectibix", "anti-EGFR humano IgG2"],
        family_id="FAM-MAB-ANTI-EGFR-HER2-PDGFR",
        category="Anticuerpo monoclonal IgG2κ humano anti-EGFR (HER1)",
        pages="pp. 2655, 2657-2660, 2682",
        priority="high",
        indications=[
            "Cáncer colorrectal metastásico EGFR+ con RAS/KRAS tipo silvestre en combinación con quimioterapia o monoterapia tras progresión",
        ],
        moa=(
            "Anticuerpo monoclonal IgG2κ completamente humano dirigido contra el dominio extracelular III de EGFR "
            "que bloquea la señalización dependiente de ligando; por su isotipo IgG2 activa menos ADCC que cetuximab (pp. 2655, 2659)."
        ),
        bioavail="No aplica (administración IV exclusivamente)",
        half_life="Media 7.5 días (estado de equilibrio a la 3.ª dosis quincenal; PK no lineal) (p. 2659)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG2 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento no lineal mediado por unión al receptor EGFR (p. 2659).",
        elimination="Degradación celular mediada por diana y sistema reticuloendotelial (p. 2659).",
        adult_dosing=(
            "6 mg/kg IV cada 14 días en infusión de 60 min (dosis ≤1000 mg) o 90 min (dosis >1000 mg) en CCRm "
            "con RAS tipo silvestre (FDA label Vectibix, set_id e0fa4bca-f245-4d92-ae29-b0c630a315c2, 2026-06-23)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman; vigilar electrolitos séricos (hipomagnesemia) (pp. 2659-2660).",
        hepatic_adj="Sin ajuste hepático específico en Goodman; catabolismo proteico no hepático CYP (p. 2659).",
        preg_lact="Como IgG humana puede causar daño fetal; evitar durante el embarazo y aconsejar anticoncepción (pp. 2659-2660).",
        bib_extra="FDA label Vectibix (set_id e0fa4bca-f245-4d92-ae29-b0c630a315c2, 2026-06-23)",
    ),
    _drug(
        did="DRG-NECITUMUMAB",
        inn_es="Necitumumab",
        inn_en="Necitumumab",
        dcb_pt="necitumumabe",
        synonyms=["Portrazza"],
        family_id="FAM-MAB-ANTI-EGFR-HER2-PDGFR",
        category="Anticuerpo monoclonal IgG1 humano anti-EGFR",
        pages="pp. 2657-2658, 2660, 2683",
        priority="low",
        indications=[
            "Cáncer pulmonar no microcítico (NSCLC) epidermoide metastásico en primera línea con gemcitabina y cisplatino",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 completamente humano que se une al dominio extracelular de EGFR, "
            "bloquea activación dependiente de ligando e induce respuesta inmunitaria antitumoral (pp. 2658, 2660)."
        ),
        bioavail="No aplica (administración IV cada 3 semanas antes de quimioterapia) (p. 2660)",
        half_life="Prolongada (días a semanas, típica de IgG1; cifra exacta no especificada en Cap. 72) (pp. 2653, 2660)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento mediado por diana EGFR (pp. 2653, 2660).",
        elimination="Degradación por sistema reticuloendotelial y receptor EGFR (pp. 2653, 2660).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal definido en Goodman; vigilar electrolitos (hipomagnesemia) y toxicidad por cisplatino (p. 2660).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2660).",
        preg_lact="Potencial daño embriofetal por paso transplacentario de IgG1 (pp. 2659-2660).",
    ),
    _drug(
        did="DRG-TRASTUZUMAB",
        inn_es="Trastuzumab",
        inn_en="Trastuzumab",
        dcb_pt="trastuzumabe",
        synonyms=["Herceptin", "anti-HER2"],
        family_id="FAM-MAB-ANTI-EGFR-HER2-PDGFR",
        category="Anticuerpo monoclonal IgG1 humanizado anti-HER2/Neu",
        pages="pp. 2655, 2658, 2660-2661, 2683",
        priority="critical",
        indications=[
            "Cáncer mamario con sobreexpresión o amplificación de HER2 (adyuvante y metastásico, con taxanos o monoterapia)",
            "Adenocarcinoma gástrico o de unión gastroesofágica metastásico HER2+",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humanizado que se une al dominio extracelular IV de HER2 (ErbB2), "
            "reduce la señalización oncógena constitutiva de HER2 e induce ADCC; interrumpe la señalización "
            "HER2/HER4 en miocardiocitos (pp. 2660-2661)."
        ),
        bioavail="No aplica (administración IV; no sustituir por formulaciones SC ni por ADC anti-HER2)",
        half_life="Media 5.8 días con esquema semanal (estado de equilibrio en 16 a 32 semanas; PK dependiente de dosis) (p. 2660)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento no lineal dependiente de dosis/diana HER2 (p. 2660).",
        elimination="Degradación celular mediada por diana y sistema reticuloendotelial (p. 2660).",
        adult_dosing=(
            "Solo infusión IV (NO bolo; NO sustituir por T-DM1 ni deruxtecán). Carga 4 mg/kg IV en 90 min seguida "
            "de 2 mg/kg IV en 30 min semanalmente, o carga 8 mg/kg IV en 90 min seguida de 6 mg/kg IV en 30-90 min "
            "cada 3 semanas (FDA label Herceptin, set_id 492dbdb2-077e-4064-bff3-372d6af0a7a2, 2026-11-13)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2660).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2660).",
        preg_lact="Riesgo embriofetal grave por bloqueo HER2 y paso placentario de IgG1; evitar en embarazo (pp. 2660-2661).",
        bib_extra="FDA label Herceptin (set_id 492dbdb2-077e-4064-bff3-372d6af0a7a2, 2026-11-13)",
    ),
    _drug(
        did="DRG-PERTUZUMAB",
        inn_es="Pertuzumab",
        inn_en="Pertuzumab",
        dcb_pt="pertuzumabe",
        synonyms=["Perjeta", "anti-HER2 dominio II"],
        family_id="FAM-MAB-ANTI-EGFR-HER2-PDGFR",
        category="Anticuerpo monoclonal IgG1 humanizado inhibidor de heterodimerización HER2",
        pages="pp. 2661, 2683",
        priority="high",
        indications=[
            "Cáncer mamario HER2+ temprano, localmente avanzado, inflamatorio o metastásico en combinación con trastuzumab y docetaxel",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humanizado dirigido al dominio extracelular II de dimerización de HER2 "
            "(epítopo distinto del dominio IV de trastuzumab); impide la heterodimerización dependiente de ligando "
            "de HER2 con otros miembros HER e induce ADCC (p. 2661)."
        ),
        bioavail="No aplica (administración IV cada 3 semanas tras dosis de carga) (p. 2661)",
        half_life="Mediana 18 días (p. 2661)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico general de inmunoglobulinas IgG1 (pp. 2653, 2661).",
        elimination="Degradación por sistema reticuloendotelial; sin eliminación renal relevante (p. 2661).",
        adult_dosing=(
            "Solo infusión IV (NO bolo). Carga inicial 840 mg IV en 60 min, seguida cada 3 semanas por 420 mg IV "
            "en 30-60 min en combinación con trastuzumab y docetaxel (FDA label PERJETA, "
            "set_id 17f85d17-ab71-4f5b-9fe3-0b8c822f69ff, 2026-04-30)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2661).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2661).",
        preg_lact="Puede causar daño fetal si se administra a una paciente embarazada; evaluar riesgo/beneficio y evitar en gestación (p. 2661).",
        bib_extra="FDA label PERJETA (set_id 17f85d17-ab71-4f5b-9fe3-0b8c822f69ff, 2026-04-30)",
    ),
    _drug(
        did="DRG-MARGETUXIMAB",
        inn_es="Margetuximab",
        inn_en="Margetuximab",
        dcb_pt="margetuximabe",
        synonyms=["Margenza", "margetuximab-cmkb"],
        family_id="FAM-MAB-ANTI-EGFR-HER2-PDGFR",
        category="Anticuerpo monoclonal IgG1 quimérico anti-HER2",
        pages="p. 2661",
        priority="medium",
        indications=[
            "Cáncer mamario metastásico HER2+ tras ≥2 regímenes anti-HER2 previos, en combinación con quimioterapia",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 quimérico dirigido contra HER2 con ingeniería Fc; inhibe señalización "
            "HER2 e induce ADCC, compartiendo riesgo de disfunción ventricular izquierda con trastuzumab y pertuzumab (p. 2661)."
        ),
        bioavail="No aplica (administración IV exclusivamente)",
        half_life="Prolongada de clase IgG1 (días a semanas; cifra exacta no especificada en Cap. 72) (pp. 2653, 2661)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2661).",
        elimination="Aclaramiento proteolítico reticuloendotelial (p. 2661).",
        adult_dosing=(
            "15 mg/kg IV en 120 min la dosis inicial, luego en ≥30 min cada 3 semanas en combinación con "
            "quimioterapia (FDA label MARGENZA, set_id e97a5872-eabf-463b-8f4c-5b5aed9c7bf0, 2026-12-03)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2661).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2661).",
        preg_lact="Riesgo de toxicidad embriofetal de clase anti-HER2 IgG1; evitar en embarazo (p. 2661).",
        bib_extra="FDA label MARGENZA (set_id e97a5872-eabf-463b-8f4c-5b5aed9c7bf0, 2026-12-03)",
    ),
    _drug(
        did="DRG-OLARATUMAB",
        inn_es="Olaratumab",
        inn_en="Olaratumab",
        dcb_pt="olaratumabe",
        synonyms=["Lartruvo", "anti-PDGFRα"],
        family_id="FAM-MAB-ANTI-EGFR-HER2-PDGFR",
        category="Anticuerpo monoclonal IgG1 humano anti-PDGFRα (retirado)",
        pages="pp. 2661-2662, 2683",
        priority="low",
        indications=[
            "Sarcoma de tejidos blandos avanzado en combinación con doxorrubicina (citado en Goodman 14e; posteriormente retirado del mercado)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humano que se une a PDGFRα y bloquea la activación del receptor "
            "mediada por ligando en células tumorales y estroma mesenquimatoso (pp. 2661-2662)."
        ),
        bioavail="No aplica (administración IV)",
        half_life="Prolongada de clase IgG1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2662)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico general de anticuerpos IgG1 (pp. 2653, 2662).",
        elimination="Degradación reticuloendotelial (p. 2662).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal específico en Goodman; vigilar electrolitos (hipopotasemia, hipofosfatemia) (p. 2662).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2662).",
        preg_lact="Produce daño embriofetal (p. 2662); evitar en embarazo.",
    ),
    # ------------------------------------------------------------------
    # SECCIÓN II: INHIBICIÓN DE LA ANGIOGÉNESIS TUMORAL (3)
    # ------------------------------------------------------------------
    _drug(
        did="DRG-BEVACIZUMAB",
        inn_es="Bevacizumab",
        inn_en="Bevacizumab",
        dcb_pt="bevacizumabe",
        synonyms=["Avastin", "anti-VEGF"],
        family_id="FAM-ANTIANGIOGENICOS-VEGF",
        category="Anticuerpo monoclonal IgG1 humanizado anti-VEGF",
        pages="pp. 2655, 2662-2664, 2683",
        priority="critical",
        indications=[
            "Cáncer colorrectal metastásico (con FOLFOX/FOLFIRI)",
            "NSCLC no epidermoide metastásico (con carboplatino y paclitaxel)",
            "Glioblastoma recurrente (monoterapia)",
            "Cáncer ovárico, cervicouterino, adenocarcinoma renal y carcinoma hepatocelular irresecable (con atezolizumab)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humanizado que se une a VEGF e impide su interacción con receptores "
            "VEGFR endoteliales, bloqueando la permeabilidad vascular patológica y la angiogénesis tumoral (pp. 2662-2663)."
        ),
        bioavail="No aplica (goteo IV en 30-90 min cada 2-3 semanas) (p. 2663)",
        half_life="Aproximadamente 20 días (intervalo 11 a 50 días) (p. 2663)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y unión a VEGF circulante (pp. 2653, 2663).",
        elimination="Aclaramiento proteolítico prolongado (t1/2 ~20 días) que obliga a suspender ≥4 semanas antes y después de cirugía (pp. 2663-2664).",
        adult_dosing=(
            "Suspender ≥28 días antes y después de cirugía mayor. CCRm: 5-10 mg/kg IV cada 2 semanas (o 7.5 mg/kg "
            "cada 3 semanas); NSCLC/ovario/cérvix: 15 mg/kg IV cada 3 semanas; glioblastoma recurrente/RCC: 10 mg/kg "
            "IV cada 2 semanas (FDA label Avastin, set_id 939b5d1f-9fb2-4499-80ef-0607aa6b114e, 2026-10-06)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal, pero causa proteinuria frecuente; vigilar proteinuria y presión arterial (p. 2663).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2663).",
        preg_lact="La inhibición de VEGF altera la angiogénesis placentaria/fetal (fisiopatología similar a preeclampsia); evitar en embarazo (pp. 2663, 2683-2684).",
        bib_extra="FDA label Avastin (set_id 939b5d1f-9fb2-4499-80ef-0607aa6b114e, 2026-10-06)",
    ),
    _drug(
        did="DRG-RAMUCIRUMAB",
        inn_es="Ramucirumab",
        inn_en="Ramucirumab",
        dcb_pt="ramucirumabe",
        synonyms=["Cyramza", "anti-VEGFR2"],
        family_id="FAM-ANTIANGIOGENICOS-VEGF",
        category="Anticuerpo monoclonal IgG1 humano anti-VEGFR2",
        pages="pp. 2662, 2664, 2683",
        priority="high",
        indications=[
            "Adenocarcinoma gástrico avanzado tras progresión (monoterapia o con paclitaxel)",
            "Cáncer colorrectal metastásico y NSCLC metastásico (con docetaxel) tras progresión",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humano dirigido contra el dominio extracelular de VEGFR2 (KDR), "
            "bloqueando la unión de los ligandos VEGF y la angiogénesis tumoral endotelial (pp. 2656, 2664)."
        ),
        bioavail="No aplica (infusión IV cada 2 a 3 semanas) (p. 2664)",
        half_life="14 días (p. 2664)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2664).",
        elimination="Degradación reticuloendotelial (t1/2 14 días) (p. 2664).",
        adult_dosing=(
            "Premedicar antes de cada infusión IV (NO bolo). Gástrico o CCRm: 8 mg/kg IV cada 2 semanas; "
            "NSCLC: 10 mg/kg IV el día 1 de ciclos de 21 días antes de docetaxel (o 10 mg/kg cada 2 semanas con erlotinib) "
            "(FDA label CYRAMZA, set_id c6080942-dee6-423e-b688-1272c2ae90d4, 2026-06-09)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal en Goodman; vigilar PA y proteinuria de clase anti-VEGF (p. 2664).",
        hepatic_adj="Sin ajuste hepático formal en Goodman; precaución en cirrosis avanzada por riesgo hemorrágico (p. 2664).",
        preg_lact="Riesgo embriofetal y teratogénico por bloqueo de angiogénesis VEGFR2; evitar en embarazo (p. 2664).",
        bib_extra="FDA label CYRAMZA (set_id c6080942-dee6-423e-b688-1272c2ae90d4, 2026-06-09)",
    ),
    _drug(
        did="DRG-ZIV-AFLIBERCEPT",
        inn_es="Ziv-aflibercept",
        inn_en="Ziv-aflibercept",
        dcb_pt="ziv-aflibercepte",
        synonyms=["Zaltrap", "aflibercept oncológico IV", "trampa VEGF"],
        family_id="FAM-ANTIANGIOGENICOS-VEGF",
        category="Proteína de fusión recombinante trampa soluble de VEGF (VEGFR1/2-Fc IgG1)",
        pages="pp. 2662, 2664, 2683-2684",
        priority="high",
        indications=[
            "Cáncer colorrectal metastásico resistente o progresivo tras oxaliplatino, en combinación con FOLFIRI",
        ],
        moa=(
            "Proteína de fusión recombinante con dominios extracelulares de unión a VEGF de VEGFR1/VEGFR2 "
            "humanos fusionados a la porción Fc de IgG1; actúa como receptor señuelo soluble de altísima "
            "afinidad (Kd 0.5-40 pM) que secuestra ligandos VEGF circulantes (p. 2664)."
        ),
        bioavail="No aplica (goteo IV durante 1 h cada 2 semanas) (p. 2664)",
        half_life="Cercana a 6 días (intervalo 4 a 7 días) (p. 2664)",
        protein_binding="Forma complejos estables de alta afinidad con VEGF plasmático (Kd 0.5-40 pM) (p. 2664)",
        metabolism="Secuestro de VEGF y catabolismo proteolítico de complejos proteína-ligando (p. 2664).",
        elimination="Aclaramiento proteolítico (t1/2 ~6 días) (p. 2664).",
        adult_dosing=(
            "4 mg/kg de peso corporal real en infusión IV durante 1 h cada 2 semanas inmediatamente antes de "
            "FOLFIRI (NO administrar en bolo IV) (FDA label ZALTRAP, set_id f6725df6-50ee-4b0a-b900-d02ba634395d, 2026-12-07)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal en Goodman; vigilar proteinuria e hipertensión (p. 2664).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2664).",
        preg_lact="El aumento de VEGFR soluble y la caída de VEGF reproducen la fisiopatología de la preeclampsia; evitar en embarazo (pp. 2683-2684).",
        bib_extra="FDA label ZALTRAP (set_id f6725df6-50ee-4b0a-b900-d02ba634395d, 2026-12-07)",
    ),
    # ------------------------------------------------------------------
    # SECCIÓN III: ACTIVACIÓN DE CÉLULAS INMUNITARIAS (11)
    # ------------------------------------------------------------------
    _drug(
        did="DRG-IPILIMUMAB",
        inn_es="Ipilimumab",
        inn_en="Ipilimumab",
        dcb_pt="ipilimumabe",
        synonyms=["Yervoy", "anti-CTLA-4"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG1 humano inhibidor de CTLA-4",
        pages="pp. 2655, 2665-2668, 2670, 2684",
        priority="critical",
        indications=[
            "Melanoma avanzado (monoterapia o combinado con nivolumab)",
            "Adenocarcinoma renal avanzado, CCR MSI-H/dMMR, CHC tratado, NSCLC sin mutación EGFR/ALK y mesotelioma pleural maligno (con nivolumab)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humano contra CTLA-4 que bloquea su interacción con ligandos B7 (CD80/CD86) "
            "en células presentadoras de antígeno, intensifica el cebado y repertorio de linfocitos T, inhibe "
            "linfocitos T reguladores e induce memoria antitumoral prolongada (pp. 2665-2667)."
        ),
        bioavail="No aplica (infusión IV; PK lineal entre 0.3 y 10 mg/kg) (p. 2667)",
        half_life="Semivida terminal 15.4 días (p. 2667)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico general de inmunoglobulinas IgG1; PK lineal (p. 2667).",
        elimination="Aclaramiento reticuloendotelial (t1/2 15.4 días) (p. 2667).",
        adult_dosing="3 mg/kg por vía IV durante 90 min cada 3 semanas por un máximo de 4 dosis (Goodman 14e, p. 2667).",
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal formal en Goodman; pausar o suspender ante nefritis autoinmune (pp. 2667-2668).",
        hepatic_adj="Sin ajuste hepático basal en Goodman; vigilar hepatitis inmune y pausar/tratar con corticoides en dosis altas si ocurre (pp. 2667-2668).",
        preg_lact="Compromete la tolerancia inmunitaria y cruza la placenta (IgG1); evitar durante el embarazo (pp. 2667-2669).",
    ),
    _drug(
        did="DRG-TREMELIMUMAB",
        inn_es="Tremelimumab",
        inn_en="Tremelimumab",
        dcb_pt="tremelimumabe",
        synonyms=["Imjudo", "ticilimumab", "tremelimumab-actl"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG2 humano inhibidor de CTLA-4",
        pages="pp. 2668, 2684",
        priority="medium",
        indications=[
            "Carcinoma hepatocelular irresecable en combinación con durvalumab y NSCLC metastásico (designado huérfano en mesotelioma en Goodman 14e)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG2 completamente humano dirigido contra CTLA-4 que potencia el cebado "
            "de linfocitos T con perfil de toxicidad autoinmune similar al de ipilimumab (pp. 2668, 2684)."
        ),
        bioavail="No aplica (infusión IV en 60 min)",
        half_life="Prolongada de clase IgG2 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2668)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG2 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG2 (pp. 2653, 2668).",
        elimination="Aclaramiento proteolítico reticuloendotelial (p. 2668).",
        adult_dosing=(
            "CHC irresecable (peso ≥30 kg): 300 mg IV en 60 min como dosis única en ciclo 1 día 1 combinado con "
            "durvalumab 1500 mg IV (peso <30 kg: 4 mg/kg dosis única) (FDA label IMJUDO, "
            "set_id 6690679c-be2f-4588-a2e4-89fff74dd6be, 2026-08-31)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal en Goodman; vigilar nefritis inmunomediada (pp. 2668, 2684).",
        hepatic_adj="Sin ajuste hepático basal en Goodman; vigilar hepatitis autoinmune y suspender/tratar con corticoides (pp. 2668, 2684).",
        preg_lact="Riesgo embriofetal por disrupción de tolerancia materno-fetal y paso de IgG; evitar en embarazo (p. 2668).",
        bib_extra="FDA label IMJUDO (set_id 6690679c-be2f-4588-a2e4-89fff74dd6be, 2026-08-31)",
    ),
    _drug(
        did="DRG-NIVOLUMAB",
        inn_es="Nivolumab",
        inn_en="Nivolumab",
        dcb_pt="nivolumabe",
        synonyms=["Opdivo", "anti-PD-1 humano"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG4 humano inhibidor de PD-1",
        pages="pp. 2655, 2665-2668, 2670, 2684",
        priority="critical",
        indications=[
            "Melanoma avanzado o resecado de alto riesgo (monoterapia o con ipilimumab/relatlimab)",
            "NSCLC avanzado, adenocarcinoma renal, HNSCC, CCR MSI-H/dMMR, carcinoma hepatocelular y linfoma de Hodgkin clásico recidivante",
        ],
        moa=(
            "Anticuerpo monoclonal IgG4 humano que bloquea la unión de PD-1 con PD-L1 y PD-L2, revirtiendo "
            "el agotamiento de linfocitos T en el microambiente tumoral y sosteniendo citólisis antitumoral (pp. 2666-2668)."
        ),
        bioavail="No aplica (goteo IV cada 2 o 4 semanas) (p. 2668)",
        half_life="Semivida de eliminación 26.7 días (p. 2668)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG4 ~150 kDa) (pp. 2653, 2668)",
        metabolism="Catabolismo proteolítico general de inmunoglobulinas IgG4 (pp. 2653, 2668).",
        elimination="Aclaramiento proteolítico reticuloendotelial (t1/2 26.7 días) (p. 2668).",
        adult_dosing=(
            "Adultos (≥40 kg): 240 mg IV cada 2 semanas o 480 mg IV cada 4 semanas; en combinación con ipilimumab "
            "3 mg/kg (melanoma): 1 mg/kg IV cada 3 semanas por 4 dosis seguido de monoterapia (FDA label OPDIVO, "
            "set_id f570b9c4-6846-4de2-abfa-4d0a4ae4e394, 2026-08-12)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal; interrumpir en nefritis/disfunción renal inmune moderada y suspender si es grave (p. 2668).",
        hepatic_adj="Sin ajuste hepático basal; interrumpir en hepatitis inmune moderada y suspender/tratar con corticoides si es grave (p. 2668).",
        preg_lact="La IgG4 humana cruza la placenta y puede dañar la tolerancia materno-fetal; evitar en embarazo (pp. 2668-2669).",
        bib_extra="FDA label OPDIVO (set_id f570b9c4-6846-4de2-abfa-4d0a4ae4e394, 2026-08-12)",
    ),
    _drug(
        did="DRG-PEMBROLIZUMAB",
        inn_es="Pembrolizumab",
        inn_en="Pembrolizumab",
        dcb_pt="pembrolizumabe",
        synonyms=["Keytruda", "lambrolizumab", "MK-3475"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG4κ humanizado inhibidor de PD-1",
        pages="pp. 2655, 2665-2666, 2668-2669, 2684",
        priority="critical",
        indications=[
            "Melanoma avanzado, NSCLC, HNSCC, cáncer urotelial, carcinoma de células de Merkel, linfoma de Hodgkin, cáncer mamario triple negativo y RCC",
            "Tumores sólidos avanzados con dMMR/MSI-H o alta carga mutacional (≥10 mut/Mb) sin diagnóstico histológico específico",
        ],
        moa=(
            "Anticuerpo monoclonal IgG4κ humanizado de alta afinidad por PD-1 humano que antagoniza la interacción "
            "PD-1/PD-L1 y PD-1/PD-L2, restableciendo la respuesta de linfocitos T antitumorales (pp. 2668-2669)."
        ),
        bioavail="No aplica (goteo IV durante 30 min) (p. 2668)",
        half_life="Semivida de eliminación 26 días (p. 2668)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG4 ~150 kDa) (pp. 2653, 2668)",
        metabolism="Catabolismo proteolítico general de IgG4 humanizada (pp. 2653, 2668).",
        elimination="Aclaramiento proteolítico reticuloendotelial (t1/2 26 días) (p. 2668).",
        adult_dosing=(
            "2 mg/kg en goteo IV durante 30 min cada 3 semanas, o dosis fija de 200 mg IV cada 3 semanas o "
            "400 mg IV cada 6 semanas (Goodman 14e, p. 2668)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal basal; vigilar nefritis inmune e interrumpir/tratar con corticoides en grado ≥2 (pp. 2669, 2684).",
        hepatic_adj="Sin ajuste hepático basal; interrumpir y administrar corticoides ante hepatitis inmune grado ≥2 (p. 2669).",
        preg_lact="La IgG4 humana cruza la placenta; sopesar riesgo fetal potencial y evitar en embarazo (p. 2669).",
    ),
    _drug(
        did="DRG-CEMIPLIMAB",
        inn_es="Cemiplimab",
        inn_en="Cemiplimab",
        dcb_pt="cemiplimabe",
        synonyms=["Libtayo", "cemiplimab-rwlc"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG4 humano inhibidor de PD-1",
        pages="pp. 2655, 2666-2667, 2669",
        priority="medium",
        indications=[
            "Carcinoma espinocelular cutáneo avanzado",
            "Carcinoma basocelular avanzado y NSCLC localmente avanzado/metastásico con PD-L1 elevado",
        ],
        moa=(
            "Anticuerpo monoclonal IgG4 humano que se une a PD-1 y bloquea la señal inhibitoria de PD-L1/PD-L2 "
            "sobre los linfocitos T efectores (pp. 2666, 2669)."
        ),
        bioavail="No aplica (infusión IV en 30 min)",
        half_life="Prolongada de clase IgG4 anti-PD-1 (días a semanas; cifra exacta no especificada en Cap. 72) (pp. 2653, 2669)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG4 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG4 (pp. 2653, 2669).",
        elimination="Degradación reticuloendotelial (p. 2669).",
        adult_dosing=(
            "350 mg IV en 30 min cada 3 semanas hasta progresión o toxicidad inaceptable (FDA label LIBTAYO, "
            "set_id 4347ae1f-d397-4f18-8b70-03897e1c054a, 2026-08-31)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal; vigilar nefritis inmunomediada de clase anti-PD-1 (p. 2669).",
        hepatic_adj="Sin ajuste hepático basal; vigilar hepatitis autoinmune (p. 2669).",
        preg_lact="La IgG4 humana cruza la placenta con riesgo fetal potencial; evitar en embarazo (p. 2669).",
        bib_extra="FDA label LIBTAYO (set_id 4347ae1f-d397-4f18-8b70-03897e1c054a, 2026-08-31)",
    ),
    _drug(
        did="DRG-DOSTARLIMAB",
        inn_es="Dostarlimab",
        inn_en="Dostarlimab",
        dcb_pt="dostarlimabe",
        synonyms=["Jemperli", "dostarlimab-gxly"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG4 humanizado inhibidor de PD-1",
        pages="pp. 2666-2667, 2669",
        priority="medium",
        indications=[
            "Cáncer endometrial resistente a quimioterapia con deficiencia en reparación de discrepancias (dMMR/MSI-H)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG4 humanizado bloqueador de PD-1 que restablece la inmunidad antitumoral "
            "mediada por linfocitos T en tumores dMMR (pp. 2666, 2669)."
        ),
        bioavail="No aplica (infusión IV exclusivamente)",
        half_life="Prolongada de clase IgG4 anti-PD-1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2669)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG4 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG4 (pp. 2653, 2669).",
        elimination="Degradación reticuloendotelial (p. 2669).",
        adult_dosing=(
            "Monoterapia dMMR: 500 mg IV cada 3 semanas por 4 ciclos, seguido de 1000 mg IV cada 6 semanas "
            "(en combinación con carboplatino/paclitaxel: 500 mg cada 3 semanas × 6 ciclos, luego 1000 mg cada 6 semanas) "
            "(FDA label Jemperli, set_id 095eab9f-545a-4f12-bfb7-19477fb901a5, 2026-10-19)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal; vigilar nefritis inmunomediada de clase anti-PD-1 (p. 2669).",
        hepatic_adj="Sin ajuste hepático basal; vigilar hepatitis autoinmune (p. 2669).",
        preg_lact="La IgG4 cruza la placenta con riesgo embriofetal; evitar en embarazo (p. 2669).",
        bib_extra="FDA label Jemperli (set_id 095eab9f-545a-4f12-bfb7-19477fb901a5, 2026-10-19)",
    ),
    _drug(
        did="DRG-ATEZOLIZUMAB",
        inn_es="Atezolizumab",
        inn_en="Atezolizumab",
        dcb_pt="atezolizumabe",
        synonyms=["Tecentriq", "MPDL3280A"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG1 humanizado anti-PD-L1",
        pages="pp. 2663, 2666-2667, 2669-2670, 2684",
        priority="high",
        indications=[
            "Cáncer urotelial, NSCLC, cáncer pulmonar microcítico (con carboplatino y etopósido)",
            "Cáncer mamario triple negativo (con paclitaxel), carcinoma hepatocelular (con bevacizumab) y melanoma (con cobimetinib/vemurafenib)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humanizado dirigido contra PD-L1 que bloquea la interacción inhibitoria "
            "PD-L1/PD-1 en el microambiente tumoral, preservando PD-L2 y promoviendo citólisis por linfocitos T (pp. 2669-2670)."
        ),
        bioavail="No aplica (goteo IV en 60 min cada 3 semanas; 30 min en subsecuentes si se tolera) (p. 2669)",
        half_life="Semivida terminal 27 días (p. 2669)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2669).",
        elimination="Aclaramiento proteolítico reticuloendotelial (t1/2 27 días) (p. 2669).",
        adult_dosing=(
            "840 mg IV cada 2 semanas, 1200 mg IV cada 3 semanas o 1680 mg IV cada 4 semanas (primera infusión "
            "en 60 min; subsecuentes en 30 min si se tolera) (FDA label TECENTRIQ, "
            "set_id 6fa682c9-a312-4932-9831-f286908660ee, 2026-11-13)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal; vigilar nefritis y disfunción renal autoinmune (pp. 2670, 2684).",
        hepatic_adj="Sin ajuste hepático basal; vigilar hepatitis inmune y pancreatitis (p. 2670).",
        preg_lact="Posible toxicidad embriofetal; asesorar a mujeres en edad fértil y evitar en embarazo (p. 2670).",
        bib_extra="FDA label TECENTRIQ (set_id 6fa682c9-a312-4932-9831-f286908660ee, 2026-11-13)",
    ),
    _drug(
        did="DRG-DURVALUMAB",
        inn_es="Durvalumab",
        inn_en="Durvalumab",
        dcb_pt="durvalumabe",
        synonyms=["Imfinzi", "anti-PD-L1 humano"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG1κ humano anti-PD-L1",
        pages="pp. 2666-2667, 2669-2670",
        priority="high",
        indications=[
            "NSCLC avanzado/resecable",
            "Cáncer pulmonar microcítico en primera línea (con etopósido y carboplatino o cisplatino) y cáncer urotelial",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1κ humano que se une a PD-L1 y bloquea su interacción con PD-1, "
            "liberando la respuesta antitumoral de linfocitos T citotóxicos (pp. 2669-2670)."
        ),
        bioavail="No aplica (infusión IV en 60 min)",
        half_life="Prolongada de clase anti-PD-L1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2670)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2670).",
        elimination="Degradación reticuloendotelial (p. 2670).",
        adult_dosing=(
            "Adultos (≥30 kg): 1500 mg IV en 60 min cada 3 semanas con quimioterapia seguido de 1500 mg IV "
            "cada 4 semanas en monoterapia (peso <30 kg: 20 mg/kg) (FDA label IMFINZI, "
            "set_id 8baba4ea-2855-42fa-9bd9-5a7548d4cec3, 2026-11-13)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal; vigilar nefritis autoinmune de clase anti-PD-L1 (pp. 2669-2670).",
        hepatic_adj="Sin ajuste hepático basal; vigilar hepatitis inmunomediada (pp. 2669-2670).",
        preg_lact="Potencial toxicidad embriofetal por disrupción de tolerancia inmune materno-fetal (p. 2670).",
        bib_extra="FDA label IMFINZI (set_id 8baba4ea-2855-42fa-9bd9-5a7548d4cec3, 2026-11-13)",
    ),
    _drug(
        did="DRG-AVELUMAB",
        inn_es="Avelumab",
        inn_en="Avelumab",
        dcb_pt="avelumabe",
        synonyms=["Bavencio"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG1κ humano anti-PD-L1",
        pages="pp. 2666-2667, 2669-2670",
        priority="medium",
        indications=[
            "Carcinoma de células de Merkel metastásico y carcinoma urotelial",
            "Adenocarcinoma renal avanzado en primera línea combinado con axitinib",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1κ humano contra PD-L1 que bloquea la inhibición PD-L1/PD-1 en "
            "linfocitos T citotóxicos con perfil de clase similar a atezolizumab y durvalumab (pp. 2669-2670)."
        ),
        bioavail="No aplica (infusión IV en 60 min cada 2 semanas)",
        half_life="Prolongada de clase anti-PD-L1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2670)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2670).",
        elimination="Degradación reticuloendotelial (p. 2670).",
        adult_dosing=(
            "Premedicar con antihistamínico y paracetamol en las primeras 4 infusiones. 800 mg IV en 60 min "
            "cada 2 semanas (FDA label BAVENCIO, set_id 5cd725a1-2fa4-408a-a651-57a7b84b2118, 2026-09-22)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal; vigilar nefritis inmunomediada (pp. 2669-2670).",
        hepatic_adj="Sin ajuste hepático basal; vigilar hepatitis autoinmune (mayor riesgo en combinación con axitinib) (p. 2670).",
        preg_lact="Potencial toxicidad embriofetal de clase anti-PD-L1; evitar en embarazo (p. 2670).",
        bib_extra="FDA label BAVENCIO (set_id 5cd725a1-2fa4-408a-a651-57a7b84b2118, 2026-09-22)",
    ),
    _drug(
        did="DRG-RELATLIMAB",
        inn_es="Relatlimab",
        inn_en="Relatlimab",
        dcb_pt="relatlimabe",
        synonyms=["anti-LAG3", "relatlimab-rmbw"],
        family_id="FAM-INHIBIDORES-CHECKPOINT-INMUNE",
        category="Anticuerpo monoclonal IgG4 humano anti-LAG3",
        pages="pp. 2667, 2670",
        priority="medium",
        indications=[
            "Melanoma avanzado no tratado en combinación con nivolumab (inhibición dual LAG3 + PD-1)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG4 humano dirigido contra el receptor coinhibidor LAG3 (gen de activación "
            "de linfocito 3); en combinación con nivolumab duplica la mediana de supervivencia libre de progresión "
            "en melanoma avanzado (10.1 vs 4.6 meses) (p. 2670)."
        ),
        bioavail="No aplica (administración IV exclusivamente en combinación fija con nivolumab)",
        half_life="Prolongada de clase IgG4 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2670)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG4 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG4 (pp. 2653, 2670).",
        elimination="Degradación reticuloendotelial (p. 2670).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal basal; vigilar nefritis autoinmune (mayor frecuencia que en monoterapia anti-PD-1) (p. 2670).",
        hepatic_adj="Sin ajuste hepático basal; vigilar hepatitis inmunomediada (p. 2670).",
        preg_lact="La IgG4 humana cruza la placenta con riesgo embriofetal; evitar en embarazo (pp. 2669-2670).",
    ),
    _drug(
        did="DRG-ALDESLEUKINA",
        inn_es="Aldesleukina",
        inn_en="Aldesleukin",
        dcb_pt="aldesleucina",
        synonyms=["Proleukin", "interleucina-2 recombinante", "IL-2 recombinante"],
        family_id="FAM-CITOCINAS-INMUNO-ONCO",
        category="Citocina recombinante (interleucina-2 humana)",
        pages="pp. 2671-2672",
        priority="high",
        indications=[
            "Adenocarcinoma renal metastásico y melanoma metastásico en pacientes seleccionados con función orgánica conservada",
        ],
        moa=(
            "Glucoproteína recombinante de 15 kDa con actividad de IL-2 humana nativa; se une a IL-2R (α/β/γ) "
            "acoplado a Jak1/Jak3 y STAT5, estimulando proliferación de linfocitos T activados y destrucción "
            "citotóxica mediada por linfocitos T y NK (pp. 2671-2672)."
        ),
        bioavail="No aplica (administración IV exclusivamente) (p. 2672)",
        half_life="Fase α ~13 min; fase β ~90 min (p. 2672)",
        protein_binding="No especificada en fuente; glucoproteína soluble de 15 kDa (p. 2671)",
        metabolism="Metabolismo renal/tubular a metabolitos inactivos (p. 2672).",
        elimination="Excreción urinaria como metabolito inactivo (p. 2672).",
        adult_dosing=(
            "Administración hospitalaria con capacidad de UCI. 600000 UI/kg (0.037 mg/kg) IV en 15 min cada 8 h "
            "hasta 14 dosis, 9 días de descanso y hasta 14 dosis adicionales (máx. 28 dosis/curso según tolerancia) "
            "(FDA label PROLEUKIN, set_id f3c516ad-d405-4fbe-af6a-962080dbfa7d, 2024-12-20)."
        ),
        dosing_source="FDA label",
        renal_adj="Exige función renal basal normal; el síndrome de fuga capilar produce insuficiencia renal oligúrica (p. 2672).",
        hepatic_adj="Exige función hepática basal normal; produce elevación reversible de pruebas hepáticas (p. 2672).",
        preg_lact="Toxicidad hemodinámica grave (fuga capilar, hipotensión); evitar en embarazo y lactancia (p. 2672).",
        bib_extra="FDA label PROLEUKIN (set_id f3c516ad-d405-4fbe-af6a-962080dbfa7d, 2024-12-20)",
    ),
    # ------------------------------------------------------------------
    # SECCIÓN IV: MOLÉCULAS DE SUPERFICIE TUMORAL Y BIESPECÍFICOS (13)
    # ------------------------------------------------------------------
    _drug(
        did="DRG-RITUXIMAB",
        inn_es="Rituximab",
        inn_en="Rituximab",
        dcb_pt="rituximabe",
        synonyms=["Rituxan", "MabThera", "anti-CD20 quimérico"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 quimérico anti-CD20",
        pages="pp. 2673-2674, 2684-2685",
        priority="critical",
        indications=[
            "Linfoma no Hodgkin (LNH) de linfocitos B (difuso de células B grandes, folicular, manto, zona marginal, Waldenström)",
            "Leucemia linfocítica crónica (LLC) y enfermedades autoinmunitarias (reumatológicas, PTT, AHAI, esclerosis múltiple)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 quimérico humano/murino contra el asa extracelular grande de CD20 en "
            "linfocitos B; produce lisis rápida mediante CDC y ADCC con depleción sostenida durante 6 a 9 meses (p. 2673)."
        ),
        bioavail="No aplica (goteo IV lento con incremento progresivo de velocidad) (p. 2673)",
        half_life="Aproximadamente 22 días (recuperación media de linfocitos B en 12 meses) (p. 2673)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento mediado por linfocitos B CD20+ (p. 2673).",
        elimination="Degradación reticuloendotelial (t1/2 ~22 días) (p. 2673).",
        adult_dosing=(
            "Solo infusión IV lenta con premedicación (antihistamínico, paracetamol y glucocorticoide). LNH: "
            "375 mg/m² IV (semanal × 4 dosis o con quimioterapia); LLC: 375 mg/m² ciclo 1 y 500 mg/m² ciclos 2-6 "
            "cada 28 días (Goodman p. 2673: en LLC con alta carga tumoral no superar 50 mg/m² el día 1 y dar "
            "profilaxis de lisis tumoral) (FDA label Rituxan, set_id b172773b-3905-4a1c-ad95-bab4b6126563, 2026-11-13)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal, pero alto riesgo de lesión renal por síndrome de lisis tumoral en LLC/alta carga tumoral (p. 2673).",
        hepatic_adj="Cribado obligatorio de VHB antes de iniciar: riesgo de reactivación fulminante de hepatitis B (p. 2674).",
        preg_lact="Atraviesa la placenta y puede producir depleción neonatal de linfocitos B; evitar en embarazo salvo beneficio superior (pp. 2673-2674).",
        bib_extra="FDA label Rituxan (set_id b172773b-3905-4a1c-ad95-bab4b6126563, 2026-11-13)",
    ),
    _drug(
        did="DRG-OFATUMUMAB",
        inn_es="Ofatumumab",
        inn_en="Ofatumumab",
        dcb_pt="ofatumumabe",
        synonyms=["Arzerra", "anti-CD20 humano"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 humano anti-CD20",
        pages="pp. 2673-2674, 2685",
        priority="medium",
        indications=[
            "Leucemia linfocítica crónica (LLC) tras falla de fludarabina y alemtuzumab",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 completamente humano que reconoce un epítopo distinto en las asas "
            "extracelulares grande y pequeña de CD20, induciendo lisis potente de linfocitos B por CDC y ADCC (pp. 2673-2674)."
        ),
        bioavail="No aplica (infusión IV en esquema escalonado) (p. 2674)",
        half_life="Prolongada de clase IgG1 anti-CD20 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2674)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento mediado por diana CD20 (p. 2674).",
        elimination="Degradación reticuloendotelial (p. 2674).",
        adult_dosing=(
            "Esquema escalonado IV en LLC: dosis inicial de 300 mg el día 1, seguida luego de dosis más altas "
            "hasta 2 g por semana (Goodman 14e, p. 2674)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal formal en Goodman; vigilar biometría hemática y riesgo de lisis tumoral (p. 2674).",
        hepatic_adj="Contraindicado en infección activa por hepatitis B; vigilar función hepática en portadores de VHB (p. 2674).",
        preg_lact="Depleción fetal/neonatal de linfocitos B por paso transplacentario de IgG1; evitar en embarazo (p. 2674).",
    ),
    _drug(
        did="DRG-OBINUTUZUMAB",
        inn_es="Obinutuzumab",
        inn_en="Obinutuzumab",
        dcb_pt="obinutuzumabe",
        synonyms=["Gazyva", "anti-CD20 glucomanipulado"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 humanizado glucomanipulado anti-CD20",
        pages="pp. 2673-2674, 2685",
        priority="high",
        indications=[
            "Leucemia linfocítica crónica (LLC) y linfoma folicular en combinación con quimioterapia",
        ],
        moa=(
            "Derivado humanizado de anti-CD20 con glucosilación modificada de la región Fc (primer anticuerpo "
            "glucomanipulado aprobado por FDA) que potencia la unión a células efectoras inmunitarias, ADCC y CDC (pp. 2673-2674)."
        ),
        bioavail="No aplica (infusión IV exclusivamente; NO bolo)",
        half_life="Prolongada de clase IgG1 anti-CD20 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2674)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento mediado por células B CD20+ (p. 2674).",
        elimination="Degradación reticuloendotelial (p. 2674).",
        adult_dosing=(
            "Premedicar contra reacciones infusionales y lisis tumoral. LLC: 100 mg IV día 1 y 900 mg día 2, "
            "1000 mg días 8 y 15 del ciclo 1, luego 1000 mg día 1 de ciclos 2-6; LF: 1000 mg IV días 1, 8, 15 ciclo 1 "
            "y día 1 ciclos 2-6/8 (FDA label Gazyva, set_id df12ceb2-5b4b-4ab5-a317-2a36bf2a3cda, 2026-12-11)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal basal; prevenir síndrome de lisis tumoral en LLC/alta carga tumoral (p. 2674).",
        hepatic_adj="Cribado obligatorio de VHB por riesgo de reactivación de clase anti-CD20 (pp. 2674, 2685).",
        preg_lact="Riesgo de depleción neonatal de linfocitos B por IgG1 transplacentaria; evitar en embarazo (p. 2674).",
        bib_extra="FDA label Gazyva (set_id df12ceb2-5b4b-4ab5-a317-2a36bf2a3cda, 2026-12-11)",
    ),
    _drug(
        did="DRG-ALEMTUZUMAB",
        inn_es="Alemtuzumab",
        inn_en="Alemtuzumab",
        dcb_pt="alentuzumabe",
        synonyms=["Campath", "Lemtrada", "anti-CD52"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 humanizado anti-CD52",
        pages="pp. 2674-2675, 2685",
        priority="high",
        indications=[
            "Leucemia linfocítica crónica (LLC) de linfocitos B en monoterapia (incluida resistente a análogos de purina)",
            "Formas recidivantes de esclerosis múltiple (bajo marca e indicación diferenciada)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humanizado contra CD52 (expresado en linfocitos B y T, subgrupo de "
            "neutrófilos y mayoría de linfomas B/T); induce muerte celular intensa por ADCC y CDC (p. 2674)."
        ),
        bioavail="No aplica (infusión IV con escalado inicial y premedicación con difenhidramina y paracetamol) (p. 2674)",
        half_life="Inicial media 1 h; tras dosis múltiples se extiende a 12 días (equilibrio alrededor de semana 6) (p. 2674)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento no lineal dependiente de carga linfocitaria CD52+ (p. 2674).",
        elimination="Degradación reticuloendotelial (t1/2 12 días en estado estable) (p. 2674).",
        adult_dosing=(
            "30 mg/día IV tres veces por semana tras escalado progresivo inicial cada 2 días (premedicar con "
            "difenhidramina y paracetamol y dar profilaxis contra Pneumocystis y herpes durante y ≥2 meses después) "
            "(Goodman 14e, pp. 2674-2675)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal formal en Goodman; vigilar citopenias e infecciones oportunistas (pp. 2674-2675).",
        hepatic_adj="Vigilar hepatitis por reactivación viral (CMV) y función hepática (p. 2675).",
        preg_lact="Produce linfopenia profunda prolongada (CD4+ <200/µL hasta 1 año) y cruza la placenta; evitar en embarazo (p. 2675).",
    ),
    _drug(
        did="DRG-TAFASITAMAB",
        inn_es="Tafasitamab",
        inn_en="Tafasitamab",
        dcb_pt="tafasitamabe",
        synonyms=["Monjuvi", "tafasitamab-cxix"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal híbrido IgG1/2 anti-CD19 con Fc modificado",
        pages="p. 2675",
        priority="medium",
        indications=[
            "Linfoma difuso de linfocitos B grandes recidivante o resistente en combinación con lenalidomida",
        ],
        moa=(
            "Anticuerpo dirigido contra el antígeno superficial de linfocitos B CD19 con dominio Fc modificado "
            "(híbrido IgG1/2) para potenciar la citotoxicidad mediada por Fc (ADCC y ADCP) (p. 2675)."
        ),
        bioavail="No aplica (infusión IV exclusivamente)",
        half_life="Prolongada de clase IgG anti-CD19 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2675)",
        protein_binding="No aplicable (anticuerpo monoclonal ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas (pp. 2653, 2675).",
        elimination="Degradación reticuloendotelial (p. 2675).",
        adult_dosing=(
            "Premedicar antes de infusión. 12 mg/kg IV (ciclo 1 días 1, 4, 8, 15 y 22; ciclos 2-3 días 1, 8, 15 y 22; "
            "ciclo 4+ días 1 y 15 de ciclos de 28 días) con lenalidomida hasta 12 ciclos y luego monoterapia "
            "(FDA label MONJUVI, set_id ec13ac6b-bfde-4e84-907a-83bd69584d95, 2026-02-02)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (considerar ajuste de lenalidomida concomitante) (p. 2675).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2675).",
        preg_lact="Riesgo de depleción fetal de linfocitos B; además la combinación con lenalidomida es estrictamente teratogénica (p. 2675).",
        bib_extra="FDA label MONJUVI (set_id ec13ac6b-bfde-4e84-907a-83bd69584d95, 2026-02-02)",
    ),
    _drug(
        did="DRG-NAXITAMAB",
        inn_es="Naxitamab",
        inn_en="Naxitamab",
        dcb_pt="naxitamabe",
        synonyms=["Danyelza", "naxitamab-gqgk", "anti-GD2 humanizado"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 humanizado anti-GD2",
        pages="p. 2675",
        priority="medium",
        indications=[
            "Neuroblastoma recidivante o resistente en combinación con GM-CSF",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humanizado que se une al disialogangliósido GD2 sobreexpresado en "
            "células de neuroblastoma y células neuroectodérmicas del SNC, induciendo lisis por CDC y ADCC (p. 2675)."
        ),
        bioavail="No aplica (infusión IV exclusivamente)",
        half_life="Prolongada de clase IgG1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2675)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2675).",
        elimination="Degradación reticuloendotelial (p. 2675).",
        adult_dosing=(
            "3 mg/kg/día IV (máx. 150 mg/día) los días 1, 3 y 5 de cada ciclo cada 4 semanas en combinación con "
            "GM-CSF subcutáneo (FDA label DANYELZA, set_id b0f5ee96-369f-4cb9-a783-3bfa70fe8f90, 2026-08-07)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2675).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2675).",
        preg_lact="Potencial daño embriofetal por paso placentario de IgG1 y unión a GD2 neural; evitar en embarazo (p. 2675).",
        bib_extra="FDA label DANYELZA (set_id b0f5ee96-369f-4cb9-a783-3bfa70fe8f90, 2026-08-07)",
    ),
    _drug(
        did="DRG-DINUTUXIMAB",
        inn_es="Dinutuximab",
        inn_en="Dinutuximab",
        dcb_pt="dinutuximabe",
        synonyms=["Unituxin", "anti-GD2 quimérico"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 quimérico anti-GD2",
        pages="pp. 2675, 2685",
        priority="medium",
        indications=[
            "Neuroblastoma de alto riesgo en combinación con GM-CSF, IL-2 y ácido retinoico",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 quimérico humano/murino dirigido contra el disialogangliósido GD2; "
            "induce lisis antitumoral por CDC y ADCC con perfil de neurotoxicidad y dolor neuropático similar a naxitamab (pp. 2675, 2685)."
        ),
        bioavail="No aplica (infusión IV lenta durante 10-20 h)",
        half_life="Prolongada de clase IgG1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2675)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2675).",
        elimination="Degradación reticuloendotelial (p. 2675).",
        adult_dosing=(
            "Premedicar e hidratar antes de cada infusión. 17.5 mg/m²/día en infusión IV diluida durante 10-20 h "
            "por 4 días consecutivos hasta 5 ciclos (FDA label Unituxin, "
            "set_id d66bdf0d-9d65-45de-ae5b-a58617c27492, 2026-07-06)."
        ),
        dosing_source="FDA label",
        renal_adj="Verificar función renal adecuada antes de cada ciclo (FDA label Unituxin; p. 2675).",
        hepatic_adj="Verificar función hepática adecuada antes de cada ciclo (FDA label Unituxin; p. 2675).",
        preg_lact="Riesgo embriofetal y neurotoxicidad; además la coadministración con ácido retinoico es altamente teratogénica (p. 2675).",
        bib_extra="FDA label Unituxin (set_id d66bdf0d-9d65-45de-ae5b-a58617c27492, 2026-07-06)",
    ),
    _drug(
        did="DRG-DARATUMUMAB",
        inn_es="Daratumumab",
        inn_en="Daratumumab",
        dcb_pt="daratumumabe",
        synonyms=["Darzalex", "anti-CD38 humano"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 humano anti-CD38",
        pages="pp. 2675, 2685",
        priority="high",
        indications=[
            "Mieloma múltiple en combinación con lenalidomida o bortezomib y dexametasona (o monoterapia)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humano contra la glucoproteína transmembranaria CD38 sobreexpresada en "
            "células de mieloma múltiple; induce lisis tumoral mediante CDC y ADCC (p. 2675)."
        ),
        bioavail="No aplica (infusión IV exclusivamente en formulación Darzalex IV)",
        half_life="Prolongada de clase IgG1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2675)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento mediado por diana CD38 (p. 2675).",
        elimination="Degradación reticuloendotelial (p. 2675).",
        adult_dosing=(
            "Premedicar (corticoide, antipirético, antihistamínico) y administrar medicación posinfusión. "
            "16 mg/kg de peso corporal real por infusión IV según esquema semanal inicial y luego cada 2-4 semanas "
            "(FDA label DARZALEX, set_id a4d0efe9-5e54-467e-9eb4-56fa7d53b60b, 2026-11-10)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2675).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2675).",
        preg_lact="La IgG1 cruza la placenta y puede provocar depleción inmunitaria fetal; evitar en embarazo (p. 2675).",
        bib_extra="FDA label DARZALEX (set_id a4d0efe9-5e54-467e-9eb4-56fa7d53b60b, 2026-11-10)",
    ),
    _drug(
        did="DRG-ISATUXIMAB",
        inn_es="Isatuximab",
        inn_en="Isatuximab",
        dcb_pt="isatuximabe",
        synonyms=["Sarclisa", "isatuximab-irfc"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 quimérico anti-CD38",
        pages="p. 2675",
        priority="medium",
        indications=[
            "Mieloma múltiple en combinación con pomalidomida/carfilzomib/bortezomib-lenalidomida y dexametasona",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 quimérico humano/murino contra CD38 con mecanismo (CDC y ADCC) y "
            "perfil de efectos adversos similares a daratumumab (p. 2675)."
        ),
        bioavail="No aplica (infusión IV exclusivamente en Sarclisa IV)",
        half_life="Prolongada de clase IgG1 anti-CD38 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2675)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico y aclaramiento mediado por diana CD38 (p. 2675).",
        elimination="Degradación reticuloendotelial (p. 2675).",
        adult_dosing=(
            "Premedicar con dexametasona, paracetamol, antagonista H2 y difenhidramina. 10 mg/kg de peso real "
            "por infusión IV (semanal en ciclo 1, luego cada 2 semanas en regímenes combinados para mieloma múltiple) "
            "(FDA label Sarclisa, set_id a0473462-6f9d-4eca-a5bf-8620aea68e8a, 2026-07-07)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2675).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2675).",
        preg_lact="Potencial depleción inmune fetal por IgG1 transplacentaria; evitar en embarazo (p. 2675).",
        bib_extra="FDA label Sarclisa (set_id a0473462-6f9d-4eca-a5bf-8620aea68e8a, 2026-07-07)",
    ),
    _drug(
        did="DRG-ELOTUZUMAB",
        inn_es="Elotuzumab",
        inn_en="Elotuzumab",
        dcb_pt="elotuzumabe",
        synonyms=["Empliciti", "anti-SLAMF7", "anti-CD319"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 humanizado anti-SLAMF7 (CD319)",
        pages="pp. 2675, 2685",
        priority="medium",
        indications=[
            "Mieloma múltiple tras 1 a 3 tratamientos previos en combinación con lenalidomida y dexametasona (o pomalidomida/dexametasona)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humanizado dirigido contra SLAMF7 (CD319) en células de mieloma y "
            "linfocitos NK; induce lisis dependiente de ADCC y además estimula directamente la vía SLAMF7 en NK (p. 2675)."
        ),
        bioavail="No aplica (infusión IV con premedicación)",
        half_life="Prolongada de clase IgG1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2675)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2675).",
        elimination="Degradación reticuloendotelial (p. 2675).",
        adult_dosing=(
            "Premedicar con dexametasona, difenhidramina, ranitidina/H2 y paracetamol. 10 mg/kg IV semanalmente "
            "en ciclos 1-2 y luego 10 mg/kg cada 2 semanas con lenalidomida/dexametasona (o 20 mg/kg cada 4 semanas "
            "con pomalidomida/dexametasona) (FDA label EMPLICITI, set_id 80686b7e-f6f4-4154-b5c0-c846425e2d91, 2022-03-22)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2675).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2675).",
        preg_lact="Evitar en embarazo; se combina con lenalidomida/pomalidomida, estrictamente contraindicadas en gestación (p. 2675).",
        bib_extra="FDA label EMPLICITI (set_id 80686b7e-f6f4-4154-b5c0-c846425e2d91, 2022-03-22)",
    ),
    _drug(
        did="DRG-MOGAMULIZUMAB",
        inn_es="Mogamulizumab",
        inn_en="Mogamulizumab",
        dcb_pt="mogamulizumabe",
        synonyms=["Poteligeo", "mogamulizumab-kpkc", "anti-CCR4"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 humanizado anti-CCR4",
        pages="p. 2675",
        priority="medium",
        indications=[
            "Micosis fungoides y síndrome de Sézary recidivantes o resistentes al tratamiento (linfomas cutáneos de linfocitos T)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 humanizado dirigido contra el receptor de quimiocina CCR4 expresado en "
            "neoplasias de linfocitos T cutáneos, mediando depleción de linfocitos T malignos (p. 2675)."
        ),
        bioavail="No aplica (infusión IV en ≥60 min)",
        half_life="Prolongada de clase IgG1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2675)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2675).",
        elimination="Degradación reticuloendotelial (p. 2675).",
        adult_dosing=(
            "1 mg/kg IV en ≥60 min los días 1, 8, 15 y 22 del primer ciclo de 28 días, luego los días 1 y 15 "
            "de cada ciclo subsecuente (FDA label POTELIGEO, set_id e53960ab-42a1-40d1-9c7d-eb013fe7f18f, 2026-03-02)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2675).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2675).",
        preg_lact="Potencial riesgo embriofetal e inmunosupresión fetal por IgG1; evitar en embarazo (p. 2675).",
        bib_extra="FDA label POTELIGEO (set_id e53960ab-42a1-40d1-9c7d-eb013fe7f18f, 2026-03-02)",
    ),
    _drug(
        did="DRG-BLINATUMOMAB",
        inn_es="Blinatumomab",
        inn_en="Blinatumomab",
        dcb_pt="blinatumomabe",
        synonyms=["Blincyto", "BiTE CD19/CD3"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo biespecífico activador de linfocitos T (BiTE anti-CD19 y anti-CD3)",
        pages="pp. 2655, 2673, 2676, 2685",
        priority="critical",
        indications=[
            "Leucemia linfoblástica aguda (LLA) de precursores de linfocitos B recidivante/resistente o con enfermedad residual mínima (EMR+)",
        ],
        moa=(
            "Proteína de fusión biespecífica de 54 kDa compuesta por dominios scFv (VH/VL) anti-CD19 y anti-CD3 "
            "unidos por enlace peptídico; crea una sinapsis citotóxica directa entre linfocitos T CD3+ y blastos "
            "B CD19+ independiente del MHC, desencadenando lisis celular y liberación de citocinas (pp. 2673, 2676)."
        ),
        bioavail="No aplica (infusión IV continua mediante bomba de flujo constante)",
        half_life="Corta por su masa molecular de 54 kDa (exige infusión IV continua 28 días) (p. 2676)",
        protein_binding="No aplicable (proteína de fusión biespecífica scFv de 54 kDa) (p. 2676)",
        metabolism="Catabolismo proteolítico general; la liberación inicial de citocinas puede suprimir enzimas CYP450 (p. 2676).",
        elimination="Catabolismo proteico rápido; no depende de depuración hepática CYP (p. 2676).",
        adult_dosing=(
            "Premedicar con dexametasona/prednisona 1 h antes del ciclo e internar al inicio. Adultos ≥45 kg: "
            "28 mcg/día en infusión IV continua días 1-28 (EMR+ o consolidación) o 9 mcg/día días 1-7 y luego "
            "28 mcg/día días 8-28 (LLA-B R/R), seguidos de 14 días libres (FDA label BLINCYTO, "
            "set_id 38b482a8-960b-4591-9857-5031ecb830aa, 2026-04-14)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal en insuficiencia leve-moderada; vigilar toxicidad neurológica y CRS (p. 2676).",
        hepatic_adj="Sin ajuste hepático formal en Goodman; vigilar transaminasas durante CRS (p. 2676).",
        preg_lact="Puede atravesar la placenta y causar linfopenia B fetal; evitar durante el embarazo (p. 2676).",
        bib_extra="FDA label BLINCYTO (set_id 38b482a8-960b-4591-9857-5031ecb830aa, 2026-04-14)",
    ),
    _drug(
        did="DRG-AMIVANTAMAB",
        inn_es="Amivantamab",
        inn_en="Amivantamab",
        dcb_pt="amivantamabe",
        synonyms=["Rybrevant", "amivantamab-vmjw", "biespecífico EGFR/MET"],
        family_id="FAM-MAB-CITOLITICOS-ONCO",
        category="Anticuerpo monoclonal IgG1 biespecífico anti-EGFR y anti-MET",
        pages="p. 2676",
        priority="high",
        indications=[
            "NSCLC localmente avanzado o metastásico con mutaciones por inserción en el exón 20 de EGFR (o mutaciones EGFR en combinación)",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 biespecífico contra dominios extracelulares de EGFR y MET (c-MET); "
            "inhibe señalización dependiente de ligando, induce internalización de receptores y activa ADCC y "
            "trogocitosis mediada por macrófagos (p. 2676; Cap. 38 p. 1418)."
        ),
        bioavail="No aplica (infusión IV periférica en semanas 1-2 con dosis partida día 1 y día 2)",
        half_life="Prolongada de clase IgG1 (cifra exacta no especificada en Cap. 72) (pp. 2653, 2676)",
        protein_binding="No aplicable (anticuerpo monoclonal IgG1 biespecífico ~150 kDa) (p. 2653)",
        metabolism="Catabolismo proteolítico de inmunoglobulinas IgG1 (pp. 2653, 2676).",
        elimination="Degradación reticuloendotelial (p. 2676).",
        adult_dosing=(
            "Monoterapia o con lazertinib: <80 kg: 1050 mg IV; ≥80 kg: 1400 mg IV semanalmente semanas 1-5 "
            "(semana 1 dividida en días 1 y 2) y cada 2 semanas desde semana 7 (FDA label Rybrevant, "
            "set_id 1466c070-9f97-4fa4-a955-6a6b59981fb8, 2025-11-11)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2676).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2676).",
        preg_lact="Potencial daño embriofetal por bloqueo EGFR/MET y paso placentario de IgG1; evitar en embarazo (p. 2676).",
        bib_extra="Cap. 38 p. 1418; FDA label Rybrevant (set_id 1466c070-9f97-4fa4-a955-6a6b59981fb8, 2025-11-11)",
    ),
    # ------------------------------------------------------------------
    # SECCIÓN V: CONJUGADOS DE CITOTOXINA CON ANTICUERPOS O CITOCINAS (13)
    # ------------------------------------------------------------------
    _drug(
        did="DRG-GEMTUZUMAB-OZOGAMICINA",
        inn_es="Gemtuzumab ozogamicina",
        inn_en="Gemtuzumab ozogamicin",
        dcb_pt="gentuzumabe ozogamicina",
        synonyms=["Mylotarg", "anti-CD33 calicheamicina"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-CD33 con calicheamicina",
        pages="p. 2677",
        priority="high",
        indications=[
            "Leucemia mielocítica aguda (AML) positiva para CD33 (de novo o recidivante)",
        ],
        moa=(
            "Anticuerpo monoclonal humanizado anti-CD33 conjugado por residuos de lisina con 2-3 moléculas de "
            "calicheamicina (ozogamicina); tras endocitosis y escisión lisosomal, la toxina entra al núcleo, "
            "se une al surco menor del DNA y genera roturas bicatenarias letales (p. 2677)."
        ),
        bioavail="No aplica (infusión IV exclusivamente) (p. 2677)",
        half_life="Calicheamicina total 41 h, no conjugada 143 h; conjugado 64 h tras la segunda dosis (p. 2677)",
        protein_binding="Conjugado IgG-calicheamicina (~150 kDa); liberación intracelular en lisosoma (p. 2677)",
        metabolism="Escisión lisosomal hidrolítica/enzimática del enlace y degradación proteolítica del anticuerpo (p. 2677).",
        elimination="Aclaramiento mediado por células mieloides CD33+ y catabolismo proteico (p. 2677).",
        adult_dosing=(
            "9 mg/m² IV hasta por 3 dosis a intervalos de 2 semanas en AML recidivante CD33+ (Goodman 14e, p. 2677)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal formal en Goodman; vigilar lisis tumoral y mielosupresión (p. 2677).",
        hepatic_adj="Alto riesgo de daño hepatocelular (30-40%, hiperbilirrubinemia y transaminasas) y enfermedad venooclusiva hepática; vigilar hepatograma estrictamente (p. 2677).",
        preg_lact="Citotoxina que induce roturas bicatenarias de DNA; evitar estrictamente en embarazo y lactancia (p. 2677).",
        bib_extra="Cap. 38 Cuadro 38-2 p. 1419",
    ),
    _drug(
        did="DRG-ADO-TRASTUZUMAB-EMTANSINA",
        inn_es="Ado-trastuzumab emtansina",
        inn_en="Ado-trastuzumab emtansine",
        dcb_pt="trastuzumabe entansina",
        synonyms=["Kadcyla", "T-DM1", "trastuzumab emtansina"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-HER2 con maitansinoide DM1",
        pages="pp. 2677-2678",
        priority="critical",
        indications=[
            "Cáncer mamario positivo para HER2 (temprano residual tras neoadyuvancia o metastásico)",
        ],
        moa=(
            "Conjugado de trastuzumab unido mediante residuos de lisina al antimicrotúbulo DM1 (derivado de "
            "maitansina); tras endocitosis mediada por HER2 y proteólisis lisosomal, DM1 inhibe la polimerización "
            "de microtúbulos provocando paro mitótico y apoptosis (pp. 2677-2678)."
        ),
        bioavail="No aplica (infusión IV exclusivamente; NO usar dextrosa 5%; NO sustituir por trastuzumab)",
        half_life="Prolongada de clase ADC (días; cifra exacta no especificada en Cap. 72) (pp. 2653, 2677)",
        protein_binding="Conjugado IgG1-DM1; DM1 libre presenta alta unión plasmática y metabolismo CYP3A4/5",
        metabolism="Proteólisis lisosomal del anticuerpo con liberación de DM1; DM1 se metaboliza principalmente vía CYP3A4/5 (pp. 2677-2678).",
        elimination="Catabolismo proteico y eliminación biliar/fecal de metabolitos de DM1 (pp. 2677-2678).",
        adult_dosing=(
            "NO sustituir por trastuzumab ni trastuzumab deruxtecán. 3.6 mg/kg IV cada 3 semanas (no exceder "
            "3.6 mg/kg; hasta 14 ciclos en cáncer mamario temprano) (FDA label KADCYLA, "
            "set_id 23f3c1f4-0fc8-4804-a9e3-04cf25dd302e, 2026-10-15)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (pp. 2677-2678).",
        hepatic_adj="Hepatotoxicidad es un riesgo relevante adicional a la cardiotoxicidad; vigilar transaminasas y bilirrubina (p. 2678).",
        preg_lact="Teratogénico por bloqueo HER2 y citotoxina antimicrotúbulo DM1; contraindicado en embarazo (pp. 2660, 2678).",
        bib_extra="FDA label KADCYLA (set_id 23f3c1f4-0fc8-4804-a9e3-04cf25dd302e, 2026-10-15)",
    ),
    _drug(
        did="DRG-FAM-TRASTUZUMAB-DERUXTECAN",
        inn_es="Fam-trastuzumab deruxtecán",
        inn_en="Fam-trastuzumab deruxtecan",
        dcb_pt="trastuzumabe deruxtecana",
        synonyms=["Enhertu", "T-DXd", "trastuzumab deruxtecán"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-HER2 con inhibidor de topoisomerasa I",
        pages="p. 2678",
        priority="critical",
        indications=[
            "Cáncer mamario positivo para HER2 localmente avanzado o metastásico (y temprano)",
            "Adenocarcinoma gástrico localmente avanzado o metastásico positivo para HER2",
        ],
        moa=(
            "Anticuerpo anti-HER2 conjugado a través de residuos de cisteína bisagra con un derivado de "
            "camptotecina (DXd, inhibidor de topoisomerasa I) que induce daño al DNA y muerte tumoral con "
            "efecto colateral sobre células vecinas (pp. 2677-2678; Cap. 38 Cuadro 38-2 p. 1419)."
        ),
        bioavail="No aplica (infusión IV exclusivamente; NO usar NaCl 0.9%; NO sustituir por trastuzumab ni T-DM1)",
        half_life="Prolongada de clase ADC (cifra exacta no especificada en Cap. 72) (pp. 2653, 2678)",
        protein_binding="Conjugado IgG1-DXd; liberación intracelular de inhibidor de topoisomerasa I (p. 2678)",
        metabolism="Escisión lisosomal del enlace y metabolismo hepático CYP3A4 del cargamento DXd (p. 2678).",
        elimination="Catabolismo proteico y eliminación hepatobiliar de DXd (p. 2678).",
        adult_dosing=(
            "NO sustituir por trastuzumab ni T-DM1. Cáncer mamario HER2+: 5.4 mg/kg IV cada 3 semanas; cáncer "
            "gástrico HER2+: 6.4 mg/kg IV cada 3 semanas (FDA label Enhertu, "
            "set_id 7e67e73e-ddf4-4e4d-8b50-09d7514910b6, 2026-05-15)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman; vigilar neumonitis intersticial y FEVI (p. 2678).",
        hepatic_adj="Vigilar función hepática por eliminación hepatobiliar del cargamento DXd (p. 2678).",
        preg_lact="Teratogénico por bloqueo HER2 e inhibidor de topoisomerasa I; evitar en embarazo (p. 2678).",
        bib_extra="Cap. 38 Cuadro 38-2 p. 1419; FDA label Enhertu (set_id 7e67e73e-ddf4-4e4d-8b50-09d7514910b6, 2026-05-15)",
    ),
    _drug(
        did="DRG-INOTUZUMAB-OZOGAMICINA",
        inn_es="Inotuzumab ozogamicina",
        inn_en="Inotuzumab ozogamicin",
        dcb_pt="inotuzumabe ozogamicina",
        synonyms=["Besponsa", "anti-CD22 calicheamicina"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-CD22 con calicheamicina",
        pages="p. 2678",
        priority="high",
        indications=[
            "Leucemia linfoblástica aguda (ALL) de precursores B CD22+ recidivante o resistente",
        ],
        moa=(
            "Anticuerpo monoclonal humanizado anti-CD22 conjugado por residuos de lisina con ozogamicina "
            "(derivado de calicheamicina); tras internalización y escisión hidrolítica produce roturas de doble "
            "cadena en el DNA y apoptosis (p. 2678)."
        ),
        bioavail="No aplica (infusión IV con premedicación: corticoide, antipirético y antihistamínico)",
        half_life="Prolongada de clase ADC con calicheamicina (cifra exacta no especificada en Cap. 72) (pp. 2677-2678)",
        protein_binding="Conjugado IgG4-calicheamicina (p. 2678)",
        metabolism="Escisión hidrolítica intracelular de ozogamicina y catabolismo del anticuerpo (p. 2678).",
        elimination="Catabolismo proteico y aclaramiento mediado por células CD22+ (p. 2678).",
        adult_dosing=(
            "Premedicar con corticoide, antipirético y antihistamínico. Ciclo 1 (21 días): 0.8 mg/m² IV día 1, "
            "0.5 mg/m² IV día 8 y 0.5 mg/m² IV día 15 (FDA label Besponsa, "
            "set_id cc7014b1-c775-411d-b374-8113248b4077, 2026-02-06)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal en Goodman; vigilar citopenias y síndrome de lisis tumoral (p. 2678).",
        hepatic_adj="Alto riesgo de hepatotoxicidad y enfermedad hepática venooclusiva grave (especialmente pre-trasplante); vigilar hepatograma (p. 2678).",
        preg_lact="Citotoxina genotóxica (roturas de DNA bicatenario); contraindicado en embarazo y lactancia (p. 2678).",
        bib_extra="Cap. 38 Cuadro 38-2 p. 1419; FDA label Besponsa (set_id cc7014b1-c775-411d-b374-8113248b4077, 2026-02-06)",
    ),
    _drug(
        did="DRG-BRENTUXIMAB-VEDOTINA",
        inn_es="Brentuximab vedotina",
        inn_en="Brentuximab vedotin",
        dcb_pt="brentuximabe vedotina",
        synonyms=["Adcetris", "anti-CD30 MMAE"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-CD30 con MMAE",
        pages="p. 2678",
        priority="high",
        indications=[
            "Linfoma de Hodgkin clásico y linfoma anaplásico de células grandes CD30+",
        ],
        moa=(
            "Anticuerpo monoclonal IgG1 anti-CD30 unido a monometil auristatina E (MMAE); tras internalización "
            "y división proteolítica, MMAE desorganiza la red de microtúbulos provocando paro del ciclo celular y apoptosis (p. 2678)."
        ),
        bioavail="No aplica (infusión IV en 30 min)",
        half_life="Prolongada de clase ADC con MMAE (cifra exacta no especificada en Cap. 72) (p. 2678)",
        protein_binding="Conjugado IgG1-MMAE; liberación intracelular de MMAE (p. 2678)",
        metabolism="División proteolítica intracelular; MMAE se metaboliza mayoritariamente por CYP3A4 (sujeto a inhibidores e inductores CYP3A4 como rifampicina) (p. 2678).",
        elimination="Metabolismo hepático CYP3A4 de MMAE y excreción biliar/fecal (p. 2678).",
        adult_dosing=(
            "Monoterapia adulta: 1.8 mg/kg IV (máx. 180 mg) en 30 min cada 3 semanas; en combinación con "
            "quimioterapia (LH estadio III/IV): 1.2 mg/kg IV (máx. 120 mg) cada 2 semanas hasta 12 dosis "
            "(FDA label ADCETRIS, set_id 3904f8dd-1aef-3490-e48f-bd55f32ed67f, 2025-11-11)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste en insuficiencia renal leve-moderada; evitar o reducir en insuficiencia renal grave por aumento de exposición a MMAE (p. 2678).",
        hepatic_adj="Evitar o reducir dosis en insuficiencia hepática moderada-grave por aclaramiento hepático CYP3A4 de MMAE (p. 2678).",
        preg_lact="MMAE es antimitótico embriotóxico/teratogénico; contraindicado en embarazo (p. 2678).",
        bib_extra="Cap. 38 Cuadro 38-2 p. 1419; FDA label ADCETRIS (set_id 3904f8dd-1aef-3490-e48f-bd55f32ed67f, 2025-11-11)",
    ),
    _drug(
        did="DRG-BELANTAMAB-MAFODOTINA",
        inn_es="Belantamab mafodotina",
        inn_en="Belantamab mafodotin",
        dcb_pt="belantamabe mafodotina",
        synonyms=["Blenrep", "anti-BCMA MMAF"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-BCMA con MMAF",
        pages="p. 2678",
        priority="medium",
        indications=[
            "Mieloma múltiple recidivante o resistente al tratamiento (con evaluación oftalmológica seriada obligatoria)",
        ],
        moa=(
            "Anticuerpo IgG1 humanizado dirigido contra BCMA conjugado por residuos de cisteína con monometil "
            "auristatina F (MMAF); tras internalización, MMAF se une a tubulina, rompe microtúbulos y causa muerte celular (p. 2678)."
        ),
        bioavail="No aplica (infusión IV en 30 min cada 3 semanas)",
        half_life="Prolongada de clase ADC (cifra exacta no especificada en Cap. 72) (p. 2678)",
        protein_binding="Conjugado IgG1-MMAF (p. 2678)",
        metabolism="Catabolismo proteolítico intracelular con liberación de cys-mcMMAF (p. 2678).",
        elimination="Degradación proteolítica y eliminación hepatobiliar/renal de metabolitos de MMAF (p. 2678).",
        adult_dosing=(
            "2.5 mg/kg IV en 30 min cada 3 semanas (en combinación con bortezomib y dexametasona × 8 ciclos, "
            "seguido de 2.5 mg/kg cada 3 semanas en monoterapia; exige examen con lámpara de hendidura y agudeza "
            "visual) (FDA label Blenrep, set_id aef7c34c-fef8-407c-99c0-a68aded53c60, 2025-10-23)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste en insuficiencia renal leve-moderada en Goodman; vigilar toxicidad corneal y hematológica (p. 2678).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2678).",
        preg_lact="Citotoxina antimitótica MMAF potencialmente teratogénica; evitar en embarazo (p. 2678).",
        bib_extra="Cap. 38 Cuadro 38-2 p. 1419; FDA label Blenrep (set_id aef7c34c-fef8-407c-99c0-a68aded53c60, 2025-10-23)",
    ),
    _drug(
        did="DRG-POLATUZUMAB-VEDOTINA",
        inn_es="Polatuzumab vedotina",
        inn_en="Polatuzumab vedotin",
        dcb_pt="polatuzumabe vedotina",
        synonyms=["Polivy", "anti-CD79b MMAE"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-CD79b con MMAE",
        pages="p. 2678",
        priority="high",
        indications=[
            "Linfoma difuso de linfocitos B grandes (DLBCL) recidivante/resistente (con bendamustina y rituximab) o no tratado",
        ],
        moa=(
            "Anticuerpo monoclonal dirigido contra CD79b de linfocitos B conjugado por residuos de cisteína "
            "con el antimitótico MMAE; libera MMAE intracelularmente provocando paro mitótico y apoptosis (p. 2678)."
        ),
        bioavail="No aplica (infusión IV cada 21 días)",
        half_life="Prolongada de clase ADC con MMAE (cifra exacta no especificada en Cap. 72) (p. 2678)",
        protein_binding="Conjugado IgG1-MMAE (p. 2678)",
        metabolism="Escisión intracelular y metabolismo hepático CYP3A4 de MMAE (p. 2678).",
        elimination="Catabolismo proteico y aclaramiento hepático CYP3A4 de MMAE (p. 2678).",
        adult_dosing=(
            "Premedicar con antihistamínico y antipirético. 1.8 mg/kg IV cada 21 días por 6 ciclos (primera "
            "infusión en 90 min, subsecuentes en 30 min si se tolera) (FDA label POLIVY, "
            "set_id 20a16ab2-f338-4abb-9dcd-254bd949a2bc, 2026-08-24)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en insuficiencia leve-moderada (p. 2678).",
        hepatic_adj="Evitar en insuficiencia hepática moderada o grave por acumulación de MMAE metabolizada vía CYP3A4 (p. 2678).",
        preg_lact="MMAE causa toxicidad embriofetal y teratogenicidad; evitar en embarazo (p. 2678).",
        bib_extra="Cap. 38 Cuadro 38-2 p. 1419; FDA label POLIVY (set_id 20a16ab2-f338-4abb-9dcd-254bd949a2bc, 2026-08-24)",
    ),
    _drug(
        did="DRG-ENFORTUMAB-VEDOTINA",
        inn_es="Enfortumab vedotina",
        inn_en="Enfortumab vedotin",
        dcb_pt="enfortumabe vedotina",
        synonyms=["Padcev", "anti-Nectin-4 MMAE"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-Nectin-4 con MMAE",
        pages="p. 2678",
        priority="high",
        indications=[
            "Carcinoma urotelial localmente avanzado o metastásico (monoterapia o con pembrolizumab)",
        ],
        moa=(
            "Anticuerpo monoclonal dirigido contra Nectin-4 conjugado mediante residuos de cisteína con el "
            "antimitótico MMAE, que altera la red de microtúbulos e induce apoptosis tumoral (p. 2678)."
        ),
        bioavail="No aplica (infusión IV en 30 min)",
        half_life="Prolongada de clase ADC con MMAE (cifra exacta no especificada en Cap. 72) (p. 2678)",
        protein_binding="Conjugado IgG1-MMAE (p. 2678)",
        metabolism="Escisión proteolítica intracelular y metabolismo hepático CYP3A4 de MMAE (p. 2678).",
        elimination="Catabolismo proteico y metabolismo hepático CYP3A4 de MMAE (p. 2678).",
        adult_dosing=(
            "1.25 mg/kg IV (máx. 125 mg) en 30 min días 1, 8 y 15 de ciclos de 28 días en monoterapia (o días 1 y 8 "
            "de ciclos de 21 días en combinación con pembrolizumab) (FDA label PADCEV, "
            "set_id b5631d3e-4604-4363-8f20-11dfc5a4a8ed, 2026-08-04)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en insuficiencia leve-moderada (p. 2678).",
        hepatic_adj="Evitar en insuficiencia hepática moderada o grave por aumento de exposición a MMAE vía CYP3A4 (p. 2678).",
        preg_lact="MMAE es teratogénico y embriotóxico; evitar en embarazo (p. 2678).",
        bib_extra="Cap. 38 Cuadro 38-2 p. 1419; FDA label PADCEV (set_id b5631d3e-4604-4363-8f20-11dfc5a4a8ed, 2026-08-04)",
    ),
    _drug(
        did="DRG-SACITUZUMAB-GOVITECAN",
        inn_es="Sacituzumab govitecán",
        inn_en="Sacituzumab govitecan",
        dcb_pt="sacituzumabe govitecana",
        synonyms=["Trodelvy", "anti-Trop-2 SN-38"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado anticuerpo-fármaco (ADC) anti-Trop-2 con SN-38 (camptotecina)",
        pages="pp. 2678-2679",
        priority="high",
        indications=[
            "Cáncer mamario metastásico triple negativo y carcinoma urotelial metastásico",
        ],
        moa=(
            "Anticuerpo monoclonal contra Trop-2 conjugado por cisteínas bisagra con SN-38 (derivado activo "
            "de camptotecina, inhibidor de topoisomerasa I) que induce daño al DNA y muerte celular tumoral "
            "(pp. 2678-2679; Cap. 38 Cuadro 38-2 p. 1419)."
        ),
        bioavail="No aplica (infusión IV exclusivamente; NO sustituir ni combinar con irinotecán)",
        half_life="Prolongada de clase ADC; liberación sistémica e intratumoral de SN-38 (pp. 2678-2679)",
        protein_binding="Conjugado IgG1-SN-38 (pp. 2678-2679)",
        metabolism="Hidrólisis del enlace y glucuronidación de SN-38 por UGT1A1 (mayor toxicidad en homocigotos UGT1A1*28) (pp. 2678-2679).",
        elimination="Catabolismo proteico del anticuerpo y eliminación biliar de SN-38/SN-38G (pp. 2678-2679).",
        adult_dosing=(
            "NO sustituir ni combinar con fármacos con irinotecán/SN-38. 10 mg/kg IV días 1 y 8 de ciclos de "
            "21 días con premedicación antiemética y antiinfusional (FDA label TRODELVY, "
            "set_id 57a597d2-03f0-472e-b148-016d7169169d, 2026-12-09)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal en Goodman; hidratar y controlar diarrea grave para prevenir IRA prerrenal (p. 2679).",
        hepatic_adj="Vigilar bilirrubina y toxicidad en insuficiencia hepática o genotipo UGT1A1*28/*28 (pp. 2678-2679).",
        preg_lact="SN-38 es genotóxico y teratogénico; contraindicado en embarazo (pp. 2678-2679).",
        bib_extra="Cap. 38 Cuadro 38-2 p. 1419; FDA label TRODELVY (set_id 57a597d2-03f0-472e-b148-016d7169169d, 2026-12-09)",
    ),
    _drug(
        did="DRG-MOXETUMOMAB-PASUDOTOX",
        inn_es="Moxetumomab pasudotox",
        inn_en="Moxetumomab pasudotox",
        dcb_pt="moxetumomabe pasudotox",
        synonyms=["Lumoxiti", "moxetumomab pasudotox-tdfk"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Inmunotoxina anti-CD22 fusionada con exotoxina A de Pseudomonas (retirado)",
        pages="p. 2679",
        priority="low",
        indications=[
            "Tricoleucemia recidivante o resistente al tratamiento (citado en Goodman 14e; discontinuado en EE. UU.)",
        ],
        moa=(
            "Fragmento Fv de anticuerpo anti-CD22 fusionado con forma truncada de 38 kDa de exotoxina A de "
            "Pseudomonas; al internalizarse inhibe la síntesis proteica por ADP-ribosilación del factor de "
            "elongación 2 (EF-2) causando muerte celular (p. 2679; Cap. 38 p. 1419)."
        ),
        bioavail="No aplica (administración IV)",
        half_life="Corta por formato fragmento Fv-toxina (cifra exacta no especificada en Cap. 72) (p. 2679)",
        protein_binding="No aplicable (inmunotoxina recombinante) (p. 2679)",
        metabolism="Catabolismo proteolítico tras internalización en células CD22+ (p. 2679).",
        elimination="Degradación proteica celular (p. 2679).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste en Goodman; vigilar síndrome hemolítico urémico y fuga capilar (p. 2679).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2679).",
        preg_lact="Potencial toxicidad embriofetal por inhibición de síntesis proteica; evitar en embarazo (p. 2679).",
        bib_extra="Cap. 38 p. 1419",
    ),
    _drug(
        did="DRG-TOSITUMOMAB-I131",
        inn_es="Tositumomab y yodo-131 tositumomab",
        inn_en="Tositumomab and iodine I-131 tositumomab",
        dcb_pt="tositumomabe",
        synonyms=["Bexxar", "131I-tositumomab"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Radioinmunoconjugado murino anti-CD20 marcado con 131I (discontinuado)",
        pages="p. 2679",
        priority="low",
        indications=[
            "Linfoma no Hodgkin CD20+ recidivante (uso limitado por toxicidad y radiación; discontinuado comercialmente)",
        ],
        moa=(
            "Anticuerpo monoclonal murino anti-CD20 conjugado con yodo-131 (emisor β/γ); dirige radiación "
            "ionizante a linfomas B CD20+, pero libera 131I libre y 131I-tirosina en sangre con riesgo radiológico "
            "para contactos (p. 2679)."
        ),
        bioavail="No aplica (administración IV bajo protocolo de medicina nuclear)",
        half_life="Determinada por decaimiento de 131I y aclaramiento murino (cifra exacta no especificada en Cap. 72) (p. 2679)",
        protein_binding="Conjugado IgG2a murino-131I; libera yodo-131 libre en circulación (p. 2679)",
        metabolism="Desyodación in vivo y catabolismo proteolítico del anticuerpo murino (p. 2679).",
        elimination="Excreción urinaria de 131I libre y decaimiento radiactivo (p. 2679).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Excreción urinaria de 131I exige evaluación dosimétrica; mielosupresión y leucemias secundarias (p. 2679).",
        hepatic_adj="Evaluación dosimétrica especializada; sin ajuste numérico en Goodman (p. 2679).",
        preg_lact="Radiación ionizante (131I) estrictamente contraindicada en embarazo y lactancia (p. 2679).",
    ),
    _drug(
        did="DRG-IBRITUMOMAB-TIUXETAN",
        inn_es="Ibritumomab tiuxetán",
        inn_en="Ibritumomab tiuxetan",
        dcb_pt="ibritumomabe tiuxetana",
        synonyms=["Zevalin", "90Y-ibritumomab"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Radioinmunoconjugado murino anti-CD20 marcado con itrio-90 (90Y)",
        pages="p. 2679",
        priority="low",
        indications=[
            "Linfoma no Hodgkin folicular o de células B CD20+ recidivante o consolidación (uso restringido por mielotoxicidad)",
        ],
        moa=(
            "Anticuerpo monoclonal murino anti-CD20 conjugado con el emisor β puro 90Y (itrio-90), de mayor "
            "energía y longitud de trayecto que 131I; permanece conjugado tras endocitosis permitiendo uso "
            "ambulatorio más seguro, pero provoca mielosupresión grave y riesgo de leucemia secundaria (p. 2679)."
        ),
        bioavail="No aplica (administración IV por medicina nuclear tras pretratamiento con rituximab)",
        half_life="Semivida corta del emisor β 90Y (permanece conjugado tras endocitosis) (p. 2679)",
        protein_binding="Conjugado IgG1 murino-90Y estable in vivo (p. 2679)",
        metabolism="Catabolismo proteolítico tras unión a CD20; 90Y permanece quelado por tiuxetán (p. 2679).",
        elimination="Decaimiento radiactivo β puro y mínima excreción urinaria (p. 2679).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal estándar; contraindicado si plaquetas <100000/mm³ o infiltración medular ≥25% (p. 2679).",
        hepatic_adj="Evaluar reserva medular y hepática antes de radioinmunoterapia (p. 2679).",
        preg_lact="Radiación ionizante (90Y) estrictamente contraindicada en embarazo y lactancia (p. 2679).",
    ),
    _drug(
        did="DRG-TAGRAXOFUSP",
        inn_es="Tagraxofusp",
        inn_en="Tagraxofusp",
        dcb_pt="tagraxofuspe",
        synonyms=["Elzonris", "tagraxofusp-erzs", "IL-3 toxina diftérica"],
        family_id="FAM-CONJUGADOS-ADC-INMUNOTOXINAS",
        category="Conjugado citocina-citotoxina (IL-3 humana + toxina diftérica truncada, anti-CD123)",
        pages="p. 2679",
        priority="high",
        indications=[
            "Neoplasia de células dendríticas plasmacitoides blásticas (BPDCN) con sobreexpresión de CD123",
        ],
        moa=(
            "Proteína de fusión recombinante de interleucina-3 humana con toxina diftérica truncada dirigida al "
            "receptor de IL-3 (CD123); inhibe la síntesis proteica intracelular causando muerte celular tumoral (p. 2679)."
        ),
        bioavail="No aplica (infusión IV en 15 min, primer ciclo hospitalizado)",
        half_life="Corta de proteína de fusión citocina-toxina (cifra exacta no especificada en Cap. 72) (p. 2679)",
        protein_binding="No aplicable (proteína de fusión recombinante) (p. 2679)",
        metabolism="Catabolismo proteolítico tras endocitosis mediada por receptor CD123 (p. 2679).",
        elimination="Degradación proteica celular (p. 2679).",
        adult_dosing=(
            "Premedicar con antihistamínico H1, paracetamol, corticoide y antagonista H2; administrar primer "
            "ciclo en hospitalización. 12 mcg/kg IV en 15 min una vez al día los días 1 a 5 de ciclos de 21 días "
            "(FDA label Elzonris, set_id 80eb1080-fe20-4af0-b2a5-a67999923fa8, 2024-12-09)."
        ),
        dosing_source="FDA label",
        renal_adj="Vigilar creatinina, peso y albúmina diariamente por riesgo mortal de síndrome de fuga capilar (p. 2679).",
        hepatic_adj="Vigilar transaminasas y albúmina sérica antes de cada dosis (p. 2679).",
        preg_lact="Potencial daño embriofetal por toxina diftérica y fuga capilar; evitar en embarazo (p. 2679).",
        bib_extra="Cap. 38 p. 1419; FDA label Elzonris (set_id 80eb1080-fe20-4af0-b2a5-a67999923fa8, 2024-12-09)",
    ),
    # ------------------------------------------------------------------
    # SECCIÓN VI: TRATAMIENTO CELULAR Y VACUNAS (8)
    # ------------------------------------------------------------------
    _drug(
        did="DRG-TISAGENLECLEUCEL",
        inn_es="Tisagenlecleucel",
        inn_en="Tisagenlecleucel",
        dcb_pt="tisagenlecleucel",
        synonyms=["Kymriah", "CTL019", "CAR-T anti-CD19"],
        family_id="FAM-TERAPIAS-CELULARES-CAR-T",
        category="Terapia celular autóloga con linfocitos T CAR anti-CD19 (4-1BB/CD3ζ)",
        pages="pp. 2655, 2680-2681",
        priority="critical",
        indications=[
            "Leucemia linfoblástica aguda (ALL) de linfocitos B recidivante (≥2 recaídas) o resistente y LNH B (NO linfoma primario del SNC)",
        ],
        moa=(
            "Linfocitos T autólogos transducidos para expresar un CAR anti-CD19 compuesto por scFv murino "
            "fusionado a dominios intracelulares 4-1BB (CD137, expansión/supervivencia) y CD3ζ (activación "
            "citotóxica independiente del MHC) (pp. 2680-2681)."
        ),
        bioavail="No aplica (infusión IV autóloga única sin filtro leucorreductor tras linfodepleción)",
        half_life="Expansión y persistencia celular in vivo de meses a años (no farmacocinética clásica) (pp. 2680-2681)",
        protein_binding="No aplicable (terapia celular viva autóloga) (p. 2680)",
        metabolism="Expansión clonal y contracción fisiológica de linfocitos T autólogos modificados (pp. 2680-2681).",
        elimination="Decaimiento natural de la población celular T CAR in vivo (p. 2681).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Evaluar función orgánica antes de linfodepleción; el síndrome de liberación de citocinas puede causar IRA (p. 2681).",
        hepatic_adj="Evaluar función hepática basal; CRS grave puede producir disfunción hepática transitoria (p. 2681).",
        preg_lact="No recomendada en embarazo por riesgo de aplasia B fetal y toxicidad de linfodepleción (pp. 2680-2681).",
    ),
    _drug(
        did="DRG-LISOCABTAGENE-MARALEUCEL",
        inn_es="Lisocabtagene maraleucel",
        inn_en="Lisocabtagene maraleucel",
        dcb_pt="lisocabtageno maraleucel",
        synonyms=["Breyanzi", "liso-cel", "CAR-T anti-CD19"],
        family_id="FAM-TERAPIAS-CELULARES-CAR-T",
        category="Terapia celular autóloga con linfocitos T CAR anti-CD19",
        pages="p. 2681",
        priority="high",
        indications=[
            "Linfoma no Hodgkin de linfocitos B recidivante o resistente (NO aprobado para linfoma primario del SNC)",
        ],
        moa=(
            "Inmunoterapia autóloga de linfocitos T CAR dirigidos contra CD19 que media citólisis tumoral "
            "independiente del MHC con riesgos de síndrome de liberación de citocinas y neurotoxicidad (pp. 2680-2681)."
        ),
        bioavail="No aplica (infusión IV autóloga única sin filtro leucorreductor)",
        half_life="Expansión y persistencia celular in vivo (no farmacocinética clásica) (pp. 2680-2681)",
        protein_binding="No aplicable (terapia celular viva autóloga) (p. 2680)",
        metabolism="Proliferación y persistencia in vivo de linfocitos T modificados (p. 2681).",
        elimination="Contracción inmunitaria fisiológica de la población celular CAR-T (p. 2681).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Evaluar función renal antes de linfodepleción y monitorizar durante CRS (p. 2681).",
        hepatic_adj="Evaluar función hepática basal y monitorizar durante CRS (p. 2681).",
        preg_lact="Evitar en embarazo por riesgo de toxicidad fetal y quimioterapia linfodepletora (p. 2681).",
    ),
    _drug(
        did="DRG-BREXUCABTAGENE-AUTOLEUCEL",
        inn_es="Brexucabtagene autoleucel",
        inn_en="Brexucabtagene autoleucel",
        dcb_pt="brexucabtageno autoleucel",
        synonyms=["Tecartus", "brexu-cel", "CAR-T anti-CD19"],
        family_id="FAM-TERAPIAS-CELULARES-CAR-T",
        category="Terapia celular autóloga con linfocitos T CAR anti-CD19",
        pages="p. 2681",
        priority="high",
        indications=[
            "Linfoma de células del manto y ALL de precursores B recidivante/resistente (NO linfoma primario del SNC)",
        ],
        moa=(
            "Inmunoterapia autóloga de linfocitos T CAR dirigidos contra CD19 que induce citólisis directa "
            "independiente del MHC y conlleva riesgo vital de síndrome de liberación de citocinas y neurotoxicidad (pp. 2680-2681)."
        ),
        bioavail="No aplica (infusión IV autóloga única sin filtro leucorreductor)",
        half_life="Expansión y persistencia celular in vivo (no farmacocinética clásica) (pp. 2680-2681)",
        protein_binding="No aplicable (terapia celular viva autóloga) (p. 2680)",
        metabolism="Expansión clonal in vivo de linfocitos T CAR (p. 2681).",
        elimination="Contracción celular fisiológica in vivo (p. 2681).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Evaluar función renal antes de linfodepleción (ciclofosfamida/fludarabina) y durante CRS (p. 2681).",
        hepatic_adj="Evaluar función hepática basal y monitorizar durante CRS (p. 2681).",
        preg_lact="Evitar en embarazo por quimioterapia linfodepletora y riesgo de aplasia B fetal (p. 2681).",
    ),
    _drug(
        did="DRG-AXICABTAGENE-CILOLEUCEL",
        inn_es="Axicabtagene ciloleucel",
        inn_en="Axicabtagene ciloleucel",
        dcb_pt="axicabtageno ciloleucel",
        synonyms=["Yescarta", "axi-cel", "CAR-T anti-CD19"],
        family_id="FAM-TERAPIAS-CELULARES-CAR-T",
        category="Terapia celular autóloga con linfocitos T CAR anti-CD19",
        pages="p. 2681",
        priority="high",
        indications=[
            "Linfoma no Hodgkin de linfocitos B grandes y folicular recidivante/resistente (NO linfoma primario del SNC)",
        ],
        moa=(
            "Inmunoterapia autóloga de linfocitos T CAR anti-CD19 que activa citólisis antitumoral independiente "
            "del MHC, asociada a síndrome de liberación de citocinas y neurotoxicidad tratables con tocilizumab y corticoides (pp. 2680-2681)."
        ),
        bioavail="No aplica (infusión IV autóloga única sin filtro leucorreductor)",
        half_life="Expansión y persistencia celular in vivo (no farmacocinética clásica) (pp. 2680-2681)",
        protein_binding="No aplicable (terapia celular viva autóloga) (p. 2680)",
        metabolism="Expansión clonal y persistencia in vivo de linfocitos T CAR (p. 2681).",
        elimination="Contracción inmunitaria fisiológica (p. 2681).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Evaluar función renal antes de linfodepleción y monitorizar durante CRS (p. 2681).",
        hepatic_adj="Evaluar función hepática basal y durante CRS (p. 2681).",
        preg_lact="Evitar en embarazo por linfodepleción y potencial cruce placentario de células T CAR (p. 2681).",
    ),
    _drug(
        did="DRG-IDECABTAGENE-VICLEUCEL",
        inn_es="Idecabtagene vicleucel",
        inn_en="Idecabtagene vicleucel",
        dcb_pt="idecabtageno vicleucel",
        synonyms=["Abecma", "ide-cel", "CAR-T anti-BCMA"],
        family_id="FAM-TERAPIAS-CELULARES-CAR-T",
        category="Terapia celular autóloga con linfocitos T CAR anti-BCMA",
        pages="p. 2681",
        priority="high",
        indications=[
            "Mieloma múltiple recidivante o resistente al tratamiento",
        ],
        moa=(
            "Inmunoterapia celular autóloga de linfocitos T CAR dirigidos contra el antígeno de maduración "
            "de linfocitos B (BCMA) expresado en células de mieloma múltiple (p. 2681)."
        ),
        bioavail="No aplica (infusión IV autóloga única sin filtro leucorreductor tras linfodepleción)",
        half_life="Expansión y persistencia celular in vivo (no farmacocinética clásica) (p. 2681)",
        protein_binding="No aplicable (terapia celular viva autóloga) (p. 2681)",
        metabolism="Expansión clonal in vivo de linfocitos T CAR anti-BCMA (p. 2681).",
        elimination="Contracción fisiológica de linfocitos T CAR in vivo (p. 2681).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Evaluar función renal antes de linfodepleción (fludarabina/ciclofosfamida) y durante CRS (p. 2681).",
        hepatic_adj="Evaluar función hepática basal y monitorizar durante CRS (p. 2681).",
        preg_lact="Evitar en embarazo por quimioterapia linfodepletora y riesgo fetal inmunológico (p. 2681).",
    ),
    _drug(
        did="DRG-SIPULEUCEL-T",
        inn_es="Sipuleucel-T",
        inn_en="Sipuleucel-T",
        dcb_pt="sipuleucel-T",
        synonyms=["Provenge", "vacuna celular PAP-GM-CSF"],
        family_id="FAM-TERAPIAS-CELULARES-CAR-T",
        category="Inmunoterapia celular adoptiva autóloga dirigida contra PAP",
        pages="p. 2681",
        priority="low",
        indications=[
            "Cáncer prostático metastásico resistente a hormonas con síntomas mínimos",
        ],
        moa=(
            "Células mononucleares de sangre periférica autólogas aisladas por leucoféresis y expuestas ex vivo "
            "a la proteína de fusión recombinante PAP-GM-CSF; las APC procesan fosfatasa ácida prostática (PAP) "
            "y activan respuesta de linfocitos T contra el tumor prostático (p. 2681)."
        ),
        bioavail="No aplica (3 infusiones IV autólogas separadas cada 2 semanas sin filtro celular) (p. 2681)",
        half_life="Respuesta inmunitaria celular persistente (no farmacocinética clásica) (p. 2681)",
        protein_binding="No aplicable (terapia celular viva autóloga) (p. 2681)",
        metabolism="Activación inmunológica mediada por células presentadoras de antígeno autólogas (p. 2681).",
        elimination="Recambio fisiológico de células inmunes autólogas infundidas (p. 2681).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal específico en Goodman; premedicar con paracetamol y antihistamínico (p. 2681).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2681).",
        preg_lact="No aplica (indicación exclusiva en cáncer prostático en varones adultos) (p. 2681).",
    ),
    _drug(
        did="DRG-LIFILEUCEL",
        inn_es="Lifileucel",
        inn_en="Lifileucel",
        dcb_pt="lifileucel",
        synonyms=["Amtagvi", "TIL autólogos"],
        family_id="FAM-TERAPIAS-CELULARES-CAR-T",
        category="Terapia celular adoptiva con linfocitos infiltrantes de tumor (TIL) autólogos",
        pages="p. 2681",
        priority="medium",
        indications=[
            "Melanoma avanzado irresecable o metastásico tras progresión (citado en estudios combinados con checkpoint/IL-2 en Goodman 14e)",
        ],
        moa=(
            "Tratamiento celular adoptivo basado en linfocitos infiltrantes de tumor (TIL) aislados del propio "
            "tumor del paciente, expandidos ex vivo y reinfundidos en medio hospitalario con soporte de UCI (p. 2681)."
        ),
        bioavail="No aplica (infusión IV autóloga única hospitalaria sin filtro leucorreductor)",
        half_life="Persistencia celular adoptiva in vivo (no farmacocinética clásica) (p. 2681)",
        protein_binding="No aplicable (terapia celular viva autóloga) (p. 2681)",
        metabolism="Expansión y tráfico fisiológico de linfocitos T autólogos infiltrantes de tumor (p. 2681).",
        elimination="Contracción fisiológica de linfocitos T adoptivos (p. 2681).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Requiere reserva orgánica adecuada para linfodepleción e IL-2 hospitalaria en UCI (pp. 2672, 2681).",
        hepatic_adj="Evaluar función hepática basal previa a linfodepleción e IL-2 (pp. 2672, 2681).",
        preg_lact="Evitar en embarazo por quimioterapia linfodepletora e IL-2 de soporte (p. 2681).",
    ),
    _drug(
        did="DRG-TALIMOGEN-LAHERPAREVEC",
        inn_es="Talimogén laherparepvec",
        inn_en="Talimogene laherparepvec",
        dcb_pt="talimogeno laerparepveque",
        synonyms=["Imlygic", "T-VEC", "virus herpes oncolítico"],
        family_id="FAM-TERAPIAS-CELULARES-CAR-T",
        category="Virus herpes oncolítico modificado productor de GM-CSF (vacuna oncolítica)",
        pages="pp. 2681-2682",
        priority="medium",
        indications=[
            "Tratamiento local intralesional de lesiones cutáneas, subcutáneas o ganglionares irresecables de melanoma",
        ],
        moa=(
            "Virus herpes simple tipo 1 oncolítico modificado que se replica selectivamente dentro de tumores "
            "causando lisis celular tumoral, liberación de neoantígenos y expresión local de GM-CSF que "
            "potencia la respuesta inmunitaria antitumoral (pp. 2681-2682)."
        ),
        bioavail="No aplica (inyección intralesional exclusivamente; NUNCA administrar por vía IV)",
        half_life="Replicación viral local transitoria en tejido tumoral (pp. 2681-2682)",
        protein_binding="No aplicable (agente viral oncolítico intralesional) (p. 2682)",
        metabolism="Replicación intratumoral controlada y aclaramiento inmunitario antiviral del hospedador (p. 2682).",
        elimination="Aclaramiento inmunitario local; precaución con diseminación herpética en inmunodeprimidos (p. 2682).",
        adult_dosing=(
            "Solo inyección intralesional (NO IV). Dosis inicial: hasta 4 mL a concentración de 10^6 UFP/mL; "
            "dosis subsecuentes (a las 3 semanas y luego cada 2 semanas): hasta 4 mL a 10^8 UFP/mL "
            "(FDA label Imlygic, set_id 64ffb680-ea8c-42fc-9649-9e8c0eb77ddb, 2024-11-29)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico en Goodman (p. 2682).",
        hepatic_adj="Sin ajuste hepático específico en Goodman (p. 2682).",
        preg_lact="Virus herpes vivo replicativo: evitar en embarazo y en pacientes gravemente inmunodeprimidos (p. 2682).",
        bib_extra="FDA label Imlygic (set_id 64ffb680-ea8c-42fc-9649-9e8c0eb77ddb, 2024-11-29)",
    ),
    # ------------------------------------------------------------------
    # SECCIÓN VII: OTRAS PROTEÍNAS — ASPARAGINASAS (3)
    # ------------------------------------------------------------------
    _drug(
        did="DRG-ASPARAGINASA",
        inn_es="L-Asparaginasa",
        inn_en="Asparaginase",
        dcb_pt="asparaginase",
        synonyms=["Elspar", "L-asparaginasa de E. coli"],
        family_id="FAM-ASPARAGINASAS",
        category="Enzima antineoplásica deplectora de asparagina (E. coli nativa, discontinuada en EE. UU.)",
        pages="p. 2682",
        priority="low",
        indications=[
            "Leucemia linfoblástica aguda (ALL) en protocolos combinados (histórica de E. coli, reemplazada por pegaspargasa o Erwinia)",
        ],
        moa=(
            "Enzima bacteriana aislada de Escherichia coli que hidroliza L-asparagina circulante (>90% de "
            "reducción), eliminando selectivamente blastos leucémicos carentes de asparagina sintasa (p. 2682)."
        ),
        bioavail="No aplica (administración parenteral IM o IV)",
        half_life="Más corta que la formulación pegilada (cifra exacta no especificada en Cap. 72) (p. 2682)",
        protein_binding="No aplicable (enzima proteica bacteriana) (p. 2682)",
        metabolism="Catabolismo proteolítico reticuloendotelial y posible neutralización por anticuerpos anti-E. coli (p. 2682).",
        elimination="Degradación reticuloendotelial (p. 2682).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal formal en Goodman (p. 2682).",
        hepatic_adj="Causa toxicidad hepática y pancreatitis; vigilar hepatograma, amilasa/lipasa y coagulación (p. 2682).",
        preg_lact="Depleción de asparagina y coagulopatía con potencial riesgo embriofetal; evitar en embarazo (p. 2682).",
    ),
    _drug(
        did="DRG-PEGASPARGASA",
        inn_es="Pegaspargasa",
        inn_en="Pegaspargase",
        dcb_pt="pegaspargase",
        synonyms=["Oncaspar", "asparaginasa pegilada"],
        family_id="FAM-ASPARAGINASAS",
        category="Enzima antineoplásica pegilada deplectora de asparagina (E. coli-PEG)",
        pages="p. 2682",
        priority="high",
        indications=[
            "Leucemia linfoblástica aguda (ALL) en regímenes quimioterapéuticos combinados",
        ],
        moa=(
            "L-asparaginasa de E. coli modificada con polietilenglicol (PEG) que prolonga la actividad "
            "enzimática circulante y reduce >90% la asparagina plasmática necesaria para linfoblastos leucémicos (p. 2682)."
        ),
        bioavail="No aplica (administración IM o IV con intervalo mínimo de 14 días)",
        half_life="Actividad prolongada por pegilación respecto a la enzima nativa (permite dosificación c/14 días) (p. 2682)",
        protein_binding="No aplicable (enzima pegilada) (p. 2682)",
        metabolism="Catabolismo proteolítico reticuloendotelial prolongado (p. 2682).",
        elimination="Degradación reticuloendotelial; sin excreción renal significativa (p. 2682).",
        adult_dosing=(
            "Pacientes >21 años: 2000 UI/m² IM o IV (en 1-2 h en 100 mL de NaCl 0.9%) con frecuencia no mayor "
            "a cada 14 días (≤21 años: 2500 UI/m²) (FDA label ONCASPAR, "
            "set_id ac7b6a6f-6ddb-48c6-8088-d8a8e3fea6ce, 2026-11-27)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal en Goodman (p. 2682).",
        hepatic_adj="Alto riesgo de hepatotoxicidad (hiperbilirrubinemia/transaminasas) y pancreatitis; vigilar hepatograma y coagulación (p. 2682).",
        preg_lact="Potencial riesgo embriofetal y coagulopatía; evitar en embarazo y lactancia (p. 2682).",
        bib_extra="FDA label ONCASPAR (set_id ac7b6a6f-6ddb-48c6-8088-d8a8e3fea6ce, 2026-11-27)",
    ),
    _drug(
        did="DRG-ASPARAGINASA-ERWINIA",
        inn_es="Asparaginasa de Erwinia chrysanthemi",
        inn_en="Asparaginase erwinia chrysanthemi (recombinant)",
        dcb_pt="asparaginase erwinia chrysanthemi",
        synonyms=["Rylaze", "crisantaspasa recombinante", "asparaginasa Erwinia"],
        family_id="FAM-ASPARAGINASAS",
        category="Enzima antineoplásica recombinante deplectora de asparagina (Erwinia chrysanthemi)",
        pages="p. 2682",
        priority="high",
        indications=[
            "Leucemia linfoblástica aguda (ALL) y linfoma linfoblástico en pacientes con hipersensibilidad a asparaginasa derivada de E. coli",
        ],
        moa=(
            "Enzima asparaginasa derivada de Erwinia chrysanthemi (aprobada en junio de 2021) inmunológicamente "
            "distinta de la enzima de E. coli; hidroliza L-asparagina circulante (>90%) en pacientes alérgicos a E. coli (p. 2682)."
        ),
        bioavail="No aplica (administración IM cada 48 h o lunes/miércoles/viernes)",
        half_life="Más corta que pegaspargasa (requiere administración c/48 h o L/X/V) (p. 2682)",
        protein_binding="No aplicable (enzima proteica recombinante) (p. 2682)",
        metabolism="Catabolismo proteolítico reticuloendotelial (p. 2682).",
        elimination="Degradación reticuloendotelial (p. 2682).",
        adult_dosing=(
            "25 mg/m² IM cada 48 h, o esquema lunes/miércoles 25 mg/m² IM y viernes 50 mg/m² IM como sustituto "
            "en hipersensibilidad a asparaginasa de E. coli (FDA label Rylaze, "
            "set_id 857e53aa-1098-4dad-b654-0276cdd43e03, 2025-07-01)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal formal en Goodman (p. 2682).",
        hepatic_adj="Comparte riesgo de toxicidad hepática y pancreatitis con otras asparaginasas; vigilar hepatograma, lipasa y coagulación (p. 2682).",
        preg_lact="Potencial toxicidad embriofetal y coagulopatía; evitar en embarazo (p. 2682).",
        bib_extra="FDA label Rylaze (set_id 857e53aa-1098-4dad-b654-0276cdd43e03, 2025-07-01)",
    ),
]
