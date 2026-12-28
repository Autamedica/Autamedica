"""
Verified pharmacological families (5 new) and 31 new active ingredients extracted
from Goodman & Gilman 14e, Chapter 29: Fármacos que afectan la función excretora
renal (pp. 1028-1081, Edwin K. Jackson).

Strict non-fabrication & source-precedence rules:
- Existing CH-29 records (2 families: FAM-DIURETICOS-ASA-TIAZIDA,
  FAM-AHORRADORES-POTASIO; 5 active ingredients: DRG-FUROSEMIDA,
  DRG-HIDROCLOROTIAZIDA, DRG-ESPIRONOLACTONA, DRG-EPLERENONA,
  DRG-CLORURO-POTASIO) are NOT touched here.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (7 drugs:
  Bumetanida, Torsemida, Clortalidona, Amilorida, Triamtereno, Finerenona,
  Desmopresina).
- Where Goodman 14e lacks a complete numeric adult regimen, official openFDA
  human monotherapy labels fill ONLY `guardia_adult_dosing` with exact `setid`
  and publication date (11 drugs: Acetazolamida, Diclorfenamida, Metazolamida,
  Manitol, Ácido etacrínico, Clorotiazida, Indapamida, Metolazona, Pamabrom,
  Vasopresina, Tolvaptán).
- Drugs lacking numeric adult dosing in Goodman 14e and having 0 active human
  monotherapy systemic labels in openFDA/DailyMed remain explicitly blocked
  with `guardia_adult_dosing = None` and `dosing_source = None` (13 drugs:
  Glicerina [diurético osmótico], Isosorbida [diurético osmótico], Urea
  [diurético osmótico], Azosemida, Piretanida, Bendroflumetiazida,
  Meticlotiazida, Canrenona, Canrenoato de potasio, Nesiritida, Carperitida,
  Lipresina, Conivaptán).
- Zero cross-chapter stubs are created here; SGLT2 inhibitors (CH-51:
  Dapagliflozina, Empagliflozina, Canagliflozina) and metilxantinas (CH-44:
  Teofilina) remain in their primary chapters.
"""

from __future__ import annotations

REF_CH29 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 29 (Edwin K. Jackson)"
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
    bib = f"{REF_CH29}, {pages}."
    if bib_extra:
        bib = f"{REF_CH29}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-29",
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
        "id": "FAM-INHIBIDORES-ANHIDRASA-CARBONICA",
        "name_es": "Inhibidores de la anhidrasa carbónica",
        "parent_family_id": None,
        "source_chapter_id": "CH-29",
        "source_pages": "pp. 1038-1040, 1074-1075",
        "category": "Diurético proximal e inhibidor enzimático de anhidrasa carbónica",
        "clinical_domain": "renal",
        "mechanism_of_action": (
            "Inhiben de forma potente la metaloenzima de zinc anhidrasa carbónica unida a membrana (tipo IV) "
            "y citoplásmica (tipo II) en las células epiteliales del túbulo proximal (y de forma secundaria en "
            "túbulos colectores y cuerpo ciliar), suprimiendo casi por completo la reabsorción proximal de NaHCO3 "
            "y la secreción titulable de ácido (pp. 1038-1039)."
        ),
        "class_guardia_alerts": [
            "Efecto diurético autolimitado y pérdida de eficacia por acidosis metabólica hiperclorémica; ineficaces como diurético en monoterapia crónica (pp. 1039-1040, 1074).",
            "CONTRAINDICADOS en cirrosis hepática: la alcalinización urinaria desvía NH3 de origen renal hacia la circulación sistémica precipitando encefalopatía hepática (p. 1040).",
            "CONTRAINDICADOS en acidosis hiperclorémica o EPOC grave; riesgo de nefrolitiasis por fosfato cálcico en orina alcalina y toxicidad hematológica/cutánea por grupo sulfonamida (p. 1040).",
        ],
        "cross_reactivity_notes": (
            "Acetazolamida, diclorfenamida y metazolamida son derivados de sulfonamida capaces de causar "
            "reacciones alérgicas o depresión medular semejantes a otras sulfonamidas (p. 1040); vigilar "
            "antecedentes graves (SJS/NET/anafilaxia) conforme Cap. 57 p. 2131."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH29}, pp. 1038-1040, 1074-1075.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-DIURETICOS-OSMOTICOS",
        "name_es": "Diuréticos osmóticos",
        "parent_family_id": None,
        "source_chapter_id": "CH-29",
        "source_pages": "pp. 1040-1042, 1075",
        "category": "Diurético osmótico no reabsorbible",
        "clinical_domain": "renal",
        "mechanism_of_action": (
            "Solutos filtrados libremente en el glomérulo, con reabsorción tubular limitada y sin acción "
            "farmacológica directa sobre transportadores, que elevan la osmolalidad plasmática y tubular "
            "(túbulo proximal y rama descendente/ascendente del asa de Henle), reduciendo tonicidad medular y "
            "reabsorción de agua, NaCl y Mg2+ (pp. 1040-1041)."
        ),
        "class_guardia_alerts": [
            "Expansión aguda del volumen de líquido extracelular (ECFV) al extraer agua intracelular: puede precipitar edema pulmonar manifiesto en insuficiencia cardiaca o congestión pulmonar (p. 1042).",
            "CONTRAINDICADOS en anuria por nefropatía grave; riesgo de hiponatremia dilucional inicial o hipernatremia y deshidratación tardía (p. 1042).",
            "Manitol y urea están CONTRAINDICADOS en hemorragia craneal activa (p. 1042).",
        ],
        "cross_reactivity_notes": (
            "Polioles, anhidrohexitoles o solutos osmóticos no relacionados estructuralmente con sulfonamidas; "
            "sin reactividad cruzada inmunitaria de clase."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH29}, pp. 1040-1042, 1075.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-PEPTIDOS-NATRIURETICOS",
        "name_es": "Péptidos natriuréticos (inhibidores de conductos catiónicos CNGC)",
        "parent_family_id": None,
        "source_chapter_id": "CH-29",
        "source_pages": "pp. 1054-1056",
        "category": "Cardiorenal - Péptido natriurético recombinante IV",
        "clinical_domain": "cardiovascular",
        "mechanism_of_action": (
            "Agonistas de los receptores de péptidos natriuréticos NPRA acoplados a guanililciclasa particulada, "
            "elevando cGMP intracelular que inhibe de forma directa y por PKG los conductos catiónicos activados "
            "por nucleótidos cíclicos (CNGC) y la Na+,K+-ATPasa en el túbulo colector medular interno (IMCD), "
            "induciendo natriuresis, vasodilatación e inhibición de renina y aldosterona (pp. 1054-1056)."
        ),
        "class_guardia_alerts": [
            "Riesgo de hipotensión arterial sistémica durante infusión intravenosa (p. 1056).",
            "El estudio ASCEND-HF demostró ausencia de reducción en mortalidad o rehospitalización con nesiritida y solo alivio leve de la disnea, por lo que no se recomienda uso rutinario (p. 1056).",
        ],
        "cross_reactivity_notes": (
            "Péptidos recombinantes humanos de 28-32 aminoácidos homólogos de ANP y BNP endógenos; sin reactividad "
            "cruzada con diuréticos sulfonamídicos."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH29}, pp. 1054-1056.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-AGONISTAS-VASOPRESINA",
        "name_es": "Agonistas de receptores de vasopresina (V1 y V2)",
        "parent_family_id": None,
        "source_chapter_id": "CH-29",
        "source_pages": "pp. 1067-1073, 1076",
        "category": "Hormonal renal y vasoactivo - Agonistas AVP/DDAVP",
        "clinical_domain": "renal",
        "mechanism_of_action": (
            "Nonapéptidos que activan receptores V1 (V1a vascular/hepático acoplado a Gq-PLC-IP3-Ca2+ "
            "provocando vasoconstricción arterial, esplácnica y contracción de músculo liso GI; V1b hipofisario) "
            "y receptores V2 en túbulo colector y endotelio (Gs-cAMP-PKA con inserción apical de acuaporina-2, "
            "aumento de permeabilidad a urea/Na+ y liberación de factor VIII y factor de von Willebrand; "
            "pp. 1062-1067, 1072)."
        ),
        "class_guardia_alerts": [
            "Intoxicación hídrica e hiponatremia hipotónica grave mediada por receptor V2 (especialmente con polidipsia primaria, insuficiencia renal aguda o exceso de líquidos; p. 1073).",
            "CONTRAINDICADOS en diabetes insípida nefrógena y polidipsia primaria o psicógena (pp. 1073, 1076).",
            "Vasoconstricción coronaria y periférica mediada por receptor V1 (angina, isquemia miocárdica, arritmias, gangrena; p. 1073).",
        ],
        "cross_reactivity_notes": (
            "Análogos peptídicos de la 8-L-arginina vasopresina con afinidad variable por receptores de oxitocina "
            "a dosis altas (p. 1069); reacciones alérgicas desde urticaria hasta anafilaxia posibles (p. 1073)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH29}, pp. 1067-1073, 1076.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTAGONISTAS-VASOPRESINA",
        "name_es": "Antagonistas de receptores de vasopresina (acuaréticos / vaptanes)",
        "parent_family_id": None,
        "source_chapter_id": "CH-29",
        "source_pages": "pp. 1070-1074, 1076",
        "category": "Acuarético antagonista V2 / V1a-V2",
        "clinical_domain": "renal",
        "mechanism_of_action": (
            "Antagonistas competitivos no peptídicos de receptores V2 (tolvaptán selectivo V2) o mixtos V1a/V2 "
            "(conivaptán) que bloquean el tráfico de acuaporina-2 inducido por AVP en el túbulo colector, "
            "promoviendo excreción de agua libre de solutos sin pérdida significativa de electrolitos ni "
            "activación de retroalimentación tubuloglomerular (pp. 1071, 1074)."
        ),
        "class_guardia_alerts": [
            "Riesgo vital de síndrome de desmielinización osmótica por corrección excesivamente rápida de la hiponatremia: iniciar en ámbito hospitalario con vigilancia estrecha del Na+ sérico y no combinar con solución salina hipertónica (pp. 1074, 1076).",
            "CONTRAINDICADOS en hiponatremia hipovolémica, anuria e inhibidores potentes de CYP3A4 (p. ej., claritromicina, ketoconazol; p. 1074).",
            "Riesgo de deshidratación, hipotensión, hipopotasemia e hiperglucemia (p. 1074).",
        ],
        "cross_reactivity_notes": (
            "Antagonistas no peptídicos metabolizados extensamente por CYP3A4 (tolvaptán además sustrato e inhibidor "
            "de glucoproteína P); sin reactividad cruzada con diuréticos sulfonamídicos."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH29}, pp. 1070-1074, 1076.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # ------------------------------------------------------------------
    # 1..7: Goodman 14e numeric adult dosing (dosing_source = "Goodman 14e")
    # ------------------------------------------------------------------
    _drug(
        "DRG-BUMETANIDA",
        "Bumetanida",
        "Bumetanide",
        "Bumetanida",
        ["Bumetanide", "Bumex"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético de asa (inhibidor NKCC2)",
        "pp. 1042-1046, 1058, 1075; Cap. 33 pp. 1217-1219",
        "high",
        [
            "Edema asociado a insuficiencia cardiaca congestiva, cirrosis hepática, nefropatía crónica y síndrome nefrótico (pp. 1045, 1075; Cap. 33 pp. 1217-1218).",
            "Edema pulmonar agudo e hipertensión resistente cuando TFG <30 mL/min (pp. 1045, 1075).",
            "Hipercalcemia e hiponatremia grave asociada a solución salina hipertónica (pp. 1045, 1075).",
        ],
        (
            "Diurético de asa con potencia relativa 40 veces mayor que furosemida y grupo sulfonamida que inhibe "
            "el cotransportador Na+-K+-2Cl- (NKCC2) en la membrana luminal de la rama ascendente gruesa del asa "
            "de Henle, suprimiendo la reabsorción de ~25% del Na+ filtrado y de Ca2+/Mg2+ (pp. 1042-1043)."
        ),
        "Biodisponibilidad oral alta y constante de ~80% (>80% en Cap. 33 p. 1219, superior en consistencia a furosemida en edema de pared intestinal); disponible oral e inyectable (pp. 1042-1043).",
        "t1/2 de eliminación corta: 0.8 h (1 a 1.5 h en Cap. 33 pp. 1217, 1219); prolongada en enfermedad hepática (p. 1044).",
        "Alto índice de unión a proteínas plasmáticas; llega al túbulo por secreción proximal vía OAT1/OAT3 y MRP4 (p. 1044).",
        "38% metabolismo hepático significativo (Cuadro 29-4 p. 1043; p. 1044).",
        "62% excreción renal sin cambios (secreción tubular proximal vía OAT1/OAT3 y MRP4; Cuadro 29-4 pp. 1043-1044).",
        (
            "Insuficiencia cardiaca (HFrEF) y estados edematosos en adultos: inicio 0.5 a 1 mg VO; dosis diaria "
            "común 1 a 5 mg/día VO (en algoritmo de Brater puede incrementarse la frecuencia hasta 4 veces/día "
            "para superar la retención posdiurética de Na+; Cap. 29 p. 1058 Fig. 29-9; Cap. 33 Cuadro 33-5 pp. 1217-1218)."
        ),
        "Goodman 14e",
        (
            "La insuficiencia renal no altera de manera crítica la eliminación de bumetanida (eliminación mixta "
            "38% hepática), pero requiere dosis mayores para desplazar la curva dosis-respuesta en ERC avanzada; "
            "contraindicada en anuria sin respuesta (pp. 1045, 1219)."
        ),
        "La hepatopatía prolonga la t1/2 plasmática por metabolismo hepático del 38%; vigilar hipopotasemia y contracción de volumen en cirrosis (pp. 1044-1045).",
        "Evitar depleción aguda de volumen y perfusión placentaria en embarazo; vigilar electrolitos si es indispensable.",
        "Cap. 33 (Thomas Eschenhagen), Cuadro 33-5 pp. 1217-1219",
    ),
    _drug(
        "DRG-TORSEMIDA",
        "Torsemida",
        "Torsemide",
        "Torasemida",
        ["Torsemide", "Torasemida", "Demadex"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético de asa (derivado de sulfonilurea inhibidor NKCC2)",
        "pp. 1042-1046, 1058, 1075; Cap. 32 p. 1193; Cap. 33 pp. 1218-1219",
        "high",
        [
            "Insuficiencia cardiaca congestiva crónica (Goodman 14e destaca menor tasa de hospitalizaciones y mejor calidad de vida frente a furosemida; pp. 1045, 1075).",
            "Edema asociado a nefropatía crónica, cirrosis hepática y síndrome nefrótico (pp. 1045, 1075).",
            "Hipertensión resistente o hipertensión con TFG <30 mL/min (pp. 1045, 1193).",
        ],
        (
            "Diurético de asa derivado de sulfonilurea (potencia relativa 3 frente a furosemida) que bloquea "
            "el cotransportador Na+-K+-2Cl- (NKCC2) en la rama ascendente gruesa del asa de Henle y exhibe "
            "absorción oral predecible y vida media más prolongada entre los diuréticos de asa en EE.UU. (pp. 1042-1045)."
        ),
        "Biodisponibilidad oral alta y consistente de ~80% (Tmáx efecto máximo 1 a 2 h tras ingestión; solo oral en EE.UU.; pp. 1042-1044, 1219).",
        "3.5 h (3 a 4 h en Cap. 33 p. 1218; más prolongada que furosemida y bumetanida, permitiendo hasta 2 tomas/día; pp. 1043-1044, 1058).",
        "Alto índice de unión a proteínas plasmáticas; secretada al túbulo proximal vía OAT1/OAT3 y MRP4 (p. 1044).",
        "80% metabolismo hepático (Cuadro 29-4 p. 1043; pp. 1044-1045).",
        "20% excreción renal del fármaco intacto (secreción tubular proximal vía OAT1/OAT3 y MRP4; Cuadro 29-4 pp. 1043-1044).",
        (
            "Insuficiencia cardiaca (HFrEF) y edema en adultos: inicio 5 a 10 mg VO; dosis diaria común "
            "10 a 20 mg/día VO (en algoritmo de Brater puede administrarse hasta 2 veces/día; Cap. 29 p. 1058 "
            "Fig. 29-9; Cap. 33 Cuadro 33-5 p. 1218)."
        ),
        "Goodman 14e",
        (
            "La insuficiencia renal no afecta de forma crítica su eliminación (80% metabolismo hepático), pero "
            "la disminución del flujo renal y ácidos orgánicos acumulados desplazan la curva dosis-respuesta "
            "requiriendo ajuste de dosis; contraindicada en anuria refractaria (pp. 1045, 1059, 1219)."
        ),
        "Metabolismo hepático predominante (80%): la enfermedad hepática prolonga la t1/2 de eliminación; evitar depleción de volumen en cirrosis (pp. 1044-1045).",
        "Precaución en embarazo por riesgo de contracción del volumen extracelular; vigilar hipopotasemia e hipomagnesemia.",
        "Cap. 32 p. 1193; Cap. 33 Cuadro 33-5 pp. 1218-1219",
    ),
    _drug(
        "DRG-CLORTALIDONA",
        "Clortalidona",
        "Chlorthalidone",
        "Clortalidona",
        ["Chlorthalidone", "Hygroton", "Thalitone"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético semejante a tiazida de acción prolongada (inhibidor NCC)",
        "pp. 1046-1048, 1075; Cap. 32 pp. 1172-1174, 1192; Cap. 33 p. 1218; Ap. I p. 2899",
        "critical",
        [
            "Hipertensión arterial de primera elección (evidencia sólida y superioridad sobre hidroclorotiazida en control tensional de 24 h y eventos cardiovasculares; pp. 1047, 1075, 1172-1173).",
            "Edema asociado a insuficiencia cardiaca congestiva, cirrosis hepática, síndrome nefrótico y glomerulonefritis aguda; bloqueo tubular secuencial (pp. 1047, 1075, 1218).",
            "Nefrolitiasis cálcica, osteoporosis y diabetes insípida nefrógena (pp. 1047, 1075, 1192).",
        ],
        (
            "Diurético semejante a tiazida con estructura de arilsulfonamida (no benzotiadiazina) que inhibe "
            "el cotransportador Na+-Cl- (ENCC1/NCC/SLC12A3) en el túbulo contorneado distal; su secuestro "
            "eritrocitario y prolongada t1/2 brindan natriuresis y control antihipertensivo sostenidos de 24 h "
            "(pp. 1046-1047, 1172)."
        ),
        "65% por vía oral (64 ± 10% en Ap. I p. 2899; Tmáx 13.8 ± 6.3 h tras dosis de 50-100 mg).",
        "47 h (47 ± 22 h en Ap. I p. 2899; 50 h en Cuadro 33-5 p. 1218; secuestrada en eritrocitos y prolongada en edad avanzada).",
        "75 ± 1% unida a proteínas plasmáticas (Ap. I p. 2899; unión significativa a anhidrasa carbónica eritrocitaria).",
        "10% excreción biliar y 25% vía desconocida/metabólica (Cuadro 29-5 p. 1046; Ap. I p. 2899).",
        "65% excreción renal del fármaco intacto (depuración renal reducida en edad avanzada o dosis altas >200 mg; p. 1046, Ap. I p. 2899).",
        (
            "Hipertensión arterial en adultos: 12.5 a 25 mg/día VO (dosis máxima diaria 25 mg en monoterapia "
            "para evitar muerte súbita e hipopotasemia; Cap. 32 pp. 1172-1173). Insuficiencia cardiaca (HFrEF): "
            "inicio 50 mg VO; dosis diaria común 50 a 100 mg/día VO (Cap. 33 Cuadro 33-5 p. 1218)."
        ),
        "Goodman 14e",
        (
            "Pierde eficacia como diurético o antihipertensivo cuando la TFG <30 a 40 mL/min (preferir diurético "
            "de asa, metolazona o indapamida, o asociar a diurético de asa en bloqueo secuencial; pp. 1047, 1173, 1219)."
        ),
        "Usar con precaución en cirrosis hepática: la hipopotasemia y alcalosis metabólica pueden precipitar encefalopatía hepática.",
        (
            "Cruza la barrera placentaria (riesgo de pérdida transitoria de volumen e hipoperfusión placentaria) "
            "y aparece en leche materna: evitar en lactancia y usar en embarazo solo con vigilancia estrecha (Cap. 32 p. 1174)."
        ),
        "Cap. 32 pp. 1172-1174, 1192; Cap. 33 Cuadro 33-5 p. 1218; Ap. I p. 2899",
    ),
    _drug(
        "DRG-AMILORIDA",
        "Amilorida",
        "Amiloride",
        "Amilorida",
        ["Amiloride", "Midamor"],
        "FAM-AHORRADORES-POTASIO",
        "Diurético ahorrador de potasio (bloqueador directo de ENaC)",
        "pp. 1048-1050, 1069, 1075; Cap. 32 p. 1175; Cap. 33 pp. 1218-1219",
        "high",
        [
            "Asociación con tiazidas o diuréticos de asa para prevenir o corregir la hipopotasemia/hipomagnesemia e incrementar la respuesta natriurética en HTA o edema (pp. 1049, 1075, 1175).",
            "Tratamiento de elección del síndrome de Liddle (hiperactividad constitutiva de ENaC, refractario a antagonistas MR; pp. 1049, 1051, 1075).",
            "Diabetes insípida nefrógena inducida por litio (bloquea la captación de Li+ por ENaC en túbulo colector) y aerosol en fibrosis quística (pp. 1049, 1069, 1075).",
        ],
        (
            "Base orgánica que bloquea de manera directa y reversible el poro de los conductos epiteliales de Na+ "
            "(ENaC, subunidades alfa/beta/gamma) en la membrana luminal del túbulo distal tardío y túbulo colector "
            "cortical, reduciendo el voltaje negativo luminal y frenando la secreción de K+, H+, Ca2+ y Mg2+ (pp. 1048-1049)."
        ),
        "Biodisponibilidad oral baja del 15% al 25% (Cuadro 29-6 p. 1049).",
        "21 h en Cuadro 29-6 (p. 1049; 10 a 24 h en Cap. 33 Cuadro 33-5 p. 1218).",
        "No especificada numéricamente en Goodman 14e.",
        "No sufre biotransformación hepática significativa; se elimina intacta en orina (p. 1049).",
        "Excreción renal predominante sin cambios mediante transporte secretor de bases orgánicas en túbulo proximal y filtración (pp. 1048-1049).",
        (
            "Insuficiencia cardiaca (HFrEF, ahorrador de K+) en adultos: con antagonistas de RAS, inicio "
            "2.5 mg/día VO y dosis diaria común 5 a 10 mg/día; sin antagonistas de RAS, inicio 5 mg/día VO y "
            "dosis diaria común 10 a 20 mg/día (Cap. 33 Cuadro 33-5 p. 1218)."
        ),
        "Goodman 14e",
        (
            "CONTRAINDICADA en insuficiencia renal (riesgo elevado de hiperpotasemia mortal) y si existe "
            "hiperpotasemia basal o suplementación concomitante con K+ (pp. 1049, 1075; Cap. 33 p. 1218)."
        ),
        "No requiere metabolismo hepático (eliminación renal intacta); útil en ascitis asociada a tiazidas/asa vigilando K+ y creatinina (p. 1049).",
        "Datos limitados en embarazo y lactancia; evitar si existe riesgo de hipovolemia o hiperpotasemia.",
        "Cap. 32 p. 1175; Cap. 33 Cuadro 33-5 pp. 1218-1219",
    ),
    _drug(
        "DRG-TRIAMTERENO",
        "Triamtereno",
        "Triamterene",
        "Triantereno",
        ["Triamterene", "Dyrenium"],
        "FAM-AHORRADORES-POTASIO",
        "Diurético ahorrador de potasio (bloqueador directo de ENaC)",
        "pp. 1048-1050, 1075; Cap. 32 p. 1175; Cap. 33 pp. 1218-1219",
        "medium",
        [
            "Combinación con diuréticos tiazídicos o de asa en hipertensión o estados edematosos (IC, cirrosis, ERC leve) para prevenir depleción de K+ y Mg2+ (pp. 1049, 1075, 1175).",
            "Síndrome de Liddle como alternativa bloqueadora de ENaC (pp. 1049, 1051, 1075).",
        ],
        (
            "Base orgánica con potencia relativa 0.1 frente a amilorida que bloquea los conductos epiteliales de Na+ "
            "(ENaC) en la membrana luminal del túbulo distal tardío y túbulo colector, disminuyendo la fuerza "
            "impulsora negativa luminal para la excreción de K+ y H+ (pp. 1048-1049)."
        ),
        "Biodisponibilidad oral aproximada del 50% (Cuadro 29-6 p. 1049).",
        "4 h (Cuadro 29-6 p. 1049; 8 a 16 h en Cap. 33 Cuadro 33-5 p. 1218; prolongada en hepatopatía o falla renal).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso hacia un metabolito activo, el sulfato de 4-hidroxitriamtereno, secretado en orina (p. 1049).",
        "Excreción urinaria del metabolito activo (sulfato de 4-hidroxitriamtereno) mediante sistema de bases/ácidos orgánicos (p. 1049).",
        (
            "Insuficiencia cardiaca (HFrEF, ahorrador de K+) en adultos: con antagonistas de RAS, inicio "
            "25 mg/día VO y dosis diaria común 100 mg/día; sin antagonistas de RAS, inicio 50 mg/día VO y "
            "dosis diaria común 200 mg/día (Cap. 33 Cuadro 33-5 p. 1218)."
        ),
        "Goodman 14e",
        (
            "CONTRAINDICADO en insuficiencia renal y ante hiperpotasemia por riesgo vital de hiperpotasemia y "
            "acumulación de su metabolito activo renal; riesgo de nefritis intersticial y cálculos renales "
            "(pp. 1049-1050, 1218)."
        ),
        (
            "La hepatopatía incrementa su toxicidad por alteración del metabolismo a 4-hidroxitriamtereno; "
            "además es antagonista débil del ácido fólico y precipita megaloblastosis en cirrosis (pp. 1049-1050)."
        ),
        "Antagonista débil del folato: evitar en embarazo salvo ausencia de alternativas más seguras (amilorida).",
        "Cap. 32 p. 1175; Cap. 33 Cuadro 33-5 pp. 1218-1219",
    ),
    _drug(
        "DRG-FINERENONA",
        "Finerenona",
        "Finerenone",
        "Finerenona",
        ["Finerenone", "Kerendia", "Firialta"],
        "FAM-AHORRADORES-POTASIO",
        "Antagonista no esteroideo selectivo del receptor mineralocorticoide",
        "pp. 1050-1053, 1076; Cap. 33 p. 1233",
        "high",
        [
            "Nefropatía crónica asociada a diabetes mellitus tipo 2 en adultos para reducir el riesgo de deterioro renal sostenido, insuficiencia renal terminal, infarto de miocardio no letal, hospitalización por IC y muerte cardiovascular (pp. 1052, 1076).",
        ],
        (
            "Bloqueador/antagonista competitivo no esteroideo selectivo del receptor de mineralocorticoides (MR) "
            "que impide la unión de aldosterona y el reclutamiento de coactivadores transcripcionales, reduciendo "
            "inflamación y fibrosis cardiorrenal y excreción urinaria de K+ con afinidad mínima por receptores "
            "de andrógenos o progesterona (pp. 1050-1052)."
        ),
        "Biodisponibilidad oral del 44% debido a metabolismo de primer paso intestinal y hepático (Cuadro 29-7 p. 1050; p. 1052).",
        "t1/2 aproximada de 2 h (Cuadro 29-7 p. 1050; p. 1052).",
        "No especificada numéricamente en Goodman 14e.",
        "Eliminación principal mediante metabolismo extenso por CYP3A4 hacia metabolitos inactivos (p. 1052).",
        "Excreción de metabolitos inactivos tras biotransformación predominante por CYP3A4 (p. 1052).",
        (
            "Nefropatía crónica asociada a diabetes mellitus tipo 2 en adultos: dosis inicial 20 mg VO/día si "
            "depuración de creatinina >60 mL/min; reducir la dosis inicial a 10 mg VO/día si depuración de "
            "creatinina <=60 mL/min (contraindicada si depuración de creatinina <=25 mL/min; Cap. 29 p. 1053)."
        ),
        "Goodman 14e",
        (
            "Reducir dosis inicial de 20 mg a 10 mg/día cuando CrCl <=60 mL/min; CONTRAINDICADA cuando "
            "CrCl <=25 mL/min o ante hiperpotasemia basal (p. 1053)."
        ),
        "Metabolizada por CYP3A4 y pared intestinal/hepática: contraindicada con inhibidores potentes de CYP3A4 (pp. 1052-1053).",
        "Evitar durante embarazo y lactancia (bloqueo del eje mineralocorticoide y riesgo de hiperpotasemia fetal/materna).",
        "Cap. 33 p. 1233",
    ),
    _drug(
        "DRG-DESMOPRESINA",
        "Desmopresina",
        "Desmopressin",
        "Desmopressina",
        ["Desmopressin", "DDAVP", "Acetato de desmopresina", "Minirin", "Stimate"],
        "FAM-AGONISTAS-VASOPRESINA",
        "Agonista sintético selectivo del receptor V2 de vasopresina",
        "pp. 1067-1073, 1076",
        "critical",
        [
            "Diabetes insípida central (fármaco estándar preferido; relación antidiurética/vasopresora ~3.000 veces mayor que vasopresina; pp. 1068-1069, 1072-1073, 1076).",
            "Trastornos hemorrágicos: enfermedad de von Willebrand tipo I y algunos casos tipo IIn, hemofilia A leve a moderada, uremia, cirrosis y sangrado por heparina/antiplaquetarios (eleva factor VIII y vWF >6 h; pp. 1073, 1076).",
            "Enuresis nocturna primaria (en tabletas al acostarse; no usar aerosol intranasal por hiponatremia) y cefalea pospunción lumbar (p. 1073).",
        ],
        (
            "Análogo sintético de vasopresina (1-desamino-8-D-arginina vasopresina) con selectividad ~3.000 veces "
            "mayor por receptores V2 frente a V1: activa Gs-adenililciclasa-PKA en células principales colectoras "
            "para insertar acuaporina-2 en la membrana apical (antidiuresis) y estimula la liberación endotelial "
            "de factor VIII y multímeros de factor de von Willebrand (pp. 1064-1068, 1072-1073)."
        ),
        "Inactivada por tripsina en TGI cuando se ingiere (requiere dosis orales altas de 0.1-1.2 mg/día); duración intranasal 6 a 20 h; disponible IV/SC, aerosol/tubo nasal y tabletas (pp. 1072-1073).",
        "75 min a 3.5 h (p. 1073).",
        "No especificada en Goodman 14e (péptido nonapeptídico).",
        "Inactivación por tripsina intestinal (vía oral) y peptidasas hepáticas/renales (p. 1073).",
        "Degradación por peptidasas hepáticas y renales y excreción renal (p. 1073).",
        (
            "Diabetes insípida central en adultos: intranasal 10 a 40 μg/día en 1 sola dosis o dividida en 2 o 3 "
            "aplicaciones; oral 0.1 a 1.2 mg/día; SC o IV 2 a 4 μg/día (Cap. 29 pp. 1072-1073). "
            "Trastornos hemorrágicos (vWD tipo I, hemofilia A leve a moderada, disfunción plaquetaria urémica): "
            "0.3 μg/kg IV a intervalos de 12 a 24 h según respuesta clínica (desarrolla taquifilaxia tras varios "
            "días por agotamiento de depósitos endoteliales; Cap. 29 p. 1073)."
        ),
        "Goodman 14e",
        (
            "Útil a 0.3 μg/kg IV para corregir tiempo de sangrado en insuficiencia renal, pero NO debe usarse en "
            "insuficiencia renal aguda ni para antidiuresis crónica con riesgo de intoxicación hídrica; "
            "contraindicada en DI nefrógena (p. 1073)."
        ),
        "Puede corregir tiempo de sangrado en cirrosis hepática; vigilar equilibrio hídrico por riesgo de hiponatremia si existe ascitis o retención hídrica (p. 1073).",
        (
            "El embarazo puede revelar o acentuar DI central por aumento de vasopresinasa circulante; "
            "desmopresina es resistente a vasopresinasa y preferida en DI central gestacional, vigilando Na+ sérico (p. 1069)."
        ),
    ),
    # ------------------------------------------------------------------
    # 8..18: Goodman 14e lacks numeric adult dosing -> openFDA Rx monotherapy
    #        fill ONLY (dosing_source = "FDA label" with setid & pub date)
    # ------------------------------------------------------------------
    _drug(
        "DRG-ACETAZOLAMIDA",
        "Acetazolamida",
        "Acetazolamide",
        "Acetazolamida",
        ["Acetazolamide", "Diamox"],
        "FAM-INHIBIDORES-ANHIDRASA-CARBONICA",
        "Inhibidor oral/IV de la anhidrasa carbónica",
        "pp. 1038-1040, 1074-1075; Cap. 20 p. 717; Cap. 74 pp. 2738-2739",
        "high",
        [
            "Glaucoma crónico de ángulo abierto y preparación preoperatoria en glaucoma agudo de ángulo cerrado (pp. 1040, 1074, 2738-2739).",
            "Edema refractario asociado a resistencia diurética en bloqueo secuencial, alcalosis metabólica posdiurética, enfermedad de gran altitud (mal de montaña) e hipertensión intracraneal idiopática (pp. 1040, 1074-1075).",
            "Adyuvante en crisis convulsivas de ausencia y parálisis periódica familiar (limitada por tolerancia; pp. 717, 1040).",
        ],
        (
            "Prototipo de los inhibidores de la anhidrasa carbónica (potencia relativa 1; derivado sulfonamídico) "
            "que bloquea la anhidrasa carbónica tipos II y IV en túbulo proximal renal (aumentando excreción de "
            "HCO3-, Na+ y K+ hasta pH urinario ~8), cuerpo ciliar ocular (disminuyendo humor acuoso) y SNC "
            "(pp. 1038-1040)."
        ),
        "Biodisponibilidad oral casi del 100% (Cuadro 29-2 p. 1038).",
        "6 a 9 h (Cuadro 29-2 p. 1038).",
        "No especificada numéricamente en Goodman 14e.",
        "No metabolizada significativamente; eliminación inalterada (p. 1038).",
        "Excreción renal intacta del fármaco (R en Cuadro 29-2 p. 1038).",
        (
            "Glaucoma crónico de ángulo abierto en adultos: 250 mg a 1 g/24 h VO (dosis divididas si >250 mg); "
            "glaucoma agudo de ángulo cerrado: 250 mg VO cada 4 h o dosis inicial 500 mg seguida de 125 a 250 mg "
            "cada 4 h | Edema en insuficiencia cardiaca: inicio 250 a 375 mg (5 mg/kg) VO una vez al día por "
            "la mañana (días alternos para recuperar respuesta) | Epilepsia: 8 a 30 mg/kg/día VO divididos "
            "(rango óptimo 375 a 1000 mg/día; inicio adyuvante 250 mg/día) [FDA label: Acetazolamide oral, "
            "setid 0913db35-3f08-4d82-8394-486bd9a487c4, pub. 2026-11-04]."
        ),
        "FDA label",
        (
            "CONTRAINDICADA en enfermedad o disfunción renal marcada, hiponatremia, hipopotasemia o acidosis "
            "hiperclorémica (Goodman p. 1040 y etiqueta FDA)."
        ),
        (
            "CONTRAINDICADA en cirrosis hepática o disfunción hepática marcada: la alcalinización urinaria desvía "
            "amoníaco renal a sangre precipitando encefalopatía hepática (p. 1040)."
        ),
        (
            "Teratogénica en roedores (defectos de extremidades en etiqueta FDA); usar en embarazo solo si el "
            "beneficio justifica el riesgo fetal; decidir suspensión de lactancia o del fármaco."
        ),
        "FDA label (Acetazolamide, setid 0913db35-3f08-4d82-8394-486bd9a487c4, pub. 2026-11-04)",
    ),
    _drug(
        "DRG-DICLORFENAMIDA",
        "Diclorfenamida",
        "Dichlorphenamide",
        "Diclorfenamida",
        ["Dichlorphenamide", "Keveyis", "Ormalvi"],
        "FAM-INHIBIDORES-ANHIDRASA-CARBONICA",
        "Inhibidor oral de la anhidrasa carbónica",
        "pp. 1038-1040, 1075",
        "medium",
        [
            "Parálisis periódica familiar primaria hiperpotasémica, hipopotasémica y variantes relacionadas (aprobada específicamente por FDA; pp. 1040, 1075).",
            "Glaucoma de ángulo abierto (p. 1040).",
        ],
        (
            "Inhibidor oral de la anhidrasa carbónica con potencia relativa 30 veces mayor que acetazolamida "
            "que reduce la excitabilidad muscular patológica en parálisis periódica familiar (mecanismo vinculado "
            "a inducción de acidosis metabólica e inhibición de CA proximal; pp. 1038-1040)."
        ),
        "Datos insuficientes (ID) en Cuadro 29-2 de Goodman 14e (p. 1038).",
        "Datos insuficientes (ID) en Cuadro 29-2 de Goodman 14e (p. 1038).",
        "No especificada en Goodman 14e.",
        "Datos insuficientes (ID) en Cuadro 29-2 de Goodman 14e (p. 1038).",
        "Datos insuficientes (ID) en Cuadro 29-2 de Goodman 14e (p. 1038).",
        (
            "Parálisis periódica primaria en adultos (Goodman 14e pp. 1040, 1075 no indica posología numérica): "
            "inicio 50 mg VO una o dos veces al día; titular semanalmente según respuesta individual entre dosis "
            "mínima de 50 mg/día y máxima recomendada de 200 mg/día (evaluar eficacia a los 2 meses y vigilar "
            "K+ y bicarbonato séricos) [FDA label: ORMALVI (dichlorphenamide), "
            "setid 3989e220-6502-449b-be39-e2689acce08c, pub. 2026-12-07]."
        ),
        "FDA label",
        "Vigilar K+ y bicarbonato séricos; precaución en disfunción renal y riesgo de acidosis hiperclorémica o nefrolitiasis cálcica (p. 1040).",
        "CONTRAINDICADA en insuficiencia hepática o cirrosis: puede agravar o precipitar encefalopatía hepática (p. 1040 y etiqueta FDA).",
        "Teratogénica en ratas (etiqueta FDA); evitar en embarazo salvo beneficio claro y vigilar riesgo de hipopotasemia.",
        "FDA label (ORMALVI, setid 3989e220-6502-449b-be39-e2689acce08c, pub. 2026-12-07)",
    ),
    _drug(
        "DRG-METAZOLAMIDA",
        "Metazolamida",
        "Methazolamide",
        "Metazolamida",
        ["Methazolamide", "Neptazane"],
        "FAM-INHIBIDORES-ANHIDRASA-CARBONICA",
        "Inhibidor oral de la anhidrasa carbónica",
        "pp. 1038-1040; Cap. 74 pp. 2738-2739",
        "medium",
        [
            "Glaucoma crónico de ángulo abierto y glaucoma secundario cuando los inhibidores tópicos resultan insuficientes (suele causar menos parestesias y molestias GI que comprimidos de acetazolamida; pp. 1040, 2738-2739).",
        ],
        (
            "Inhibidor oral de la anhidrasa carbónica (potencia relativa >1 y <10 frente a acetazolamida) con "
            "mayor vida media y menor dependencia de excreción renal directa que acetazolamida (pp. 1038-1040)."
        ),
        "Biodisponibilidad oral casi del 100% (Cuadro 29-2 p. 1038).",
        "Aproximadamente 14 h (Cuadro 29-2 p. 1038).",
        "No especificada numéricamente en Goodman 14e.",
        "Cerca de 75% metabolismo hepático (Cuadro 29-2 p. 1038).",
        "Cerca de 25% excreción renal del fármaco intacto (Cuadro 29-2 p. 1038).",
        (
            "Glaucoma en adultos (Goodman 14e pp. 1038-1040, 2738 cita comprimidos de 25 y 50 mg sin posología): "
            "50 a 100 mg VO dos o tres veces al día (puede asociarse a mióticos y agentes osmóticos) "
            "[FDA label: Methazolamide, setid 1698aa2d-a962-4bcc-8646-4fff532b645b, pub. 2026-03-27]."
        ),
        "FDA label",
        "CONTRAINDICADA en enfermedad o disfunción renal marcada, hipopotasemia, hiponatremia y acidosis hiperclorémica (p. 1040 y etiqueta FDA).",
        "CONTRAINDICADA en cirrosis o disfunción hepática marcada por riesgo de encefalopatía hepática y metabolismo hepático del 75% (pp. 1038, 1040).",
        "Teratogénica en ratas a dosis altas (etiqueta FDA); usar en embarazo solo si el beneficio justifica el riesgo fetal.",
        "FDA label (Methazolamide, setid 1698aa2d-a962-4bcc-8646-4fff532b645b, pub. 2026-03-27)",
    ),
    _drug(
        "DRG-MANITOL",
        "Manitol",
        "Mannitol",
        "Manitol",
        ["Mannitol", "Osmitrol", "Aridol"],
        "FAM-DIURETICOS-OSMOTICOS",
        "Diurético osmótico intravenoso (y polvo inhalado diagnóstico/FQ)",
        "pp. 1040-1042, 1075; Cap. 74 p. 2739",
        "critical",
        [
            "Reducción aguda de la presión intracraneal / edema cerebral (antes y después de neurocirugía o en traumatismo craneoencefálico) y descenso agudo de la presión intraocular en glaucoma agudo (pp. 1042, 1075, 2739).",
            "Tratamiento del síndrome de desequilibrio dialítico, irrigación urológica y diuresis forzada en ciertas intoxicaciones (pp. 1041-1042, 1075).",
            "Polvo seco inhalado aprobado por FDA para fibrosis quística en adultos y prueba diagnóstica de hiperreactividad bronquial (pp. 1041-1042, 1075).",
        ],
        (
            "Polialcohol hexosa no reabsorbible que se filtra libremente en el glomérulo y eleva la osmolalidad "
            "plasmática y tubular, extrayendo agua del espacio intracelular (incluidos cerebro y ojo), reduciendo "
            "la tonicidad de la médula renal e inhibiendo la reabsorción de agua, NaCl y Mg2+ en asa de Henle y "
            "túbulo proximal (pp. 1040-1042)."
        ),
        "Biodisponibilidad oral insignificante (administración IV o polvo inhalado; p. 1041).",
        "0.25 a 1.7 h en función renal normal; se prolonga a 6 a 36 h en insuficiencia renal (Cuadro 29-3 p. 1041).",
        "No aplica (soluto osmótico extracelular no unido a proteínas).",
        "20% metabolismo y excreción biliar combinados (Cuadro 29-3 p. 1041).",
        "80% excreción renal del fármaco intacto por filtración glomerular (Cuadro 29-3 p. 1041).",
        (
            "Adultos IV únicamente (Goodman 14e pp. 1041-1042 no precisa dosis numérica): rango habitual total "
            "50 a 200 g IV en 24 h (habitualmente ~100 g/24 h) ajustando ritmo para mantener diuresis >=30-50 mL/h | "
            "Reducción de presión intracraneal, edema cerebral o PIO: 1.5 a 2 g/kg IV (solución al 25%) en "
            "30 a 60 min | Dosis de prueba en oliguria marcada: ~0.2 g/kg IV en 3 a 5 min | Prevención/tratamiento "
            "de oliguria: 50 a 100 g IV (solución 5-25%) | Reacción hemolítica transfusional: 20 g IV en 5 min "
            "[FDA label: Mannitol Injection IV, setid 430669d7-9ad1-9a04-e063-6394a90ababb, pub. 2025-11-07]."
        ),
        "FDA label",
        (
            "CONTRAINDICADO en anuria establecida por nefropatía grave; la t1/2 aumenta de 0.25-1.7 h hasta "
            "6-36 h en insuficiencia renal y exige dosis de prueba en oliguria (pp. 1041-1042)."
        ),
        "Eliminación predominantemente renal (80%); sin contraindicación hepática directa (a diferencia de urea; p. 1042).",
        "Evaluar riesgo/beneficio en embarazo; la expansión rápida del volumen plasmático y cambios osmolares exigen monitorización estrecha.",
        "FDA label (Mannitol Injection IV, setid 430669d7-9ad1-9a04-e063-6394a90ababb, pub. 2025-11-07)",
    ),
    _drug(
        "DRG-ACIDO-ETACRINICO",
        "Ácido etacrínico",
        "Ethacrynic acid",
        "Ácido etacrínico",
        ["Ethacrynic acid", "Etacrinato de sodio", "Ethacrynate sodium", "Edecrin"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético de asa no sulfonamídico (derivado del ácido fenoxiacético)",
        "pp. 1042-1046, 1075; Cap. 33 p. 1219",
        "high",
        [
            "PRIMERA ELECCIÓN como diurético de asa en pacientes con alergia grave documentada a las sulfonamidas (no contiene grupo sulfonamida; pp. 1042, 1045, 1075; Cap. 33 p. 1219).",
            "Edema pulmonar agudo (etacrinato de sodio IV) y edema refractario por insuficiencia cardiaca, cirrosis hepática, síndrome nefrótico o nefropatía crónica (pp. 1042, 1045, 1075).",
        ],
        (
            "Derivado del ácido fenoxiacético (potencia relativa 0.7; único diurético de asa clínico en EE.UU. "
            "carente de radical sulfonamida) que inhibe el cotransportador Na+-K+-2Cl- (NKCC2) en la rama "
            "ascendente gruesa del asa de Henle (pp. 1042-1043, 1219)."
        ),
        "Biodisponibilidad oral del 100%; disponible en tabletas orales y etacrinato de sodio inyectable IV (pp. 1042-1043).",
        "1 h (Cuadro 29-4 p. 1043).",
        "Alto índice de unión a proteínas plasmáticas; secreción tubular proximal por sistema de ácidos orgánicos (p. 1044).",
        "33% metabolismo hepático (Cuadro 29-4 p. 1043).",
        "67% excreción renal del fármaco intacto (Cuadro 29-4 p. 1043).",
        (
            "Edema en adultos (Goodman 14e pp. 1042-1045, 1075 no detalla esquema numérico): VO (después de "
            "comidas) inicio 50 a 100 mg/día (día 1: 50 mg/día; día 2: 50 mg c/12 h si precisa), mantenimiento "
            "habitual 50 a 200 mg/día (máximo excepcional 200 mg c/12 h en edema refractario grave) [FDA label: "
            "Ethacrynic Acid oral, setid c0b17629-7e4a-4c9c-9577-4f7904564628, pub. 2026-07-06] | IV (etacrinato "
            "sódico en edema pulmonar agudo / urgencia): 50 mg o 0.5 a 1 mg/kg IV lento (dosis única máxima "
            "100 mg; evitar vía SC/IM) [FDA label: Ethacrynate Sodium IV, setid 3313ed5d-7991-408f-872b-d5a701aa6d83, "
            "pub. 2026-08-21]."
        ),
        "FDA label",
        (
            "CONTRAINDICADO en anuria y suspender si aparece azoemia u oliguria progresiva; mayor riesgo de "
            "ototoxicidad irreversible en insuficiencia renal o coadministrado con aminoglucósidos (pp. 1045, 1075)."
        ),
        "Metabolismo del 33% y riesgo de alcalosis hipoclorémica/encefalopatía hepática en cirrosis; vigilar electrolitos estrechamente.",
        "Reservar en embarazo solo si es estrictamente necesario (evitar contracción del volumen); suspender lactancia o fármaco según etiqueta FDA.",
        "FDA labels (Ethacrynic Acid setid c0b17629-7e4a-4c9c-9577-4f7904564628, pub. 2026-07-06; Ethacrynate Sodium setid 3313ed5d-7991-408f-872b-d5a701aa6d83, pub. 2026-08-21)",
    ),
    _drug(
        "DRG-CLOROTIAZIDA",
        "Clorotiazida",
        "Chlorothiazide",
        "Clorotiazida",
        ["Chlorothiazide", "Clorotiazida sódica", "Diuril"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético tiazídico prototipo (oral e IV)",
        "pp. 1046-1048, 1075; Cap. 32 p. 1172",
        "medium",
        [
            "Edema por insuficiencia cardiaca congestiva, cirrosis hepática, síndrome nefrótico y nefropatía crónica (particularmente útil cuando se requiere vía IV en imposibilidad oral; pp. 1047, 1075).",
            "Hipertensión arterial y diabetes insípida nefrógena (pp. 1047, 1075).",
        ],
        (
            "Benzotiadiazina original (potencia relativa 0.1 frente a hidroclorotiazida) que inhibe el "
            "cotransportador Na+-Cl- (NCC/SLC12A3) en la membrana luminal del túbulo contorneado distal, "
            "aumentando la excreción de Na+, Cl- y K+ y reduciendo la excreción renal de Ca2+ (pp. 1046-1047, 1172)."
        ),
        "Biodisponibilidad oral baja y dependiente de dosis (9% a 56% en Cuadro 29-5 p. 1046); única tiazida clásica con formulación sódica IV.",
        "1.5 h (Cuadro 29-5 p. 1046).",
        "No especificada numéricamente en Goodman 14e (acceso al túbulo por secreción proximal OAT1/OAT3 y MRP4).",
        "Eliminación sin transformación metabólica significativa (p. 1046).",
        "Excreción renal inalterada (R en Cuadro 29-5 p. 1046).",
        (
            "Adultos (Goodman 14e pp. 1046-1048, 1075 no indica posología numérica): Edema 500 mg a 1 g VO o "
            "IV lento (evitar extravasación y vías IM/SC) 1 o 2 veces/día | Hipertensión arterial: inicio "
            "500 mg a 1 g/día VO en 1 toma o dosis divididas (raramente hasta 2 g/día dividido) "
            "[FDA labels: DIURIL oral, setid bd936e35-1af8-42da-bcc0-f22489d68574, pub. 2021-11-01; "
            "Chlorothiazide Sodium IV, setid 82dd0bdd-e6bd-48ea-8f58-c8bf71bbfe2c, pub. 2026-08-04]."
        ),
        "FDA label",
        "CONTRAINDICADA en anuria; pierde eficacia diurética y antihipertensiva cuando TFG <30 a 40 mL/min (pp. 1047, 1173).",
        "Usar con cautela en hepatopatía/cirrosis por riesgo de hipopotasemia, alcalosis hipoclorémica y coma hepático.",
        "Las tiazidas cruzan la placenta (riesgo de hipoperfusión placentaria) y pasan a leche materna: evitar en lactancia (Cap. 32 p. 1174).",
        "FDA labels (DIURIL setid bd936e35-1af8-42da-bcc0-f22489d68574, pub. 2021-11-01; Chlorothiazide Sodium setid 82dd0bdd-e6bd-48ea-8f58-c8bf71bbfe2c, pub. 2026-08-04)",
    ),
    _drug(
        "DRG-INDAPAMIDA",
        "Indapamida",
        "Indapamide",
        "Indapamida",
        ["Indapamide", "Lozol", "Natrilix"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético semejante a tiazida de acción prolongada",
        "pp. 1046-1048, 1075; Cap. 32 pp. 1172, 1192; Cap. 33 p. 1233",
        "critical",
        [
            "Hipertensión arterial (fármaco semejante a tiazida de vida media prolongada con mejor reducción de eventos cardiovasculares y control tensional de 24 h frente a hidroclorotiazida; pp. 1047, 1075, 1172, 1192).",
            "Edema asociado a insuficiencia cardiaca congestiva y bloqueo tubular secuencial (mantiene eficacia con TFG <30-40 mL/min a diferencia de tiazidas clásicas; pp. 1047, 1192, 1233).",
        ],
        (
            "Diurético semejante a tiazida (potencia relativa 20 frente a hidroclorotiazida) inhibidor del "
            "cotransportador Na+-Cl- (NCC) en el túbulo contorneado distal; su vida media prolongada y "
            "excreción metabólica permiten conservar eficacia incluso con TFG reducida <30-40 mL/min (pp. 1046-1047)."
        ),
        "Biodisponibilidad oral del 93% (Cuadro 29-5 p. 1046).",
        "14 h (Cuadro 29-5 p. 1046).",
        "No especificada numéricamente en Goodman 14e.",
        "Eliminación predominantemente por metabolismo hepático (M en Cuadro 29-5 p. 1046).",
        "Metabolismo hepático y excreción de metabolitos (M en Cuadro 29-5 p. 1046).",
        (
            "Adultos VO (Goodman 14e pp. 1046-1048, 1075 no indica posología numérica): Hipertensión arterial "
            "inicio 1.25 mg VO 1 vez/día por la mañana (aumentar a 2.5 mg/día tras 4 semanas y hasta máx. "
            "5 mg/día tras otras 4 semanas si precisa; dosis >=5 mg aumentan hipopotasemia) | Edema en "
            "insuficiencia cardiaca congestiva: inicio 2.5 mg VO 1 vez/día por la mañana (subir a 5 mg/día "
            "tras 1 semana si precisa) [FDA label: Indapamide oral, setid 59cd3331-7afe-432a-8b50-39533fd5f392, "
            "pub. 2026-05-13]."
        ),
        "FDA label",
        (
            "CONTRAINDICADA en anuria; posible excepción entre tiazidas que conserva eficacia con TFG <30-40 mL/min "
            "(pp. 1047, 1192, 1233); vigilar electrolitos y función renal."
        ),
        "Metabolismo hepático predominante (Cuadro 29-5 p. 1046): usar con cautela en hepatopatía avanzada por riesgo de desequilibrio electrolítico y encefalopatía.",
        "Cruza la placenta (riesgo de hipoperfusión placentaria) y requiere suspender lactancia o el fármaco si se considera esencial (Cap. 32 p. 1174; etiqueta FDA).",
        "FDA label (Indapamide, setid 59cd3331-7afe-432a-8b50-39533fd5f392, pub. 2026-05-13)",
    ),
    _drug(
        "DRG-METOLAZONA",
        "Metolazona",
        "Metolazone",
        "Metolazona",
        ["Metolazone", "Zaroxolyn"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético semejante a tiazida (bloqueo tubular secuencial)",
        "pp. 1037, 1046-1048, 1059, 1075; Cap. 32 pp. 1173, 1192-1193; Cap. 33 pp. 1219, 1233",
        "high",
        [
            "Bloqueo tubular secuencial en resistencia a diuréticos de asa (muy adecuada por sus efectos significativos adicionales en el túbulo proximal junto a furosemida/bumetanida/torsemida; pp. 1046-1047, 1059, 1219).",
            "Edema en insuficiencia renal crónica con TFG <30-40 mL/min, insuficiencia cardiaca congestiva y síndrome nefrótico (mantiene eficacia con TFG baja; pp. 1047, 1173, 1219).",
            "Hipertensión arterial leve a moderada (p. 1075).",
        ],
        (
            "Diurético semejante a tiazida (derivado quinazolínico, potencia relativa 10) que inhibe el "
            "cotransportador Na+-Cl- (NCC) en el túbulo contorneado distal y ejerce inhibición adicional de "
            "la reabsorción en el túbulo proximal (aumenta excreción de HCO3- y fosfato; Cuadro 29-1 p. 1037), "
            "conservando actividad diurética cuando la TFG <30 mL/min (pp. 1046-1047, 1059)."
        ),
        "Biodisponibilidad oral del 65% (formulaciones de liberación estándar vs rápida no intercambiables; Cuadro 29-5 p. 1046; etiqueta FDA).",
        "8 a 14 h (Cuadro 29-5 p. 1046).",
        "Alta unión a proteínas plasmáticas y eritrocitos.",
        "10% excreción biliar y 10% metabolismo hepático (Cuadro 29-5 p. 1046).",
        "80% excreción renal del fármaco intacto (Cuadro 29-5 p. 1046).",
        (
            "Adultos VO en toma única diaria (Goodman 14e pp. 1046-1048, 1059, 1075 no indica dosis numérica; "
            "no intercambiar formulaciones estándar con formulaciones de rápida absorción): Edema en insuficiencia "
            "cardiaca o enfermedad renal 5 a 20 mg VO cada 24 h | Hipertensión arterial esencial leve a moderada "
            "2.5 a 5 mg VO cada 24 h [FDA label: Metolazone Tablets, setid 1a8c38aa-362e-6bcc-e063-6294a90a1e05, "
            "pub. 2026-02-11]."
        ),
        "FDA label",
        (
            "CONTRAINDICADA en anuria; conserva eficacia diurética con TFG <30 mL/min (pp. 1047, 1173), pero al "
            "combinarse con diuréticos de asa exige vigilancia muy estrecha de K+, Na+, Mg2+ y volemia (p. 1219)."
        ),
        "CONTRAINDICADA en coma o precoma hepático; riesgo de desequilibrio hidroelectrolítico grave en cirrosis.",
        "Cruza la barrera placentaria y se excreta en leche materna: evitar en lactancia y vigilar riesgo de hipoperfusión placentaria (Cap. 32 p. 1174).",
        "FDA label (Metolazone, setid 1a8c38aa-362e-6bcc-e063-6294a90a1e05, pub. 2026-02-11)",
    ),
    _drug(
        "DRG-PAMABROM",
        "Pamabrom",
        "Pamabrom",
        "Pamabrom",
        ["Pamabrom", "8-bromoteofilina"],
        None,
        "Diurético metilxantínico leve (antagonista de receptores A1 de adenosina)",
        "p. 1056",
        "low",
        [
            "Alivio sintomático de la retención hídrica leve asociada al síndrome premenstrual (comercializado sin prescripción en EE.UU.; p. 1056).",
        ],
        (
            "Mezcla 1:1 de 8-bromoteofilina (metilxantina activa) y 2-amino-2-metil-1-propanol; induce "
            "diuresis/natriuresis leve con ahorro de K+ probablemente por antagonismo de receptores renales A1 "
            "de adenosina en el túbulo proximal (p. 1056)."
        ),
        "Activo por vía oral; farmacocinética detallada poco caracterizada en Goodman 14e (p. 1056).",
        "No especificada en Goodman 14e (p. 1056).",
        "No especificada en Goodman 14e.",
        "Metabolismo de componente metilxantínico (8-bromoteofilina) poco caracterizado en Cap. 29 (p. 1056).",
        "No especificada en Goodman 14e (p. 1056).",
        (
            "Retención hídrica premenstrual en adultos y >=12 años (Goodman 14e p. 1056 no indica dosis): "
            "50 mg (1 comprimido) VO con un vaso de agua cada 6 h según necesidad; máximo 200 mg (4 comprimidos) "
            "en 24 h (beber 6-8 vasos de agua/día) [FDA OTC label: Pamprin Bloat (pamabrom 50 mg), "
            "setid 42f1846d-2d57-5221-e063-6394a90a3a9f, pub. 2025-12-31]."
        ),
        "FDA label",
        "Sin datos numéricos de ajuste en insuficiencia renal en Goodman 14e (p. 1056); evitar sin indicación médica.",
        "Sin datos específicos en Goodman 14e (p. 1056).",
        "Sin datos específicos en Goodman 14e; consultar al médico en embarazo o lactancia antes de uso OTC.",
        "FDA OTC label (Pamprin Bloat, setid 42f1846d-2d57-5221-e063-6394a90a3a9f, pub. 2025-12-31)",
    ),
    _drug(
        "DRG-VASOPRESINA",
        "Vasopresina",
        "Vasopressin",
        "Vasopressina",
        ["Vasopressin", "Arginina vasopresina", "AVP", "ADH", "8-L-arginina vasopresina", "Vasostrict"],
        "FAM-AGONISTAS-VASOPRESINA",
        "Hormona antidiurética y vasopresor peptídico (agonista V1/V2)",
        "pp. 1060-1073, 1076",
        "critical",
        [
            "Choque por vasodilatación / choque séptico refractario a líquidos y norepinefrina (única indicación aprobada por FDA para vasopresina IV en EE.UU.; pp. 1072, 1076).",
            "Hemorragia digestiva por várices esofágicas (urgencia hasta endoscopia; asociar nitroglicerina para atenuar cardiotoxicidad V1) y reducción de sangrado quirúrgico (pp. 1072, 1076).",
            "Íleo posoperatorio / distensión abdominal y valoración diagnóstica inicial o poliuria posquirúrgica transitoria en DI central (pp. 1072-1073, 1076).",
        ],
        (
            "Nonapéptido idéntico a la hormona antidiurética endógena humana (8-L-arginina vasopresina) que activa "
            "receptores V1a (vasoconstricción arterial sistémica y esplácnica potente, agregación plaquetaria, "
            "contracción GI), V1b (liberación de ACTH) y V2 (conservación renal de agua vía acuaporina-2 y "
            "liberación de factor VIII/vWF; pp. 1060-1068, 1072)."
        ),
        "Inactivada rápidamente por tripsina oral; administración IV, IM, SC o intranasal (pp. 1072-1073).",
        "17 a 35 min en plasma tras administración parenteral (efecto antidiurético IM/SC dura 2 a 8 h; p. 1073).",
        "No especificada en Goodman 14e.",
        "Desactivación rápida por peptidasas tisulares, particularmente en hígado y riñón (p. 1073).",
        "Inactivación por peptidasas hepáticas y renales y excreción renal (p. 1073).",
        (
            "Choque vasodilatador en adultos (Goodman 14e pp. 1072-1073 remite a norepinefrina + vasopresina sin "
            "pauta numérica): infusión IV continua diluida a 0.1 U/mL o 1 U/mL en SSF 0.9% o D5W | choque "
            "séptico: inicio 0.01 U/min (rango habitual 0.01 a 0.07 U/min) | choque poscardiotomía: inicio "
            "0.03 U/min (rango habitual 0.03 a 0.1 U/min); titular en incrementos de 0.005 U/min cada 10 a 15 min "
            "hasta lograr presión arterial objetivo [FDA label: Vasopressin Injection, "
            "setid 386a8e67-1f18-6513-e063-6294a90a5ffe, pub. 2025-12-18]."
        ),
        "FDA label",
        "No usar en insuficiencia renal aguda, diabetes insípida nefrógena o polidipsia primaria por riesgo grave de intoxicación hídrica e hiponatremia (pp. 1073, 1076).",
        "Degradación hepática por peptidasas; útil en urgencias de várices esofágicas pero con extrema cautela vascular.",
        "Puede inducir contracciones uterinas a través de receptores de oxitocina y su depuración aumenta en 2.º-3.º trimestre (pp. 1069, 1073; etiqueta FDA).",
        "FDA label (Vasopressin Injection, setid 386a8e67-1f18-6513-e063-6294a90a5ffe, pub. 2025-12-18)",
    ),
    _drug(
        "DRG-TOLVAPTAN",
        "Tolvaptán",
        "Tolvaptan",
        "Tolvaptana",
        ["Tolvaptan", "Samsca", "Jynarque", "OPC-41061"],
        "FAM-ANTAGONISTAS-VASOPRESINA",
        "Acuarético oral antagonista selectivo del receptor V2 de vasopresina",
        "pp. 1070-1071, 1074, 1076",
        "high",
        [
            "Hiponatremia hipervolémica y normovolémica clínicamente significativa (incluido SIADH, insuficiencia cardiaca y cirrosis, con inicio intrahospitalario; pp. 1074, 1076).",
            "Lentificación del deterioro de la función renal en adultos con riesgo de nefropatía poliquística autosómica dominante (ADPKD) de progresión rápida (p. 1074).",
        ],
        (
            "Antagonista no peptídico selectivo del receptor V2 (OPC-41061) activo por vía oral que bloquea el "
            "efecto antidiurético de AVP en el túbulo colector, aumentando la excreción de agua libre sin "
            "modificar la excreción de electrolitos ni activar la retroalimentación tubuloglomerular (pp. 1071, 1074)."
        ),
        "Activo por vía oral (disponibilidad oral adecuada; administrar sin restricción hídrica las primeras 24 h; pp. 1072, 1074).",
        "2.8 a 12 h (p. 1074).",
        "Alta unión a proteínas plasmáticas.",
        "Eliminación completa mediante metabolismo por CYP3A4; es además sustrato e inhibidor de glucoproteína P (p. 1074).",
        "Menos del 1% se excreta intacto en la orina; depuración metabólica casi total vía CYP3A4 (p. 1074).",
        (
            "Adultos VO (Goodman 14e p. 1074 indica inicio hospitalario y límite de 30 días en hiponatremia sin "
            "posología numérica): Hiponatremia hipervolémica o normovolémica (inicio y reinicio intrahospitalario; "
            "máx. 30 días por hepatotoxicidad): inicio 15 mg VO 1 vez/día, aumentar >=24 h después a 30 mg/día "
            "hasta máx. 60 mg/día [FDA label: Tolvaptan, setid 5b14ba2b-9f80-41d6-9613-f16d3cf37d25, "
            "pub. 2026-08-05] | Nefropatía poliquística autosómica dominante (ADPKD): inicio 60 mg/día VO "
            "(45 mg al despertar + 15 mg 8 h después), titular semanalmente a 60+30 mg/día y hasta 90+30 mg/día "
            "(120 mg/día) [FDA label: Jynarque, setid 3febc0a1-9e5a-4ce0-843d-210f21d862c4, pub. 2026-09-30]."
        ),
        "FDA label",
        "CONTRAINDICADO en anuria (sin beneficio) y en hiponatremia hipovolémica; vigilar Na+ sérico estrechamente por riesgo de desmielinización osmótica (p. 1074).",
        (
            "Puede causar daño hepático grave/irreversible: limitar tratamiento de hiponatremia a <=30 días, "
            "evitar en enfermedad hepática (fuera de cirrosis vigilada en hiponatremia) y vigilar ALT/AST/bilirrubina "
            "en ADPKD (p. 1074 y etiqueta FDA)."
        ),
        "Puede causar daño fetal según estudios en animales; NO recomendada la lactancia materna durante el tratamiento (etiqueta FDA).",
        "FDA labels (Tolvaptan setid 5b14ba2b-9f80-41d6-9613-f16d3cf37d25, pub. 2026-08-05; Jynarque setid 3febc0a1-9e5a-4ce0-843d-210f21d862c4, pub. 2026-09-30)",
        pk_classifier_families=["FAM-INHIBIDORES-PGP"],
    ),
    # ------------------------------------------------------------------
    # 19..31: Blocked explicitly in NULL (no complete adult regimen in
    #         Goodman 14e AND 0 active human monotherapy Rx labels in
    #         openFDA/DailyMed -> guardia_adult_dosing=None, dosing_source=None)
    # ------------------------------------------------------------------
    _drug(
        "DRG-GLICERINA",
        "Glicerina (diurético osmótico)",
        "Glycerin (osmotic diuretic)",
        "Glicerol",
        ["Glycerin", "Glicerol", "Glycerol oral"],
        "FAM-DIURETICOS-OSMOTICOS",
        "Diurético osmótico oral",
        "pp. 1040-1042; Cap. 74 p. 2739",
        "low",
        [
            "Reducción transitoria a corto plazo de la presión intraocular en ataques agudos de glaucoma o preoperatorio ocular cuando el paciente tolera vía oral (pp. 1041-1042, 2739).",
        ],
        (
            "Soluto osmótico activo por vía oral (disponible en EE.UU. según p. 1040) que eleva la osmolalidad "
            "plasmática y extrae líquido intraocular e intracelular sin actividad directa sobre receptores (pp. 1040-1042)."
        ),
        "Activa por vía oral (Cuadro 29-3 p. 1041).",
        "0.5 a 0.75 h (Cuadro 29-3 p. 1041).",
        "No aplica (soluto osmótico extracelular).",
        "80% metabolismo hepático (la glicerina se metaboliza y puede causar hiperglucemia; Cuadro 29-3 p. 1041, p. 1042).",
        "80% metabolismo y 20% vía desconocida (Cuadro 29-3 p. 1041).",
        None,
        None,
        "Contraindicada en anuria por enfermedad renal grave; precaución en insuficiencia cardiaca o edema pulmonar (pp. 1042, 2739); sin dosis numérica sistémica en Goodman 14e ni etiqueta Rx monofármaco en openFDA/DailyMed.",
        "Se metaboliza extensamente (80%) generando glucosa (riesgo de hiperglucemia; p. 1042).",
        "Sin datos numéricos ni etiqueta Rx sistémica aprobada en Goodman 14e o openFDA.",
    ),
    _drug(
        "DRG-ISOSORBIDA-OSMOTICA",
        "Isosorbida (diurético osmótico)",
        "Isosorbide (osmotic diuretic)",
        "Isossorbida (diurético osmótico)",
        ["Isosorbide oral osmotic", "Ismotic"],
        "FAM-DIURETICOS-OSMOTICOS",
        "Diurético osmótico oral (no disponible en EE.UU.)",
        "p. 1041",
        "low",
        [
            "Reducción osmótica de volumen líquido o presión intraocular/intracraneal en países donde se comercializa (no disponible en EE.UU.; p. 1041).",
        ],
        (
            "Dianhidrosorbitol osmóticamente activo por vía oral (distinto del dinitrato y mononitrato de isosorbida "
            "vasodilatadores de Cap. 31) que eleva la osmolalidad plasmática y tubular (p. 1041)."
        ),
        "Activa por vía oral (Cuadro 29-3 p. 1041).",
        "5 a 9.5 h (Cuadro 29-3 p. 1041).",
        "No aplica (soluto osmótico extracelular).",
        "No sufre biotransformación significativa.",
        "Excreción renal del fármaco intacto (R en Cuadro 29-3 p. 1041).",
        None,
        None,
        "Contraindicada en anuria por nefropatía grave (p. 1042); sin dosis adulta en Goodman 14e y no disponible en EE.UU. (0 etiquetas Rx en openFDA/DailyMed).",
        "Eliminación renal intacta; precaución si existe ascitis o congestión pulmonar por expansión del ECFV (p. 1042).",
        "Sin datos en Goodman 14e ni etiqueta Rx activa en openFDA/DailyMed.",
    ),
    _drug(
        "DRG-UREA",
        "Urea (diurético osmótico)",
        "Urea (osmotic diuretic)",
        "Ureia",
        ["Urea IV", "Ureaphil"],
        "FAM-DIURETICOS-OSMOTICOS",
        "Diurético osmótico intravenoso (no disponible en EE.UU.)",
        "pp. 1041-1042",
        "low",
        [
            "Diuresis osmótica para reducción aguda de presión intraocular o intracraneal (administración IV; no disponible en EE.UU.; pp. 1041-1042).",
        ],
        (
            "Soluto osmótico parenteral no reabsorbible en grado suficiente que extrae agua intracelular hacia el "
            "ECFV, reduce la tonicidad medular y aumenta la excreción urinaria de agua y electrolitos (pp. 1041-1042)."
        ),
        "Biodisponibilidad oral insignificante para acción osmótica diurética; debe administrarse por vía IV (p. 1041).",
        "1.2 h (Cuadro 29-3 p. 1041).",
        "No aplica.",
        "Metabolismo mínimo en administración IV.",
        "Excreción renal intacta (R en Cuadro 29-3 p. 1041).",
        None,
        None,
        "CONTRAINDICADA en anuria por nefropatía grave y hemorragia craneal activa; causa trombosis o dolor por extravasación (p. 1042); sin dosis adulta en Goodman 14e ni etiqueta IV en openFDA/DailyMed.",
        "CONTRAINDICADA en disfunción hepática debido al riesgo de elevación de amoníaco sanguíneo (p. 1042).",
        "Sin datos en Goodman 14e ni etiqueta IV activa en openFDA/DailyMed.",
    ),
    _drug(
        "DRG-AZOSEMIDA",
        "Azosemida",
        "Azosemide",
        "Azosemida",
        ["Azosemide"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético de asa (no disponible en EE.UU.)",
        "pp. 1042-1043",
        "low",
        [
            "Diuresis en estados edematosos (listada en Cuadro 29-4 p. 1043; no disponible en EE.UU.).",
        ],
        (
            "Diurético de asa con potencia relativa 1 frente a furosemida que inhibe el cotransportador Na+-K+-2Cl- "
            "(NKCC2) en la rama ascendente gruesa del asa de Henle (pp. 1042-1043)."
        ),
        "Biodisponibilidad oral del 12% (Cuadro 29-4 p. 1043).",
        "2.5 h (Cuadro 29-4 p. 1043).",
        "Alto índice de unión a proteínas plasmáticas (clase diuréticos de asa; p. 1044).",
        "63% metabolismo hepático (Cuadro 29-4 p. 1043; nota: suma 27% R + 63% M reportada en tabla).",
        "27% excreción renal del fármaco intacto (Cuadro 29-4 p. 1043).",
        None,
        None,
        "Comparte precauciones de diuréticos de asa en anuria y ERC (p. 1045); sin pauta numérica adulta en Goodman 14e y no disponible en EE.UU. (0 etiquetas openFDA/DailyMed).",
        "Metabolismo predominante (63%): vigilar acumulación en hepatopatía avanzada (pp. 1043-1044).",
        "Sin datos específicos en Goodman 14e ni etiqueta openFDA/DailyMed.",
    ),
    _drug(
        "DRG-PIRETANIDA",
        "Piretanida",
        "Piretanide",
        "Piretanida",
        ["Piretanide"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético de asa (no disponible en EE.UU.)",
        "pp. 1042-1043",
        "low",
        [
            "Diuresis en estados edematosos e hipertensión en mercados fuera de EE.UU. (listada en Cuadro 29-4 p. 1043; no disponible en EE.UU.).",
        ],
        (
            "Diurético de asa con potencia relativa 3 frente a furosemida que inhibe el cotransportador Na+-K+-2Cl- "
            "(NKCC2) en la rama ascendente gruesa del asa de Henle (pp. 1042-1043)."
        ),
        "Biodisponibilidad oral del 80% (Cuadro 29-4 p. 1043).",
        "0.6 a 1.5 h (Cuadro 29-4 p. 1043).",
        "Alto índice de unión a proteínas plasmáticas (clase diuréticos de asa; p. 1044).",
        "50% metabolismo hepático (Cuadro 29-4 p. 1043).",
        "50% excreción renal del fármaco intacto (Cuadro 29-4 p. 1043).",
        None,
        None,
        "Comparte precauciones de diuréticos de asa en anuria y ERC (p. 1045); sin dosis adulta en Goodman 14e ni etiqueta en openFDA/DailyMed.",
        "Eliminación mixta 50% hepática / 50% renal: vigilar electrolitos y t1/2 en cirrosis.",
        "Sin datos específicos en Goodman 14e ni etiqueta openFDA/DailyMed.",
    ),
    _drug(
        "DRG-BENDROFLUMETIAZIDA",
        "Bendroflumetiazida",
        "Bendroflumethiazide",
        "Bendroflumetiazida",
        ["Bendroflumethiazide", "Bendrofluazide"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético tiazídico (solo combinación fija en EE.UU.)",
        "pp. 1046-1048",
        "medium",
        [
            "Hipertensión arterial y manejo de edema como diurético tiazídico (Cuadro 29-5 p. 1046).",
        ],
        (
            "Derivado benzotiadiazínico (potencia relativa 10 frente a hidroclorotiazida) que inhibe el "
            "cotransportador Na+-Cl- (NCC/SLC12A3) en el túbulo contorneado distal (pp. 1046-1047)."
        ),
        "Biodisponibilidad oral del 100% (Cuadro 29-5 p. 1046).",
        "3 a 3.9 h (Cuadro 29-5 p. 1046).",
        "Unión variable a proteínas plasmáticas (p. 1047).",
        "70% metabolismo hepático (Cuadro 29-5 p. 1046).",
        "30% excreción renal intacta (Cuadro 29-5 p. 1046).",
        None,
        None,
        "Pierde eficacia cuando TFG <30-40 mL/min (p. 1047); sin dosis adulta monofármaco en Goodman 14e ni etiqueta Rx monofármaco en openFDA/DailyMed (solo combinación fija con nadolol).",
        "70% metabolismo hepático: precaución por riesgo de hipopotasemia y encefalopatía en cirrosis (p. 1047).",
        "Las tiazidas cruzan la placenta y pasan a leche materna; evitar en lactancia (Cap. 32 p. 1174).",
    ),
    _drug(
        "DRG-METICLOTIAZIDA",
        "Meticlotiazida",
        "Methyclothiazide",
        "Meticlotiazida",
        ["Methyclothiazide", "Enduron"],
        "FAM-DIURETICOS-ASA-TIAZIDA",
        "Diurético tiazídico (retirado/no disponible en EE.UU.)",
        "pp. 1046, 1075",
        "low",
        [
            "Hipertensión arterial y edema en monografías históricas (Cuadro 29-5 p. 1046 y Cuadro resumen p. 1075; no disponible en EE.UU.).",
        ],
        (
            "Derivado benzotiadiazínico (potencia relativa 10 frente a hidroclorotiazida) que inhibe el "
            "cotransportador Na+-Cl- (NCC) en el túbulo contorneado distal (pp. 1046-1047)."
        ),
        "Datos insuficientes (ID) en Cuadro 29-5 de Goodman 14e (p. 1046).",
        "Datos insuficientes (ID) en Cuadro 29-5 de Goodman 14e (p. 1046).",
        "No especificada en Goodman 14e.",
        "Metabolismo hepático predominante (M en Cuadro 29-5 p. 1046).",
        "Eliminación predominantemente metabólica (M en Cuadro 29-5 p. 1046).",
        None,
        None,
        "Pierde eficacia con TFG <30-40 mL/min (p. 1047); sin dosis adulta en Goodman 14e y no disponible en EE.UU. (0 etiquetas openFDA/DailyMed).",
        "Metabolismo predominante (M): vigilar electrolitos en hepatopatía.",
        "Las tiazidas cruzan la placenta y aparecen en leche materna (Cap. 32 p. 1174).",
    ),
    _drug(
        "DRG-CANRENONA",
        "Canrenona",
        "Canrenone",
        "Canrenona",
        ["Canrenone"],
        "FAM-AHORRADORES-POTASIO",
        "Antagonista esteroideo del receptor de mineralocorticoides (no disponible en EE.UU.)",
        "pp. 1050, 1052-1053; Ap. I p. 2910",
        "low",
        [
            "Estados edematosos, ascitis cirrótica e hiperaldosteronismo secundario fuera de EE.UU. (también principal metabolito activo de espironolactona y producto de conversión de canrenoato de potasio; pp. 1050, 1052).",
        ],
        (
            "Antagonista esteroideo competitivo del receptor de mineralocorticoides (MR) en túbulo distal tardío "
            "y túbulo colector cortical que impide la síntesis de proteínas inducidas por aldosterona (AIP) y "
            "reduce la excreción de K+ y H+ (pp. 1050-1052)."
        ),
        "Biodisponibilidad oral del 80% (Cuadro 29-7 p. 1050; no disponible en EE.UU.).",
        "3.7 a 22 h (Cuadro 29-7 p. 1050; vida media prolongada responsable del ajuste en días de espironolactona).",
        "Alto índice de unión a proteínas plasmáticas.",
        "Eliminación por metabolismo hepático (M en Cuadro 29-7 p. 1050; los salicilatos reducen su secreción tubular p. 1053).",
        "Metabolismo hepático predominante y secreción tubular renal inhibida por salicilatos (pp. 1050, 1053).",
        None,
        None,
        "Contraindicada en hiperpotasemia basal o insuficiencia renal grave por riesgo letal de hiperpotasemia (p. 1053); sin dosis adulta en Goodman 14e ni registro openFDA/DailyMed.",
        "Semivida prolongada en cirrosis (requiere ajuste en días como espironolactona); riesgo de acidosis metabólica hiperclorémica en cirrosis (p. 1053).",
        "Evitar en embarazo por potencial actividad antiandrogénica esteroidea de clase espironolactona.",
        "Ap. I p. 2910",
    ),
    _drug(
        "DRG-CANRENOATO-POTASIO",
        "Canrenoato de potasio",
        "Potassium canrenoate",
        "Canrenoato de potássio",
        ["Potassium canrenoate", "Canrenoate potassium"],
        "FAM-AHORRADORES-POTASIO",
        "Antagonista esteroideo de MR (profármaco/forma parenteral; no disponible en EE.UU.)",
        "pp. 1050, 1052",
        "low",
        [
            "Edema e hiperaldosteronismo en uso clínico fuera de EE.UU. (profármaco activo que se convierte a canrenona en el organismo; pp. 1050, 1052).",
        ],
        (
            "Antagonista esteroideo del receptor de mineralocorticoides (MR) hidrosoluble, activo en sí mismo y "
            "convertido en el organismo a canrenona, que bloquea los efectos transcripcionales de la aldosterona "
            "en túbulo colector cortical (pp. 1050-1052)."
        ),
        "Biodisponibilidad oral del 100% (Cuadro 29-7 p. 1050; no disponible en EE.UU.).",
        "3.7 a 22 h (Cuadro 29-7 p. 1050).",
        "Alto índice de unión a proteínas plasmáticas.",
        "Conversión sistémica a canrenona y metabolismo hepático (pp. 1050, 1052).",
        "Metabolismo (M en Cuadro 29-7 p. 1050).",
        None,
        None,
        "Contraindicado en hiperpotasemia o insuficiencia renal grave por alto riesgo de hiperpotasemia (p. 1053); sin dosis adulta en Goodman 14e ni etiqueta en openFDA/DailyMed.",
        "Precaución estrecha en cirrosis hepática por riesgo de acumulación de canrenona y acidosis metabólica (pp. 1052-1053).",
        "Evitar en embarazo por potencial actividad antiandrogénica esteroidea.",
    ),
    _drug(
        "DRG-NESIRITIDA",
        "Nesiritida",
        "Nesiritide",
        "Nesiritida",
        ["Nesiritide", "Natrecor", "BNP recombinante humano"],
        "FAM-PEPTIDOS-NATRIURETICOS",
        "Péptido natriurético cerebral recombinante IV (descontinuado en EE.UU.)",
        "pp. 1055-1056",
        "low",
        [
            "Insuficiencia cardiaca congestiva aguda descompensada con disnea en reposo o con actividad mínima (uso rutinario NO recomendado tras estudio ASCEND-HF; descontinuada en EE.UU.; pp. 1055-1056).",
        ],
        (
            "BNP humano recombinante de 32 aminoácidos que activa el receptor NPRA-guanililciclasa elevando cGMP, "
            "inhibiendo los conductos catiónicos no selectivos (CNGC) y la Na+,K+-ATPasa en el IMCD y reduciendo "
            "resistencia vascular y presión de llenado ventricular (pp. 1055-1056)."
        ),
        "Administración únicamente intravenosa (péptido de 32 aminoácidos; p. 1056).",
        "t1/2 de distribución de 2 min y t1/2 terminal de 18 min (p. 1056).",
        "No aplica (péptido natriurético circulante).",
        "Interiorización y degradación celular mediada por NPRC y proteólisis por proteasas extracelulares (p. 1056).",
        "Depuración mediada por receptores NPRC y proteasas extracelulares; no requiere ajuste en insuficiencia renal (p. 1056).",
        None,
        None,
        "No requiere ajuste de dosis en insuficiencia renal según Goodman 14e (p. 1056); descontinuada en EE.UU. y sin pauta numérica adulta en Goodman ni etiqueta activa openFDA/DailyMed.",
        "No requiere ajuste hepático.",
        "Sin datos suficientes en embarazo; descontinuada comercialmente en EE.UU. (p. 1055).",
    ),
    _drug(
        "DRG-CARPERITIDA",
        "Carperitida",
        "Carperitide",
        "Carperitida",
        ["Carperitide", "hANP recombinante"],
        "FAM-PEPTIDOS-NATRIURETICOS",
        "Péptido natriurético auricular recombinante IV (solo Japón)",
        "pp. 1055-1056",
        "low",
        [
            "Insuficiencia cardiaca congestiva aguda descompensada (disponible exclusivamente en Japón; p. 1056).",
        ],
        (
            "Péptido natriurético auricular (ANP) humano recombinante agonista de NPRA-guanililciclasa que "
            "eleva cGMP, inhibe conductos catiónicos CNGC en el IMCD y promueve natriuresis y vasodilatación "
            "(pp. 1055-1056)."
        ),
        "Administración únicamente intravenosa (péptido; p. 1056).",
        "t1/2 plasmática ultracorta de minutos (degradación peptídica por NPRC y endopeptidasas; p. 1056).",
        "No aplica.",
        "Degradación mediada por NPRC y proteasas extracelulares (p. 1056).",
        "Depuración por NPRC y proteólisis plasmática/tisular (p. 1056).",
        None,
        None,
        "Sin pauta numérica adulta en Goodman 14e y disponible solo en Japón (0 etiquetas en openFDA/DailyMed).",
        "Sin datos específicos en Goodman 14e.",
        "Sin datos en Goodman 14e ni registro FDA.",
    ),
    _drug(
        "DRG-LIPRESINA",
        "Lipresina",
        "Lypressin",
        "Lipressina",
        ["Lypressin", "Lisina vasopresina", "8-L-lisina vasopresina", "Diapid"],
        "FAM-AGONISTAS-VASOPRESINA",
        "Agonista peptídico natural de receptores de vasopresina",
        "p. 1068 (Cuadro 29-8)",
        "low",
        [
            "Diabetes insípida central en formulaciones clínicas históricas (citada en Cuadro 29-8 nota a p. 1068 como disponible para uso clínico, sustituida por desmopresina y sin ficha posológica en Cap. 29).",
        ],
        (
            "Nonapéptido neurohipofisario natural de cerdos y marsupiales ([Lys8]-AVP) que activa receptores "
            "V1 y V2 de vasopresina produciendo efecto antidiurético y vasopresor (p. 1068 Cuadro 29-8)."
        ),
        "Inactivada por vía oral por tripsina; uso histórico intranasal/parenteral (p. 1068).",
        "Corta duración de acción peptídica degradada por peptidasas tisulares.",
        "No especificada en Goodman 14e.",
        "Inactivación por peptidasas hepáticas y renales (clase vasopresina; p. 1073).",
        "Inactivación por peptidasas y excreción renal.",
        None,
        None,
        "Contraindicada en DI nefrógena e IRA (clase agonistas vasopresina; p. 1073); sin pauta posológica adulta en Goodman 14e ni etiquetas activas en openFDA/DailyMed.",
        "Metabolismo peptídico por peptidasas; precaución vascular de clase.",
        "Sin datos específicos en Goodman 14e ni registro activo en openFDA.",
    ),
    _drug(
        "DRG-CONIVAPTAN",
        "Conivaptán",
        "Conivaptan",
        "Conivaptana",
        ["Conivaptan", "Vaprisol", "YM 087"],
        "FAM-ANTAGONISTAS-VASOPRESINA",
        "Acuarético intravenoso antagonista dual V1a/V2",
        "pp. 1071, 1074, 1076",
        "medium",
        [
            "Tratamiento intravenoso hospitalario de la hiponatremia normovolémica e hipervolémica significativa en adultos (aprobado por FDA; únicamente en goteo IV; pp. 1071, 1074, 1076).",
        ],
        (
            "Antagonista no peptídico dual no selectivo de los receptores V1a y V2 (YM 087) administrado en "
            "infusión IV que promueve excreción renal de agua libre de solutos sin pérdida electrolítica (pp. 1071, 1074)."
        ),
        "Solo disponible para administración en goteo intravenoso (sin uso oral; p. 1074).",
        "t1/2 de eliminación terminal de 5 a 12 h (p. 1074).",
        "Índice elevado de unión a proteínas plasmáticas (p. 1074).",
        "Metabolismo extenso por CYP3A (p. 1074).",
        "Metabolismo mediante CYP3A y excreción parcial por el riñón (p. 1074).",
        None,
        None,
        "CONTRAINDICADO en anuria y en hiponatremia hipovolémica (p. 1074); sin pauta posológica numérica en Goodman 14e y sin SPL activo en openFDA/DailyMed al 2026-12-28.",
        "Metabolismo por CYP3A4: contraindicado con inhibidores potentes de CYP3A4 (claritromicina, ketoconazol; p. 1074); vigilar función hepática.",
        "Sin datos clínicos en embarazo en Goodman 14e; vigilar velocidad de corrección del Na+ sérico por riesgo de desmielinización osmótica (p. 1074).",
    ),
]
