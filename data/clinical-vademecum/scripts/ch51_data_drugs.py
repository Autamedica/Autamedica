"""
Verified pharmacological families (6 new: FAM-MEGLITINIDAS,
FAM-TIAZOLIDINEDIONAS, FAM-INHIBIDORES-ALFA-GLUCOSIDASA,
FAM-ANALOGOS-AMILINA, FAM-AGONISTAS-GLUCAGON,
FAM-ACTIVADORES-KATP; reuses existing FAM-RESINAS-ACIDOS-BILIARES from CH-37) and 33 new active ingredients extracted from
Goodman & Gilman 14e, Chapter 51: Páncreas endocrino y farmacoterapia de la
diabetes mellitus y la hipoglucemia (pp. 1912-1959, Alvin C. Powers; David
D'Alessio; with explicit cross-references to APP-01 pp. 2890, 2911, 2917,
2918, 2942, 2943 and Cap. 32 p. 1188).

Strict non-fabrication & source-precedence rules:
- Existing CH-51 records (6 families: FAM-INSULINAS, FAM-SULFONILUREAS,
  FAM-BIGUANIDAS, FAM-AGONISTAS-GLP1, FAM-INHIBIDORES-DPP4,
  FAM-INHIBIDORES-SGLT2; 10 published drugs: DRG-DAPAGLIFLOZINA,
  DRG-EMPAGLIFLOZINA, DRG-GLIBENCLAMIDA, DRG-INSULINA-GLARGINA,
  DRG-INSULINA-NPH, DRG-LIRAGLUTIDA, DRG-METFORMINA, DRG-REPAGLINIDA,
  DRG-SEMAGLUTIDA, DRG-SITAGLIPTINA) are NOT touched here (updated = 0).
- Existing drugs from other primary chapters referenced in CH-51
  (DRG-PASIREOTIDA [CH-50], DRG-RIFAMPICINA [CH-65], DRG-GEMFIBROZILO [CH-37],
  DRG-WARFARINA [CH-36], DRG-FENITOINA [CH-20], DRG-VERAPAMILO [CH-31],
  DRG-NIFEDIPINO [CH-31], DRG-LEVOTIROXINA [CH-47], DRG-DIGOXINA [CH-33],
  DRG-PROPRANOLOL [CH-14], DRG-RANITIDINA [CH-53], DRG-CIMETIDINA [CH-53],
  DRG-FUROSEMIDA [CH-29], DRG-ETANOL [CH-27], etc.) are reused without
  duplication.
- Cross-chapter drugs explicitly deferred to their primary chapters:
  Bromocriptina (CH-15/CH-21/CH-46), Octreótido y Lanreótido (CH-46/CH-54),
  Teduglutida (CH-54).
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (26 new drugs).
- Where Goodman 14e lacks a numeric adult prescribing regimen, official openFDA
  labels fill ONLY `guardia_adult_dosing` with exact `set_id` and publication
  date (2 new drugs: Insulina humana inhalada [Afrezza], Dasiglucagón
  [Zegalogue]).
- Withdrawn/discontinued or non-US agents lacking numeric adult dosing in
  Goodman 14e and lacking active human monotherapy labels in openFDA/DailyMed
  remain explicitly blocked with `guardia_adult_dosing = None` and
  `dosing_source = None` (5 drugs: Fenformina, Buformina, Troglitazona,
  Albiglutida, Voglibosa).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH51 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 51 (Alvin C. Powers; David D'Alessio)"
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
    bib = f"{REF_CH51}, {pages}."
    if bib_extra:
        bib = f"{REF_CH51}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-51",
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
        "id": "FAM-MEGLITINIDAS",
        "name_es": "Meglitinidas (secretagogos de insulina no sulfonilureas)",
        "parent_family_id": None,
        "source_chapter_id": "CH-51",
        "source_pages": "1917, 1934-1936, 1949, 1951, 1955",
        "category": "Antidiabético oral - Secretagogo de insulina de acción rápida",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Secretagogos orales no sulfonilureas (nateglinida, repaglinida) que cierran los "
            "conductos KATP (complejo SUR1/Kir6.2) en la membrana de las células β pancreáticas "
            "con inicio más rápido y duración más corta que las sulfonilureas, despolarizando la "
            "célula y estimulando la exocitosis prandial de insulina (pp. 1917, 1936, 1955)."
        ),
        "class_guardia_alerts": [
            "Administrar inmediatamente antes de las comidas (3 a 4 veces/día) para controlar elevaciones glucémicas posprandiales; omitir dosis si se omite una comida para evitar hipoglucemia (pp. 1934-1936).",
            "Requieren ajuste y precaución en enfermedad hepática o renal y en adultos mayores (Cuadro 51-6 p. 1949; p. 1955).",
            "Sujetas a falla terapéutica secundaria tras mejoría inicial y a interacciones metabólicas hepáticas (CYP2C9/CYP3A4 en nateglinida; CYP2C8/CYP3A4 en repaglinida) (p. 1936).",
        ],
        "cross_reactivity_notes": (
            "Sin estructura de sulfonilurea; no presentan reactividad cruzada clásica con sulfonamidas, "
            "aunque comparten mecanismo sobre el conducto KATP y el riesgo de hipoglucemia (pp. 1917, 1936)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH51}, pp. 1917, 1934-1936, 1949, 1955.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-TIAZOLIDINEDIONAS",
        "name_es": "Tiazolidinedionas (glitazonas / agonistas PPARγ)",
        "parent_family_id": None,
        "source_chapter_id": "CH-51",
        "source_pages": "1938-1940, 1949, 1951, 1956",
        "category": "Antidiabético oral - Sensibilizador a la insulina",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Agonistas del receptor nuclear PPARγ (heterodímero PPARγ-RXR), expresado sobre todo en "
            "tejido adiposo y en menor medida en músculo estriado, cardiaco, liso y macrófagos; "
            "favorecen la diferenciación adipocitaria, desplazan lípidos desde tejidos extraadiposos "
            "y aumentan en 30% a 50% la captación de glucosa mediada por insulina (pp. 1938-1939)."
        ),
        "class_guardia_alerts": [
            "CONTRAINDICADAS en insuficiencia cardiaca moderada a grave (aumentan hasta 2 veces la incidencia de insuficiencia cardiaca por retención hídrica y expansión de volumen plasmático; riesgo casi duplicado junto con insulina) (p. 1939).",
            "Evitar en hepatopatía clínicamente aparente; troglitazona fue retirada en 2000 por hepatotoxicidad grave (pp. 1938-1940).",
            "Aumentan el riesgo de fracturas óseas (sobre todo en mujeres) y pueden causar aumento de peso (2 a 4 kg), edema periférico, hemodilución y edema macular; inicio de acción lento (1 a 3 meses) (pp. 1939-1940).",
        ],
        "cross_reactivity_notes": (
            "Los efectos adversos principales (retención hídrica, insuficiencia cardiaca, fracturas, "
            "edema macular) son efectos de clase PPARγ; la hepatotoxicidad idiosincrásica grave que "
            "motivó el retiro de troglitazona es rara con pioglitazona y rosiglitazona (pp. 1939-1940)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH51}, pp. 1938-1940, 1949, 1951, 1956.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-ALFA-GLUCOSIDASA",
        "name_es": "Inhibidores de la α-glucosidasa intestinal",
        "parent_family_id": None,
        "source_chapter_id": "CH-51",
        "source_pages": "1944-1945, 1949, 1951, 1955",
        "category": "Antidiabético oral - Modulador de absorción intestinal de carbohidratos",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Inhiben las enzimas α-glucosidasas del borde en cepillo intestinal, reduciendo la "
            "hidrólisis y absorción de almidón, dextrina y disacáridos (↓ glucemia posprandial) "
            "y aumentando secundariamente la liberación de GLP-1 circulante (p. 1944)."
        ),
        "class_guardia_alerts": [
            "CONTRAINDICADOS en enfermedad renal estadio 4 (CrCl <30 mL/min requiere reducción de miglitol y contraindicación de clase en ERC estadio 4) (p. 1945).",
            "Si aparece hipoglucemia al combinarlos con insulina o secretagogos, debe tratarse con GLUCOSA pura (dextrosa oral/IV), no con sacarosa ni almidones cuya digestión está bloqueada (pp. 1944-1945).",
            "Efectos adversos gastrointestinales frecuentes dependientes de carbohidratos no absorbidos (flatulencia, diarrea, distensión abdominal, malabsorción); vigilar transaminasas con acarbosa (p. 1945).",
        ],
        "cross_reactivity_notes": (
            "Intolerancia gastrointestinal y malabsorción osmótica compartidas por toda la clase; "
            "hipersensibilidad cutánea poco frecuente (p. 1945)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH51}, pp. 1944-1945, 1949, 1951, 1955.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANALOGOS-AMILINA",
        "name_es": "Análogos sintéticos de la amilina (IAPP)",
        "parent_family_id": None,
        "source_chapter_id": "CH-51",
        "source_pages": "1915, 1946-1947, 1950-1951, 1956",
        "category": "Antidiabético inyectable complementario - Agonista del receptor de amilina",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Análogo sintético del polipéptido amiloide de los islotes (amilina, péptido de 37 "
            "aminoácidos cosecretado con insulina) que activa receptores de amilina en el rombencéfalo, "
            "suprimiendo la secreción posprandial de glucagón, retrasando el vaciamiento gástrico "
            "y promoviendo la saciedad (pp. 1915, 1946)."
        ),
        "class_guardia_alerts": [
            "Riesgo elevado de hipoglucemia grave al añadirse a insulina prandial: REDUCIR la dosis de insulina prandial 30% a 50% al iniciar pramlintida y reajustar posteriormente (p. 1947).",
            "CONTRAINDICADA en gastroparesia u otros trastornos de la motilidad gastrointestinal y no combinar con fármacos que enlentezcan el vaciamiento gástrico (pp. 1947, 1950, 1956).",
            "NUNCA mezclar en la misma jeringa que la insulina por diferencias de pH entre soluciones (p. 1946).",
        ],
        "cross_reactivity_notes": (
            "Pramlintida es el único miembro clínico disponible de la clase; no presenta reactividad "
            "cruzada alérgica con insulina ni antidiabéticos orales (pp. 1946-1947)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH51}, pp. 1915, 1946-1947, 1950-1951, 1956.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-AGONISTAS-GLUCAGON",
        "name_es": "Glucagón y análogos del receptor de glucagón (rescate de hipoglucemia grave)",
        "parent_family_id": None,
        "source_chapter_id": "CH-51",
        "source_pages": "1914, 1917, 1953, 1956",
        "category": "Urgencias metabólicas - Hiperglucemiante de rescate",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Activan receptores acoplados a proteína Gs del glucagón en la membrana hepatocitaria "
            "(vía Gs-cAMP-PKA), provocando un aumento agudo de la glucogenólisis y producción "
            "hepática de glucosa en 5 a 10 min (máximo a los 15 a 20 min); también relajan músculo "
            "liso GI y ejercen inotropismo/cronotropismo positivos cardiacos (pp. 1953, 1956)."
        ),
        "class_guardia_alerts": [
            "Tratamiento de urgencia de la hipoglucemia grave cuando el paciente no puede ingerir glucosa oral de forma segura y no se dispone de dextrosa IV; tras la respuesta inicial administrar carbohidratos orales para evitar hipoglucemia recurrente (p. 1953).",
            "Efecto breve y atenuado si las reservas hepáticas de glucógeno están agotadas (ayuno prolongado, hepatopatía grave, etilismo crónico) (p. 1953).",
            "Náuseas (30% a 40%) y vómitos (10% a 20%) frecuentes en todas las formulaciones; vigilar vía aérea en pacientes con depresión del sensorio (p. 1953).",
        ],
        "cross_reactivity_notes": (
            "Glucagón recombinante y dasiglucagón comparten mecanismo sobre el GPCR de glucagón y "
            "perfil de náuseas/vómitos; contraindicación de clase en feocromocitoma e insulinoma "
            "(p. 1953; FDA label Zegalogue)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH51}, pp. 1914, 1917, 1953, 1956.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ACTIVADORES-KATP",
        "name_es": "Activadores de conductos KATP pancreáticos (hiperglucemiantes orales)",
        "parent_family_id": None,
        "source_chapter_id": "CH-51",
        "source_pages": "1917, 1936, 1953, 1956",
        "category": "Endocrinología / Urgencias - Inhibidor de secreción de insulina",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Derivado benzotiadiazínico no diurético (diazóxido) que se une a la subunidad SUR1 del "
            "conducto KATP de la célula β pancreática e impide su cierre o prolonga su apertura "
            "(efecto opuesto al de sulfonilureas), hiperpolarizando la membrana e inhibiendo la "
            "secreción de insulina (pp. 1917, 1953)."
        ),
        "class_guardia_alerts": [
            "Indicado en hiperinsulinismo patológico (insulinomas no resecables quirúrgicamente e hiperinsulinismo neonatal); antagoniza directamente la acción secretagoga de las sulfonilureas (pp. 1936, 1953, 1956).",
            "Semivida prolongada (~48 h) con alta unión proteica; vigilar retención de Na+ y líquidos (riesgo de insuficiencia cardiaca), hiperuricemia, hipertricosis, trombocitopenia y leucopenia (p. 1953).",
            "Administrar en dosis divididas con las comidas para mitigar náuseas y vómitos (p. 1953).",
        ],
        "cross_reactivity_notes": (
            "Derivado estructural de la benzotiadiazina (relacionado químicamente con tiazidas pero "
            "con efecto antidiurético y retención hidrosalina) (p. 1953)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH51}, pp. 1917, 1936, 1953, 1956.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # ------------------------------------------------------------------
    # A. INSULINAS (7 nuevas: 6 Goodman 14e + 1 openFDA Afrezza)
    #    (Preserva DRG-INSULINA-NPH y DRG-INSULINA-GLARGINA ya publicadas)
    # ------------------------------------------------------------------
    _drug(
        "DRG-INSULINA-REGULAR",
        "Insulina regular (humana ordinaria de acción corta)",
        "Insulin regular",
        "Insulina humana regular",
        ["Insulina regular", "Insulina ordinaria", "Insulina cristalina", "Regular human insulin", "Humulin R", "Novolin R", "Insulina U-500"],
        "FAM-INSULINAS",
        "Insulina humana recombinante de acción corta (prandial e intravenosa)",
        "pp. 1927-1933, 1951, 1954",
        "critical",
        [
            "Control de la elevación posprandial de glucosa en diabetes mellitus tipo 1 y tipo 2 (SC 30 a 45 min antes de comidas)",
            "Corrección aguda de hiperglucemia y tratamiento intravenoso de cetoacidosis diabética (CAD) y estado hiperglucémico hiperosmolar (HHS)",
            "Control glucémico intravenoso en pacientes hospitalizados críticos, UCI, periodo perioperatorio y trabajo de parto",
            "Resistencia grave a insulina con formulación concentrada U-500 (exclusivamente SC)",
        ],
        (
            "Insulina humana recombinante soluble en solución acuosa a pH neutro que se asocia en "
            "hexámeros (lo que retrasa levemente su absorción SC respecto a análogos monoméricos). "
            "Activa el receptor de insulina tirosina cinasa (PI3K/Akt2/GLUT4), inhibiendo la "
            "producción hepática de glucosa y la lipólisis y estimulando la captación periférica "
            "de glucosa y la Na+/K+-ATPasa (pp. 1918-1919, 1927-1929)."
        ),
        "No aplica (SC, IM o IV para 100 U/mL; solo SC para U-500; degradación proteolítica oral)",
        "t1/2 plasmática IV de insulina: 5 a 6 min (p. 1915); tras inyección SC: inicio 30 a 45 min, pico 2 a 4 h, duración efectiva 4 a 6 h (Cuadro 51-4 p. 1928; p. 1954)",
        "Mínima/nula en circulación sistémica",
        "Captación mediada por receptor y degradación proteolítica en hígado (~50% de aclaramiento), riñón y músculo (pp. 1915, 1927).",
        "Catabolismo proteolítico hepático y renal (p. 1915).",
        (
            "Régimen basal-bolo adulto en CH-51 (pp. 1929, 1931): dosis diaria total de insulina 0.4 a "
            "0.7 unidades/kg/día en DM1 (1 a 2 unidades/kg/día en obesidad, DM2 con resistencia a "
            "insulina o adolescentes púberes), correspondiendo 50% a 60% a insulina prandial/corrección "
            "(inyectar SC 30 a 45 min antes de comidas). Formulación 100 unidades/mL (U-100) apta para "
            "vía SC, IM o IV (elección IV en CAD, HHS, UCI, perioperatorio y parto; en CAD la glucemia "
            "desciende ~10%/h). Formulación concentrada 500 unidades/mL (U-500) es EXCLUSIVAMENTE SC "
            "(nunca IV ni IM) (pp. 1927, 1929, 1931-1933)."
        ),
        "Goodman 14e",
        "La eliminación renal disminuye en insuficiencia renal crónica, reduciendo requerimientos y elevando el riesgo de hipoglucemia; disminuir dosis y vigilar glucemia capilar (pp. 1915, 1927).",
        "En hepatopatía avanzada disminuye el aclaramiento hepático y la capacidad gluconeogénica; ajustar dosis a la baja y monitorizar por hipoglucemia (pp. 1915, 1927).",
        "Insulina humana es pilar terapéutico en diabetes durante embarazo y parto (vía IV en parto); vigilar glucemia estrechamente y reducir requerimientos en posparto (pp. 1931, 1933).",
    ),
    _drug(
        "DRG-INSULINA-LISPRO",
        "Insulina lispro",
        "Insulin lispro",
        "Insulina lispro",
        ["Insulina lispro", "Insulin lispro", "Lispro U-100", "Lispro U-200", "Lispro-aabc"],
        "FAM-INSULINAS",
        "Análogo de insulina de acción ultrarrápida (corta prandial)",
        "pp. 1927-1931, 1951, 1954",
        "critical",
        [
            "Control de la elevación posprandial de glucosa en diabetes mellitus tipo 1 y tipo 2 (SC ≤15 min antes de las comidas)",
            "Infusión subcutánea continua de insulina (bomba CSII / sistemas de asa abierta y cerrada)",
            "Bolo prandial y de corrección en regímenes basal-bolo (incluso posprandial en gastroparesia o ingesta incierta)",
        ],
        (
            "Análogo recombinante de insulina humana con inversión de los aminoácidos prolina y "
            "lisina en posiciones B28 y B29; se disocia casi de inmediato en monómeros activos tras "
            "la inyección SC, logrando absorción más rápida y duración más corta que la insulina "
            "regular al activar el receptor tirosina cinasa de insulina (pp. 1928-1930)."
        ),
        "No aplica (vía SC o IM; apta para bomba CSII; concentraciones 100 U/mL y 200 U/mL)",
        "Inicio 5 a 15 min tras inyección SC (aún más rápido en formulación lispro-aabc), pico 1 a 2 h, duración efectiva 3 a 5 h (pp. 1928, 1930, 1954)",
        "Mínima/nula en circulación sistémica",
        "Degradación proteolítica tisular, hepática y renal comparable a la insulina humana natural (pp. 1915, 1928-1930).",
        "Catabolismo proteolítico hepático y renal.",
        (
            "Régimen basal-bolo adulto en CH-51 (pp. 1927, 1929, 1931): dosis diaria total de insulina "
            "0.4 a 0.7 unidades/kg/día en DM1 (1 a 2 unidades/kg/día en obesidad o DM2 por resistencia "
            "a insulina), correspondiendo 50% a 60% a insulina prandial/corrección repartida antes de "
            "las comidas (inyectar SC ≤15 min antes de comer, o en bomba CSII). Disponible en 100 "
            "unidades/mL y 200 unidades/mL (pp. 1927-1931, 1954)."
        ),
        "Goodman 14e",
        "Menor aclaramiento renal de insulina en enfermedad renal crónica aumenta el riesgo de hipoglucemia; reducir dosis y titular con glucemia capilar o CGM (pp. 1915, 1931).",
        "Precaución y ajuste a la baja en insuficiencia hepática por menor gluconeogénesis y aclaramiento insulínico.",
        "Insulina de acción rápida utilizada en regímenes intensivos; individualizar metas y ajustar dosis estrechamente durante embarazo y posparto (pp. 1929-1931).",
    ),
    _drug(
        "DRG-INSULINA-ASPARTICA",
        "Insulina aspártica",
        "Insulin aspart",
        "Insulina asparte",
        ["Insulina aspártica", "Insulina aspart", "Insulina asparte", "Insulin aspart", "Insulina aspártica con niacinamida"],
        "FAM-INSULINAS",
        "Análogo de insulina de acción ultrarrápida (corta prandial)",
        "pp. 1928-1931, 1951, 1954",
        "critical",
        [
            "Control de la elevación posprandial de glucosa en diabetes mellitus tipo 1 y tipo 2 (SC ≤15 min antes de las comidas)",
            "Infusión subcutánea continua de insulina (bomba CSII)",
            "Bolo prandial y dosis de corrección en régimen basal-bolo con menores tasas de hipoglucemia que insulina regular",
        ],
        (
            "Análogo recombinante de insulina humana formado por sustitución de prolina B28 por "
            "ácido aspártico, lo que reduce la autoasociación en hexámeros y permite disociación "
            "rápida en monómeros activos tras inyección SC; activa el receptor tirosina cinasa de "
            "insulina (pp. 1928-1930)."
        ),
        "No aplica (vía SC o IM; apta para bomba CSII; existe formulación acelerada con niacinamida/vitamina B3)",
        "Inicio 5 a 15 min tras inyección SC (más rápido con niacinamida), pico 1 a 2 h, duración efectiva 3 a 5 h (Cuadro 51-4 p. 1928; p. 1954)",
        "Mínima/nula en circulación sistémica",
        "Catabolismo proteolítico hepático, renal y periférico mediado por receptor de insulina.",
        "Degradación metabólica hepática y renal.",
        (
            "Régimen basal-bolo adulto en CH-51 (pp. 1928-1931, 1954): dosis diaria total de insulina "
            "0.4 a 0.7 unidades/kg/día en DM1 (1 a 2 unidades/kg/día en obesidad o DM2 por resistencia "
            "a insulina), destinando 50% a 60% a cobertura prandial y bolos de corrección (inyectar "
            "SC ≤15 min antes de las comidas o mediante bomba CSII; presentación estándar 100 "
            "unidades/mL)."
        ),
        "Goodman 14e",
        "Reducción de requerimientos en enfermedad renal crónica por menor degradación renal de insulina; ajustar dosis y vigilar hipoglucemia.",
        "Ajustar a la baja en hepatopatía avanzada por deterioro de gluconeogénesis y aclaramiento hepático.",
        "Individualizar esquema basal-bolo con monitoreo glucémico estricto en embarazo y ajuste rápido posparto (pp. 1929-1931).",
    ),
    _drug(
        "DRG-INSULINA-GLULISINA",
        "Insulina glulisina",
        "Insulin glulisine",
        "Insulina glulisina",
        ["Insulina glulisina", "Insulin glulisine"],
        "FAM-INSULINAS",
        "Análogo de insulina de acción ultrarrápida (corta prandial)",
        "pp. 1928-1931, 1951, 1954",
        "high",
        [
            "Control de la elevación posprandial de glucosa en diabetes mellitus tipo 1 y tipo 2 (SC ≤15 min antes de las comidas)",
            "Infusión subcutánea continua de insulina (bomba CSII) y esquemas basal-bolo",
        ],
        (
            "Análogo recombinante de insulina humana con sustitución de asparagina B3 por lisina y "
            "lisina B29 por ácido glutámico, lo que reduce la agregación molecular y acelera la "
            "disociación en monómeros activos tras inyección SC; activa el receptor tirosina cinasa "
            "de insulina (pp. 1929-1930)."
        ),
        "No aplica (vía SC o IM; apta para bomba CSII)",
        "Inicio 5 a 15 min tras inyección SC, concentración máxima 1 a 2 h, duración efectiva 3 a 5 h (pp. 1928, 1930, 1954)",
        "Mínima/nula en circulación sistémica",
        "Degradación proteolítica hepática, renal y en tejidos periféricos sensibles a insulina.",
        "Catabolismo proteolítico hepático y renal.",
        (
            "Régimen basal-bolo adulto en CH-51 (pp. 1929-1931, 1954): dosis diaria total de insulina "
            "0.4 a 0.7 unidades/kg/día en DM1 (1 a 2 unidades/kg/día en obesidad o DM2 por resistencia "
            "a insulina), correspondiendo 50% a 60% a dosis prandial/corrección administrada por vía "
            "SC ≤15 min antes de las comidas o mediante bomba CSII (presentación estándar 100 "
            "unidades/mL)."
        ),
        "Goodman 14e",
        "Disminución del aclaramiento renal en insuficiencia renal crónica eleva riesgo de hipoglucemia; ajustar dosis con monitoreo capilar.",
        "Mayor susceptibilidad a hipoglucemia en hepatopatía avanzada; reducir dosis y monitorizar glucemia.",
        "Datos comparativos específicos limitados en CH-51; ajustar esquemas intensivos de insulina bajo control estricto en embarazo.",
    ),
    _drug(
        "DRG-INSULINA-DETEMIR",
        "Insulina detemir",
        "Insulin detemir",
        "Insulina detemir",
        ["Insulina detemir", "Insulin detemir"],
        "FAM-INSULINAS",
        "Análogo de insulina basal de acción prolongada acilado",
        "pp. 1928-1931, 1951, 1954",
        "high",
        [
            "Cobertura basal de insulina en diabetes mellitus tipo 1 (habitualmente 2 veces al día) y tipo 2 (1 a 2 veces al día)",
            "Alternativa basal con perfil tiempo-acción más suave y menor hipoglucemia que insulina NPH",
        ],
        (
            "Análogo de insulina humana con deleción de ThrB30 y adición de un ácido graso saturado "
            "(grupo miristoilo) al grupo ε-amino de LysB29; tras inyección SC se une reversiblemente "
            "a la albúmina plasmática e intersticial, frenando el transporte transendotelial y "
            "prolongando su acción sobre el receptor de insulina (pp. 1929-1930)."
        ),
        "No aplica (vía SC exclusivamente; NUNCA administrar IV, IM ni en bomba CSII)",
        "Inicio 1 a 4 h, escasa actividad máxima en estado de equilibrio ('0 h' en Cuadro 51-4), duración efectiva 12 a 24 h (pp. 1928, 1930)",
        "Alta unión reversible a albúmina plasmática e intersticial mediante cadena de ácido mirístico (pp. 1929-1930)",
        "Degradación proteolítica hepática, renal y periférica tras liberación desde albúmina.",
        "Catabolismo proteolítico hepático y renal.",
        (
            "Régimen basal adulto en CH-51 (pp. 1930-1931, 1954): dosis diaria total de insulina 0.4 "
            "a 0.7 unidades/kg/día en DM1 (1 a 2 unidades/kg/día en obesidad o DM2 por resistencia a "
            "insulina), correspondiendo 40% a 50% a insulina basal. Detemir suele requerir "
            "administración SC dos veces al día en DM1 (1 a 2 veces/día en DM2; 100 unidades/mL). "
            "NO administrar por vía IV, IM ni bomba CSII (pp. 1930-1931)."
        ),
        "Goodman 14e",
        "En insuficiencia renal crónica disminuye la degradación renal de insulina; vigilar glucemia y reducir dosis según necesidad.",
        "En hepatopatía avanzada ajustar a la baja por menor gluconeogénesis y aclaramiento insulínico.",
        "CH-51 describe uso general de insulina basal en diabetes; vigilar glucemia estrechamente durante embarazo y ajustar en posparto (pp. 1930-1931).",
    ),
    _drug(
        "DRG-INSULINA-DEGLUDEC",
        "Insulina degludec",
        "Insulin degludec",
        "Insulina degludeca",
        ["Insulina degludec", "Insulina degludeca", "Insulin degludec", "Degludec U-100", "Degludec U-200"],
        "FAM-INSULINAS",
        "Análogo de insulina basal de acción ultraprolongada",
        "pp. 1927-1931, 1942, 1951, 1954",
        "high",
        [
            "Cobertura basal de insulina una vez al día en diabetes mellitus tipo 1 y tipo 2 (>24 h en estado de equilibrio)",
            "Alternativa basal con menor riesgo de hipoglucemia grave en comparación con insulina glargina",
        ],
        (
            "Análogo de insulina humana sin treonina B30 (desB30) conjugado en LysB29 con ácido "
            "hexadecanodioico mediante espaciador γ-L-glutamil; activo a pH fisiológico, forma "
            "complejos multihexaméricos subcutáneos y se une bien a albúmina, generando liberación "
            "ultraprolongada y plana sobre el receptor de insulina (pp. 1929-1930)."
        ),
        "No aplica (vía SC exclusivamente; concentraciones 100 U/mL y 200 U/mL; NUNCA IV, IM ni bomba CSII)",
        "Inicio 1 a 9 h, sin pico notable en estado de equilibrio ('0 h' en Cuadro 51-4), duración efectiva 42 h (>24 h en equilibrio) (pp. 1928-1930, 1954)",
        "Alta unión reversible a albúmina plasmática por conjugación con diácido graso C16 (p. 1929)",
        "Degradación proteolítica tisular, hepática y renal similar a insulina humana.",
        "Catabolismo proteolítico hepático y renal.",
        (
            "Régimen basal adulto en CH-51 (pp. 1927, 1930-1931, 1942, 1954): dosis diaria total de "
            "insulina 0.4 a 0.7 unidades/kg/día en DM1 (1 a 2 unidades/kg/día en obesidad o DM2 por "
            "resistencia a insulina), correspondiendo 40% a 50% a insulina basal. Degludec se "
            "administra por vía SC una vez al día (presentaciones 100 unidades/mL y 200 unidades/mL; "
            "en combinación fija con liraglutida aporta hasta 50 unidades con 1.8 mg de liraglutida, "
            "p. 1942). NO administrar IV, IM ni en bomba CSII (p. 1931)."
        ),
        "Goodman 14e",
        "Menor degradación renal en enfermedad renal crónica incrementa riesgo de hipoglucemia; vigilar glucemia capilar/CGM y reducir dosis si corresponde.",
        "Precaución y ajuste descendente en insuficiencia hepática avanzada.",
        "CH-51 describe uso general de insulina en embarazo sin datos diferenciados para degludec; extremar monitorización glucémica.",
    ),
    _drug(
        "DRG-INSULINA-INHALADA",
        "Insulina humana inhalada",
        "Insulin human inhaled",
        "Insulina humana inalatória",
        ["Insulina inhalada", "Insulina humana inhalada", "Afrezza", "Technosphere insulin"],
        "FAM-INSULINAS",
        "Insulina humana prandial de acción ultrarrápida por vía inhalatoria",
        "pp. 1928, 1930, 1950-1951",
        "medium",
        [
            "Control de la elevación prandial de glucosa en adultos con diabetes mellitus tipo 1 (siempre combinada con insulina basal de acción prolongada) o tipo 2",
        ],
        (
            "Polvo seco de insulina humana recombinante formulado para inhalación oral mediante "
            "dispositivo específico del fabricante; absorción pulmonar ultrarrápida con inicio más "
            "rápido y duración más corta que análogos subcutáneos, activando el receptor tirosina "
            "cinasa de insulina (pp. 1928, 1930, 1950)."
        ),
        "Inhalación oral con absorción alveolar ultrarrápida (no biodisponible vía digestiva)",
        "Inicio <0.5 h, concentración máxima 1 a 2 h, duración efectiva 3 h (Cuadro 51-4 p. 1928)",
        "Mínima/nula en circulación sistémica",
        "Catabolismo proteolítico hepático, renal y periférico idéntico a la insulina humana endógena.",
        "Degradación metabólica hepática y renal.",
        (
            "Relleno FDA label (Afrezza, set_id 29f4637b-e204-425b-b89c-7238008d8c10, 2026-05-30; "
            "Goodman 14e pp. 1928, 1930, 1950 no aporta dosis numérica inhalada): en pacientes sin "
            "insulina previa iniciar con 4 unidades inhaladas al comienzo de cada comida mediante "
            "inhalador Afrezza (cartuchos de 4, 8 y 12 unidades; al cambiar desde insulina prandial "
            "SC: ≤3 U → 4 unidades, 4–5 U → 8 unidades, 6–7 U → 12 unidades, ≥8 U → 16 unidades). "
            "Combinar siempre con insulina basal en DM1; realizar espirometría (FEV1) previa y "
            "contraindicar en asma, EPOC o tabaquismo."
        ),
        "FDA label",
        "Menor aclaramiento renal de insulina en enfermedad renal crónica aumenta riesgo de hipoglucemia; ajustar dosis prandial según glucemia.",
        "Precaución y ajuste descendente en hepatopatía avanzada por riesgo aumentado de hipoglucemia.",
        "Experiencia clínica limitada (p. 1950); evaluar riesgo/beneficio y preferir insulinas SC con mayor experiencia clínica en embarazo.",
        bib_extra="FDA label Afrezza (insulin human inhalation powder), set_id 29f4637b-e204-425b-b89c-7238008d8c10 (2026-05-30)",
    ),

    # ------------------------------------------------------------------
    # B. SULFONILUREAS (2 nuevas; preserva DRG-GLIBENCLAMIDA ya publicada)
    # ------------------------------------------------------------------
    _drug(
        "DRG-GLIMEPIRIDA",
        "Glimepirida",
        "Glimepiride",
        "Glimepirida",
        ["Glimepirida", "Glimepiride"],
        "FAM-SULFONILUREAS",
        "Sulfonilurea de segunda generación (secretagogo de insulina)",
        "pp. 1934-1936, 1948, 1951; Apéndice I p. 2917",
        "high",
        [
            "Tratamiento de la hiperglucemia en diabetes mellitus tipo 2 (monoterapia o combinada con metformina u otros antidiabéticos)",
            "Diabetes monogénica sensible a sulfonilureas (p. ej., MODY-3 y diabetes neonatal por mutación KATP)",
        ],
        (
            "Sulfonilurea de segunda generación que se une al receptor SUR1 del complejo de conductos "
            "KATP de la célula β pancreática e inhibe la salida de K+, causando despolarización, "
            "apertura de conductos de Ca2+ dependientes de voltaje y exocitosis de insulina "
            "(pp. 1917, 1935)."
        ),
        "Casi 100% VO (Apéndice I p. 2917); Tmax 2 a 3 h; alimentos e hiperglucemia pueden reducir la absorción (p. 1935)",
        "3.4 ± 2.0 h en Apéndice I (p. 2917); duración del efecto hipoglucemiante 24 h permitiendo 1 dosis diaria (Cuadro 51-5 p. 1934; p. 1936)",
        ">99.5% a proteínas plasmáticas, principalmente albúmina (p. 1935; Apéndice I p. 2917)",
        "Metabolismo hepático extenso por CYP2C9 a metabolito activo M1 (~1/3 de potencia hipoglucemiante) y metabolito inactivo M2 (Apéndice I p. 2917; p. 1935).",
        "Excreción urinaria de metabolitos (<0.5% fármaco inalterado en orina; Apéndice I p. 2917; p. 1935).",
        (
            "1 a 8 mg VO una vez al día (iniciar en el extremo inferior del rango y titular según "
            "respuesta glucémica; duración de acción 24 h; Cuadro 51-5 p. 1934 y texto p. 1936)."
        ),
        "Goodman 14e",
        "Contraindicada en insuficiencia renal significativa; en IR moderada a grave aumenta fracción libre y se acumula metabolito activo M1 elevando riesgo de hipoglucemia (p. 1935; Apéndice I p. 2917).",
        "Contraindicada en insuficiencia hepática significativa por metabolismo hepático CYP2C9 y menor gluconeogénesis de rescate (p. 1935).",
        "Contraindicada en embarazo y lactancia (p. 1935); la insulina es el tratamiento de elección en gestación.",
        bib_extra="Apéndice I (Ragueneau-Majlessi, Yu, Isoherranen), p. 2917",
    ),
    _drug(
        "DRG-GLIPIZIDA",
        "Glipizida",
        "Glipizide",
        "Glipizida",
        ["Glipizida", "Glipizide", "Glipizida ER", "Glipizida liberación prolongada"],
        "FAM-SULFONILUREAS",
        "Sulfonilurea de segunda generación (secretagogo de insulina)",
        "pp. 1934-1937, 1951, 1955; Apéndice I p. 2918",
        "high",
        [
            "Tratamiento de la hiperglucemia en diabetes mellitus tipo 2 (monoterapia o combinación, incluso combinación fija con metformina)",
            "Sulfonilurea preferida frente a glibenclamida en adultos mayores cuando se requiere un secretagogo, manteniendo precaución estricta",
        ],
        (
            "Sulfonilurea de segunda generación que inhibe el conducto KATP (subunidad SUR1) de la "
            "célula β pancreática, despolarizando la membrana y estimulando la secreción endógena "
            "de insulina (pp. 1917, 1935)."
        ),
        "95% VO (Apéndice I p. 2918); Tmax 2.1 ± 0.9 h (IR) y 6 a 12 h (ER); alimentos pueden reducir absorción (p. 1935)",
        "3.4 ± 0.7 h en Apéndice I (p. 2918); duración efectiva 12 a 18 h (IR) o 24 h (liberación prolongada) (Cuadro 51-5 p. 1934)",
        "98.4% a proteínas plasmáticas (albúmina) (p. 1935; Apéndice I p. 2918)",
        "Metabolismo hepático extenso a metabolitos inactivos eliminados por orina (p. 1935; Apéndice I p. 2918).",
        "Eliminación renal de metabolitos (<5% fármaco inalterado en orina; Apéndice I p. 2918).",
        (
            "Liberación inmediata (IR): 5 a 40 mg/día VO (duración 12 a 18 h); liberación prolongada "
            "(ER): 5 a 20 mg/día VO una vez al día (duración 24 h). Iniciar en el extremo inferior y "
            "titular según glucemia (Cuadro 51-5 p. 1934; p. 1936)."
        ),
        "Goodman 14e",
        "Usar con precaución y evitar en insuficiencia renal significativa; preferible a glibenclamida cuando se requiere sulfonilurea por ausencia de metabolitos activos acumulables (pp. 1935-1936).",
        "Contraindicada en insuficiencia hepática significativa por metabolismo hepático exclusivo y alto riesgo de hipoglucemia prolongada (p. 1935).",
        "Contraindicada en embarazo y lactancia (p. 1935).",
        bib_extra="Apéndice I (Ragueneau-Majlessi, Yu, Isoherranen), p. 2918",
    ),

    # ------------------------------------------------------------------
    # C. MEGLITINIDAS (1 nueva; preserva DRG-REPAGLINIDA ya publicada)
    # ------------------------------------------------------------------
    _drug(
        "DRG-NATEGLINIDA",
        "Nateglinida",
        "Nateglinide",
        "Nateglinida",
        ["Nateglinida", "Nateglinide"],
        "FAM-MEGLITINIDAS",
        "Meglitinida (secretagogo oral no sulfonilurea de acción ultracorta)",
        "pp. 1934-1936, 1949, 1951, 1955",
        "medium",
        [
            "Reducción de las elevaciones glucémicas posprandiales en diabetes mellitus tipo 2",
        ],
        (
            "Secretagogo oral no sulfonilurea que bloquea los conductos KATP de las células β "
            "pancreáticas, promoviendo una secreción de insulina más rápida pero menos sostenida "
            "que otros secretagogos orales, con menor incidencia de hipoglucemia incluso frente a "
            "repaglinida (pp. 1936, 1955)."
        ),
        "Absorción oral rápida antes de las comidas (administrar 1 a 10 min preprandiales, p. 1936)",
        "Duración de acción 2 a 4 h (Cuadro 51-5 p. 1934)",
        "Alta unión a proteínas plasmáticas (no cuantificada en CH-51; p. 1936)",
        "Metabolismo hepático principalmente por CYP2C9 (70%) y CYP3A4 (30%) (p. 1936).",
        "Aproximadamente 15% de la dosis se excreta por vía renal como fármaco inalterado y el resto como metabolitos tras biotransformación hepática (p. 1936).",
        (
            "120 mg VO tres veces al día, administrados de 1 a 10 minutos antes de las comidas "
            "(rango total 180 a 360 mg/día divididos en 3 a 4 tomas preprandiales; duración 2 a 4 h; "
            "Cuadro 51-5 pp. 1934-1935 y texto p. 1936)."
        ),
        "Goodman 14e",
        "Aproximadamente 15% se excreta inalterado por riñón; usar con precaución y ajustar en insuficiencia renal (Cuadro 51-6 p. 1949; pp. 1936, 1955).",
        "Metabolizada por CYP2C9 (70%) y CYP3A4 (30%); utilizar con precaución y ajustar en insuficiencia hepática (pp. 1936, 1949, 1955).",
        "Sin datos de seguridad en embarazo ni lactancia en CH-51; la insulina es el tratamiento estándar durante la gestación.",
    ),

    # ------------------------------------------------------------------
    # D. BIGUANIDAS RETIRADAS (2 bloqueadas explícitamente en NULL;
    #    preserva DRG-METFORMINA ya publicada)
    # ------------------------------------------------------------------
    _drug(
        "DRG-FENFORMINA",
        "Fenformina",
        "Phenformin",
        "Fenformina",
        ["Fenformina", "Phenformin"],
        "FAM-BIGUANIDAS",
        "Biguanida hipoglucemiante retirada (riesgo inaceptable de acidosis láctica)",
        "pp. 1936-1938",
        "low",
        [
            "Fármaco retirado del mercado en la década de 1970 (antecedente histórico de biguanida hipoglucemiante sustituida por metformina)",
        ],
        (
            "Biguanida hipoglucemiante que reducía la producción hepática de glucosa e interfería "
            "intensamente con la respiración mitocondrial, generando tasas inaceptables de acidosis "
            "láctica que motivaron su retiro del mercado en la década de 1970 (pp. 1936-1938)."
        ),
        "Absorción oral (sin datos numéricos en CH-51; retirada en años 1970)",
        "No especificada en CH-51 (retirada del comercio)",
        "No especificada en CH-51",
        "Metabolismo hepático e inhibición mitocondrial intensa con acumulación de lactato (pp. 1936-1938).",
        "Eliminación renal y hepática (retirada del comercio en la década de 1970).",
        None,
        None,
        "Retirada del comercio; contraindicación histórica absoluta en enfermedad renal por riesgo letal de acidosis láctica (pp. 1936-1938).",
        "Retirada del comercio; alto riesgo de acidosis láctica en hepatopatía (pp. 1936-1938).",
        "Retirada del comercio; no utilizar en embarazo ni lactancia.",
    ),
    _drug(
        "DRG-BUFORMINA",
        "Buformina",
        "Buformin",
        "Buformina",
        ["Buformina", "Buformin"],
        "FAM-BIGUANIDAS",
        "Biguanida hipoglucemiante retirada (riesgo inaceptable de acidosis láctica)",
        "pp. 1936-1938",
        "low",
        [
            "Fármaco retirado del mercado en la década de 1970 (antecedente histórico de biguanida hipoglucemiante sustituida por metformina)",
        ],
        (
            "Biguanida hipoglucemiante estructuralmente relacionada con fenformina y metformina "
            "que inhibía la gluconeogénesis y la respiración mitocondrial; retirada del comercio en "
            "la década de 1970 por tasas inaceptables de acidosis láctica (pp. 1936-1938)."
        ),
        "Absorción oral (sin datos numéricos en CH-51; retirada en años 1970)",
        "No especificada en CH-51 (retirada del comercio)",
        "No especificada en CH-51",
        "Inhibición mitocondrial y acumulación de lactato (pp. 1936-1938).",
        "Excreción predominantemente renal (retirada del comercio en la década de 1970).",
        None,
        None,
        "Retirada del comercio; riesgo inaceptable de acidosis láctica en insuficiencia renal (pp. 1936-1938).",
        "Retirada del comercio; evitar en disfunción hepática.",
        "Retirada del comercio; no utilizar en embarazo ni lactancia.",
    ),

    # ------------------------------------------------------------------
    # E. TIAZOLIDINEDIONAS (3 nuevas: 2 Goodman 14e + 1 retirada NULL)
    # ------------------------------------------------------------------
    _drug(
        "DRG-PIOGLITAZONA",
        "Pioglitazona",
        "Pioglitazone",
        "Cloridrato de pioglitazona",
        ["Pioglitazona", "Pioglitazone"],
        "FAM-TIAZOLIDINEDIONAS",
        "Tiazolidinediona (sensibilizador a la insulina agonista PPARγ)",
        "pp. 1937-1940, 1949, 1951, 1956; Apéndice I p. 2942",
        "high",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con metformina, sulfonilureas, insulina o combinación fija con alogliptina)",
            "Esteatohepatitis no alcohólica (NASH): reduce acumulación lipídica hepática e inflamación (p. 1940)",
            "Prevención secundaria cardiovascular en resistencia a la insulina con antecedente de ACV isquémico/AIT (p. 1939)",
        ],
        (
            "Agonista selectivo del receptor nuclear PPARγ que promueve diferenciación adipocitaria, "
            "redistribuye triglicéridos hacia grasa subcutánea y aumenta en 30% a 50% la captación "
            "de glucosa mediada por insulina sin provocar hipoglucemia aislada; reduce triglicéridos "
            "(10% a 15%) y eleva HDL-C (pp. 1938-1939)."
        ),
        "Absorción oral rápida en 2 a 3 h no afectada por alimentos (Tmax 3.5 h en Apéndice I p. 2942; p. 1939)",
        "11 ± 6 h para fármaco original; metabolitos activos M-III y M-IV con t1/2 de 29 h y 27 h en equilibrio (Apéndice I p. 2942); efecto glucémico máximo en 1 a 3 meses (p. 1939)",
        ">99% a proteínas plasmáticas (Apéndice I p. 2942)",
        "Metabolismo hepático extenso por CYP2C8, CYP3A4 y otras isoenzimas CYP a metabolitos activos M-III y M-IV; inducido por rifampicina e inhibido por gemfibrozilo (~2× exposición) (p. 1939; Apéndice I p. 2942).",
        "Eliminación fundamentalmente biliar/fecal tras metabolismo hepático; excreción renal de fármaco inalterado insignificante (Apéndice I p. 2942).",
        (
            "Dosis inicial: 15 a 30 mg VO una vez al día, incrementando según respuesta glucémica "
            "hasta una dosis máxima de 45 mg/día (inicio de acción lento: 1 a 3 meses para efecto "
            "máximo; p. 1939). Reducir dosis si se coadministra con gemfibrozilo (p. 1939)."
        ),
        "Goodman 14e",
        "Puede administrarse en insuficiencia renal sin acumulación renal directa del fármaco original, aunque se debe vigilar estrechamente retención hídrica y edema (pp. 1939, 1949).",
        "Evitar si existe enfermedad hepática activa clínicamente aparente (p. 1939-1940); aunque mejora transaminasas en NASH, requiere vigilancia hepática.",
        "No indicada en diabetes tipo 1 ni como tratamiento estándar del embarazo (preferir insulina); sin respaldo de seguridad gestacional en CH-51 (p. 1939).",
        bib_extra="Apéndice I (Ragueneau-Majlessi, Yu, Isoherranen), p. 2942",
    ),
    _drug(
        "DRG-ROSIGLITAZONA",
        "Rosiglitazona",
        "Rosiglitazone",
        "Maleato de rosiglitazona",
        ["Rosiglitazona", "Rosiglitazone"],
        "FAM-TIAZOLIDINEDIONAS",
        "Tiazolidinediona (sensibilizador a la insulina agonista PPARγ)",
        "pp. 1938-1940, 1949, 1951, 1956",
        "medium",
        [
            "Tratamiento de la diabetes mellitus tipo 2 en adultos (monoterapia o combinada con metformina, sulfonilureas o insulina cuando no hay insuficiencia cardiaca ni hepatopatía)",
        ],
        (
            "Agonista del receptor nuclear PPARγ que sensibiliza tejido adiposo, músculo estriado "
            "e hígado a la insulina (↑ 30% a 50% captación de glucosa) sin provocar hipoglucemia "
            "por sí sola; a diferencia de pioglitazona, tiene efecto mínimo sobre triglicéridos y "
            "tiende a elevar colesterol LDL (pp. 1938-1939)."
        ),
        "Absorción oral en 2 a 3 h no afectada por los alimentos (p. 1939)",
        "Apta para dosificación una vez al día; efecto glucémico máximo gradual en 1 a 3 meses (p. 1939)",
        "Alta unión a proteínas plasmáticas (no cuantificada en CH-51)",
        "Metabolismo hepático extenso por CYP (incluyendo CYP2C8); rifampicina disminuye significativamente sus niveles y gemfibrozilo duplica (~2×) su exposición plasmática (p. 1939).",
        "Eliminación de metabolitos tras biotransformación hepática (p. 1939).",
        (
            "Dosis inicial: 4 mg VO una vez al día; dosis máxima NO debe superar 8 mg/día (inicio de "
            "acción lento: efecto máximo en 1 a 3 meses; p. 1939). Reducir dosis si se combina con "
            "gemfibrozilo (p. 1939)."
        ),
        "Goodman 14e",
        "Puede administrarse en pacientes con insuficiencia renal (metabolismo hepático), vigilando retención de líquidos y riesgo de edema/insuficiencia cardiaca (pp. 1939, 1949).",
        "No utilizar si existe enfermedad hepática activa clínicamente aparente (pp. 1939-1940).",
        "No utilizada en diabetes tipo 1 ni recomendada durante embarazo o lactancia en CH-51.",
    ),
    _drug(
        "DRG-TROGLITAZONA",
        "Troglitazona",
        "Troglitazone",
        "Troglitazona",
        ["Troglitazona", "Troglitazone"],
        "FAM-TIAZOLIDINEDIONAS",
        "Tiazolidinediona retirada del comercio por hepatotoxicidad grave",
        "pp. 1938, 1940",
        "low",
        [
            "Fármaco retirado del comercio en el año 2000 por hepatotoxicidad idiosincrásica grave (antecedente histórico de la clase tiazolidinedionas)",
        ],
        (
            "Primera tiazolidinediona agonista PPARγ introducida para diabetes tipo 2; retirada del "
            "mercado en el año 2000 debido a hepatotoxicidad idiosincrásica grave y potencialmente "
            "mortal (pp. 1938, 1940)."
        ),
        "No especificada en CH-51 (retirada del comercio en 2000)",
        "No especificada en CH-51 (retirada del comercio en 2000)",
        "No especificada en CH-51",
        "Metabolismo hepático asociado a lesión hepatocelular idiosincrásica grave (pp. 1938, 1940).",
        "Retirada del comercio en 2000.",
        None,
        None,
        "Retirada del comercio; no prescribir.",
        "Retirada del comercio en 2000 específicamente por hepatotoxicidad grave (pp. 1938, 1940).",
        "Retirada del comercio; no utilizar en embarazo ni lactancia.",
    ),

    # ------------------------------------------------------------------
    # F. AGONISTAS DEL RECEPTOR DE GLP-1 (4 nuevas: 3 Goodman + 1 NULL;
    #    preserva DRG-LIRAGLUTIDA y DRG-SEMAGLUTIDA ya publicadas)
    # ------------------------------------------------------------------
    _drug(
        "DRG-EXENATIDA",
        "Exenatida",
        "Exenatide",
        "Exenatida",
        ["Exenatida", "Exenatide", "Exendina-4 sintética", "Exenatida ER", "Exenatida semanal"],
        "FAM-AGONISTAS-GLP1",
        "Agonista del receptor de GLP-1 (incretinomimético derivado de exendina-4)",
        "pp. 1934, 1941-1943, 1951, 1956; Apéndice I p. 2911",
        "high",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con metformina, sulfonilureas, tiazolidinedionas o insulina basal)",
            "Reducción ponderal complementaria (~2.5 a 4 kg) y control glucémico con perfil cardiovascular neutro",
        ],
        (
            "Exendina-4 sintética (péptido de 39 aminoácidos con 53% de homología con GLP-1 humano) "
            "resistente a DPP-4; activa el GPCR de GLP-1 (vía cAMP-PKA/PI3K) estimulando secreción "
            "de insulina dependiente de glucosa, inhibiendo glucagón, retrasando vaciamiento gástrico "
            "y reduciendo el apetito central (pp. 1941, 1943)."
        ),
        "Casi 100% tras inyección SC (Apéndice I p. 2911); Tmax ~2 h (IR) y 5 a 6 dosis semanales para equilibrio en ER (p. 1943)",
        "2 a 3 h en Cap. 51 (p. 1943) / 1.5 h (0.9-2.0 h) en Apéndice I (p. 2911); microesferas poliméricas ER permiten administración 1 vez/semana (p. 1943)",
        "No relevante (péptido sintético libre; Apéndice I p. 2911)",
        "Degradación proteolítica tubular renal tras filtración glomerular (p. 1943; Apéndice I p. 2911).",
        "Eliminación predominantemente renal por filtración glomerular con proteólisis tubular y reabsorción mínima; aclaramiento reducido y t1/2 prolongada en enfermedad renal (p. 1943; Apéndice I p. 2911).",
        (
            "Liberación inmediata (IR): iniciar con 5 mcg (0.005 mg) SC dos veces al día antes de las "
            "comidas y aumentar a 10 mcg (0.010 mg) SC dos veces al día según necesidad. Liberación "
            "prolongada (ER en microesferas): 2 mg SC una vez por semana (Cuadro 51-5 p. 1934; "
            "p. 1943)."
        ),
        "Goodman 14e",
        "CONTRAINDICADA / NO administrar en insuficiencia renal moderada a grave (depuración de creatinina <30 mL/min) por dependencia de eliminación renal (p. 1943; Apéndice I p. 2911).",
        "Sin impacto hepático relevante en eliminación; precaución si coexisten trastornos biliares/pancreáticos.",
        "Sin respaldo de uso en embarazo o lactancia en CH-51; preferir insulina durante gestación.",
        bib_extra="Apéndice I (Ragueneau-Majlessi, Yu, Isoherranen), p. 2911",
    ),
    _drug(
        "DRG-DULAGLUTIDA",
        "Dulaglutida",
        "Dulaglutide",
        "Dulaglutida",
        ["Dulaglutida", "Dulaglutide"],
        "FAM-AGONISTAS-GLP1",
        "Agonista del receptor de GLP-1 semanal (proteína de fusión GLP-1-Fc)",
        "pp. 1934, 1941-1943, 1951, 1956",
        "high",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con otros antidiabéticos orales o insulina basal)",
            "Reducción comprobada de eventos cardiovasculares mayores (muerte CV, IAM o ACV) en DM2 con alto riesgo CV (p. 1942)",
        ],
        (
            "Proteína de fusión formada por dos moléculas de GLP-1 modificado (resistente a DPP-4) "
            "unidas a la fracción Fc de inmunoglobulina humana; activa el receptor de GLP-1 "
            "aumentando secreción de insulina dependiente de glucosa, suprimiendo glucagón, "
            "retrasando vaciamiento gástrico y reduciendo peso (pp. 1942-1943)."
        ),
        "Administración SC semanal (alcanza estado de equilibrio en 1 a 2 meses, p. 1943)",
        "Aproximadamente 5 días (p. 1942); permite dosificación SC una vez por semana",
        "Proteína de fusión de alto peso molecular (sin unión clásica relevante a albúmina)",
        "Catabolismo proteico general (vías de degradación de inmunoglobulinas y grandes proteínas).",
        "Sin efecto demostrado de insuficiencia renal ni hepática sobre su eliminación (p. 1943).",
        (
            "0.75 a 4.5 mg SC una vez por semana (iniciar con la dosis baja de 0.75 mg/semana y "
            "escalar gradualmente hasta dosis terapéuticas para mitigar náuseas; Cuadro 51-5 "
            "p. 1934; p. 1942)."
        ),
        "Goodman 14e",
        "No se ha demostrado ningún efecto de la insuficiencia renal sobre su eliminación (p. 1943), pero vigilar hidratación si ocurren náuseas/vómitos intensos (Cuadro 51-6 p. 1950).",
        "No se ha demostrado ningún efecto de la insuficiencia hepática sobre su eliminación (p. 1943).",
        "No recomendada en embarazo ni lactancia en CH-51; preferir insulina en gestación.",
    ),
    _drug(
        "DRG-LIXISENATIDA",
        "Lixisenatida",
        "Lixisenatide",
        "Lixisenatida",
        ["Lixisenatida", "Lixisenatide"],
        "FAM-AGONISTAS-GLP1",
        "Agonista del receptor de GLP-1 de acción corta (derivado de exendina-4)",
        "pp. 1934, 1941-1943, 1951, 1956",
        "medium",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con insulina glargina u otros antidiabéticos; perfil CV neutro)",
        ],
        (
            "Derivado modificado de exendina-4 con extensión C-terminal de polilisina resistente a "
            "DPP-4; activa el receptor de GLP-1 con farmacodinámica comparable a exenatida (efecto "
            "glucémico global más débil entre los GLP-1RA, p. 1942) y marcado retraso del "
            "vaciamiento gástrico (pp. 1942-1943)."
        ),
        "Absorción SC rápida con Tmax de 2 h (p. 1942)",
        "t1/2 plasmática de 2 a 3 h (pp. 1942-1943); administración SC diaria",
        "Péptido sintético de bajo peso molecular",
        "Filtración glomerular y degradación proteolítica renal (p. 1943).",
        "Grado significativo de eliminación renal (p. 1943).",
        (
            "10 a 20 mcg (0.010 a 0.020 mg) SC una vez al día (Cuadro 51-5 p. 1934; disponible "
            "también en combinación fija con insulina glargina: 5 a 20 mcg con 15 a 60 unidades de "
            "insulina, p. 1942)."
        ),
        "Goodman 14e",
        "No debe administrarse en insuficiencia renal moderada a grave (depuración de creatinina <30 mL/min) por dependencia significativa de eliminación renal (p. 1943).",
        "Sin ajuste hepático específico documentado en CH-51; vigilar si hay patología biliar o pancreática.",
        "No recomendada en embarazo ni lactancia en CH-51; preferir insulina en gestación.",
    ),
    _drug(
        "DRG-ALBIGLUTIDA",
        "Albiglutida",
        "Albiglutide",
        "Albiglutida",
        ["Albiglutida", "Albiglutide"],
        "FAM-AGONISTAS-GLP1",
        "Agonista del receptor de GLP-1 discontinuado comercialmente en EE. UU.",
        "p. 1941",
        "low",
        [
            "Agonista del receptor de GLP-1 previamente aprobado por la FDA para diabetes mellitus tipo 2, actualmente discontinuado/no comercializado en Estados Unidos (p. 1941)",
        ],
        (
            "Agonista peptídico de acción prolongada del receptor de GLP-1 resistente a DPP-4 que "
            "estimulaba la secreción de insulina dependiente de glucosa, suprimía glucagón y "
            "retrasaba el vaciamiento gástrico (pp. 1941, 1943)."
        ),
        "Administración SC (sin datos numéricos en CH-51; discontinuada en EE. UU.)",
        "Acción prolongada (sin cifra específica en CH-51; discontinuada en EE. UU.)",
        "Fusión con albúmina humana (sin cifra específica en CH-51)",
        "Catabolismo proteico general.",
        "Discontinuada comercialmente en EE. UU. (p. 1941).",
        None,
        None,
        "Discontinuada en EE. UU.; sin pauta adulta en Goodman 14e ni etiqueta activa en openFDA/DailyMed.",
        "Discontinuada en EE. UU.; no disponible para prescripción activa.",
        "Discontinuada en EE. UU.; no utilizar en embarazo ni lactancia.",
    ),

    # ------------------------------------------------------------------
    # G. INHIBIDORES DE DPP-4 (4 nuevas; preserva DRG-SITAGLIPTINA)
    # ------------------------------------------------------------------
    _drug(
        "DRG-ALOGLIPTINA",
        "Alogliptina",
        "Alogliptin",
        "Benzoato de alogliptina",
        ["Alogliptina", "Alogliptin"],
        "FAM-INHIBIDORES-DPP4",
        "Inhibidor competitivo oral de la dipeptidil peptidasa 4 (DPP-4)",
        "pp. 1934, 1937, 1939, 1944, 1951, 1955",
        "medium",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con metformina, pioglitazona o sulfonilureas; reducción HbA1c 0.4% a 0.8%, sin hipoglucemia aislada ni aumento de peso)",
        ],
        (
            "Inhibidor competitivo de la ectoenzima DPP-4 (>95% de inhibición durante 12 h) que "
            "duplica las concentraciones de GLP-1 y GIP intactos posprandiales, aumentando la "
            "secreción de insulina dependiente de glucosa y reduciendo glucagón (p. 1944)."
        ),
        "Absorción eficaz en el intestino delgado (p. 1944)",
        "Apta para dosificación oral una vez al día con inhibición >95% de DPP-4 durante ≥12 h (p. 1944)",
        "Circula sobre todo en forma libre (baja unión a proteínas plasmáticas, p. 1944)",
        "Metabolismo hepático mínimo; no depende de CYP3A4 como saxagliptina (p. 1944).",
        "Excreción mayoritariamente sin cambios en la orina (p. 1944).",
        (
            "25 mg VO una vez al día en adultos con función renal normal; administrar dosis más "
            "bajas en pacientes con función renal reducida (Cuadro 51-5 p. 1934; p. 1944)."
        ),
        "Goodman 14e",
        "Se excreta en gran medida sin cambios por orina; requiere reducción de dosis en pacientes con función renal reducida (pp. 1944, 1949).",
        "Metabolismo hepático mínimo; sin ajuste específico en CH-51.",
        "Sin respaldo en embarazo o lactancia en CH-51; preferir insulina en gestación.",
    ),
    _drug(
        "DRG-LINAGLIPTINA",
        "Linagliptina",
        "Linagliptin",
        "Linagliptina",
        ["Linagliptina", "Linagliptin"],
        "FAM-INHIBIDORES-DPP4",
        "Inhibidor competitivo oral de DPP-4 de eliminación biliar",
        "pp. 1934, 1937, 1944, 1951, 1955",
        "high",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con metformina, tiazolidinedionas o sulfonilureas)",
            "Inhibidor DPP-4 de elección en enfermedad renal crónica por eliminación predominantemente biliar sin necesidad de ajuste renal",
        ],
        (
            "Inhibidor competitivo potente de la serina proteasa DPP-4 (>95% de inhibición durante "
            "12 h) que prolonga la vida media de GLP-1 y GIP endógenos, aumentando secreción "
            "glucosa-dependiente de insulina y reduciendo glucagón sin modificar peso corporal "
            "(p. 1944)."
        ),
        "Absorción eficaz en el intestino delgado (p. 1944)",
        "Apta para dosificación oral una vez al día (p. 1944)",
        "Se une ampliamente a las proteínas plasmáticas (p. 1944)",
        "Metabolismo mínimo; eliminación biliar directa sin dependencia relevante de CYP3A4 (p. 1944).",
        "Eliminación principalmente a través de la bilis, con muy poca eliminación renal (p. 1944).",
        "5 mg VO una vez al día (Cuadro 51-5 p. 1934; p. 1944).",
        "Goodman 14e",
        "Eliminación principalmente biliar con escasa excreción renal; NO requiere reducción de dosis en enfermedad renal a diferencia de otros inhibidores DPP-4 (p. 1944).",
        "Eliminación biliar predominante; usar con precaución en disfunción hepática/biliar grave.",
        "Sin respaldo en embarazo o lactancia en CH-51; la insulina es el tratamiento estándar en gestación.",
    ),
    _drug(
        "DRG-SAXAGLIPTINA",
        "Saxagliptina",
        "Saxagliptin",
        "Cloridrato de saxagliptina",
        ["Saxagliptina", "Saxagliptin"],
        "FAM-INHIBIDORES-DPP4",
        "Inhibidor covalente oral de la dipeptidil peptidasa 4 (DPP-4)",
        "pp. 1934, 1937, 1944, 1951, 1955",
        "medium",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con metformina u otros antidiabéticos orales)",
        ],
        (
            "Inhibidor de unión covalente a la enzima DPP-4 (>95% de inhibición durante 12 h) que "
            "aumenta >2× las concentraciones de GLP-1 y GIP bioactivos, estimulando secreción "
            "glucosa-dependiente de insulina y suprimiendo glucagón (p. 1944)."
        ),
        "Absorción eficaz en el intestino delgado (p. 1944)",
        "Apta para dosificación oral una vez al día (p. 1944)",
        "Circula principalmente en forma libre (p. 1944)",
        "Único inhibidor de DPP-4 metabolizado significativamente por enzimas microsómicas hepáticas CYP3A4 (p. 1944).",
        "Excreción renal importante tanto de fármaco inalterado como de metabolitos (p. 1944).",
        (
            "5 mg VO una vez al día; reducir obligatoriamente a 2.5 mg VO una vez al día en "
            "insuficiencia renal o cuando se coadministra con inhibidores potentes de CYP3A4 "
            "(ketoconazol, itraconazol, claritromicina, ritonavir, atazanavir, nefazodona, "
            "telitromicina) (Cuadro 51-5 p. 1934; p. 1944)."
        ),
        "Goodman 14e",
        "Requiere reducción de dosis (2.5 mg/día) en pacientes con función renal reducida (pp. 1934, 1944, 1949).",
        "Metabolismo hepático CYP3A4; vigilar exposición en hepatopatía e interacciones CYP3A4 (p. 1944).",
        "Sin respaldo en embarazo o lactancia en CH-51; preferir insulina en gestación.",
    ),
    _drug(
        "DRG-VILDAGLIPTINA",
        "Vildagliptina",
        "Vildagliptin",
        "Vildagliptina",
        ["Vildagliptina", "Vildagliptin"],
        "FAM-INHIBIDORES-DPP4",
        "Inhibidor covalente oral de la dipeptidil peptidasa 4 (DPP-4)",
        "pp. 1934, 1944, 1951, 1955",
        "medium",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con metformina, sulfonilureas o tiazolidinedionas; disponible en Unión Europea y LATAM, no comercializada en EE. UU.)",
        ],
        (
            "Inhibidor de unión covalente a la ectoenzima DPP-4 (>95% de inhibición durante 12 h) "
            "que prolonga la actividad de GLP-1 y GIP endógenos, aumentando la secreción de "
            "insulina dependiente de glucosa y disminuyendo glucagón (p. 1944)."
        ),
        "Absorción eficaz en el intestino delgado (p. 1944)",
        "Requiere administración una o dos veces al día según esquema (pp. 1934, 1944)",
        "Circula sobre todo en forma libre (p. 1944)",
        "Hidrólisis metabólica no dependiente de CYP3A4 (p. 1944).",
        "Excreción urinaria relevante; requiere ajuste en insuficiencia renal (p. 1944).",
        (
            "50 mg VO una o dos veces al día (rango diario 50 a 100 mg/día; administrar dosis más "
            "bajas en pacientes con función renal reducida; Cuadro 51-5 p. 1934 y texto p. 1944)."
        ),
        "Goodman 14e",
        "Se excreta en gran medida por orina; administrar dosis más bajas en pacientes con función renal reducida (pp. 1944, 1949).",
        "Precaución en disfunción hepática; evaluar transaminasas si hay síntomas.",
        "Sin respaldo en embarazo o lactancia en CH-51; preferir insulina durante gestación.",
    ),

    # ------------------------------------------------------------------
    # H. INHIBIDORES DE LA ALFA-GLUCOSIDASA (3 nuevas: 2 Goodman + 1 NULL)
    # ------------------------------------------------------------------
    _drug(
        "DRG-ACARBOSA",
        "Acarbosa",
        "Acarbose",
        "Acarbose",
        ["Acarbosa", "Acarbose"],
        "FAM-INHIBIDORES-ALFA-GLUCOSIDASA",
        "Inhibidor oral de la α-glucosidasa intestinal",
        "pp. 1944-1945, 1949, 1951, 1955",
        "medium",
        [
            "Tratamiento de la diabetes mellitus tipo 2 para reducir hiperglucemia posprandial (monoterapia o combinada con otros antidiabéticos orales o insulina; ↓ HbA1c 0.5% a 0.8%)",
        ],
        (
            "Inhibe de forma competitiva la α-glucosidasa del borde en cepillo intestinal, "
            "retrasando la digestión y absorción de almidón, dextrina y disacáridos; además "
            "incrementa la liberación circulante de GLP-1 sin causar ganancia ponderal (pp. 1944-1945)."
        ),
        "Absorción sistémica muy escasa (<2% de fármaco intacto; acción predominantemente luminal intestinal, p. 1944)",
        "Acción local luminal durante la absorción posprandial; administrar antes de cada comida (p. 1944)",
        "No relevante (absorción sistémica mínima)",
        "Degradación intraluminal por bacterias intestinales y amilasas digestivas.",
        "Eliminación predominantemente fecal; la pequeña fracción absorbida a circulación sistémica se elimina por vía renal (p. 1944).",
        (
            "Comprimidos de 25, 50 o 100 mg VO tomados antes de las comidas (iniciar con dosis bajas "
            "de 25 mg y ajustar según glucemia posprandial, HbA1c y tolerabilidad gastrointestinal; "
            "p. 1944)."
        ),
        "Goodman 14e",
        "CONTRAINDICADA en enfermedad renal en estadio 4 (acumulación de la pequeña fracción absorbida/metabolitos; p. 1945; Cuadro 51-6 p. 1949).",
        "Se han notificado elevaciones leves o moderadas de transaminasas hepáticas (hepatopatía sintomática poco frecuente); precaución/evitar en insuficiencia hepática (pp. 1945, 1949).",
        "Sin respaldo en embarazo o lactancia en CH-51; preferir insulina en gestación.",
    ),
    _drug(
        "DRG-MIGLITOL",
        "Miglitol",
        "Miglitol",
        "Miglitol",
        ["Miglitol"],
        "FAM-INHIBIDORES-ALFA-GLUCOSIDASA",
        "Inhibidor oral de la α-glucosidasa intestinal (absorción saturable)",
        "pp. 1944-1945, 1949, 1951, 1955",
        "medium",
        [
            "Tratamiento de la diabetes mellitus tipo 2 para atenuar hiperglucemia posprandial (monoterapia o combinada con antidiabéticos orales o insulina)",
        ],
        (
            "Inhibe las α-glucosidasas del borde en cepillo del intestino delgado, reduciendo la "
            "absorción intestinal de carbohidratos complejos y disacáridos y aumentando la "
            "liberación de GLP-1 sin causar aumento de peso (pp. 1944-1945)."
        ),
        "Absorción intestinal saturable: entre 50% y 100% de la dosis alcanza la circulación sistémica (p. 1945)",
        "Acción luminal prandial; administrar antes de las comidas (p. 1944)",
        "Mínima (no cuantificada en CH-51)",
        "No sufre metabolismo hepático significativo; circula inalterado.",
        "Eliminación casi por completo por vía renal sin cambios (p. 1945).",
        (
            "Comprimidos de 25, 50 o 100 mg VO antes de las comidas (iniciar con dosis bajas y "
            "ajustar según glucemia posprandial, HbA1c y tolerancia GI; reducir dosis si CrCl <30 "
            "mL/min y contraindicar en ERC estadio 4; pp. 1944-1945)."
        ),
        "Goodman 14e",
        "Eliminación casi exclusivamente renal: reducir dosis cuando CrCl <30 mL/min y CONTRAINDICAR en enfermedad renal estadio 4 (p. 1945; Cuadro 51-6 p. 1949).",
        "No metabolizado en hígado, pero Cuadro 51-6 (p. 1949) consigna precaución de clase en insuficiencia hepática.",
        "Sin respaldo en embarazo o lactancia en CH-51; preferir insulina en gestación.",
    ),
    _drug(
        "DRG-VOGLIBOSA",
        "Voglibosa",
        "Voglibose",
        "Voglibose",
        ["Voglibosa", "Voglibose"],
        "FAM-INHIBIDORES-ALFA-GLUCOSIDASA",
        "Inhibidor oral de la α-glucosidasa intestinal (no disponible en EE. UU.)",
        "pp. 1944, 1955",
        "low",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (hiperglucemia posprandial; mencionada en CH-51 como no disponible en Estados Unidos, sin pauta numérica en Goodman 14e)",
        ],
        (
            "Inhibidor de la α-glucosidasa del borde en cepillo intestinal que reduce la hidrólisis "
            "y absorción de carbohidratos complejos y disacáridos, atenuando la excursión glucémica "
            "posprandial (pp. 1944, 1955)."
        ),
        "Acción local intestinal (no cuantificada en CH-51)",
        "No especificada en CH-51",
        "No especificada en CH-51",
        "Acción intraluminal intestinal; metabolismo sistémico mínimo.",
        "Eliminación predominantemente fecal (sin datos numéricos en CH-51).",
        None,
        None,
        "Contraindicación de clase de inhibidores de α-glucosidasa en enfermedad renal estadio 4 (p. 1945); sin dosis adulta en Goodman 14e ni registro openFDA/DailyMed.",
        "Precaución de clase en insuficiencia hepática (Cuadro 51-6 p. 1949).",
        "Sin datos en embarazo ni lactancia en CH-51.",
    ),

    # ------------------------------------------------------------------
    # I. INHIBIDORES DE SGLT2 (2 nuevas; preserva DRG-DAPAGLIFLOZINA y
    #    DRG-EMPAGLIFLOZINA ya publicadas)
    # ------------------------------------------------------------------
    _drug(
        "DRG-CANAGLIFLOZINA",
        "Canagliflozina",
        "Canagliflozin",
        "Canagliflozina",
        ["Canagliflozina", "Canagliflozin"],
        "FAM-INHIBIDORES-SGLT2",
        "Inhibidor del cotransportador sodio-glucosa 2 (SGLT2 / gliflozina)",
        "pp. 1937, 1945-1946, 1949, 1951, 1955-1956; Apéndice I p. 2890",
        "high",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con metformina, DPP-4i, otros orales o insulina)",
            "Reducción de eventos cardiovasculares mayores y hospitalizaciones por insuficiencia cardiaca en DM2 con alto riesgo CV o nefropatía diabética (p. 1945)",
            "Nefroprotección: reduce progresión de enfermedad renal diabética con albuminuria y caída de GFR (p. 1946)",
        ],
        (
            "Inhibe selectivamente el cotransportador SGLT2 en el túbulo contorneado proximal renal, "
            "reduciendo el umbral renal de excreción de glucosa (~180 a 50 mg/100 mL) y promoviendo "
            "glucosuria y diuresis osmótica leve; reduce HbA1c 0.7% a 1%, peso 2 a 4 kg y presión "
            "arterial 2 a 4 mmHg sin causar hipoglucemia aislada (p. 1945)."
        ),
        "65% VO (Apéndice I p. 2890; 60% a 80% de clase no afectada por alimentos, p. 1946); Tmax 1.5 h (1-5 h)",
        "11 a 13 h tras dosis oral (6.9 h IV en Apéndice I p. 2890; ~12 h de clase, p. 1946)",
        "98% a 99% a proteínas plasmáticas (Apéndice I p. 2890; ~90% de clase, p. 1946)",
        "Glucuronidación hepática por UGT1A9 y UGT2B4 a metabolitos inactivos (Apéndice I p. 2890; p. 1946).",
        "Excreción renal de metabolitos glucuronidados inactivos (<1% fármaco original en orina; Apéndice I p. 2890; p. 1946).",
        (
            "100 mg o 300 mg VO una vez al día; el comprimido de 300 mg corresponde a la dosis máxima "
            "recomendada (p. 1946)."
        ),
        "Goodman 14e",
        "La potencia hipoglucemiante disminuye 40% a 80% en ERC estadio 3 (GFR 60 a 30 mL/min), aunque demostró beneficio nefroprotector en nefropatía diabética con albuminuria; vigilar descenso inicial transitorio de GFR y evitar inicio para control glucémico en IR avanzada (pp. 1945-1946, 1949).",
        "Glucuronidación hepática; sin contraindicación en hepatopatía leve-moderada, precaución en insuficiencia hepática grave.",
        "Sin respaldo en embarazo o lactancia en CH-51; preferir insulina durante gestación.",
        bib_extra="Apéndice I (Ragueneau-Majlessi, Yu, Isoherranen), p. 2890",
    ),
    _drug(
        "DRG-ERTUGLIFLOZINA",
        "Ertugliflozina",
        "Ertugliflozin",
        "Ertugliflozina",
        ["Ertugliflozina", "Ertugliflozin"],
        "FAM-INHIBIDORES-SGLT2",
        "Inhibidor del cotransportador sodio-glucosa 2 (SGLT2 / gliflozina)",
        "pp. 1945-1946, 1949, 1951, 1955-1956",
        "high",
        [
            "Tratamiento de la diabetes mellitus tipo 2 (monoterapia o combinada con metformina, inhibidores DPP-4 u otros antidiabéticos; reduce hospitalizaciones por insuficiencia cardiaca y tiene perfil CV seguro)",
        ],
        (
            "Inhibe el cotransportador SGLT2 en el túbulo proximal renal bloqueando la reabsorción "
            "de glucosa filtrada y promoviendo excreción urinaria de glucosa, pérdida ponderal leve "
            "(2 a 4 kg) y reducción de presión arterial (2 a 4 mmHg) sin causar hipoglucemia aislada "
            "(pp. 1945-1946)."
        ),
        "60% a 80% VO no afectada por alimentos; Tmax 1 a 2 h (propiedades de clase SGLT2, p. 1946)",
        "Aproximadamente 12 h, adecuada para una dosis diaria (propiedades de clase SGLT2, p. 1946)",
        "Aproximadamente 90% a proteínas plasmáticas (propiedades de clase SGLT2, p. 1946)",
        "Metabolismo hepático principalmente por glucuronidación a metabolitos inactivos (p. 1946).",
        "Excreción renal de metabolitos inactivos, prácticamente sin excreción renal del fármaco original (p. 1946).",
        (
            "5 mg o 15 mg VO una vez al día; el comprimido de 15 mg corresponde a la dosis máxima "
            "recomendada (p. 1946)."
        ),
        "Goodman 14e",
        "La eficacia hipoglucemiante cae 40% a 80% en ERC estadio 3 (GFR 60 a 30 mL/min); vigilar deterioro leve y transitorio inicial de función renal y evitar en insuficiencia renal avanzada (pp. 1946, 1949).",
        "Metabolismo por glucuronidación; precaución en insuficiencia hepática grave.",
        "Sin respaldo en embarazo o lactancia en CH-51; preferir insulina durante gestación.",
    ),

    # ------------------------------------------------------------------
    # J. OTROS HIPOGLUCEMIANTES (2 nuevas: Pramlintida, Colesevelam)
    # ------------------------------------------------------------------
    _drug(
        "DRG-PRAMLINTIDA",
        "Pramlintida",
        "Pramlintide",
        "Acetato de pranlintida",
        ["Pramlintida", "Pramlintide", "Análogo de amilina"],
        "FAM-ANALOGOS-AMILINA",
        "Análogo sintético de amilina (IAPP) inyectable",
        "pp. 1915, 1946-1947, 1950-1951, 1956; Apéndice I p. 2943",
        "medium",
        [
            "Tratamiento complementario en adultos con diabetes mellitus tipo 1 o tipo 2 que reciben insulina prandial y no logran control glucémico posprandial óptimo",
        ],
        (
            "Análogo sintético modificado de la amilina humana (IAPP, péptido de 37 aminoácidos) "
            "que activa receptores de amilina en el rombencéfalo, reduciendo la secreción de "
            "glucagón, retrasando el vaciamiento gástrico y promoviendo la saciedad y pérdida de "
            "peso (pp. 1915, 1946, 1950)."
        ),
        "30% a 40% tras inyección SC (mayor variabilidad en brazo que en abdomen o muslo; Apéndice I p. 2943); Tmax SC 0.32 a 0.35 h",
        "50 min en Cap. 51 (p. 1946) / 0.5 a 0.83 h SC (0.4 a 0.75 h IV) en Apéndice I (p. 2943)",
        "Casi 60% (no se une extensamente a albúmina ni células sanguíneas; p. 1946; Apéndice I p. 2943)",
        "Metabolismo principalmente renal al metabolito activo primario des-lys(1)pramlintida con t1/2 similar al fármaco original (p. 1946; Apéndice I p. 2943).",
        "Eliminación predominantemente renal (p. 1946).",
        (
            "Inyección SC inmediatamente antes de las comidas (NUNCA en la misma jeringa que la "
            "insulina): en DM1 iniciar con 15 mcg y titular hasta un máximo de 60 mcg; en DM2 iniciar "
            "con 60 mcg hasta un máximo de 120 mcg. Reducir la insulina prandial 30% a 50% al iniciar "
            "pramlintida y reajustar posteriormente (pp. 1946-1947)."
        ),
        "Goodman 14e",
        "Puede utilizarse en enfermedad renal moderada (depuración de creatinina >20 mL/min); sin respaldo en enfermedad renal terminal/diálisis (p. 1947).",
        "Metabolismo y eliminación principalmente renales; sin ajuste hepático documentado en CH-51.",
        "Categoría C para el embarazo en CH-51 (p. 1947); evaluar riesgo/beneficio y priorizar optimización de insulina.",
        bib_extra="Apéndice I (Ragueneau-Majlessi, Yu, Isoherranen), p. 2943",
    ),
    _drug(
        "DRG-COLESEVELAM",
        "Colesevelam",
        "Colesevelam",
        "Cloridrato de colesevelam",
        ["Colesevelam", "Clorhidrato de colesevelam"],
        "FAM-RESINAS-ACIDOS-BILIARES",
        "Resina fijadora de ácidos biliares (complemento oral en DM2 e hipercolesterolemia)",
        "p. 1947; Cap. 37 pp. 1374-1376, 1385",
        "medium",
        [
            "Tratamiento complementario de la diabetes mellitus tipo 2 junto con dieta, ejercicio y metformina, sulfonilureas o insulina (↓ HbA1c ~0.5%)",
            "Tratamiento de la hipercolesterolemia (reducción de LDL-C hasta ~18% a dosis máxima, Cap. 37 p. 1375)",
        ],
        (
            "Resina polimérica no absorbible que fija ácidos biliares en el intestino e interrumpe "
            "su circulación enterohepática; reduce LDL-C y disminuye moderadamente la glucemia en "
            "DM2 mediante modulación de receptores nucleares sensibles a ácidos biliares y posible "
            "reducción de absorción intestinal de glucosa (p. 1947)."
        ),
        "Absorción gastrointestinal mínima (distribución limitada a la luz del tubo digestivo, p. 1947)",
        "No aplica (polímero intraluminal no absorbible)",
        "No aplica (sin absorción sistémica significativa)",
        "No se metaboliza sistémicamente; actúa localmente en la luz intestinal (p. 1947).",
        "Excreción fecal completa junto con ácidos biliares fijados (p. 1947).",
        (
            "Comprimidos de 625 mg (o polvo para solución oral): 3 comprimidos (1 875 mg) VO dos "
            "veces al día antes de la comida y la cena, o 6 comprimidos (3 750 mg) VO una vez al día "
            "antes de la comida más abundante del paciente (p. 1947)."
        ),
        "Goodman 14e",
        "Sin contraindicaciones ni ajuste requerido en enfermedad renal (absorción sistémica mínima; p. 1947).",
        "Sin contraindicaciones en enfermedad hepática según CH-51 (p. 1947), pero vigilar triglicéridos basales (>200 mg/100 mL).",
        "Categoría B para el embarazo en CH-51 (p. 1947); considerado entre las opciones más seguras por ausencia de absorción sistémica (vigilar vitaminas liposolubles).",
        bib_extra="Cap. 37 (Ruiz-Negrón; Blumenthal), pp. 1374-1376, 1385",
    ),

    # ------------------------------------------------------------------
    # K. FARMACOS PARA HIPOGLUCEMIA E HIPERINSULINISMO (3 nuevas:
    #    Glucagón [Goodman], Dasiglucagón [openFDA], Diazóxido [Goodman])
    # ------------------------------------------------------------------
    _drug(
        "DRG-GLUCAGON",
        "Glucagón",
        "Glucagon",
        "Glucagon",
        ["Glucagón", "Glucagon", "Glucagón nasal", "Glucagón líquido estable"],
        "FAM-AGONISTAS-GLUCAGON",
        "Hormona peptídica hiperglucemiante de rescate en hipoglucemia grave",
        "pp. 1914, 1917, 1953, 1956",
        "critical",
        [
            "Tratamiento de urgencia de la hipoglucemia grave cuando el paciente no puede ingerir glucosa oral de forma segura y no se dispone de dextrosa IV",
            "Disponible en estuche liofilizado (IV/IM/SC), solución líquida estable en DMSO (autoinyector/jeringa precargada) y dispositivo intranasal unidosis de 3 mg",
        ],
        (
            "Polipéptido monocatenario de 29 aminoácidos (recombinante) que activa el receptor GPCR "
            "del glucagón en los hepatocitos (vía Gs-cAMP-PKA), produciendo glucogenólisis aguda y "
            "elevación rápida de la glucemia; también relaja músculo liso GI y ejerce inotropismo y "
            "cronotropismo positivos cardiacos (pp. 1953, 1956)."
        ),
        "Inyección IM (preferida en urgencia), SC o IV; también absorción mucosa intranasal (p. 1953)",
        "Inicio hiperglucémico en 5 a 10 min tras inyección, efecto máximo a 15 a 20 min; efecto relativamente breve (p. 1953)",
        "Mínima (péptido circulante libre)",
        "Degradación proteolítica rápida en hígado, riñón y plasma.",
        "Catabolismo proteolítico hepático y renal.",
        (
            "Hipoglucemia grave: 1 mg por vía IV, IM o SC (la vía IM es la más aplicable en urgencia; "
            "disponible en polvo liofilizado con diluyente o solución líquida estable en DMSO en "
            "autoinyector/jeringa precargada). Formulación intranasal: 3 mg en dispositivo de un solo "
            "uso. Tras la respuesta inicial, administrar carbohidratos orales para prevenir "
            "hipoglucemia recurrente (p. 1953)."
        ),
        "Goodman 14e",
        "Sin ajuste de dosis en urgencia hipoglucémica por insuficiencia renal.",
        "Eficacia hiperglucémica atenuada o nula si las reservas hepáticas de glucógeno están agotadas (hepatopatía grave, ayuno prolongado, desnutrición, etilismo); usar dextrosa IV (p. 1953).",
        "Utilizado como rescate de urgencia vital en hipoglucemia grave durante el embarazo (no atraviesa significativamente la placenta; la hipoglucemia grave materna es emergencia prioritaria).",
    ),
    _drug(
        "DRG-DASIGLUCAGON",
        "Dasiglucagón",
        "Dasiglucagon",
        "Dasiglucagon",
        ["Dasiglucagón", "Dasiglucagon", "Zegalogue"],
        "FAM-AGONISTAS-GLUCAGON",
        "Análogo peptídico estable del glucagón en solución lista para usar",
        "p. 1953",
        "critical",
        [
            "Tratamiento de urgencia de la hipoglucemia grave en adultos y niños ≥6 años con diabetes (autoinyector o jeringa precargada lista para inyección SC)",
        ],
        (
            "Análogo sintético del glucagón con 7 sustituciones de aminoácidos que mejoran la "
            "solubilidad acuosa y evitan la formación de fibrillas, permitiendo una formulación "
            "líquida estable lista para usar con farmacodinámica hiperglucemiante (vía GPCR "
            "glucagón/Gs-cAMP-PKA hepática) similar a la del glucagón natural (p. 1953)."
        ),
        "Inyección SC (autoinyector o jeringa precargada de dosis única; p. 1953; FDA label Zegalogue)",
        "Farmacodinámica hiperglucemiante rápida y breve similar a glucagón natural (inicio ~5 a 10 min; p. 1953)",
        "Mínima (péptido sintético soluble)",
        "Degradación proteolítica en sangre, hígado y riñón similar a péptidos endógenos.",
        "Catabolismo proteolítico sistémico.",
        (
            "Relleno FDA label (Zegalogue, set_id 14704879-872c-4967-8779-04a3bbdfb4e6, 2023-01-01; "
            "Goodman 14e p. 1953 no indica dosis numérica de dasiglucagón): hipoglucemia grave en "
            "adultos y pacientes pediátricos ≥6 años: 0.6 mg por inyección SC (abdomen inferior, "
            "glúteo, muslo o cara externa del brazo). Llamar a urgencias inmediatamente; si no hay "
            "respuesta tras 15 min puede administrarse una segunda dosis de 0.6 mg SC con un "
            "dispositivo nuevo; aportar carbohidratos orales tras la recuperación."
        ),
        "FDA label",
        "Sin ajuste de dosis en urgencia hipoglucémica por insuficiencia renal.",
        "Requiere reservas hepáticas de glucógeno suficientes para revertir la hipoglucemia; eficacia reducida en ayuno prolongado, insuficiencia suprarrenal o hipoglucemia crónica (p. 1953).",
        "Rescate de urgencia ante hipoglucemia grave; contraindicado en feocromocitoma (riesgo de crisis hipertensiva) e insulinoma (riesgo de hipoglucemia de rebote) (FDA label Zegalogue).",
        bib_extra="FDA label Zegalogue (dasiglucagon injection), set_id 14704879-872c-4967-8779-04a3bbdfb4e6 (2023-01-01)",
    ),
    _drug(
        "DRG-DIAZOXIDO",
        "Diazóxido",
        "Diazoxide",
        "Diazóxido",
        ["Diazóxido", "Diazoxide"],
        "FAM-ACTIVADORES-KATP",
        "Activador de conductos KATP (inhibidor de secreción de insulina / hiperglucemiante)",
        "pp. 1917, 1936, 1953, 1956; Cap. 32 p. 1188",
        "high",
        [
            "Tratamiento oral de la hipoglucemia hiperinsulinémica en pacientes con insulinomas no susceptibles de tratamiento quirúrgico",
            "Tratamiento oral del hiperinsulinismo neonatal/pediátrico refractario",
            "Uso histórico parenteral en emergencias hipertensivas desplazado por agentes más seguros (Cap. 32 p. 1188)",
        ],
        (
            "Derivado de benzotiadiazina con potente acción hiperglucemiante oral y efecto "
            "antidiurético; se une a la subunidad SUR1 del conducto KATP de la célula β pancreática "
            "impidiendo su cierre o prolongando su apertura (efecto opuesto a sulfonilureas), lo que "
            "hiperpolariza la célula e inhibe la secreción de insulina (pp. 1917, 1953)."
        ),
        "Absorción oral eficaz (administrar en dosis divididas con comidas para reducir náuseas/vómitos, p. 1953)",
        "48 h (p. 1953)",
        "Circula en gran parte unido a proteínas plasmáticas (p. 1953)",
        "Metabolismo hepático parcial y eliminación lenta.",
        "Excreción renal lenta (t1/2 ~48 h; p. 1953).",
        (
            "Dosis oral habitual en hiperinsulinismo: 3 a 8 mg/kg/día VO en adultos y niños, y 8 a "
            "15 mg/kg/día VO en lactantes y recién nacidos, administrados en dosis divididas con las "
            "comidas para mitigar náuseas y vómitos (p. 1953)."
        ),
        "Goodman 14e",
        "Puede causar retención marcada de Na+ y líquidos (efecto antidiurético, Cap. 32 p. 1185; p. 1953) y prolongación de exposición en enfermedad renal; vigilar sobrecarga hídrica e hiperuricemia.",
        "Precaución en hepatopatía avanzada y vigilancia de glucemia/electrolitos.",
        "Evitar salvo indicación vital por hiperinsulinismo refractario; en neonatos se emplea específicamente en hiperinsulinismo congénito (8 a 15 mg/kg/día, p. 1953).",
        bib_extra="Cap. 32 (Escobar; Escobedo), pp. 1184-1185, 1188",
    ),
]
