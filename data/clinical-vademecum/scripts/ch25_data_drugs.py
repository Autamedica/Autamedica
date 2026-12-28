"""
Verified pharmacological families (2 new: FAM-ANESTESICOS-LOCALES-ESTER,
FAM-ANESTESICOS-LOCALES-TOPICOS-NO-ESTER) and 13 new active ingredients
extracted from Goodman & Gilman 14e, Chapter 25: Anestésicos locales
(pp. 905-933, William A. Catterall; Kenneth Mackie; with explicit cross-chapter
references to Cap. 28 pp. 996-997, 1013-1014; Cap. 74 pp. 2723, 2749, 2752;
and Cap. 75 pp. 2783, 2805).

Strict non-fabrication & source-precedence rules:
- Existing CH-25 records (1 family: FAM-ANESTESICOS-LOCALES; 2 published drugs:
  DRG-BUPIVACAINA, DRG-LIDOCAINA) are NOT touched here.
- Existing drugs from other primary chapters referenced in CH-25
  (DRG-ADRENALINA, DRG-FENILEFRINA, DRG-CLONIDINA, DRG-EFEDRINA [CH-14];
  DRG-MORFINA, DRG-FENTANILO [CH-23]; DRG-PROPOFOL [CH-24]; DRG-ETANOL [CH-27];
  DRG-PENICILINA-G [CH-58]) are reused without duplication.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (4 new drugs:
  Cocaína, Mepivacaína, Ropivacaína, Tetracaína).
- Where Goodman 14e lacks a complete numeric adult prescribing regimen, official
  openFDA human Rx labels fill ONLY `guardia_adult_dosing` with exact `set_id`
  and publication date (5 new drugs: Articaína, Cloroprocaína, Prilocaína,
  Diclonina, Proparacaína).
- Agents lacking both a numeric adult regimen in Goodman 14e and an active
  monodrug Rx quantitative label in openFDA/DailyMed remain explicitly blocked
  with `guardia_adult_dosing = None` and `dosing_source = None` (4 drugs:
  Procaína, Dibucaína, Pramoxina, Benzocaína).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH25 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 25 (William A. Catterall; Kenneth Mackie)"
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
    bib = f"{REF_CH25}, {pages}."
    if bib_extra:
        bib = f"{REF_CH25}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-25",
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
        "id": "FAM-ANESTESICOS-LOCALES-ESTER",
        "name_es": "Anestésicos locales tipo éster",
        "parent_family_id": None,
        "source_chapter_id": "CH-25",
        "source_pages": "pp. 905-906, 913-922, 925, 928-930",
        "category": "Bloqueadores reversibles de canales de sodio dependientes de voltaje (enlace éster)",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Ésteres aromáticos (derivados de ácido benzoico o paraaminobenzoico [PABA]) con una "
            "amina hidrófila que atraviesan la membrana axonal en forma no protonada y se unen en "
            "forma catiónica al poro interno de los canales de Na+ dependientes de voltaje en estado "
            "abierto/inactivado, bloqueando la propagación del potencial de acción (pp. 906-913)."
        ),
        "class_guardia_alerts": [
            "Hidrólisis rápida por esterasas plasmáticas (butirilcolinesterasa/pseudocolinesterasa); el líquido cefalorraquídeo carece casi por completo de esterasas, por lo que la acción intratecal persiste hasta su absorción sistémica (p. 915).",
            "Mayor frecuencia de reacciones de hipersensibilidad que las aminoamidas y reactividad cruzada frecuente entre ésteres derivados del PABA (procaína, tetracaína, cloroprocaína, benzocaína; pp. 914, 918).",
            "Riesgo de toxicidad sistémica (LAST: convulsiones, depresión respiratoria y colapso cardiovascular) tras absorción mucosa rápida o inyección intravascular inadvertida; en déficit de pseudocolinesterasa o hepatopatía grave disminuye su hidrólisis (pp. 915, 920).",
        ],
        "cross_reactivity_notes": (
            "La hipersensibilidad verdadera a anestésicos tipo éster suele deberse al metabolito PABA "
            "y presenta reactividad cruzada entre derivados del PABA; NO existe alergia cruzada con "
            "aminoamidas libres de conservantes (metilparabeno/sulfito) (pp. 914-915, 918). "
            "Proparacaína posee escasa similitud antigénica con otros benzoatos/ésteres (p. 919)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH25}, pp. 905-906, 913-922, 925, 928-930.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANESTESICOS-LOCALES-TOPICOS-NO-ESTER",
        "name_es": "Anestésicos locales tópicos no éster (cetona / éter)",
        "parent_family_id": None,
        "source_chapter_id": "CH-25",
        "source_pages": "pp. 906, 918-919",
        "category": "Bloqueadores tópicos de canales de sodio con enlace cetona o éter",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Anestésicos locales estructuralmente distintos a las series aminoamida y aminoéster "
            "(enlace cetona en diclonina o enlace éter/morfolina sin éster de benzoato en pramoxina) "
            "que bloquean de forma reversible la conductancia de Na+ en terminaciones nerviosas "
            "superficiales cutáneas o mucosas (pp. 906, 919; Cap. 75 p. 2805)."
        ),
        "class_guardia_alerts": [
            "Uso exclusivamente tópico superficial (piel o mucosas según fármaco); NO inyectar en tejidos y evitar aplicación ocular por elevada irritación local (p. 919).",
            "La absorción sistémica rápida a través de mucosas traumatizadas, sepsis mucosa o piel lesionada puede desencadenar toxicidad sistémica del SNC o cardiovascular (pp. 919-920).",
        ],
        "cross_reactivity_notes": (
            "Su estructura no éster / no amida reduce el riesgo de hipersensibilidad cruzada en "
            "pacientes alérgicos a aminoésteres derivados del PABA o a aminoamidas (p. 919)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH25}, pp. 906, 918-919; Cap. 75 p. 2805.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # ------------------------------------------------------------------
    # 1..4: Quantitative adult dosing directly in Goodman & Gilman 14e
    #       (dosing_source = "Goodman 14e")
    # ------------------------------------------------------------------
    _drug(
        "DRG-COCAINA",
        "Cocaína",
        "Cocaine",
        "Cocaína",
        ["Cocaína", "Cocaine", "Clorhidrato de cocaína"],
        "FAM-ANESTESICOS-LOCALES-ESTER",
        "Anestésico local tipo éster tópico y vasoconstrictor indirecto (Lista II)",
        "pp. 905-906, 911, 913-916, 920, 928",
        "high",
        [
            "Anestesia tópica y retracción mucosa de vías respiratorias altas, nariz, boca, faringe y oído (pp. 916, 920, 928).",
            "Anestesia tópica nasal coadyuvante en canulación del sistema nasolagrimal (Cap. 74 p. 2752).",
        ],
        (
            "Éster del ácido benzoico y metilecgonina que bloquea reversiblemente canales de Na+ "
            "dependientes de voltaje produciendo anestesia tópica e inhibe el transportador neuronal "
            "de norepinefrina (NET) y dopamina (DAT), provocando vasoconstricción local intensa y "
            "estimulación simpática/eufórica central (pp. 906, 913, 915-916; Cap. 28 p. 1013)."
        ),
        "Uso exclusivamente tópico en mucosas (1% a 4%, máximo 10%); rápida absorción mucosa (y pulmonar si se inhala, Cap. 28 pp. 996-997). NUNCA parenteral.",
        "~50 min en plasma (Cap. 28 p. 1013).",
        None,
        (
            "Hidrólisis de sus dos grupos éster por esterasas hísticas/espontánea a benzoilecgonina "
            "(30% a 40%) y por butirilcolinesterasa plasmática a éster metílico de ecgonina (~50%); "
            "en presencia de etanol se transesterifica a cocaetileno activo (Cap. 28 p. 1013)."
        ),
        "Excreción urinaria predominante como metabolitos (benzoilecgonina detectable 2 a 5 días, hasta 10 días en uso crónico; Cap. 28 p. 1013).",
        (
            "Anestesia tópica mucosa exclusivamente (nariz, nasofaringe, boca, faringe y oído; "
            "Lista II, NUNCA parenteral; preferir soluciones al 1% o 4% sobre 10%): dosis total "
            "máxima segura en adulto sano de 70 kg de 150 mg (p. 920; Cuadro resumen p. 928 cita "
            "1 a 3 mg/kg hasta máximo 400 mg; dosis pediátrica <1 mg/kg)."
        ),
        "Goodman 14e",
        "Precaución en insuficiencia renal o déficit de butirilcolinesterasa (↓ aclaramiento y ↑ toxicidad cardiovascular/SNC; Cap. 28 p. 1013).",
        "Precaución en hepatopatía grave por menor síntesis de colinesterasa plasmática (butirilcolinesterasa) y metabolismo esterásico hepático (pp. 915-916).",
        (
            "CONTRAINDICADA en embarazo: induce vasoconstricción placentaria, trabajo de parto "
            "prematuro y desprendimiento placentario (Cap. 28 p. 1013); evitar en lactancia y "
            "preferir lidocaína + fenilefrina tópica (p. 920)."
        ),
        bib_extra="Cap. 28 pp. 996-997, 1013-1014; Cap. 74 pp. 2723, 2752",
    ),
    _drug(
        "DRG-MEPIVACAINA",
        "Mepivacaína",
        "Mepivacaine",
        "Mepivacaína",
        ["Mepivacaína", "Mepivacaine"],
        "FAM-ANESTESICOS-LOCALES",
        "Anestésico local tipo aminoamida de duración intermedia",
        "pp. 918, 922-923, 929",
        "high",
        [
            "Anestesia por infiltración y bloqueo de nervios periféricos/plexos de duración intermedia (1 a 2 h; pp. 918, 923, 929).",
            "Bloqueo nervioso dental/regional sin vasoconstrictor o en pacientes sensibles a ésteres (p. 918).",
        ],
        (
            "Aminoamida de acción intermedia con perfil farmacológico similar a lidocaína que bloquea "
            "de manera reversible la entrada de Na+ en conductos dependientes de voltaje axonales; "
            "es ineficaz como anestésico tópico (pp. 907, 918)."
        ),
        "Administración parenteral únicamente (infiltración y bloqueo nervioso periférico); ineficaz por vía tópica (p. 918).",
        "Duración ~20% más prolongada que lidocaína sin vasoconstrictor (1 a 2 h en nervio periférico, pp. 918, 922, 929).",
        "55% a 95% en aminoamidas (principalmente a glucoproteína ácida α1; p. 915).",
        "Degradación hepática por CYP mediante N-desalquilación e hidrólisis ulterior (p. 915).",
        "Eliminación hepática predominante (metabolitos conjugados renales; p. 915).",
        (
            "Bloqueo de nervios periféricos (1 a 2 h de duración; Cap. 25 pp. 923, 929): solución "
            "al 1% a 2%, dosis máxima recomendada en adultos sanos de 7 mg/kg (máximo 400 mg); "
            "la adición de epinefrina prolonga la duración y eleva el margen máximo de seguridad."
        ),
        "Goodman 14e",
        "Sin ajuste específico en bloqueo único; precaución ante uremia que altera proteínas plasmáticas o en dosis repetidas (p. 915).",
        "Precaución y reducción de dosis máxima en enfermedad hepática grave o bajo gasto cardiaco (metabolismo CYP hepático de aminoamidas; p. 915).",
        (
            "NO utilizar en anestesia obstétrica: es más tóxica para el recién nacido debido a "
            "retención iónica fetal por el menor pH de la sangre neonatal y la pKa de mepivacaína "
            "(no por metabolismo lento; p. 918)."
        ),
    ),
    _drug(
        "DRG-ROPIVACAINA",
        "Ropivacaína",
        "Ropivacaine",
        "Ropivacaína",
        ["Ropivacaína", "Ropivacaine", "S-ropivacaína"],
        "FAM-ANESTESICOS-LOCALES",
        "Anestésico local tipo aminoamida (enantiómero S) de acción prolongada",
        "pp. 913, 918, 922, 929-930",
        "high",
        [
            "Bloqueo nervioso periférico y de plexos de larga duración (6 a 8 h) e infusiones continuas por catéter perineural (pp. 922, 929).",
            "Anestesia y analgesia epidural quirúrgica y posoperatoria (pp. 918, 930).",
        ],
        (
            "Aminoetilamida sintetizada exclusivamente como enantiómero S para reducir la "
            "cardiotoxicidad respecto al isómero R y a bupivacaína; bloquea reversiblemente canales "
            "de Na+ dependientes de voltaje con menor afectación motora a dosis equieficaces (pp. 913, 918, 930)."
        ),
        "Administración epidural, bloqueo de nervio periférico o infusión continua perineural (pp. 918, 929-930).",
        "Duración prolongada de 6 a 8 h en bloqueo de nervios periféricos (pp. 918, 922, 929).",
        "55% a 95% en aminoamidas (principalmente a glucoproteína ácida α1; p. 915).",
        "Degradación hepática por isoenzimas CYP (N-desalquilación e hidroxilación; p. 915).",
        "Eliminación metabólica hepática y excreción renal de metabolitos (p. 915).",
        (
            "Bloqueo de nervios periféricos (6 a 8 h de duración; Cap. 25 p. 929): solución al "
            "0.5% a 0.75%, dosis máxima en adultos sanos de 3 a 4 mg/kg (máximo 200 mg); "
            "anestesia epidural (p. 930): solución al 0.5% a 1.0%, dosis máxima en adultos sanos "
            "de 2 a 3 mg/kg."
        ),
        "Goodman 14e",
        "Sin ajuste mayor en dosis única; vigilar toxicidad sistémica en infusiones continuas si coexiste ERC grave o acidosis (p. 915).",
        "Precaución y reducción de dosis máxima/infusión en enfermedad hepática grave o insuficiencia cardiaca (metabolismo hepático por CYP limitado por flujo; p. 915).",
        (
            "Cruza la placenta; menor cardiotoxicidad y menor bloqueo motor que bupivacaína a dosis "
            "equieficaces, pero evitar niveles plasmáticos tóxicos maternos/fetales y monitorizar "
            "al neonato por menor unión proteica neonatal (pp. 915, 918, 927, 930)."
        ),
    ),
    _drug(
        "DRG-TETRACAINA",
        "Tetracaína",
        "Tetracaine",
        "Tetracaína",
        ["Tetracaína", "Tetracaine", "Ametocaína"],
        "FAM-ANESTESICOS-LOCALES-ESTER",
        "Anestésico local tipo aminoéster de acción prolongada",
        "pp. 906, 914-916, 918-922, 925, 928, 930",
        "high",
        [
            "Anestesia raquídea (intratecal) de larga duración (210 a 240 min; pp. 918, 925, 930).",
            "Anestesia tópica superficial de mucosas (2%), piel intacta (crema eutéctica lidocaína 7%/tetracaína 7%) y oftálmica (pp. 916, 919-921, 928; Cap. 74 p. 2752).",
        ],
        (
            "Aminoéster potente de acción prolongada que bloquea reversiblemente el poro interno de "
            "los canales de Na+ dependientes de voltaje; se hidroliza mucho más lentamente que otros "
            "ésteres por esterasas plasmáticas, incrementando su potencial de toxicidad sistémica (pp. 906, 915, 918)."
        ),
        "Intratecal (raquídea), tópica en mucosas/córnea y tópica dérmica en mezcla eutéctica con lidocaína; rara vez en bloqueos periféricos (pp. 918-921).",
        "Hidrólisis plasmática más lenta que procaína/cloroprocaína; acción raquídea 210 a 240 min y tópica 30 a 60 min (pp. 918, 920, 930).",
        None,
        "Hidrólisis lenta por colinesterasa plasmática y participación hepática; el LCR carece de esterasa por lo que el efecto intratecal persiste hasta absorción vascular (p. 915).",
        "Excreción urinaria tras hidrólisis esterásica plasmática/hepática (incluye PABA; pp. 914-915, 918).",
        (
            "Anestesia raquídea (210 a 240 min; prolongada con 200 µg de epinefrina; Cap. 25 pp. 925, 930): "
            "5 mg para cirugía perineal, 10 mg para extremidades inferiores y ~12 mg para nivel T4; "
            "anestesia tópica mucosa al 2% (p. 920): dosis máxima segura en adulto sano de 70 kg de 50 mg "
            "(inicio 3 a 8 min, duración 30 a 60 min); uso oftálmico (p. 919): instilar 1 gota a la vez "
            "(no prescribir para autoadministración)."
        ),
        "Goodman 14e",
        "Sin ajuste directo en dosis raquídea única; vigilar estado de hidratación y riesgo hipotensivo en ERC (pp. 924-925).",
        "Precaución en hepatopatía grave o déficit de colinesterasa plasmática (reducción de hidrólisis plasmática y hepática de ésteres; p. 915).",
        (
            "Usar la mínima dosis eficaz en embarazo; evitar aplicación oftálmica crónica (riesgo de "
            "opacificación/lesión corneal) y no aplicar mezclas tópicas concentradas en piel lesionada "
            "o mucosas ni en dosis excesivas en lactantes (pp. 919-921)."
        ),
        bib_extra="Cap. 74 p. 2752",
    ),
    # ------------------------------------------------------------------
    # 5..9: NULL numeric adult dose in Goodman 14e -> openFDA Human Rx
    #       monodrug / primary label (dosing_source = "FDA label")
    # ------------------------------------------------------------------
    _drug(
        "DRG-ARTICAINA",
        "Articaína",
        "Articaine",
        "Articaína",
        ["Articaína", "Articaine", "Clorhidrato de articaína"],
        "FAM-ANESTESICOS-LOCALES",
        "Anestésico local tipo amida con grupo éster adicional para odontología",
        "pp. 917, 929",
        "medium",
        [
            "Anestesia dental y periodontal por infiltración submucosa y bloqueo nervioso intraoral (pp. 917, 929).",
        ],
        (
            "Anestésico local tipo amida que contiene además un grupo éster en el anillo tiofeno; "
            "bloquea canales de Na+ neuronales con inicio rápido (1 a 6 min en Goodman; 1 a 9 min en "
            "etiqueta) y finalización acelerada por hidrólisis del grupo éster tanto en plasma como "
            "en hígado (~1 h de duración; pp. 917, 929)."
        ),
        "Infiltración submucosa y bloqueo nervioso intraoral exclusivamente (solución al 4% con epinefrina; pp. 917, 929; Cmax ~25 min tras dosis única, FDA label).",
        "t1/2 de eliminación ~43.8 a 44.4 min (solución al 4% con epinefrina 1:100,000 / 1:200,000; FDA label setid 636cbf11-819c-48f8-915d-ac5fb38bd352).",
        "60% a 80% unida a albúmina sérica y γ-globulinas humanas in vitro (FDA label).",
        (
            "Hidrólisis rápida del grupo éster por carboxiesterasas plasmáticas a ácido articaínico "
            "inactivo (~90%–95%) y metabolismo hepático menor por CYP (5%–10%; p. 917; FDA label)."
        ),
        "Excreción urinaria predominante (53%–57% en 24 h como ácido articaínico y su glucurónido; solo ~2% articaína inalterada; FDA label).",
        (
            "Goodman 14e pp. 917, 929 describe únicamente solución al 4% dental con epinefrina "
            "(duración ~1 h) sin dosis numérica; esquema adulto oficial [FDA label: Articaine HCl "
            "and Epinephrine 4%, setid 636cbf11-819c-48f8-915d-ac5fb38bd352, eff. 2026-03-26]: "
            "infiltración submucosa 0.5 a 2.5 mL (20 a 100 mg articaína HCl), bloqueo nervioso "
            "0.5 a 3.4 mL (20 a 136 mg), cirugía oral 1.0 a 5.1 mL (40 a 204 mg); dosis máxima "
            "en adultos sanos 7 mg/kg (0.175 mL/kg; preferir epinefrina 1:200,000 en rutina)."
        ),
        "FDA label",
        "Precaución en enfermedad renal grave por aclaramiento urinario de ácido articaínico (53%–57%); usar la dosis mínima efectiva (FDA label).",
        "Precaución en hepatopatía significativa o edad avanzada (≥65 años): reducir dosis a la mínima efectiva (pp. 915, 917; FDA label).",
        (
            "Embarazo (categoría C; datos en conejos a 4x MRHD mostraron muerte fetal y variaciones "
            "esqueléticas): usar solo si el beneficio justifica el riesgo; en lactancia puede "
            "extraerse y desecharse la leche ~4 h tras la inyección; seguridad no establecida en <4 años (FDA label)."
        ),
        bib_extra="FDA label (Articaine HCl and Epinephrine, setid 636cbf11-819c-48f8-915d-ac5fb38bd352, eff. 2026-03-26)",
    ),
    _drug(
        "DRG-CLOROPROCAINA",
        "Cloroprocaína",
        "Chloroprocaine",
        "Cloroprocaína",
        ["Cloroprocaína", "2-cloroprocaína", "Chloroprocaine", "Nesacaine"],
        "FAM-ANESTESICOS-LOCALES-ESTER",
        "Anestésico local tipo aminoéster de inicio rápido y acción ultracorta",
        "pp. 906, 917-918, 926, 929-930",
        "high",
        [
            "Anestesia epidural lumbar y caudal de inicio rápido y corta duración (pp. 917, 926, 929-930).",
            "Infiltración local y bloqueo de nervios periféricos de corta duración (pp. 917-918; FDA label).",
        ],
        (
            "Derivado clorado en C2 del anillo aromático de la procaína; bloquea reversiblemente los "
            "canales de Na+ dependientes de voltaje con inicio rápido, duración muy corta y baja "
            "toxicidad sistémica aguda debido a su hidrólisis plasmática ultrarrápida (pp. 906, 917-918)."
        ),
        "Infiltración, bloqueo nervioso periférico, epidural lumbar y caudal; NO administrar formulaciones con EDTA o sulfitos por vía intratecal (pp. 917-918).",
        "t1/2 plasmática ~25 s por hidrólisis rápida mediante pseudocolinesterasa (p. 917).",
        None,
        "Hidrólisis plasmática ultrarrápida por esterasas plasmáticas (pseudocolinesterasa) e hidrólisis hepática secundaria (pp. 915, 917).",
        "Excreción renal de metabolitos hidrolizados (derivado cloroparaaminobenzoico; pp. 915, 917).",
        (
            "Goodman 14e pp. 926, 929-930 cita solución al 2%–3% epidural sin dosis numérica; "
            "posología adulta oficial [FDA label: Chloroprocaine Hydrochloride Injection, setid "
            "4305ab6b-6038-9daa-e063-6294a90a018e, eff. 2025-12-18]: dosis única máxima en adultos "
            "sin epinefrina 11 mg/kg (máx. 800 mg), con epinefrina 1:200,000 14 mg/kg (máx. 1000 mg); "
            "epidural/caudal dosis de prueba 3 mL al 3% o 5 mL al 2%, volumen habitual 15 a 25 mL "
            "(2 a 2.5 mL por segmento lumbar c/40–60 min); bloqueo digital sin epinefrina 30 a 40 mg "
            "(3–4 mL al 1%), mandibular 40 a 60 mg, plexo braquial 600 a 800 mg."
        ),
        "FDA label",
        "Precaución en ERC avanzada y edad geriátrica: usar la menor dosis eficaz (FDA label).",
        "Reducir dosis en enfermedad hepática grave o deficiencia de pseudocolinesterasa plasmática por riesgo de hidrólisis enlentecida (p. 915; FDA label).",
        (
            "En embarazo usar solo si es claramente necesario; no excluye su empleo en anestesia "
            "obstétrica al término (evitar inyección intratecal accidental de soluciones con EDTA o "
            "metabisulfito por riesgo de bloqueo sensitivo-motor prolongado; pp. 917-918; FDA label)."
        ),
        bib_extra="FDA label (Chloroprocaine HCl, setid 4305ab6b-6038-9daa-e063-6294a90a018e, eff. 2025-12-18)",
    ),
    _drug(
        "DRG-PRILOCAINA",
        "Prilocaína",
        "Prilocaine",
        "Prilocaína",
        ["Prilocaína", "Prilocaine", "Citanest"],
        "FAM-ANESTESICOS-LOCALES",
        "Anestésico local tipo aminoamida de acción intermedia",
        "pp. 915-916, 918, 921, 928",
        "high",
        [
            "Infiltración dental y bloqueo nervioso regional (p. 918; FDA label).",
            "Anestesia cutánea tópica en mezcla eutéctica lidocaína 2.5%/prilocaína 2.5% (EMLA) sobre piel intacta previa a venopunción o injertos (pp. 916, 921, 928).",
            "Anestesia regional intravenosa (bloqueo de Bier) por menor toxicidad en SNC (p. 918).",
        ],
        (
            "Aminoamida de duración intermedia con escasa vasodilatación intrínseca (utilizable sin "
            "vasoconstrictor) y mayor volumen de distribución que reduce su toxicidad sobre el SNC; "
            "bloquea reversiblemente los conductos de Na+ dependientes de voltaje (pp. 915, 918)."
        ),
        "Infiltración/bloqueo parenteral dental y vía tópica eutéctica sobre piel intacta (contraindicado aplicar EMLA en mucosas o piel lesionada; pp. 918, 921, 928).",
        "Inicio <2 a 3 min y duración de tejidos blandos de ~2 a 2.5 h en infiltración/bloqueo dental (FDA label setid db23a56f-1e41-4843-9220-1b2e3059db41).",
        "55% a 95% en aminoamidas (glucoproteína ácida α1; p. 915).",
        (
            "A diferencia de otras amidas, su paso inicial es la hidrólisis por amidasas hepáticas "
            "y renales formando O-toluidina y N-propilalanina; la O-toluidina oxida la hemoglobina "
            "causando metahemoglobinemia dosis-dependiente (pp. 915, 918; FDA label)."
        ),
        "Metabolismo hepático/renal y excreción urinaria de metabolitos hidroxilados (p. 915; FDA label).",
        (
            "Goodman 14e p. 918 cita únicamente el umbral toxicológico de metahemoglobinemia (>8 mg/kg) "
            "y p. 928 remite al prospecto para EMLA; esquema adulto oficial monofármaco [FDA label: "
            "Citanest Plain (prilocaine HCl 4%, 40 mg/mL), setid db23a56f-1e41-4843-9220-1b2e3059db41, "
            "eff. 2021-11-10]: infiltración maxilar o bloqueo nervioso dental habitual 1 a 2 mL "
            "(40 a 80 mg); dosis máxima en adultos sanos en 2 h: peso <70 kg máx. 8 mg/kg; peso "
            "≥70 kg máx. 600 mg (15 mL o 8 cartuchos) en inyección única. Vigilar metahemoglobinemia."
        ),
        "FDA label",
        "Precaución en enfermedad renal: el riñón participa en la biotransformación y excreción de prilocaína y O-toluidina (FDA label).",
        "Precaución en enfermedad hepática grave por acumulación de aminoamida y sus metabolitos oxidantes (pp. 915, 918).",
        (
            "Categoría B en estudios animales sin teratogenicidad observada, pero sin estudios "
            "controlados en embarazadas; precaución en lactancia y evitar dosis altas por riesgo de "
            "metahemoglobinemia materna/fetal o neonatal (pp. 915, 918; FDA label)."
        ),
        bib_extra="FDA label (Citanest Plain, setid db23a56f-1e41-4843-9220-1b2e3059db41, eff. 2021-11-10)",
    ),
    _drug(
        "DRG-DICLONINA",
        "Diclonina",
        "Dyclonine",
        "Diclonina",
        ["Diclonina", "Dyclonine", "Clorhidrato de diclonina", "DycloPro"],
        "FAM-ANESTESICOS-LOCALES-TOPICOS-NO-ESTER",
        "Anestésico local tópico mucoso (estructura cetona no éster / no amida)",
        "pp. 906, 919",
        "low",
        [
            "Anestesia superficial de mucosas orofaríngea, laríngea, traqueobronquial o esofágica previa a endoscopia/intubación y alivio sintomático de faringodinia o herpes labial (p. 919; FDA label).",
        ],
        (
            "Anestésico local con grupo cetona intermedio que bloquea reversiblemente la conducción en "
            "terminaciones nerviosas sensitivas al aplicarse tópicamente sobre piel o mucosas, con "
            "inicio rápido (2 a 10 min) y duración corta (~30 min; pp. 906, 919; FDA label)."
        ),
        "Absorción fácil a través de piel y mucosas; NUNCA inyectar en tejidos ni aplicar en los ojos por alta irritación (p. 919; FDA label).",
        "Duración de acción corta (~30 min tras aplicación tópica; p. 919; FDA label setid bfd9a2dd-7b40-40c0-b256-52f613395760).",
        None,
        "No especificado en Goodman 14e Cap. 25 ni en etiqueta clínica DycloPro.",
        "No especificado en Goodman 14e Cap. 25 (absorción mucosa con potencial toxicidad sistémica si se excede dosis máxima; p. 920).",
        (
            "Goodman 14e p. 919 menciona pastillas OTC, parche labial y solución al 0.75% sin dosis "
            "numérica; esquema adulto oficial [FDA label: DycloPro (dyclonine HCl topical solution "
            "0.5%/1%), setid bfd9a2dd-7b40-40c0-b256-52f613395760, eff. 2024-11-28]: anestesia "
            "tópica mucosa/endoscópica habitual 4 a 20 mL; dosis máxima recomendada 30 mL de "
            "solución al 1% (300 mg de diclonina HCl). Uso tópico exclusivamente; prohibido inyectar."
        ),
        "FDA label",
        "Evitar exceso de dosis en mucosas traumatizadas o sepsis mucosa para prevenir absorción sistémica en ERC (p. 920; FDA label).",
        "Usar la mínima cantidad efectiva en mucosas inflamadas o hepatopatía grave para evitar toxicidad sistémica (pp. 919-920).",
        (
            "Embarazo (categoría C; sin estudios en animales ni controlados en humanas): usar solo si "
            "es claramente necesario; precaución en lactancia; seguridad y eficacia no establecidas en "
            "<12 años para solución Rx 1% (FDA label)."
        ),
        bib_extra="FDA label (DycloPro, setid bfd9a2dd-7b40-40c0-b256-52f613395760, eff. 2024-11-28)",
    ),
    _drug(
        "DRG-PROPARACAINA",
        "Proparacaína",
        "Proparacaine",
        "Proparacaína",
        ["Proparacaína", "Proparacaine", "Proximetacaína", "Alcaine"],
        "FAM-ANESTESICOS-LOCALES-ESTER",
        "Anestésico local oftálmico tipo éster con baja similitud antigénica",
        "p. 919",
        "medium",
        [
            "Anestesia tópica corneal y conjuntival para tonometría, extracción de cuerpos extraños, retiro de suturas y procedimientos oftálmicos cortos (p. 919; Cap. 74 pp. 2749, 2752).",
        ],
        (
            "Éster benzoato tópico oftálmico de inicio rápido y corta duración (~10 a 20 min) menos "
            "irritante que otros anestésicos locales al instilarse en la córnea y con escasa similitud "
            "antigénica frente a otros aminoésteres del grupo benzoato (p. 919; FDA label)."
        ),
        "Instilación tópica oftálmica exclusivamente (NO inyectable; p. 919; FDA label).",
        "Duración de anestesia corneal de ~10 a 20 min (más corta en conjuntiva inflamada; p. 919; FDA label).",
        None,
        "Hidrólisis rápida tras absorción mínima por esterasas tisulares/plasmáticas (p. 915).",
        "Exposición sistémica despreciable con instilación oftálmica supervisada puntual (p. 919).",
        (
            "Goodman 14e p. 919 describe únicamente instilar una gota a la vez sin concentración ni "
            "número de dosis; posología adulta oficial [FDA label: Alcaine (proparacaine HCl "
            "ophthalmic solution 0.5%), setid 0c0fa0bf-977d-4539-b8dc-54c187c5b094, eff. 2026-06-10]: "
            "extracción de cuerpos extraños, retiro de suturas y tonometría 1 a 2 gotas en cada ojo "
            "antes del procedimiento; procedimientos corneales y conjuntivales cortos 1 gota en cada "
            "ojo cada 5 a 10 minutos por 5 a 7 dosis. Prohibida la autoadministración ambulatoria."
        ),
        "FDA label",
        "Sin ajuste renal requerido para instilación oftálmica diagnóstica/quirúrgica puntual supervisada.",
        "Sin ajuste hepático requerido para instilación oftálmica puntual supervisada.",
        (
            "Administrar en embarazo solo si es claramente necesario; precaución en lactancia (sin datos "
            "de excreción en leche materna). PROHIBIDA la prescripción para autoadministración por riesgo "
            "de retraso en cicatrización, erosión epitelial y opacificación corneal permanente (p. 919; FDA label)."
        ),
        bib_extra="Cap. 74 pp. 2749, 2752; FDA label (Alcaine, setid 0c0fa0bf-977d-4539-b8dc-54c187c5b094, eff. 2026-06-10)",
    ),
    # ------------------------------------------------------------------
    # 10..13: Explicitly blocked in NULL (guardia_adult_dosing = None,
    #         dosing_source = None) — dose gate intact!
    # ------------------------------------------------------------------
    _drug(
        "DRG-PROCAINA",
        "Procaína",
        "Procaine",
        "Procaína",
        ["Procaína", "Procaine", "Novocaína"],
        "FAM-ANESTESICOS-LOCALES-ESTER",
        "Anestésico local tipo aminoéster prototípico (descontinuado como monofármaco en EE.UU.)",
        "pp. 906, 914, 916, 918, 922",
        "low",
        [
            "Prototipo histórico tipo éster de corta duración (20 a 45 min en nervios mixtos; pp. 906, 918, 922); en EE.UU. ya solo se emplea como componente de formulaciones IM de penicilina G procaínica (p. 918).",
        ],
        (
            "Aminoéster derivado del ácido p-aminobenzoico (PABA) que bloquea reversiblemente canales "
            "de Na+ dependientes de voltaje (y receptores nicotínicos de ACh a altas concentraciones) "
            "con inicio lento, duración corta y alta tasa de alergia mediada por PABA (pp. 906, 914, 918, 922)."
        ),
        "Ya no se comercializa en EE.UU. como anestésico separado (solo en penicilina G procaínica IM de depósito; p. 918).",
        "Duración corta de 20 a 45 min en nervios periféricos mixtos por hidrólisis rápida plasmática (pp. 906, 922).",
        None,
        "Hidrólisis rápida por esterasa plasmática (butirilcolinesterasa) generando ácido p-aminobenzoico (PABA) y dietilaminoetanol (pp. 906, 915, 918).",
        "Excreción urinaria de PABA conjugado y metabolitos hidrolizados (pp. 915, 918).",
        None,
        None,
        "Bloqueado en dose gate: no se comercializa como monofármaco en EE.UU. (p. 918), sin dosis numérica en Goodman 14e y sin etiqueta activa monofármaco en openFDA (DailyMed solo combina con penicilina G, uso veterinario o SPL histórico 2007).",
        "Bloqueado en dose gate (precaución teórica en hepatopatía grave o déficit de colinesterasa plasmática; p. 915).",
        "Bloqueado en dose gate; evitar en pacientes sensibilizados a derivados del PABA y preferir lidocaína sin conservantes (pp. 916, 918).",
    ),
    _drug(
        "DRG-DIBUCAINA",
        "Dibucaína",
        "Dibucaine",
        "Dibucaína",
        ["Dibucaína", "Dibucaine", "Cincocaína"],
        "FAM-ANESTESICOS-LOCALES",
        "Anestésico local tipo amida derivado de quinolina (inyectable retirado de EE.UU. por toxicidad)",
        "p. 919",
        "low",
        [
            "Uso tópico cutáneo OTC en ungüento (0.5%–1%) para prurito o molestias hemorroidales; su preparación inyectable fue retirada del mercado estadounidense por alta toxicidad (p. 919).",
        ],
        (
            "Derivado amida de la quinolina de elevada potencia y toxicidad sistémica que bloquea "
            "conductos de Na+ dependientes de voltaje; la toxicidad sistémica motivó el retiro de su "
            "presentación inyectable en EE.UU., persistiendo únicamente como ungüento OTC cutáneo (p. 919)."
        ),
        "Uso tópico cutáneo en ungüento OTC únicamente en EE.UU.; preparación inyectable retirada por toxicidad (p. 919).",
        "No especificado en Goodman 14e Cap. 25.",
        None,
        "Degradación hepática de enlace amida e interacción histórica diagnóstica como inhibidor selectivo de butirilcolinesterasa atípica (p. 915, 919).",
        "Eliminación hepática predominante (enlaces amida; p. 915).",
        None,
        None,
        "Bloqueado en dose gate: inyectable retirado en EE.UU. por toxicidad (p. 919), sin dosis numérica en Goodman 14e, 0 etiquetas Rx en openFDA (HTTP 404) y etiquetas OTC tópicas solo cualitativas ('aplicar hasta 3–4 veces/día' sin masa/volumen).",
        "Bloqueado en dose gate; evitar absorción sistémica en piel lesionada o mucosas (pp. 919-920).",
        "Bloqueado en dose gate; sin datos de seguridad en embarazo/lactancia en Goodman 14e Cap. 25.",
    ),
    _drug(
        "DRG-PRAMOXINA",
        "Pramoxina",
        "Pramoxine",
        "Pramoxina",
        ["Pramoxina", "Pramoxine", "Clorhidrato de pramoxina", "Pramocaína"],
        "FAM-ANESTESICOS-LOCALES-TOPICOS-NO-ESTER",
        "Anestésico local tópico de superficie sin enlace éster de benzoato",
        "pp. 906, 919",
        "low",
        [
            "Anestesia tópica superficial cutánea y anogenital (al 1% en cremas, lociones, aerosoles, gel o espuma) para alivio de prurito anal/genital y dermatosis (p. 919; Cap. 75 pp. 2783, 2805).",
        ],
        (
            "Anestésico de superficie con enlace éter (sin grupo éster de benzoato) que bloquea la "
            "conducción nerviosa cutánea reduciendo el riesgo de hipersensibilidad cruzada en "
            "pacientes alérgicos a otros anestésicos locales; es demasiado irritante para ojos o nariz (pp. 906, 919)."
        ),
        "Aplicación tópica externa cutánea/anogenital u ótica (con cloroxilenol); contraindicada en ojos, nariz o inyección (p. 919).",
        "No especificado en Goodman 14e Cap. 25.",
        None,
        "No especificado en Goodman 14e Cap. 25.",
        "No especificado en Goodman 14e Cap. 25 (absorción sistémica limitada en piel intacta).",
        None,
        None,
        "Bloqueado en dose gate: Goodman 14e p. 919 cita concentración al 1% sin cantidad/unidad; etiquetas Rx en openFDA son combinaciones con hidrocortisona (Analpram HC) con pauta cualitativa ('capa fina 3–4 veces/día') y las OTC monofármaco carecen de masa/volumen.",
        "Bloqueado en dose gate; evitar aplicación extensa en piel erosionada o mucosas (pp. 919-920).",
        "Bloqueado en dose gate; sin datos específicos de embarazo/lactancia en Goodman 14e Cap. 25 (no aplicar en ojos o mucosas nasales, p. 919).",
        bib_extra="Cap. 75 pp. 2783, 2805",
    ),
    _drug(
        "DRG-BENZOCAINA",
        "Benzocaína",
        "Benzocaine",
        "Benzocaína",
        ["Benzocaína", "Benzocaine", "Aminobenzoato de etilo"],
        "FAM-ANESTESICOS-LOCALES-ESTER",
        "Anestésico local tipo éster poco hidrosoluble de uso exclusivamente tópico",
        "pp. 906, 919",
        "medium",
        [
            "Anestesia tópica sostenida sobre heridas, superficies ulceradas, mucosas orales/dentales y prurito neuropático (p. 919; Cap. 75 p. 2805).",
        ],
        (
            "Éster etílico del ácido paraaminobenzoico (PABA) carente del grupo amino terminal "
            "terciario, por lo que es poco hidrosoluble y permanece en superficie produciendo bloqueo "
            "prolongado de canales de Na+; puede inducir metahemoglobinemia grave (pp. 906, 919; Cap. 75 p. 2805)."
        ),
        "Aplicación tópica exclusivamente (heridas, úlceras, mucosas); absorción lenta por baja hidrosolubilidad, aunque con riesgo real de metahemoglobinemia (p. 919).",
        "No especificado en Goodman 14e Cap. 25.",
        None,
        "Hidrólisis esterásica a PABA y etanol; sus metabolitos oxidantes pueden oxidar el hierro hemático causando metahemoglobinemia (pp. 906, 915, 919).",
        "Excreción urinaria tras hidrólisis esterásica (p. 915).",
        None,
        None,
        "Bloqueado en dose gate: Goodman 14e p. 919 no incluye dosis numérica; etiquetas Rx en openFDA son combinaciones multiprincipio (Cetacaine = benzocaína+butambén+tetracaína; Salinocaine) y las monofármaco OTC (gel/líquido/spray 20%) solo indican aplicación cualitativa.",
        "Bloqueado en dose gate; vigilar riesgo de metahemoglobinemia en exposición mucosa excesiva (p. 919).",
        "Bloqueado en dose gate; evitar uso en menores de 2 años y en embarazo/lactancia solo si es indispensable por riesgo de metahemoglobinemia grave e hipersensibilidad a PABA (pp. 918-919; openFDA warnings).",
        bib_extra="Cap. 75 p. 2805",
    ),
]
