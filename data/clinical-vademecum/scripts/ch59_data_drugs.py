"""
Verified pharmacological family (1 new: FAM-POLIMIXINAS) and 11 new active
ingredients extracted from Goodman & Gilman 14e, Chapter 59:
Antibacterianos diversos: aminoglucósidos, polimixinas, antisépticos urinarios,
bacteriófagos (pp. 2179-2200, Conan MacDougall; Robert T. Schooley).

Strict non-fabrication & source-precedence rules:
- Existing CH-59 records (2 families: FAM-AMINOGLUCOSIDOS,
  FAM-ANTISEPTICOS-URINARIOS; 3 published drugs: DRG-GENTAMICINA,
  DRG-NITROFURANTOINA, DRG-FOSFOMICINA) are NOT touched here.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (6 drugs:
  Tobramicina, Amikacina, Plazomicina, Estreptomicina, Paromomicina, Neomicina).
- Where Goodman 14e lacks a complete numeric adult regimen, official openFDA
  human Rx monotherapy labels fill ONLY `guardia_adult_dosing` with exact `setid`
  and publication date (3 drugs: Colistina, Polimixina B, Metenamina).
- Drugs lacking numeric adult dosing in Goodman 14e and having 0 active human Rx
  labels in openFDA/DailyMed remain explicitly blocked with
  `guardia_adult_dosing = None` and `dosing_source = None` (2 drugs:
  Netilmicina, Kanamicina).
- Zero cross-chapter stubs are created here; experimental bacteriophages
  (pp. 2194-2197) are excluded as non-approved investigational viral therapy.
"""

from __future__ import annotations

REF_CH59 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 59 (Conan MacDougall; Robert T. Schooley)"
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
    bib = f"{REF_CH59}, {pages}."
    if bib_extra:
        bib = f"{REF_CH59}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-59",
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
        "id": "FAM-POLIMIXINAS",
        "name_es": "Polimixinas",
        "parent_family_id": None,
        "source_chapter_id": "CH-59",
        "source_pages": "2190-2191, 2198",
        "category": "Antibacteriano polipeptídico bactericida de membrana",
        "clinical_domain": "infectious_disease",
        "mechanism_of_action": (
            "Péptidos básicos anfipáticos de ~1.000 Da producidos por cepas de Bacillus polymyxa y "
            "Bacillus colistinus que actúan como detergentes catiónicos, interactuando con fosfolípidos "
            "para desorganizar la membrana celular de bacterias gramnegativas y fijándose al lípido A "
            "de la endotoxina (LPS) para desactivarla (p. 2190)."
        ),
        "class_guardia_alerts": [
            "Nefrotoxicidad tubular aguda dependiente de la dosis con ventana terapéutica estrecha: lesión renal aguda en hasta 50% a 60% de los pacientes; reducir dosis o suspender ante deterioro renal (p. 2191).",
            "Neurotoxicidad grave dependiente de dosis/exposición: debilidad muscular, apnea, parestesias, vértigo y lenguaje farfullante (p. 2191).",
            "Uso sistémico estrictamente reservado para infecciones graves por bacilos gramnegativos MDR sin alternativas más seguras y efectivas como ceftazidima/avibactam (p. 2191).",
            "Resistencia intrínseca de Proteus sp., Serratia sp., Stenotrophomonas y Burkholderia; puede emerger resistencia durante un solo ciclo terapéutico (p. 2190).",
        ],
        "cross_reactivity_notes": (
            "Toxicidad renal y neurológica compartida entre colistina (polimixina E / CMS) y polimixina B, "
            "con nefrotoxicidad potencialmente algo menor con polimixina B frente a CMS; reacciones de "
            "hipersensibilidad infrecuentes y absorción casi nula en piel o mucosas intactas o lesionadas "
            "(pp. 2190-2191)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH59}, pp. 2190-2191, 2198.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # ------------------------------------------------------------------
    # 1..6: Goodman 14e numeric adult dosing (dosing_source = "Goodman 14e")
    # ------------------------------------------------------------------
    _drug(
        "DRG-TOBRAMICINA",
        "Tobramicina",
        "Tobramycin",
        "Tobramicina",
        ["Tobramycin", "Nebramicina", "Tobramicina inhalada", "Tobi"],
        "FAM-AMINOGLUCOSIDOS",
        "Antibacteriano aminoglucósido parenteral e inhalado",
        "pp. 2180-2189, 2197",
        "critical",
        [
            "Infecciones graves confirmadas o sospechadas por Pseudomonas aeruginosa (aminoglucósido preferido; MIC90 4 mcg/mL) y enterobacterias susceptibles (pp. 2182-2183).",
            "Infecciones pulmonares y exacerbaciones de fibrosis quística por P. aeruginosa (IV en dosis altas o inhalación entre exacerbaciones; pp. 2184, 2188, 2197).",
            "Infecciones de vías urinarias / pielonefritis (cuando no es posible usar fármacos menos tóxicos) y septicemia nosocomial de origen desconocido (pp. 2187, 2197).",
        ],
        (
            "Aminoglucósido bactericida dependiente de la concentración (componente del complejo "
            "nebramicina de Streptomyces tenebrarius) que atraviesa porinas externas y se transporta por "
            "gradiente eléctrico dependiente de O2 a la subunidad ribosómica 30S, provocando lectura "
            "errónea del mRNA, terminación prematura e incorporación de aminoácidos incorrectos (pp. 2180-2183)."
        ),
        "Oral <1% (no se absorbe en TGI); absorción IM rápida (Tmáx 30-90 min); formulación parenteral o específica para inhalación en fibrosis quística (pp. 2180, 2184).",
        "2 a 3 h en función renal normal; 20 a 40 veces mayor en anéfricos; 8-11 h en neonatos <2 kg y ~5 h en >2 kg; depuración aumentada y t1/2 reducida en fibrosis quística (p. 2185).",
        "Insignificante (<10% en albúmina plasmática; p. 2184).",
        "Metabolismo mínimo o nulo (p. 2185).",
        "Excreción casi completa por filtración glomerular renal (50-200 mcg/mL en orina; eliminación linealmente proporcional a creatinina/CLcr); removible por hemodiálisis y diálisis peritoneal (p. 2185).",
        (
            "Intervalo extendido (preferido en función renal normal): 5 a 7 mg/kg IV cada 24 h (p. 2185; "
            "fibrosis quística: dosis mayores a la estándar, p. ej. 10 mg/kg, p. 2188). Esquema dividido "
            "(embarazo, endocarditis o disfunción renal): 1.7 a 2 mg/kg IV/IM cada 8 h (pielonefritis: ciclo "
            "de 10 a 14 días; pp. 2186-2187). TDM en esquema dividido: valle <1 a 2 mcg/mL y pico 4 a 8 mcg/mL "
            "(p. 2186). Disponible para administración inhalada en fibrosis quística (pp. 2184, 2188, 2197)."
        ),
        "Goodman 14e",
        (
            "Reducir dosis de mantenimiento o prolongar intervalo (cada 36-48 h si CLcr <25 mL/min, evitando "
            "esquema cada 24 h) y vigilar concentraciones plasmáticas seriadas; depuración acelerada en fibrosis "
            "quística y quemados; ajustar por peso magro en obesos (pp. 2184-2186)."
        ),
        "No requiere ajuste específico por disfunción hepática (eliminación renal sin cambios; p. 2185).",
        (
            "Atraviesa la placenta y se acumula en plasma fetal y líquido amniótico; la tobramicina puede "
            "causar hipoacusia congénita en hijos de madres tratadas durante el embarazo: usar solo ante "
            "indicación clínica sólida sin alternativas y preferir esquema dividido con TDM (pp. 2185-2186)."
        ),
    ),
    _drug(
        "DRG-AMIKACINA",
        "Amikacina",
        "Amikacin",
        "Amicacina",
        ["Amikacin", "Amicacina"],
        "FAM-AMINOGLUCOSIDOS",
        "Antibacteriano aminoglucósido semisintético parenteral e inhalado",
        "pp. 2180-2189, 2197",
        "critical",
        [
            "Infecciones graves por bacilos gramnegativos aerobios resistentes a otros aminoglucósidos (enterobacterias MDR, P. aeruginosa; MIC90 4-16 mcg/mL; pp. 2182-2184, 2197).",
            "Infecciones de vías urinarias, infecciones pulmonares (incluidas agudizaciones de fibrosis quística, parenteral o inhalada) y septicemia nosocomial de origen desconocido (pp. 2184, 2187, 2197).",
            "Tratamiento combinado de segunda línea de tuberculosis resistente a fármacos habituales y regímenes contra micobacterias no tuberculosas (M. avium, M. abscessus, M. chelonae; pp. 2186, 2188, 2197).",
        ],
        (
            "Derivado semisintético de la kanamicina bactericida sobre la subunidad ribosómica 30S cuyas "
            "modificaciones estructurales la protegen frente a la mayoría de enzimas modificadoras de "
            "aminoglucósidos mediadas por plásmidos; actividad mínima contra grampositivos (pp. 2180, 2183-2184)."
        ),
        "Oral <1% (no se absorbe); IM absorción rápida (Tmáx 30-90 min; Cmax 20-35 mcg/mL tras 7.5 mg/kg); también se han utilizado soluciones para inhalación en fibrosis quística (pp. 2184, 2186).",
        "2 a 3 h en función renal normal; 20 a 40 veces mayor en anéfricos; prolongada en neonatos (8-11 h si <2 kg, ~5 h si >2 kg) y reducida en fibrosis quística o quemados (pp. 2185).",
        "Insignificante (<10% en albúmina plasmática; p. 2184).",
        "Metabolismo mínimo; menor susceptibilidad a inactivación química por penicilinas que otros aminoglucósidos (p. 2185).",
        "Excreción casi completa sin cambios por filtración glomerular renal; eliminada por hemodiálisis y diálisis peritoneal (p. 2185).",
        (
            "Intervalo extendido (función renal normal): 15 a 25 mg/kg IV cada 24 h (p. 2185). Dosis "
            "unitaria IM/IV en esquema dividido: 7.5 mg/kg por dosis (concentraciones pico deseadas de 20 a "
            "35 mcg/mL; pp. 2184, 2186). Tratamiento prolongado de infecciones micobacterianas: puede "
            "administrarse 3 veces por semana en régimen combinado (pp. 2186, 2188)."
        ),
        "Goodman 14e",
        (
            "Prolongar intervalo (c/36-48 h si CLcr <25 mL/min, evitando esquema de 24 h) o reducir dosis "
            "de mantenimiento con monitorización plasmática (pico 20-35 mcg/mL en esquemas divididos); "
            "dosificar según peso corporal magro en obesos (pp. 2184-2186)."
        ),
        "No requiere ajuste específico por hepatopatía (eliminación renal; p. 2185).",
        (
            "Los aminoglucósidos atraviesan la placenta y se acumulan en plasma fetal/líquido amniótico con "
            "riesgo potencial de ototoxicidad (mayor propensión coclear > vestibular en amikacina): emplear "
            "en embarazo solo si es indispensable sin alternativas seguras (pp. 2185, 2189, 2197)."
        ),
    ),
    _drug(
        "DRG-PLAZOMICINA",
        "Plazomicina",
        "Plazomicin",
        "Plazomicina",
        ["Plazomicin", "Zemdri"],
        "FAM-AMINOGLUCOSIDOS",
        "Antibacteriano aminoglucósido semisintético de espectro ampliado",
        "pp. 2180, 2182, 2184-2187, 2197",
        "high",
        [
            "Infecciones complicadas de vías urinarias, incluida pielonefritis, aprobada por la FDA para pacientes con pocas o ninguna otra opción terapéutica (pp. 2187, 2197).",
            "Infecciones por bacilos gramnegativos resistentes a múltiples fármacos, incluidos aislados resistentes a otros aminoglucósidos y enterobacterias resistentes a carbapenémicos (pp. 2182, 2184, 2197).",
        ],
        (
            "Derivado semisintético de la sisomicina que inhibe la síntesis proteica bacteriana en la "
            "subunidad 30S con efecto bactericida dependiente de la concentración; posee modificaciones "
            "estructurales que la vuelven mal sustrato para la mayoría de enzimas modificadoras (pp. 2180, 2184)."
        ),
        "Administración IV; Cmax sérica de 100 a 150 mcg/mL tras una dosis de 15 mg/kg; absorción oral <1% (pp. 2180, 2184, 2197).",
        "2 a 3 h en pacientes con función renal normal (clase aminoglucósidos); prolongación lineal ante insuficiencia renal (p. 2185).",
        "Insignificante (<10% en albúmina plasmática; p. 2184).",
        "Metabolismo mínimo (p. 2185).",
        "Excreción casi completa por filtración glomerular renal; eliminada mediante diálisis (p. 2185).",
        (
            "Infecciones urinarias complicadas (incluida pielonefritis) en adultos con opciones terapéuticas "
            "limitadas y función renal normal: 15 mg/kg IV cada 24 h (pp. 2184-2185, 2187). TDM recomendada "
            "por el fabricante: medir concentraciones mínimas y ajustar dosis para mantener valle <3 mcg/mL (p. 2186)."
        ),
        "Goodman 14e",
        (
            "Ajustar dosis guiándose por concentraciones mínimas plasmáticas para mantener valle <3 mcg/mL "
            "y prolongar intervalo o reducir mantenimiento en disfunción renal (pp. 2185-2186)."
        ),
        "No requiere ajuste específico por disfunción hepática (eliminación renal; p. 2185).",
        (
            "Datos insuficientes en embarazo y lactancia; como clase aminoglucósida puede acumularse en "
            "plasma fetal y líquido amniótico, por lo que debe reservarse para indicaciones clínicas sólidas "
            "sin alternativas seguras (p. 2185)."
        ),
    ),
    _drug(
        "DRG-ESTREPTOMICINA",
        "Estreptomicina",
        "Streptomycin",
        "Estreptomicina",
        ["Streptomycin"],
        "FAM-AMINOGLUCOSIDOS",
        "Antibacteriano aminoglucósido parenteral (primera generación)",
        "pp. 2180-2189, 2197-2198",
        "high",
        [
            "Tularemia (fármaco preferido junto a gentamicina) y formas graves de peste (pp. 2188, 2197-2198).",
            "Endocarditis enterocócica en combinación con fármaco activo en pared celular (penicilina/ampicilina), incluyendo cepas resistentes a gentamicina por enzima bifuncional que conservan susceptibilidad a estreptomicina (pp. 2183-2184, 2188, 2197).",
            "Tratamiento combinado de segunda línea en tuberculosis activa resistente al tratamiento estándar (pp. 2180, 2188, 2197).",
        ],
        (
            "Aminoglucósido natural aislado de Streptomyces griseus que se une a proteínas ribosómicas "
            "de la subunidad 30S y rRNA 16S generando monosomas de estreptomicina anormales, lectura "
            "errónea del mRNA y ruptura de membrana celular (pp. 2180-2182)."
        ),
        "Oral <1% (no se absorbe en TGI); absorción rápida desde sitios de inyección IM o administración IV (pp. 2180, 2184, 2197).",
        "2 a 3 h con función renal normal; 20 a 40 veces mayor en pacientes anéfricos (p. 2185).",
        "Presenta unión significativa a la albúmina plasmática (excepción dentro del grupo de aminoglucósidos; p. 2184).",
        "Metabolismo mínimo (p. 2185).",
        "Excreción casi por completo mediante filtración glomerular renal; dializable por hemodiálisis o diálisis peritoneal (p. 2185).",
        (
            "Mayor parte de indicaciones en adultos: 15 a 25 mg/kg/día IV/IM en 1 o 2 dosis diarias (p. 2186). "
            "Tularemia: 1 a 2 g/día (15 a 25 mg/kg/día) en dosis divididas durante 10 a 14 días (p. 2188). "
            "Peste grave: ciclo de 10 días (p. 2188). Endocarditis enterocócica: 500 mg cada 12 h por "
            "4 semanas (~20% desarrolla daño vestibular irreversible; p. 2189). Micobacterias: puede "
            "usarse 3 veces/semana en régimen combinado (p. 2186). TDM: concentración mínima <10 mcg/mL (p. 2186)."
        ),
        "Goodman 14e",
        (
            "Reducir dosis de mantenimiento o prolongar intervalo en disfunción renal con TDM (valle "
            "<10 mcg/mL); aunque es el aminoglucósido menos nefrotóxico por baja concentración cortical "
            "renal, su acumulación dispara daño vestibular irreversible (pp. 2185-2186, 2189-2190)."
        ),
        "No requiere ajuste específico por disfunción hepática (eliminación renal; p. 2185).",
        (
            "CONTRAINDICADA / evitar en embarazo salvo ausencia absoluta de alternativa vital: la "
            "estreptomicina atraviesa la placenta y causa hipoacusia congénita irreversible documentada "
            "en hijos de madres tratadas durante la gestación (p. 2185)."
        ),
    ),
    _drug(
        "DRG-PAROMOMICINA",
        "Paromomicina",
        "Paromomycin",
        "Paromomicina",
        ["Paromomycin", "Aminosidina", "Humatin"],
        "FAM-AMINOGLUCOSIDOS",
        "Aminoglucósido antiparasitario y antibacteriano intraluminal",
        "pp. 2180, 2183-2184, 2188, 2190, 2198",
        "medium",
        [
            "Amebosis intestinal por Entamoeba histolytica (actividad luminal oral; pp. 2180, 2183, 2188, 2198).",
            "Infecciones intestinales por Giardia lamblia y Cryptosporidium parvum (pp. 2183, 2188, 2198).",
            "Leishmaniasis visceral (IM fuera de EE.UU.) y leishmaniasis cutánea (tópica fuera de EE.UU.; pp. 2183, 2188, 2198).",
        ],
        (
            "Aminoglucósido estructuralmente relacionado con la neomicina (también denominado aminosidina) "
            "que inhibe la síntesis proteica en ribosomas bacterianos 30S y posee notable actividad "
            "antiparasitaria intraluminal y leishmanicida (pp. 2180, 2183, 2188)."
        ),
        "Absorción oral muy baja (<1% en TGI sano), aprovechada para acción luminal intestinal; disponible IM/tópica fuera de EE.UU. (pp. 2184, 2188, 2197).",
        "No aplicable a acción intraluminal oral; la fracción absorbida comparte cinética renal de aminoglucósidos (2-3 h en función renal normal; pp. 2184-2185).",
        "Insignificante (<10% en albúmina plasmática; p. 2184).",
        "Metabolismo mínimo (p. 2185).",
        "Eliminación fecal casi completa por vía oral; la fracción mínima absorbida (o administración IM) se excreta sin cambios por filtración glomerular renal (pp. 2184-2185).",
        (
            "Amebosis intestinal en adultos (cápsulas orales): 25 a 35 mg/kg/día VO divididos en 3 tomas "
            "(p. 2188). Fuera de EE.UU. se emplea por vía IM en leishmaniasis visceral y tópica en "
            "leishmaniasis cutánea sin esquema numérico especificado en Goodman 14e (pp. 2188, 2198)."
        ),
        "Goodman 14e",
        (
            "Aunque la absorción oral es <1%, el uso prolongado en pacientes con daño renal o enfermedad "
            "GI ulcerosa puede producir acumulación sistémica hasta concentraciones oto/nefrotóxicas (p. 2184)."
        ),
        "No requiere ajuste específico por disfunción hepática.",
        (
            "Absorción sistémica oral mínima en mucosa íntegra, pero por pertenecer a aminoglucósidos y "
            "faltar datos de seguridad fetal suficientes, usar en embarazo solo cuando sea clínicamente "
            "necesario (p. 2185)."
        ),
    ),
    _drug(
        "DRG-NEOMICINA",
        "Neomicina",
        "Neomycin",
        "Neomicina",
        ["Neomycin", "Sulfato de neomicina"],
        "FAM-AMINOGLUCOSIDOS",
        "Antibacteriano aminoglucósido tópico, vesical y oral no absorbible",
        "pp. 2180, 2184, 2188-2190, 2198",
        "medium",
        [
            "Irrigación vesical continua (asociada a polimixina B) para prevenir bacteriuria y bacteriemia en pacientes con catéter vesical permanente (pp. 2188-2189, 2198).",
            "Preparación intestinal preoperatoria antes de cirugía intraabdominal (habitualmente combinada con eritromicina base) y descontaminación digestiva selectiva (pp. 2188-2189, 2198).",
            "Infecciones cutáneas y mucosas menores de uso tópico (sola o combinada con polimixina B/bacitracina/corticoesteroides; pp. 2184, 2188-2189, 2198).",
        ],
        (
            "Aminoglucósido bactericida de amplio espectro gramnegativo (subunidad 30S) restringido a uso "
            "no sistémico porque se concentra en la corteza renal en mayor grado que otros miembros de la "
            "clase produciendo nefrotoxicidad grave (pp. 2180, 2184, 2190)."
        ),
        "Absorción oral ~3% (~97% de una dosis oral no se absorbe y se elimina en heces); absorción sistémica aumentada en heridas extensas, quemaduras, úlceras o EII (pp. 2184, 2188).",
        "La fracción absorbida (~3% oral o tópica sobre piel lesionada) sigue eliminación renal de aminoglucósidos (2-3 h en función renal normal; muy prolongada en falla renal; pp. 2184-2185, 2188).",
        "Insignificante (<10% en albúmina plasmática; p. 2184).",
        "Metabolismo mínimo (p. 2185).",
        "~97% inalterada en heces tras vía oral; el ~3% absorbido se excreta por filtración glomerular renal (pp. 2185, 2188).",
        (
            "Irrigación vesical continua (prevención de bacteriuria asociada a catéter permanente): diluir "
            "1 mL de preparación con 40 mg de neomicina (+ 200.000 unidades de polimixina B/mL) en 1 L de "
            "NaCl 0.9% e irrigar continuamente a razón de 1 L cada 24 h (pp. 2188-2189). Ejemplo PK de "
            "seguridad oral en Goodman p. 2188: hasta 10 g/día x 3 días con función renal normal mantiene "
            "niveles bajo umbral sistémico; 4 a 6 g/día VO puede causar síndrome tipo esprúe (p. 2190). "
            "PROHIBIDA administración parenteral/sistémica (pp. 2184, 2190)."
        ),
        "Goodman 14e",
        (
            "EVITAR incluso por vía oral o tópica extensa en insuficiencia renal: la pequeña fracción "
            "absorbida (~3%) se acumula rápidamente causando nefrotoxicidad grave y ototoxicidad coclear "
            "irreversible (pp. 2184, 2188-2190)."
        ),
        "Utilizada ocasionalmente en encefalopatía hepática, pero el riesgo de absorción y nefrotoxicidad obliga a vigilar función renal y audición.",
        (
            "Evitar uso sistémico o absorción relevante en embarazo por riesgo ototóxico/nefrotóxico "
            "compartido por la clase aminoglucósida (pp. 2185, 2189-2190)."
        ),
    ),
    # ------------------------------------------------------------------
    # 7..9: Goodman 14e lacks numeric adult dosing -> openFDA Rx monotherapy
    #       fill ONLY (dosing_source = "FDA label" with setid & pub date)
    # ------------------------------------------------------------------
    _drug(
        "DRG-COLISTINA",
        "Colistina",
        "Colistin",
        "Colistina",
        ["Colistin", "Colistimetato de sodio", "Colistimethate sodium", "Polimixina E", "CMS", "Coly-Mycin M"],
        "FAM-POLIMIXINAS",
        "Antibacteriano polipeptídico polimixina (profármaco CMS y base tópica)",
        "pp. 2179, 2183, 2190-2191, 2198",
        "high",
        [
            "Infecciones sistémicas graves por bacilos gramnegativos MDR (Acinetobacter, E. coli, Klebsiella, P. aeruginosa) sin alternativas menos tóxicas; preferida frente a polimixina B en infecciones originadas en vías urinarias (pp. 2190-2191, 2198).",
            "Prevención de infecciones/exacerbaciones en fibrosis quística y trasplante pulmonar, y tratamiento adjunto de neumonía por vía inhalada (CMS; pp. 2191, 2198).",
            "Infecciones del SNC (administración intraventricular/intratecal de CMS) e infecciones óticas externas (gotas óticas; p. 2191).",
        ],
        (
            "Polimixina E producida por Bacillus colistinus administrada parenteralmente como profármaco "
            "metanosulfonato de colistina (CMS) que se hidroliza lentamente en sangre a sulfato de colistina "
            "activa, alterando fosfolípidos de membrana gramnegativa y neutralizando endotoxina (pp. 2190-2191)."
        ),
        "Nula por vía oral; absorción escasa en mucosas y grandes quemaduras; administración IV, IM, inhalada o intratecal/intraventricular como CMS (p. 2191).",
        "Farmacocinética compleja con alta variabilidad interindividual entre hidrólisis de CMS a colistina activa y eliminación competitiva (p. 2191).",
        "No especificada numéricamente en Goodman 14e.",
        "Hidrólisis lenta en circulación de profármaco CMS inactivo hacia fracción activa sulfato de colistina (p. 2191).",
        "Eliminación mixta: depuración predominantemente renal del profármaco CMS original y depuración principalmente no renal de la colistina activa (alcanza altas concentraciones urinarias; pp. 2191, 2198).",
        (
            "Infecciones graves por gramnegativos MDR (Goodman 14e p. 2191 recomienda valoración por "
            "expertos sin fijar pauta numérica; esquema oficial parenteral como colistimetato de sodio en "
            "actividad base de colistina [CBA], usando peso corporal ideal en obesos): función renal normal "
            "(CLcr >=80 mL/min) 2.5 a 5 mg/kg/día IV o IM divididos en 2 a 4 dosis | ajuste renal: CLcr "
            "50-79 mL/min 2.5 a 3.8 mg/kg/día en 2 dosis; CLcr 30-49 mL/min 2.5 mg/kg/día en 1 o 2 dosis; "
            "CLcr 10-29 mL/min 1.5 mg/kg cada 36 h [FDA label: Coly-Mycin M Parenteral (colistimethate), "
            "setid 6d6e13e2-dc33-4b7b-84d0-66146a57c552, pub. 2026-06-08]. También disponible en "
            "inhalación e intratecal/intraventricular (pp. 2191, 2198)."
        ),
        "FDA label",
        (
            "Modificación obligatoria de dosis según disfunción renal por eliminación renal del profármaco "
            "CMS y nefrotoxicidad tubular de hasta 50%-60%; usar peso ideal en obesidad y vigilar creatinina "
            "diariamente (p. 2191)."
        ),
        "Sin ajuste hepático establecido (eliminación renal de CMS y conversión sistémica; p. 2191).",
        (
            "Reservar en embarazo exclusivamente para infecciones MDR potencialmente mortales sin opciones "
            "menos tóxicas (p. 2191)."
        ),
        "FDA label (Coly-Mycin M, setid 6d6e13e2-dc33-4b7b-84d0-66146a57c552, pub. 2026-06-08)",
    ),
    _drug(
        "DRG-POLIMIXINA-B",
        "Polimixina B",
        "Polymyxin B",
        "Polimixina B",
        ["Polymyxin B", "Sulfato de polimixina B", "Polymyxin B sulfate"],
        "FAM-POLIMIXINAS",
        "Antibacteriano polipeptídico polimixina (fracción activa directa)",
        "pp. 2183, 2188-2191, 2198",
        "high",
        [
            "Infecciones sistémicas graves no urinarias por gramnegativos MDR (bacteriemia, neumonía, meningitis, endocarditis, quemaduras) sin alternativas seguras como ceftazidima/avibactam; preferida sobre CMS en infecciones sistémicas no urinarias (pp. 2191, 2198).",
            "Tratamiento tópico oftálmico, ótico y cutáneo (p. ej. otitis externa o úlcera corneal por Pseudomonas; irrigación vesical combinada con neomicina; pp. 2188-2189, 2191, 2198).",
        ],
        (
            "Mezcla de polimixinas B1 y B2 de Bacillus polymyxa que ya se administra en forma activa sin "
            "requerir conversión de profármaco; altera fosfolípidos de membrana bacteriana y neutraliza el "
            "lípido A de la endotoxina (pp. 2190-2191)."
        ),
        "Nula por vía oral y prácticamente nula por piel intacta/lesionada o mucosas en uso tópico; administración IV, IM (dolorosa), intratecal o tópica (pp. 2191, 2198).",
        "No especificada numéricamente en Goodman 14e.",
        "No especificada numéricamente en Goodman 14e.",
        "No requiere hidrólisis desde profármaco; degradación tisular/no renal (p. 2191).",
        "Eliminación principalmente no renal; NO alcanza concentraciones urinarias elevadas (por lo que se prefiere colistina/CMS en ITU; pp. 2191, 2198).",
        (
            "Infecciones sistémicas graves por gramnegativos MDR (Goodman 14e p. 2191 omite pauta "
            "sistémica recomendando valoración por expertos): IV adultos con función renal normal 15.000 a "
            "25.000 unidades/kg/día en goteo continuo o cada 12 h (máx. 25.000 unidades/kg/día; reducir "
            "por debajo de 15.000 unidades/kg/día en deterioro renal) | IM (no rutinaria por dolor severo): "
            "25.000 a 30.000 unidades/kg/día c/4-6 h | intratecal (meningitis por P. aeruginosa): 50.000 "
            "unidades una vez al día por 3-4 días y luego cada 48 h >=2 semanas tras cultivos negativos "
            "[FDA label: Polymyxin B Sulfate for Injection, setid 18daf0d1-b6f5-46f4-ab2f-01a594f3959c, "
            "pub. 2022-04-28]. Irrigación vesical combinada con neomicina: 200.000 unidades (+ 40 mg "
            "neomicina) en 1 L NaCl 0.9% a 1 L cada 24 h (pp. 2188-2189)."
        ),
        "FDA label",
        (
            "Aunque la eliminación es sobre todo no renal (sin alta excreción urinaria), la ventana entre "
            "exposición eficaz y nefrotoxicidad es estrecha y la etiqueta FDA exige reducir por debajo de "
            "15.000 unidades/kg/día ante disfunción renal (pp. 2191, 2198)."
        ),
        "Sin ajuste hepático establecido en Goodman 14e.",
        (
            "Uso tópico cutáneo/mucoso carece prácticamente de absorción sistémica; uso parenteral en "
            "embarazo reservado solo a infecciones MDR graves sin alternativas menos tóxicas (p. 2191)."
        ),
        "FDA label (Polymyxin B Sulfate, setid 18daf0d1-b6f5-46f4-ab2f-01a594f3959c, pub. 2022-04-28)",
    ),
    _drug(
        "DRG-METENAMINA",
        "Metenamina",
        "Methenamine",
        "Metenamina",
        [
            "Methenamine",
            "Hexametilenamina",
            "Hipurato de metenamina",
            "Mandelato de metenamina",
            "Methenamine hippurate",
            "Methenamine mandelate",
        ],
        "FAM-ANTISEPTICOS-URINARIOS",
        "Antiséptico urinario profármaco generador de formaldehído",
        "pp. 2193-2194, 2198",
        "medium",
        [
            "Tratamiento supresor crónico de infecciones recurrentes de vías urinarias (aprobado por FDA; NO es fármaco de primera línea en ITU aguda; p. 2193).",
            "Útil frente a E. coli, S. aureus y S. epidermidis en orina ácida (pH <5); ineficaz en Proteus sp. (desdoblan urea alcalinizando la orina) y Enterobacter aerogenes (pp. 2193-2194, 2198).",
        ],
        (
            "Profármaco que en orina ácida (pH <5-5.5) se hidroliza lentamente (~3 h para completar 90%) "
            "generando amoníaco y formaldehído libre bactericida (~20 mcg/mL), frente al cual las bacterias "
            "no desarrollan resistencia; requiere pH ácido (acidificado con ácido mandélico/hipúrico/ascórbico; p. 2193)."
        ),
        "Absorción oral rápida; 10% a 30% se descompone en jugo gástrico salvo formulación con cubierta entérica (p. 2193).",
        "Descomposición urinaria lenta (~3 h para 90% de conversión en orina ácida; p. 2193).",
        "No especificada numéricamente en Goodman 14e.",
        "Hidrólisis ácida dependiente de pH (6% a pH 6, 20% a pH 5, casi nula a pH 7.4) formando formaldehído y amoníaco (p. 2193).",
        "Excreción urinaria casi cuantitativa; 2 g/día generan 18-60 mcg/mL de formaldehído en 1.000-1.500 mL de orina a pH 6 (p. 2193).",
        (
            "Supresión crónica de ITU recurrentes en adultos (requiere orina ácida pH <=5.5; Goodman 14e "
            "p. 2193 cita ejemplo PK de 2 g/día y toxicidad vesical con 4-8 g/día sin esquema por sal): "
            "Hipurato de metenamina 1 g VO cada 12 h (mañana y noche) [FDA label: Methenamine Hippurate Tablet, "
            "setid 131a1322-0182-7a4e-e063-6394a90accbf, pub. 2026-12-16] | Mandelato de metenamina "
            "1 g VO 4 veces al día (4 g/día, después de las comidas y al acostarse; contraindicado en "
            "insuficiencia renal, Goodman p. 2193) [FDA label: Methenamine Mandelate Tablet, "
            "setid 1d76d132-6fd8-4139-989b-0bc38257ea3b, pub. 2026-03-26]."
        ),
        "FDA label",
        (
            "La metenamina sola no está contraindicada en insuficiencia renal, pero los ácidos acidificantes "
            "coadministrados son nocivos y el MANDELATO DE METENAMINA está contraindicado en insuficiencia "
            "renal (p. 2193)."
        ),
        "CONTRAINDICADA en insuficiencia hepática por producción de amoníaco durante su hidrólisis (p. 2193).",
        "Sin datos específicos en Goodman 14e; valorar riesgo/beneficio y preferir alternativas en ITU del embarazo.",
        "FDA labels (Methenamine Hippurate setid 131a1322-0182-7a4e-e063-6394a90accbf, pub. 2026-12-16; Methenamine Mandelate setid 1d76d132-6fd8-4139-989b-0bc38257ea3b, pub. 2026-03-26)",
    ),
    # ------------------------------------------------------------------
    # 10..11: Blocked explicitly in NULL (no complete adult regimen in
    #         Goodman 14e AND 0 active human Rx labels in openFDA/DailyMed)
    # ------------------------------------------------------------------
    _drug(
        "DRG-NETILMICINA",
        "Netilmicina",
        "Netilmicin",
        "Netilmicina",
        ["Netilmicin"],
        "FAM-AMINOGLUCOSIDOS",
        "Antibacteriano aminoglucósido semisintético",
        "pp. 2180, 2184, 2186",
        "low",
        [
            "Infecciones por bacterias aerobias gramnegativas susceptibles en la clase aminoglucósidos (mención histórica/PK en Goodman 14e sin ficha terapéutica en Cuadro resumen; pp. 2180, 2184, 2186).",
        ],
        (
            "Aminoglucósido semisintético derivado de la sisomicina (producido inicialmente a partir de "
            "Micromonospora) que inhibe la síntesis proteica bacteriana en la subunidad ribosómica 30S; "
            "comparte resistencia cruzada en enterococos con enzima bifuncional modificadora de gentamicina (pp. 2180, 2184)."
        ),
        "Oral <1% (polication polar); IM absorción rápida (Tmáx 30-90 min; ejemplo PK de 4-12 mcg/mL tras 1.5-2 mg/kg IM en p. 2184).",
        "2 a 3 h en función renal normal (cinética de clase aminoglucósidos; p. 2185).",
        "Insignificante (<10% en albúmina plasmática; p. 2184).",
        "Metabolismo mínimo (p. 2185).",
        "Excreción casi completa por filtración glomerular renal (p. 2185).",
        None,
        None,
        (
            "Excreción renal dependiente de CLcr; en esquemas divididos de clase se requieren valles "
            "<1-2 mcg/mL y picos de 4-8 mcg/mL (pp. 2185-2186); sin pauta posológica adulta completa en "
            "Goodman 14e ni etiqueta FDA/DailyMed."
        ),
        "No requiere ajuste específico por disfunción hepática (eliminación renal; p. 2185).",
        "Atraviesa la placenta como los demás aminoglucósidos; evitar en embarazo salvo ausencia absoluta de alternativas (p. 2185).",
    ),
    _drug(
        "DRG-KANAMICINA",
        "Kanamicina",
        "Kanamycin",
        "Canamicina",
        ["Kanamycin", "Canamicina"],
        "FAM-AMINOGLUCOSIDOS",
        "Antibacteriano aminoglucósido clásico",
        "pp. 2180, 2182, 2184, 2189",
        "low",
        [
            "Espectro antimicrobiano limitado frente a bacilos gramnegativos aerobios; precursor semisintético de la amikacina (pp. 2180, 2182).",
        ],
        (
            "Aminoglucósido natural bactericida que inhibe la síntesis de proteínas en la subunidad 30S; "
            "espectro más limitado que gentamicina/tobramicina/amikacina y resistencia cruzada con gentamicina "
            "en enterococos portadores de enzima bifuncional (pp. 2180, 2182, 2184)."
        ),
        "Oral <1%; IM absorción rápida (Tmáx 30-90 min; ejemplo PK de 20-35 mcg/mL tras 7.5 mg/kg IM en p. 2184).",
        "2 a 3 h en pacientes con función renal normal (clase aminoglucósidos; p. 2185).",
        "Insignificante (<10% en albúmina plasmática; p. 2184).",
        "Metabolismo mínimo (p. 2185).",
        "Excreción casi completa por filtración glomerular renal (p. 2185).",
        None,
        None,
        (
            "Eliminación renal dependiente de filtración glomerular con riesgo marcado de ototoxicidad "
            "predominantemente coclear y nefrotoxicidad; sin pauta posológica adulta completa en Goodman 14e "
            "ni etiqueta humana Rx en openFDA/DailyMed (pp. 2184-2185, 2189)."
        ),
        "No requiere ajuste específico por disfunción hepática (eliminación renal; p. 2185).",
        "Precaución estricta de clase en embarazo por acumulación fetal y riesgo ototóxico (p. 2185).",
    ),
]
