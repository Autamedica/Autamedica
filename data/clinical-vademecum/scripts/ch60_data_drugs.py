"""
Verified pharmacological families (5 new) and 17 new active ingredients extracted
from Goodman & Gilman 14e, Chapter 60: Inhibidores de la síntesis de proteínas
(pp. 2201-2226, Conan MacDougall) and Appendix I (pp. 2927, 2935, 2962) / Cap. 29
(pp. 1067, 1069-1071, 1073).

Strict non-fabrication & source-precedence rules:
- Existing CH-60 records (3 families: FAM-TETRACICLINAS, FAM-MACROLIDOS,
  FAM-LINCOSAMIDAS; 6 drugs: DRG-AZITROMICINA, DRG-CLARITROMICINA,
  DRG-CLINDAMICINA, DRG-DOXICICLINA, DRG-ERITROMICINA, DRG-TELITROMICINA)
  are NOT modified here.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (11 new drugs).
- Where Goodman 14e lacks numeric adult dose+unit, official labels fill ONLY
  `guardia_adult_dosing` with exact `setid` and publication date:
  - 2 via openFDA (`DRG-DEMECLOCICLINA`, `DRG-LINCOMICINA`)
  - 1 via DailyMed (`DRG-MUPIROCINA`)
- Drugs lacking numeric adult dose+unit in Goodman 14e and without active numeric
  dose+unit labels in openFDA/DailyMed remain explicitly blocked with
  `guardia_adult_dosing = None` and `dosing_source = None` (3 new drugs:
  `DRG-RETAPAMULINA`, `DRG-CETROMICINA`, `DRG-SOLITROMICINA`).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH60 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 60 (Conan MacDougall)"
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
    bib = f"{REF_CH60}, {pages}."
    if bib_extra and bib_extra not in pages:
        bib = f"{REF_CH60}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-60",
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
        "id": "FAM-OXAZOLIDINONAS",
        "name_es": "Oxazolidinonas",
        "parent_family_id": None,
        "source_chapter_id": "CH-60",
        "source_pages": "pp. 2201, 2203, 2214-2216, 2223",
        "category": "Antibacteriano sintético anti-grampositivos multirresistentes (50S)",
        "clinical_domain": "infectious_disease",
        "mechanism_of_action": (
            "Inhibidores sintéticos de la síntesis de proteínas que se unen al sitio P de la subunidad "
            "ribosómica 50S e impiden la formación del complejo de iniciación ribosoma-fMet-tRNA mayor "
            "(mecanismo único sin resistencia cruzada habitual con otros antibacterianos; p. 2214)."
        ),
        "class_guardia_alerts": [
            "Mielosupresión (trombocitopenia más frecuente desde los 7-10 días, anemia, leucopenia y pancitopenia): vigilar recuento plaquetario, en especial si duración >2 semanas (pp. 2215-2216).",
            "Toxicidad mitocondrial con uso prolongado (>=6 semanas, aunque acidosis láctica puede surgir precozmente): neuropatía periférica, neuritis óptica y acidosis láctica (p. 2216).",
            "Linezolid es inhibidor débil inespecífico de la MAO: evitar asociación con ISRS/IRSN/serotoninérgicos, simpaticomiméticos o ingesta >100 mg/día de tiramina por síndrome serotoninérgico y crisis hipertensiva (p. 2216).",
        ],
        "cross_reactivity_notes": (
            "Sin resistencia cruzada habitual con β-lactámicos, glucopéptidos o macrólidos; la resistencia por "
            "mutaciones en rRNA 23S o metiltransferasa transferible es poco frecuente y tedizolid puede conservar "
            "actividad frente a algunos aislados resistentes a linezolid (p. 2215)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH60}, pp. 2201, 2203, 2214-2216, 2223.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-PLEUROMUTILINAS",
        "name_es": "Pleuromutilinas",
        "parent_family_id": None,
        "source_chapter_id": "CH-60",
        "source_pages": "pp. 2201, 2216-2217, 2223-2224",
        "category": "Antibacteriano inhibidor del centro peptidiltransferasa 50S",
        "clinical_domain": "infectious_disease",
        "mechanism_of_action": (
            "Se unen a la subunidad ribosómica 50S cerca de los sitios A y P e inhiben la formación del enlace "
            "peptídico mediante un mecanismo único (bactericida habitual en lefamulina frente a grampositivos; p. 2216)."
        ),
        "class_guardia_alerts": [
            "Retapamulina es exclusivamente tópica (crema/ungüento al 1% para impétigo); evitar contacto ocular y mucosas (p. 2217).",
            "Lefamulina prolonga el intervalo QT (vigilar pacientes con riesgo arrítmico) y es sustrato de CYP3A4: evitar con inhibidores o inductores potentes de CYP3A4 (p. 2217).",
        ],
        "cross_reactivity_notes": (
            "Pese a cierta superposición de sitio en 50S con oxazolidinonas, lincosamidas, fenicoles y "
            "estreptograminas, la resistencia cruzada es poco frecuente (p. 2216)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH60}, pp. 2201, 2216-2217, 2223-2224.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ESTREPTOGRAMINAS",
        "name_es": "Estreptograminas",
        "parent_family_id": None,
        "source_chapter_id": "CH-60",
        "source_pages": "pp. 2201, 2203, 2217-2218, 2224",
        "category": "Antibacteriano IV sinérgico anti-grampositivos multirresistentes (50S)",
        "clinical_domain": "infectious_disease",
        "mechanism_of_action": (
            "Combinación fija 30:70 de quinupristina (estreptogramina B) y dalfopristina (estreptogramina A) con "
            "unión cooperativa sinérgica a la subunidad ribosómica 50S que bloquea la elongación polipeptídica y "
            "la formación de la cadena peptídica (p. 2217)."
        ),
        "class_guardia_alerts": [
            "Inhibe CYP3A4 con riesgo de toxicidad grave con sustratos de margen estrecho o que prolongan QTc (p. 2218).",
            "Alta incidencia de dolor y flebitis en sitio de infusión (preferir catéter venoso central) y artralgias/mialgias (p. 2218).",
            "Ineficaz frente a Enterococcus faecalis (intrínsecamente resistente, Cuadro 60-1 p. 2203); reservada para E. faecium resistente a vancomicina cuando no hay alternativas mejores (p. 2218).",
        ],
        "cross_reactivity_notes": (
            "Resistencia cruzada con macrólidos y lincosamidas cuando existen metilasas ribosómicas tipo erm "
            "(convierte la combinación en bacteriostática y compromete su eficacia en endocarditis; p. 2218)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH60}, pp. 2201, 2203, 2217-2218, 2224.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-FENICOLES",
        "name_es": "Fenicoles",
        "parent_family_id": None,
        "source_chapter_id": "CH-60",
        "source_pages": "pp. 2218-2221, 2224",
        "category": "Antibacteriano de amplio espectro inhibidor de peptidiltransferasa 50S (reservado)",
        "clinical_domain": "infectious_disease",
        "mechanism_of_action": (
            "Se une reversiblemente a la subunidad ribosómica 50S en el sitio peptidiltransferasa impidiendo la "
            "transpeptidación y la síntesis proteica bacteriana, e inhibe además ribosomas mitocondriales 70S en "
            "células de mamíferos (pp. 2218-2220)."
        ),
        "class_guardia_alerts": [
            "USO ESTRICTAMENTE RESERVADO a infecciones potencialmente mortales sin alternativa segura por riesgo de discrasias sanguíneas letales (aplasia medular idiosincrásica ~1:30 000 y supresión dosis-dependiente >=25 mcg/mL; pp. 2218, 2220).",
            "Síndrome del lactante gris potencialmente mortal (40% mortalidad) en recién nacidos y prematuros por inmadurez de glucuroniltransferasa y aclaramiento renal (pp. 2220-2221).",
            "Inhibe isoenzimas CYP hepáticas prolongando semividas de fármacos concomitantes (p. 2221).",
        ],
        "cross_reactivity_notes": (
            "Sitio de unión ribosómica 50S cercano al de macrólidos y clindamicina, con posible interferencia "
            "farmacodinámica si se administran simultáneamente (pp. 2212, 2219)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH60}, pp. 2218-2221, 2224.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ACIDOS-SEUDOMONICOS",
        "name_es": "Ácidos seudomónicos (mupirocina)",
        "parent_family_id": None,
        "source_chapter_id": "CH-60",
        "source_pages": "p. 2221",
        "category": "Antibacteriano tópico inhibidor de isoleucil-tRNA sintasa",
        "clinical_domain": "infectious_disease",
        "mechanism_of_action": (
            "Unión reversible e inhibición competitiva de la isoleucil-tRNA sintasa bacteriana, agotando el "
            "aminoacil-tRNA necesario para la síntesis proteica en cocos grampositivos (p. 2221)."
        ),
        "class_guardia_alerts": [
            "Uso exclusivamente tópico dermatológico o ungüento intranasal específico; evitar contacto ocular (irritación prolongada; p. 2221).",
            "Evitar aplicación del ungüento con polietilenglicol sobre grandes superficies en insuficiencia renal moderada a grave por riesgo de absorción y acumulación de polietilenglicol (p. 2221).",
        ],
        "cross_reactivity_notes": (
            "Mecanismo único sin resistencia cruzada documentada con otras clases de antibióticos (p. 2221)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH60}, p. 2221.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # -------------------------------------------------------------------------
    # TETRACICLINAS Y DERIVADOS (5 nuevos: 4 Goodman 14e + 1 openFDA)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-TETRACICLINA",
        "Tetraciclina",
        "Tetracycline",
        "Tetraciclina",
        ["Tetraciclina", "Tetracycline", "Clorhidrato de tetraciclina"],
        "FAM-TETRACICLINAS",
        "Antibacteriano tetraciclina de primera generación (30S)",
        "pp. 2201-2207, 2222; APP-01 p. 2962",
        "high",
        [
            "Infección por Helicobacter pylori (terapia cuádruple con bismuto, metronidazol e IBP, pp. 2206, 2222)",
            "Acné inflamatorio moderado-grave y uso tópico de primeros auxilios (pp. 2205, 2222)",
            "Alternativa histórica en rickettsiosis, Chlamydia, Mycoplasma, Brucella y leptospirosis (reemplazada en la mayoría de indicaciones por doxiciclina; pp. 2205-2206, 2222)",
        ],
        (
            "Se une de forma reversible a la subunidad ribosómica 30S bacteriana e impide el acceso del "
            "aminoacil-tRNA al sitio aceptor (A) del complejo mRNA-ribosoma, inhibiendo la síntesis proteica "
            "(pp. 2201-2202)."
        ),
        "77% oral en ayunas (APP-01 p. 2962; la absorción disminuye con alimentos, lácteos y cationes di/trivalentes; pp. 2204, 2206).",
        "10.6 ± 1.5 h (APP-01 p. 2962; rango de clase 6-12 h p. 2204).",
        "65 ± 3% (APP-01 p. 2962).",
        "Escaso metabolismo; concentración hepática y excreción biliar con recirculación enterohepática parcial (p. 2204).",
        "Principalmente renal (58 ± 8% sin cambios en orina, APP-01 p. 2962) y excreción biliar (p. 2204).",
        (
            "Infecciones en adultos VO: 1 a 2 g/día divididos en 2 a 4 tomas (p. ej. 250-500 mg VO c/6-12 h; "
            "esquema cuádruple H. pylori junto con bismuto, metronidazol e IBP; pp. 2205-2206). "
            "Para acné en Cap. 60 p. 2205 se describen dosis bajas orales (25 mg VO c/12 h)."
        ),
        "Goodman 14e",
        (
            "Eliminación predominantemente renal; evitar o ajustar en insuficiencia renal por acumulación, "
            "agravamiento de hiperazoemia y riesgo de hepatotoxicidad (preferir doxiciclina o minociclina; pp. 2204, 2206-2207)."
        ),
        (
            "Usar con extrema cautela en hepatopatía; dosis >=2 g/día (especialmente parenteral u oral en embarazo "
            "o disfunción renal) se asocian a hepatotoxicidad grave (p. 2206)."
        ),
        (
            "EVITAR en embarazo (hepatotoxicidad materna, coloración dental permanente e inhibición del crecimiento "
            "óseo fetal) y en niños <8 años salvo indicación vital sin alternativa; concentración alta en leche materna (pp. 2204, 2206-2207)."
        ),
        "APP-01 p. 2962",
    ),
    _drug(
        "DRG-DEMECLOCICLINA",
        "Demeclociclina",
        "Demeclocycline",
        "Demeclociclina",
        ["Demeclociclina", "Demeclocycline", "Declomycin"],
        "FAM-TETRACICLINAS",
        "Tetraciclina sistémica y antagonista tubular de vasopresina (SIADH)",
        "pp. 2201, 2204, 2207; Cap. 29 pp. 1067, 1069-1071, 1073",
        "medium",
        [
            "Síndrome de secreción inadecuada de hormona antidiurética (SIADH) refractario al inhibir la respuesta a vasopresina en túbulos colectores (p. 2207; Cap. 29 pp. 1070-1071)",
            "Infecciones bacterianas por gérmenes susceptibles (uso sistémico desplazado por doxiciclina; pp. 2201, 2204)",
        ],
        (
            "Inhibe la síntesis proteica bacteriana en la subunidad 30S (pp. 2201-2202) y atenúa la respuesta de "
            "los túbulos colectores renales a la vasopresina induciendo diabetes insípida nefrógena (p. 2207; Cap. 29 p. 1070)."
        ),
        "Absorción oral reducida por alimentos, productos lácteos y cationes divalentes/trivalentes (p. 2204; FDA label).",
        "6 a 12 h (rango de clase; p. 2204).",
        "No cuantificado por fármaco individual en Cap. 60.",
        "Concentración hepática y recirculación enterohepática parcial con excreción biliar y renal (p. 2204).",
        "Eliminación predominantemente renal (p. 2204).",
        (
            "Dosis habitual en adultos VO: 150 mg cada 6 h o 300 mg cada 12 h (600 mg/día), administrada al menos "
            "1 h antes o 2 h después de las comidas y con abundante agua; en gonorrea en alérgicos a penicilina "
            "600 mg inicial seguidos de 300 mg cada 12 h por 4 días (total 3 g); reducir dosis total o prolongar "
            "intervalo en disfunción renal o hepática (Cap. 29 pp. 1070-1071 cita uso en SIADH) "
            "[FDA label: Demeclocycline Hydrochloride, setid 539add06-e0a0-401a-b4f6-20776084aa9c, pub. 2026-04-02]."
        ),
        "FDA label",
        (
            "Eliminación mayoritariamente renal (p. 2204); agrava hiperazoemia y causa diabetes insípida nefrógena, "
            "por lo que requiere reducir dosis o evitar en insuficiencia renal (p. 2207; FDA label)."
        ),
        (
            "Contraindicada/evitar en hepatopatía (Cap. 29 p. 1071 advierte explícitamente evitar demeclociclina en "
            "SIADH con enfermedad hepática; FDA label indica reducir dosis)."
        ),
        (
            "Evitar en embarazo y en niños <8 años por tinción dental permanente e inhibición del crecimiento óseo; "
            "pasa a placenta y leche humana (pp. 2204, 2207)."
        ),
        "FDA label setid 539add06-e0a0-401a-b4f6-20776084aa9c (2026-04-02)",
    ),
    _drug(
        "DRG-MINOCICLINA",
        "Minociclina",
        "Minocycline",
        "Minociclina",
        ["Minociclina", "Minocycline", "Clorhidrato de minociclina"],
        "FAM-TETRACICLINAS",
        "Tetraciclina lipófila de segunda generación (30S)",
        "pp. 2201, 2203-2207, 2211, 2222; APP-01 p. 2935",
        "high",
        [
            "Infecciones cutáneas y de tejidos blandos por MRSA resistente a doxiciclina (pp. 2205, 2222)",
            "Infecciones por Acinetobacter sp., Stenotrophomonas maltophilia y micobacterias no tuberculosas / lepra lepromatosa (en combinación con claritromicina; pp. 2203, 2205, 2211, 2222)",
            "Alternativa en nocardiosis (asociada a sulfonamida, p. 2206) y acné inflamatorio (p. 2222)",
        ],
        (
            "Tetraciclina semisintética lipófila que se une a la subunidad ribosómica 30S bloqueando la unión del "
            "aminoacil-tRNA en el sitio A; muestra menor susceptibilidad a varias bombas de expulsión (pp. 2202, 2204)."
        ),
        "95-100% oral (APP-01 p. 2935; ~90% texto p. 2204; los alimentos incluidos lácteos no interfieren con su absorción, aunque cationes/antiácidos sí quelan; p. 2204).",
        "16 ± 2 h (APP-01 p. 2935).",
        "76% (APP-01 p. 2935).",
        "Metabolismo oxidativo extenso en el hígado antes de su excreción (p. 2204; APP-01 p. 2935).",
        "Excreción hepática metabólica predominante; solo 11 ± 2% sin cambios en orina (p. 2204; APP-01 p. 2935).",
        (
            "Adultos (VO o IV): dosis inicial 200 mg seguida de 100 mg cada 12 h (p. 2205). "
            "Niños >8 años: dosis inicial 4 mg/kg seguida de 2 mg/kg cada 12 h (p. 2205)."
        ),
        "Goodman 14e",
        (
            "NO requiere ajuste de dosis en disfunción renal gracias a su metabolismo hepático extenso y baja "
            "excreción renal, con menos efectos renales colaterales (pp. 2204-2205, 2207)."
        ),
        "Metabolizada extensamente en el hígado; vigilar tolerabilidad en hepatopatía avanzada (p. 2204).",
        (
            "Evitar en embarazo y en niños <8 años por tinción dental permanente e inhibición del crecimiento óseo; "
            "cruza placenta y pasa a leche humana (pp. 2204, 2207)."
        ),
        "APP-01 p. 2935",
    ),
    _drug(
        "DRG-TIGECICLINA",
        "Tigeciclina",
        "Tigecycline",
        "Tigeciclina",
        ["Tigeciclina", "Tigecycline", "Tygacil"],
        "FAM-TETRACICLINAS",
        "Glicilciclina IV de amplio espectro (derivado de minociclina, 30S)",
        "pp. 2201, 2203-2207, 2222",
        "high",
        [
            "Infecciones intraabdominales complicadas y de piel/tejidos blandos complicadas como tratamiento alternativo (pp. 2205, 2222)",
            "Neumonía bacteriana adquirida en la comunidad y patógenos multirresistentes (VRE, MRSA, Acinetobacter, enterobacterias; pp. 2203, 2205, 2222)",
        ],
        (
            "Glicilciclina derivada de tetraciclina con mayor afinidad por la subunidad ribosómica 30S que evade "
            "las bombas de expulsión clásicas y proteínas de protección ribosómica (pp. 2201, 2204)."
        ),
        "Solo administración parenteral intravenosa (biodisponibilidad oral nula para uso clínico; p. 2204).",
        "No cuantificado numéricamente en Cap. 60 (administración cada 12 h; p. 2205).",
        "No cuantificado en Cap. 60 (amplia y rápida distribución tisular con niveles séricos bajos; pp. 2204, 2222).",
        "Eliminación mayoritaria sin cambios con pequeña proporción de metabolitos; eliminación hepática (pp. 2204, 2222).",
        "Excreción biliar/hepática predominante sin cambios y mínima excreción renal (pp. 2204, 2222).",
        (
            "Adultos IV exclusivamente: dosis de impregnación 100 mg IV seguida de 50 mg IV cada 12 h; en "
            "pacientes con daño hepático significativo reducir mantenimiento a 25 mg IV cada 12 h (p. 2205). "
            "Dosis pediátrica no establecida (p. 2205). Reservar como alternativa por exceso de mortalidad FDA y "
            "bajos niveles séricos en bacteriemia endovascular (pp. 2204-2205, 2222)."
        ),
        "Goodman 14e",
        "NO requiere ajuste de dosis en pacientes con disfunción renal ni produce menor tolerabilidad renal (pp. 2204-2205, 2207).",
        "Daño hepático significativo: mantener carga de 100 mg IV y reducir mantenimiento a 25 mg IV cada 12 h (p. 2205).",
        (
            "Evitar en embarazo y <18 años (dosis pediátrica no establecida; riesgos de clase tetraciclina en "
            "desarrollo dental/óseo; pp. 2205, 2207)."
        ),
    ),
    _drug(
        "DRG-ERAVACICLINA",
        "Eravaciclina",
        "Eravacycline",
        "Eravaciclina",
        ["Eravaciclina", "Eravacycline", "Xerava"],
        "FAM-TETRACICLINAS",
        "Fluorociclina sintética IV de amplio espectro (30S)",
        "pp. 2201, 2203-2205, 2207, 2222",
        "medium",
        [
            "Infecciones intraabdominales complicadas por grampositivos, gramnegativos (incluidos BLEE) y anaerobios como Bacteroides fragilis (pp. 2203-2205, 2222)",
        ],
        (
            "Fluorociclina derivada de tetraciclina que se une a la subunidad ribosómica 30S superando bombas de "
            "expulsión y protección ribosómica habituales (pp. 2201, 2204)."
        ),
        "Solo administración parenteral intravenosa (p. 2204).",
        "No cuantificado numéricamente en Cap. 60 (administración cada 12 h, o cada 24 h en hepatopatía grave; p. 2205).",
        "No cuantificado en Cap. 60 (amplia distribución tisular y niveles séricos bajos; pp. 2204, 2222).",
        "Sustrato de CYP3A4 (su exposición disminuye con inductores como rifampicina y aumenta con inhibidores como itraconazol; p. 2207).",
        "Excreción hepática y biliar mayormente sin cambios junto con pequeña fracción metabólica (pp. 2204, 2222).",
        (
            "Adultos IV exclusivamente: 1 mg/kg por vía intravenosa cada 12 h; en pacientes con daño hepático grave "
            "reducir la frecuencia a 1 mg/kg IV cada 24 h (p. 2205). Dosis pediátrica no establecida (p. 2205)."
        ),
        "Goodman 14e",
        "NO requiere ajuste de dosis en disfunción renal; no recomendada en ITU complicada por falla de no inferioridad (pp. 2204-2205).",
        "Daño hepático grave: espaciar la frecuencia de administración a cada 24 h (1 mg/kg IV c/24 h; p. 2205).",
        (
            "Evitar en embarazo y población pediátrica (dosis pediátrica no establecida; efectos de clase "
            "tetraciclina en hueso y dentición; pp. 2205, 2207)."
        ),
    ),
    _drug(
        "DRG-OMADACICLINA",
        "Omadaciclina",
        "Omadacycline",
        "Omadaciclina",
        ["Omadaciclina", "Omadacycline", "Nuzyra"],
        "FAM-TETRACICLINAS",
        "Aminometilciclina IV/VO de amplio espectro (30S)",
        "pp. 2201, 2203-2206, 2222",
        "medium",
        [
            "Neumonía bacteriana adquirida en la comunidad en adultos (pp. 2205, 2222)",
            "Infecciones agudas de la piel y tejidos blandos (incluidos MRSA y estreptococos; pp. 2203, 2205, 2222)",
        ],
        (
            "Aminometilciclina derivada de tetraciclina que se une a la subunidad 30S evitando las bombas de "
            "expulsión y proteínas de protección ribosómica que confieren resistencia a tetraciclinas clásicas (pp. 2201, 2204)."
        ),
        "~33% oral; los alimentos reducen marcadamente su absorción (administrar >=4 h después y >=2 h antes de comer; pp. 2204, 2206).",
        "No cuantificado numéricamente en Cap. 60 (administración cada 24 h en mantenimiento; p. 2205).",
        "No cuantificado en Cap. 60 (amplia distribución tisular; pp. 2204, 2222).",
        "Metabolismo mínimo (excreción en mayor medida sin cambios; p. 2204).",
        "Excreción biliar y urinaria en forma inalterada (p. 2204).",
        (
            "Adultos (IV o VO): dosis de impregnación 200 mg IV por 1 día o 450 mg VO por 2 días, seguida de "
            "mantenimiento 100 mg IV cada 24 h o 300 mg VO cada 24 h (p. 2205; VO con estómago vacío >=4 h después "
            "y >=2 h antes de comidas, p. 2204). Dosis pediátrica no establecida (p. 2205)."
        ),
        "Goodman 14e",
        "NO requiere ajuste de dosis en disfunción renal; no alcanzó no inferioridad en ITU complicada (pp. 2204-2205).",
        "No requiere ajuste específico indicado en Cap. 60 (excreción biliar y urinaria sin cambios; p. 2204).",
        (
            "Evitar en embarazo y población pediátrica (dosis pediátrica no establecida; riesgos de clase en "
            "dentición y hueso; pp. 2205, 2207)."
        ),
    ),

    # -------------------------------------------------------------------------
    # MACRÓLIDOS Y CETÓLIDOS (3 nuevos: 1 Goodman 14e + 2 bloqueados NULL)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-FIDAXOMICINA",
        "Fidaxomicina",
        "Fidaxomicin",
        "Fidaxomicina",
        ["Fidaxomicina", "Fidaxomicin", "Dificid"],
        "FAM-MACROLIDOS",
        "Macrólido macrocíclico intraluminal específico para Clostridioides difficile",
        "pp. 2207, 2209-2211, 2214",
        "high",
        [
            "Tratamiento de la infección/colitis por Clostridioides difficile con menor riesgo de recaída que vancomicina oral (pp. 2207, 2209, 2211, 2214)",
        ],
        (
            "Antibiótico macrólido diseñado para acción selectiva de amplio impacto frente a C. difficile en la luz "
            "intestinal, con inhibición mínima de la microbiota anaerobia colónica protectora (pp. 2207, 2209)."
        ),
        "Absorción sistémica mínima (concentraciones plasmáticas del fármaco y su metabolito en ng/mL; acción intraluminal; pp. 2207, 2210).",
        "No cuantificada en Cap. 60 (exposición sistémica despreciable; p. 2210).",
        "No especificada en Cap. 60 (acción local intraluminal).",
        "Hidrólisis luminal hacia su metabolito activo en la luz digestiva (p. 2210).",
        "Más de 90% de la dosis se recupera en las heces como fármaco original o metabolito activo (p. 2210).",
        "Colitis por Clostridioides difficile en adultos: 200 mg por vía oral dos veces al día (cada 12 h; p. 2211).",
        "Goodman 14e",
        "Absorción sistémica mínima; sin ajuste renal necesario en Cap. 60 (p. 2210).",
        "Absorción sistémica mínima; sin ajuste hepático descrito en Cap. 60 (p. 2210).",
        "Sin exposición sistémica relevante descrita en Cap. 60; evaluar beneficio/riesgo en embarazo y lactancia.",
    ),
    _drug(
        "DRG-CETROMICINA",
        "Cetromicina",
        "Cethromycin",
        "Cetromicina",
        ["Cetromicina", "Cethromycin"],
        "FAM-MACROLIDOS",
        "Cetólido semisintético en desarrollo detenido/retrasado (sin dosis clínica aprobada)",
        "pp. 2207-2208",
        "low",
        [
            "Actividad in vitro frente a Streptococcus pneumoniae y S. aureus resistentes a macrólidos; desarrollo detenido o retrasado tras revisiones desfavorables de la FDA (pp. 2208-2209)",
        ],
        (
            "Cetólido derivado semisintético de eritromicina con grupo 3-ceto sustituyendo a α-L-cladinosa y "
            "carbamato C11-C12, reduciendo susceptibilidad a metilasas erm y bombas mef/msr (pp. 2207-2208)."
        ),
        "No especificada en Cap. 60 (desarrollo detenido/retrasado tras evaluación FDA; p. 2208).",
        "No especificada en Cap. 60.",
        "No especificada en Cap. 60.",
        "No especificada en Cap. 60.",
        "No especificada en Cap. 60.",
        None,
        None,
        "Sin datos posológicos ni aprobación clínica vigente en Goodman 14e ni FDA/DailyMed (p. 2208).",
        "Sin datos posológicos en Goodman 14e ni FDA/DailyMed (p. 2208).",
        "No utilizar; desarrollo clínico detenido/retrasado sin aprobación ni datos reproductivos en Cap. 60 (p. 2208).",
    ),
    _drug(
        "DRG-SOLITROMICINA",
        "Solitromicina",
        "Solithromycin",
        "Solitromicina",
        ["Solitromicina", "Solithromycin"],
        "FAM-MACROLIDOS",
        "Cetólido en desarrollo detenido/retrasado (sin dosis clínica aprobada)",
        "pp. 2207-2208",
        "low",
        [
            "Actividad in vitro frente a cepas resistentes a macrólidos; desarrollo detenido o retrasado tras revisiones desfavorables de la FDA (pp. 2208-2209)",
        ],
        (
            "Cetólido derivado semisintético de eritromicina que inhibe la subunidad ribosómica 50S eludiendo "
            "mecanismos erm y mef/msr de resistencia a macrólidos (pp. 2207-2208)."
        ),
        "No especificada en Cap. 60 (desarrollo detenido/retrasado tras evaluación FDA; p. 2208).",
        "No especificada en Cap. 60.",
        "No especificada en Cap. 60.",
        "No especificada en Cap. 60.",
        "No especificada en Cap. 60.",
        None,
        None,
        "Sin datos posológicos ni aprobación clínica vigente en Goodman 14e ni FDA/DailyMed (p. 2208).",
        "Sin datos posológicos en Goodman 14e ni FDA/DailyMed (p. 2208).",
        "No utilizar; desarrollo clínico detenido/retrasado sin aprobación ni datos reproductivos en Cap. 60 (p. 2208).",
    ),

    # -------------------------------------------------------------------------
    # LINCOSAMIDAS (1 nuevo: openFDA)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-LINCOMICINA",
        "Lincomicina",
        "Lincomycin",
        "Lincomicina",
        ["Lincomicina", "Lincomycin", "Clorhidrato de lincomicina"],
        "FAM-LINCOSAMIDAS",
        "Lincosamida parenteral de primera generación (sustituida por clindamicina)",
        "p. 2212",
        "low",
        [
            "Infecciones graves por grampositivos susceptibles cuando no hay alternativas de primera línea (Cap. 60 p. 2212 señala que clindamicina ha sustituido casi por completo a lincomicina)",
        ],
        (
            "Primer antibiótico de la clase lincosamida que se une a la subunidad ribosómica 50S inhibiendo la "
            "síntesis proteica bacteriana (p. 2212)."
        ),
        "Administración parenteral IM/IV en uso hospitalario vigente (FDA label).",
        "Prolongada en insuficiencia renal grave (FDA label indica reducción sustancial de dosis).",
        "No especificada en Cap. 60.",
        "Metabolismo hepático parcial y excreción biliar/renal (FDA label).",
        "Eliminación biliar y renal (en insuficiencia renal grave reducir dosis a 25-30%; FDA label).",
        (
            "Uso parenteral en adultos (clindamicina la ha sustituido casi por completo en práctica clínica, p. 2212): "
            "IM infecciones graves 600 mg cada 24 h (más graves 600 mg cada 12 h o más frecuente); IV infecciones "
            "graves 600 mg a 1 g cada 8 a 12 h diluido en >=100 mL por gramo en infusión >=1 h (máx. 8 g/día en "
            "infecciones que amenazan la vida); en insuficiencia renal grave reducir a 25-30% de la dosis "
            "[FDA label: Lincomycin Injection, setid 61f4851d-d919-400d-912a-05eb9dca11d4, pub. 2026-12-08]."
        ),
        "FDA label",
        "Insuficiencia renal grave: administrar 25-30% de la dosis recomendada habitual (FDA label).",
        "Ajustar/vigilar en hepatopatía grave y suspender de inmediato si aparece diarrea significativa por riesgo de C. difficile (FDA label).",
        "Preferir clindamicina o alternativas con mayor respaldo clínico en embarazo y lactancia (p. 2212; FDA label).",
        "FDA label setid 61f4851d-d919-400d-912a-05eb9dca11d4 (2026-12-08)",
    ),

    # -------------------------------------------------------------------------
    # OXAZOLIDINONAS (2 nuevos: ambos Goodman 14e)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-LINEZOLID",
        "Linezolid",
        "Linezolid",
        "Linezolida",
        ["Linezolid", "Linezolida", "Zyvox", "Zyvoxam"],
        "FAM-OXAZOLIDINONAS",
        "Oxazolidinona anti-MRSA / anti-VRE con biodisponibilidad oral 100%",
        "pp. 2201, 2203, 2214-2216, 2223; APP-01 p. 2927",
        "critical",
        [
            "Infecciones complicadas de piel y tejidos blandos por S. aureus (MSSA/MRSA) o estreptococos (pp. 2215, 2223)",
            "Neumonía extrahospitalaria por S. pneumoniae y neumonía nosocomial por S. aureus (MRSA/MSSA; pp. 2215, 2223)",
            "Infecciones por Enterococcus faecium resistente a vancomicina (VRE; pp. 2203, 2215, 2223)",
            "Combinación en tuberculosis con resistencia farmacológica extensa, micobacterias no tuberculosas y Nocardia (pp. 2215-2216, 2223)",
        ],
        (
            "Se une al sitio P de la subunidad ribosómica 50S impidiendo el complejo de iniciación ribosoma-fMet-tRNA; "
            "además es inhibidor débil inespecífico de la monoaminooxidasa (pp. 2214, 2216)."
        ),
        "100% oral (posología idéntica VO e IV; puede tomarse con o sin alimentos; p. 2215; APP-01 p. 2927).",
        "5.2 ± 1.7 h en adultos (4 a 6 h texto p. 2215; más corta en niños; APP-01 p. 2927).",
        "31% (30% en texto p. 2215; amplia distribución tisular incluido SNC; APP-01 p. 2927).",
        "Oxidación por vías no enzimáticas hacia ácido aminoetoxiacético e hidroxietilglicina; NO es sustrato ni inhibidor de CYP (pp. 2215-2216).",
        "~80% en orina (30-35% fármaco activo, 50% metabolitos oxidados) y ~10% en heces como metabolitos; eliminado por diálisis (p. 2215; APP-01 p. 2927).",
        (
            "Adultos (VO o IV): 600 mg cada 12 h (10 días en IPTB; pp. 2215, 2223). "
            "En tratamiento prolongado de infecciones micobacterianas pueden emplearse 300 mg cada 12 h o "
            "600 mg cada 24 h (p. 2215). Administrar después de la hemodiálisis (p. 2215)."
        ),
        "Goodman 14e",
        (
            "El fabricante no recomienda ajuste en insuficiencia renal (aunque hay reportes de acumulación en "
            "disfunción renal); se elimina por diálisis, por lo que debe administrarse DESPUÉS de la hemodiálisis (p. 2215)."
        ),
        "Degradación por oxidación no enzimática independiente de CYP; sin ajuste hepático especificado en Cap. 60 (pp. 2215-2216).",
        "Evaluar riesgo/beneficio en embarazo y lactancia; evitar cursos prolongados si existen alternativas por toxicidad mitocondrial y medular (pp. 2215-2216).",
        "APP-01 p. 2927",
    ),
    _drug(
        "DRG-TEDIZOLID",
        "Tedizolid",
        "Tedizolid",
        "Tedizolida",
        ["Tedizolid", "Tedizolida", "Fosfato de tedizolid", "Sivextro"],
        "FAM-OXAZOLIDINONAS",
        "Oxazolidinona de segunda generación (dosis única diaria)",
        "pp. 2214-2216, 2223",
        "high",
        [
            "Infecciones agudas de la piel y tejidos blandos por estreptococos y S. aureus (MSSA y MRSA) en esquema de 6 días (pp. 2215, 2223)",
        ],
        (
            "Profármaco fosfato de tedizolid hidrolizado rápidamente in vivo; inhibe la subunidad ribosómica 50S "
            "(sitio P) bloqueando el inicio de la síntesis proteica (pp. 2214-2215)."
        ),
        ">80% oral tras hidrólisis completa del profármaco fosfato (p. 2215).",
        "~12 h (permite administración cada 24 h; pp. 2215, 2223).",
        "70% a 90% (p. 2215).",
        "Sulfatación en el hígado; no es sustrato ni inhibidor de CYP (pp. 2215-2216).",
        "Excreción predominantemente fecal; eliminación urinaria mínima como fármaco sin cambios (pp. 2215, 2223).",
        "Adultos (IV u VO): 200 mg cada 24 h (régimen de 6 días en infecciones de piel y tejidos blandos; p. 2215).",
        "Goodman 14e",
        "Eliminación renal mínima sin cambios; no requiere ajuste renal descrito en Cap. 60 (p. 2215).",
        "Metabolismo hepático por sulfatación y excreción fecal; evaluar en hepatopatía grave y vigilar curso (p. 2215).",
        "Sin datos suficientes de seguridad en embarazo/lactancia ni uso prolongado en Cap. 60; usar solo si beneficio supera riesgo (pp. 2215-2216).",
    ),

    # -------------------------------------------------------------------------
    # PLEUROMUTILINAS (2 nuevos: 1 Goodman 14e + 1 bloqueado NULL)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-LEFAMULINA",
        "Lefamulina",
        "Lefamulin",
        "Lefamulina",
        ["Lefamulina", "Lefamulin", "Xenleta"],
        "FAM-PLEUROMUTILINAS",
        "Pleuromutilina sistémica IV/VO para neumonía extrahospitalaria",
        "pp. 2216-2217, 2224",
        "medium",
        [
            "Neumonía bacteriana extrahospitalaria en adultos (Streptococcus pneumoniae, S. aureus MSSA/MRSA, Haemophilus influenzae, Moraxella catarrhalis y patógenos atípicos; pp. 2216-2217, 2224)",
        ],
        (
            "Inhibidor bactericida (frente a grampositivos) de la síntesis proteica por unión a los sitios A y P "
            "de la subunidad ribosómica 50S bloqueando la formación del enlace peptídico (p. 2216)."
        ),
        "~25% oral (se reduce ligeramente con alimentos, compensado por la dosis oral mayor recomendada; p. 2217).",
        "~12 h (permite administración cada 12 h; p. 2217).",
        "~95% (p. 2217).",
        "Metabolismo hepático como sustrato de CYP3A4 (evitar inductores o inhibidores potentes de CYP3A4; pp. 2217, 2224).",
        "Eliminación fecal casi sin cambios (p. 2217).",
        "Neumonía bacteriana extrahospitalaria en adultos: 150 mg IV cada 12 h o 600 mg VO cada 12 h (p. 2217).",
        "Goodman 14e",
        "Sin necesidad de ajustar dosis en disfunción renal según Cap. 60 p. 2217.",
        "Cap. 60 p. 2217 indica que no requiere ajuste de dosis en disfunción hepática (vigilar si se asocia a moduladores CYP3A4).",
        "Evitar o usar con extrema cautela en embarazo y lactancia; prolonga QTc y carece de respaldo en gestación en Cap. 60 (p. 2217).",
    ),
    _drug(
        "DRG-RETAPAMULINA",
        "Retapamulina",
        "Retapamulin",
        "Retapamulina",
        ["Retapamulina", "Retapamulin", "Altabax"],
        "FAM-PLEUROMUTILINAS",
        "Pleuromutilina tópica dermatológica (sin masa/volumen cuantificado)",
        "pp. 2216-2217, 2224",
        "low",
        [
            "Impétigo en adultos y niños (>=9 meses) por S. aureus sensible o S. pyogenes mediante aplicación tópica cutánea (pp. 2217, 2224)",
        ],
        (
            "Inhibe la síntesis proteica bacteriana en la subunidad 50S cerca de los sitios A y P bloqueando la "
            "formación del enlace peptídico (p. 2216)."
        ),
        "Uso exclusivamente tópico cutáneo; absorción sistémica generalmente baja (puede aumentar en niños o piel lesionada; p. 2217).",
        "No cuantificada en Cap. 60 (absorción sistémica mínima; p. 2217).",
        "No cuantificada en Cap. 60.",
        "Acción local tópica.",
        "Absorción sistémica mínima en piel íntegra (p. 2217).",
        None,
        None,
        "Sin ajuste sistémico por absorción tópica mínima; bloqueada en dose gate por ausencia de masa/volumen por dosis en Goodman (solo 'capa delgada de crema al 1% c/12 h' p. 2217) y DailyMed ('up to 100 cm2').",
        "Sin ajuste sistémico por absorción tópica mínima (p. 2217).",
        "Uso tópico restringido a piel íntegra/impétigo limitado; evitar mucosas e ingestión (p. 2217).",
    ),

    # -------------------------------------------------------------------------
    # ESTREPTOGRAMINAS (1 nuevo: Goodman 14e)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-QUINUPRISTINA-DALFOPRISTINA",
        "Quinupristina/dalfopristina",
        "Quinupristin/dalfopristin",
        "Quinupristina + dalfopristina",
        ["Quinupristina/dalfopristina", "Quinupristin/dalfopristin", "Synercid"],
        "FAM-ESTREPTOGRAMINAS",
        "Estreptogramina IV combinada 30:70 anti-VRE",
        "pp. 2201, 2203, 2217-2218, 2224",
        "medium",
        [
            "Infecciones graves por Enterococcus faecium resistente a vancomicina (VRE) cuando no se dispone de alternativas más seguras/tolerables (pp. 2203, 2218, 2224)",
            "Infecciones complicadas de la piel y estructuras cutáneas por S. aureus sensible a meticilina o S. pyogenes (pp. 2218, 2224)",
        ],
        (
            "Combinación fija 30:70 (quinupristina B + dalfopristina A) con unión cooperativa sinérgica a la "
            "subunidad ribosómica 50S: dalfopristina aumenta la afinidad de quinupristina y bloquea la formación "
            "peptídica, mientras quinupristina impide la elongación (p. 2217)."
        ),
        "Solo administración intravenosa (infusión IV >=1 h; p. 2218).",
        "0.85 h (quinupristina) y 0.7 h (dalfopristina; p. 2218).",
        "No especificada en Cap. 60 (Vd 0.87 L/kg quinupristina y 0.71 L/kg dalfopristina; p. 2218).",
        "Metabolismo hepático por conjugación; además inhibe potentemente CYP3A4 (p. 2218).",
        "80% por excreción biliar y el resto por eliminación renal como fármaco activo (p. 2218).",
        (
            "Adultos IV (infecciones por E. faecium resistente a vancomicina e infecciones graves multirresistentes): "
            "7.5 mg/kg IV cada 8 a 12 h en infusión de al menos 1 h, preferentemente por catéter venoso central "
            "(pp. 2218, 2224)."
        ),
        "Goodman 14e",
        "NO requiere ajuste de dosis en insuficiencia renal ni se altera significativamente con diálisis peritoneal o hemodiálisis (p. 2218).",
        (
            "La insuficiencia hepática incrementa concentraciones plasmáticas de fármaco activo y metabolitos en "
            "180% (quinupristina) y 50% (dalfopristina), aumentando artralgias/mialgias; reducir frecuencia (p. 2218)."
        ),
        "Uso hospitalario reservado; evaluar cuidadosamente riesgo/beneficio e interacciones CYP3A4 en embarazo y lactancia (p. 2218).",
        "",
        ["FAM-INHIBIDORES-CYP3A4"],
    ),

    # -------------------------------------------------------------------------
    # FENICOLES (1 nuevo: Goodman 14e)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-CLORANFENICOL",
        "Cloranfenicol",
        "Chloramphenicol",
        "Cloranfenicol",
        ["Cloranfenicol", "Chloramphenicol", "Succinato de cloranfenicol"],
        "FAM-FENICOLES",
        "Fenicol de amplio espectro (uso estrictamente reservado por toxicidad letal)",
        "pp. 2218-2221, 2224",
        "high",
        [
            "Infecciones que ponen en peligro la vida en pacientes sin alternativas más seguras por resistencia o alergia grave a β-lactámicos: meningitis bacteriana (H. influenzae, N. meningitidis, S. pneumoniae) y enfermedades por rickettsias (pp. 2218, 2220, 2224)",
        ],
        (
            "Inhibe reversiblemente la peptidiltransferasa de la subunidad ribosómica 50S bacteriana impidiendo la "
            "transpeptidación, y también inhibe ribosomas mitocondriales 70S en células eritropoyéticas humanas (pp. 2218-2220)."
        ),
        "Absorción oral rápida en cápsula; vía parenteral como profármaco succinato de cloranfenicol hidrolizado por esterasas (hasta 30% se excreta antes de hidrolizarse; p. 2219).",
        "Variable (prolongada en neonatos y hepatopatía; p. 2220).",
        "No cuantificada en Cap. 60 (excelente distribución a líquidos corporales y LCR; p. 2220).",
        "Glucuronidación hepática hacia glucurónido inactivo; además inhibe enzimas CYP hepáticas (pp. 2220-2221).",
        "Eliminación hepática principal como glucurónido excretado en orina junto con cloranfenicol (el succinato profármaco se depura renalmente; pp. 2219-2220).",
        (
            "Reservado para infecciones potencialmente mortales sin alternativa más segura (rickettsiosis y meningitis "
            "en alergia grave a β-lactámicos, p. 2220): adultos y niños 50 mg/kg/día IV divididos cada 6 h "
            "(hasta 100 mg/kg/día por intervalos cortos en cuadros graves/resistentes, reduciendo a 50 mg/kg/día "
            "lo antes posible; en niños con meningitis 50 mg/kg/día IV c/6 h; vigilar concentraciones <25 mcg/mL; pp. 2220-2221)."
        ),
        "Goodman 14e",
        (
            "La semivida no se altera significativamente en insuficiencia renal o hemodiálisis en adultos y en general "
            "no requiere ajuste, aunque puede aumentar el succinato no hidrolizado (pp. 2219-2220)."
        ),
        (
            "Eliminación metabólica disminuida en disfunción hepática: REQUIERE ajuste de dosis y vigilancia de "
            "concentraciones plasmáticas (pp. 2220-2221)."
        ),
        (
            "CONTRAINDICADO EN RECIÉN NACIDOS / PREMATUROS por síndrome del lactante gris mortal (~40% mortalidad; "
            "deficiencia de glucuroniltransferasa y aclaramiento renal); evitar en embarazo a término y lactancia "
            "salvo infección mortal sin alternativa (pp. 2220-2221)."
        ),
    ),

    # -------------------------------------------------------------------------
    # ÁCIDOS SEUDOMÓNICOS (1 nuevo: DailyMed)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-MUPIROCINA",
        "Mupirocina",
        "Mupirocin",
        "Mupirocina",
        ["Mupirocina", "Mupirocin", "Mupirocina cálcica", "Bactroban"],
        "FAM-ACIDOS-SEUDOMONICOS",
        "Antibacteriano tópico dermatológico e intranasal antiestafilocócico",
        "p. 2221",
        "medium",
        [
            "Tratamiento tópico de impétigo y lesiones cutáneas traumáticas con infección secundaria por S. aureus o S. pyogenes (crema/ungüento 2%, p. 2221)",
            "Erradicación del estado de portador nasal de S. aureus en pacientes con colonización comprobada y alto riesgo de infección (ungüento intranasal 2%, p. 2221)",
        ],
        (
            "Mezcla de ácidos seudomónicos aislada de Pseudomonas fluorescens que se une reversiblemente e inhibe "
            "la isoleucil-tRNA sintasa bacteriana, bloqueando la síntesis proteica en grampositivos (p. 2221)."
        ),
        "Uso exclusivamente tópico/intranasal; absorción sistémica generalmente baja (~3.3% intranasal en adultos según DailyMed; aumenta en piel lesionada o neonatos/prematuros; p. 2221).",
        "No cuantificada en Cap. 60 (uso tópico local; p. 2221).",
        "No especificada en Cap. 60.",
        "Hidrólisis rápida a ácido mónico si existe mínima absorción sistémica (DailyMed).",
        "Eliminación local; el excipiente polietilenglicol del ungüento puede absorberse en piel dañada y requiere depuración renal (p. 2221).",
        (
            "Erradicación intranasal de portación de S. aureus en adultos y >=12 años (ungüento nasal 2% en tubo "
            "monodosis de 1.0 g): aplicar ~0.5 g totales por dosis (~0.25 g por fosa nasal, mitad del tubo en cada "
            "narina) cada 12 h durante 5 días, masajeando los lados de la nariz ~1 min y desechando el tubo tras "
            "cada uso [DailyMed: BACTROBAN NASAL (mupirocin calcium ointment 2%), setid b5777cde-7cd5-4fc8-a5a1-0ef4ddf6b5b1, "
            "pub. 2012-10-25]. Uso dermatológico tópico (crema o ungüento al 2%, p. 2221): capa delgada sobre lesiones/"
            "impétigo 3 veces/día hasta 10 días."
        ),
        "DailyMed",
        (
            "Evitar aplicación del ungüento en grandes superficies de piel dañada en pacientes con insuficiencia renal "
            "moderada a grave para prevenir acumulación sistémica de polietilenglicol (p. 2221)."
        ),
        "Sin ajuste hepático necesario en uso tópico/intranasal limitado (p. 2221).",
        "Uso tópico/intranasal con baja absorción sistémica en adultos; evitar en piel extensa lesionada y evitar contacto ocular (p. 2221).",
        "DailyMed setid b5777cde-7cd5-4fc8-a5a1-0ef4ddf6b5b1 (2012-10-25)",
    ),
]
