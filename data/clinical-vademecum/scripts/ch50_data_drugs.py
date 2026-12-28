"""
Verified pharmacological families (5 new: FAM-MINERALOCORTICOIDES,
FAM-PEPTIDOS-EJE-HPA, FAM-INHIBIDORES-ESTEROIDOGENESIS,
FAM-INHIBIDORES-SECRECION-ACTH, FAM-ANTAGONISTAS-RECEPTOR-GLUCOCORTICOIDES) and
17 new active ingredients extracted from Goodman & Gilman 14e, Chapter 50:
Hormona adrenocorticotrópica, esteroides suprarrenales y corteza suprarrenal
(pp. 1874-1911, Christopher J. Hupfeld; Jorge A. Iñiguez-Lluhí; with explicit
cross-chapter PK references to APP-01 p. 2944, Cap. 46 pp. 1737-1738, 1756,
Cap. 48 pp. 1817-1818, and Cap. 70 pp. 2569-2570).

Strict non-fabrication & source-precedence rules:
- Existing CH-50 records (1 family: FAM-CORTICOESTEROIDES; 4 published drugs:
  DRG-DEXAMETASONA, DRG-HIDROCORTISONA, DRG-METILPREDNISOLONA, DRG-PREDNISONA)
  are NOT touched here.
- Existing drugs from other primary chapters referenced in CH-50
  (DRG-BECLOMETASONA, DRG-BUDESONIDA, DRG-FLUTICASONA [CH-44];
  DRG-KETOCONAZOL [CH-61]; DRG-ESPIRONOLACTONA, DRG-EPLERENONA [CH-29])
  are reused without duplication.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (12 new drugs:
  Cortisona, Prednisolona, Betametasona [closes verified Android gap],
  Triamcinolona, Fludrocortisona, Cosintropina, Pasireotida, Cabergolina,
  Metirapona, Osilodrostat, Mitotano, Mifepristona).
- Where Goodman 14e lacks a complete numeric adult prescribing regimen, official
  openFDA / DailyMed human Rx labels fill ONLY `guardia_adult_dosing` with exact
  `setid` and publication date (3 new drugs: Corticotropina [openFDA],
  Levoketoconazol [openFDA], Corticorrelina [DailyMed]).
- Investigational agents from CH-50 p. 1906 lacking adult adrenal/Cushing
  prescribing regimens remain explicitly blocked with `guardia_adult_dosing = None`
  and `dosing_source = None` (2 drugs: Relacorilant, Miricorilant).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH50 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 50 (Christopher J. Hupfeld; Jorge A. Iñiguez-Lluhí)"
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
    bib = f"{REF_CH50}, {pages}."
    if bib_extra:
        bib = f"{REF_CH50}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-50",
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
        "id": "FAM-MINERALOCORTICOIDES",
        "name_es": "Mineralocorticoides sintéticos",
        "parent_family_id": None,
        "source_chapter_id": "CH-50",
        "source_pages": "1888-1889, 1893, 1895, 1899-1900, 1907",
        "category": "Endocrino - Mineralocorticoide suprarrenal",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Agonistas selectivos potentes del receptor nuclear de mineralocorticoides (MR / NR3C2) en "
            "células principales e intercaladas del túbulo distal y conducto colector renal (y colon, "
            "glándulas salivales y sudoríparas) que inducen cinasa SGK1, activan canales epiteliales "
            "ENaC y Na+/K+-ATPasa basolateral, promoviendo reabsorción de Na+ y excreción urinaria "
            "de K+ e H+ (pp. 1888-1889)."
        ),
        "class_guardia_alerts": [
            "Sobredosificación provoca hipertensión arterial, hipopotasemia, alcalosis metabólica, expansión de volumen y edema (pp. 1889, 1896, 1899).",
            "Indicado en insuficiencia suprarrenal primaria (enfermedad de Addison) e hiperplasia suprarrenal congénita perdedora de sal; generalmente innecesario en insuficiencia suprarrenal secundaria porque la zona glomerular conserva síntesis de aldosterona (pp. 1899-1900).",
            "Antagonizado directamente por antagonistas de MR (espironolactona, eplerenona) y potencia la depleción de K+ con diuréticos de asa/tiazidas y toxicidad digitálica (pp. 1889, 1896, 1899).",
        ],
        "cross_reactivity_notes": (
            "La fludrocortisona (9α-fluorocortisol) posee potencia de retención de Na+ 125x frente a "
            "hidrocortisona (y actividad glucocorticoide 10x), usándose exclusivamente por su acción "
            "mineralocorticoide en sustitución crónica (pp. 1893, 1895, 1907)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH50}, pp. 1888-1889, 1893, 1895, 1899-1900, 1907.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-PEPTIDOS-EJE-HPA",
        "name_es": "Péptidos estimulantes del eje HPA (ACTH, análogos y CRH)",
        "parent_family_id": None,
        "source_chapter_id": "CH-50",
        "source_pages": "1876-1882, 1899, 1908-1909",
        "category": "Endocrino - Hormonas hipotalámicas/hipofisarias y diagnóstico suprarrenal",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Péptidos hipofisarios (ACTH / cosintropina 1-24) que activan receptores de melanocortina "
            "MC2R (vía Gs-adenilil ciclasa-AMPc-PKA) en la corteza suprarrenal para estimular la "
            "esteroidogénesis de novo (StAR y enzimas CYP esteroidógenas), o péptidos hipotalámicos "
            "(corticorrelina / CRH) que activan receptores CRH hipofisarios (Gs-AMPc) para liberar ACTH "
            "(pp. 1877-1882)."
        ),
        "class_guardia_alerts": [
            "Uso principalmente diagnóstico para integridad del eje HPA (cosintropina 0.25 mg) y diagnóstico diferencial de síndrome de Cushing dependiente de ACTH (corticorrelina / muestreo del seno petroso inferior; pp. 1882, 1909).",
            "Con excepción de espasmos infantiles (ACTH), el tratamiento terapéutico con corticotropina es menos predecible que corticoesteroides sintéticos y estimula agudamente mineralocorticoides y andrógenos (retención de sal/agua, virilización; pp. 1881-1882).",
            "Glucocorticoides exógenos interfieren con pruebas del eje HPA (hidrocortisona reacciona de forma cruzada con ensayos de cortisol; dexametasona 4 mg no interfiere con el inmunoanálisis de cortisol; p. 1899).",
        ],
        "cross_reactivity_notes": (
            "La cosintropina sintética (residuos 1-24 de ACTH humana) es menos antigénica que la "
            "corticotropina natural; las reacciones de hipersensibilidad son infrecuentes pero posibles "
            "con péptidos parenterales (p. 1882)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH50}, pp. 1876-1882, 1899, 1908-1909.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-ESTEROIDOGENESIS",
        "name_es": "Inhibidores de la esteroidogénesis suprarrenal y adrenolíticos",
        "parent_family_id": None,
        "source_chapter_id": "CH-50",
        "source_pages": "1904-1906, 1908-1909",
        "category": "Endocrino - Inhibidor enzimático suprarrenal / Adrenolítico",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Inhibición directa de enzimas citocromo P450 de la biosíntesis de cortisol "
            "(CYP11B1 / 11β-hidroxilasa por metirapona y osilodrostat; CYP11A1 y CYP17A1 por "
            "levoketoconazol/ketoconazol; activación a cloruro de acilo citolítico mitocondrial "
            "suprarrenal más inhibición de CYP11A1 por mitotano; pp. 1904-1906, 1909)."
        ),
        "class_guardia_alerts": [
            "Riesgo común de precipitar insuficiencia suprarrenal aguda / hipocortisolismo: vigilar estrictamente el eje HPA y cortisol (en mitotano la insuficiencia suprarrenal primaria es esperada y exige sustitución glucocorticoide a dosis mayores a las habituales; pp. 1904-1906).",
            "La inhibición de CYP11B1 eleva compensatoriamente ACTH y acumula precursores con actividad mineralocorticoide (11-desoxicortisol, 11-desoxicorticosterona) y andrógenos: vigilar hipertensión, hipopotasemia e hirsutismo (p. 1905).",
            "Los imidazoles (ketoconazol, levoketoconazol) conllevan riesgo de lesión hepática grave e inhibición potente de CYP3A4 y P-gp (p. 1905).",
        ],
        "cross_reactivity_notes": (
            "Clase heterogénea químicamente (piridina metirapona, no esteroideo osilodrostat, azol "
            "levoketoconazol, derivado DDT mitotano); sin reactividad cruzada alérgica de clase, pero "
            "con toxicidad endocrina compartida por supresión de cortisol (pp. 1904-1906)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH50}, pp. 1904-1906, 1908-1909.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-SECRECION-ACTH",
        "name_es": "Inhibidores hipofisarios de la secreción de ACTH",
        "parent_family_id": None,
        "source_chapter_id": "CH-50",
        "source_pages": "1904-1905, 1909",
        "category": "Endocrino - Inhibidor corticotropo hipofisario",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Agonistas de receptores inhibitorios expresados en adenomas corticotrofos hipofisarios "
            "(receptores de somatostatina con alta afinidad por SSTR5 en pasireotida; receptores "
            "dopaminérgicos D2 en cabergolina) que disminuyen la secreción de ACTH y normalizan "
            "el cortisol circulante/urinario en enfermedad de Cushing (pp. 1904-1905, 1909)."
        ),
        "class_guardia_alerts": [
            "Pasireotida provoca frecuentemente hiperglucemia/empeoramiento de diabetes, colelitiasis y molestias gastrointestinales (p. 1904).",
            "Cabergolina (uso off-label en Cushing; aprobada en hiperprolactinemia) es un derivado ergótico con actividad agonista 5-HT2B asociada a valvulopatía cardiaca e hipotensión postural (pp. 1904-1905; Cap. 46 pp. 1737-1738).",
            "Riesgo de hipocortisolismo al controlar la hipersecreción de ACTH: vigilar cortisol y signos de insuficiencia suprarrenal (p. 1904).",
        ],
        "cross_reactivity_notes": (
            "Clases moleculares distintas (análogo de somatostatina vs agonista dopaminérgico D2 ergótico); "
            "no existe reactividad cruzada inmunológica entre pasireotida y cabergolina (pp. 1904-1905)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH50}, pp. 1904-1905, 1909; Cap. 46 pp. 1737-1738, 1756.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTAGONISTAS-RECEPTOR-GLUCOCORTICOIDES",
        "name_es": "Antagonistas y moduladores del receptor de glucocorticoides",
        "parent_family_id": None,
        "source_chapter_id": "CH-50",
        "source_pages": "1906, 1910",
        "category": "Endocrino - Antagonista / Modulador de GR",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Antagonistas o moduladores competitivos de alta afinidad del receptor nuclear de "
            "glucocorticoides (GR / NR3C1) que bloquean las acciones transcripcionales del cortisol "
            "en tejidos diana (p. ej., mifepristona IC50 ~2.2 nM para GR; relacorilant selectivo "
            "sin afinidad relevante por PR; miricorilant modulador GR con actividad antagonista MR; "
            "pp. 1906, 1910)."
        ),
        "class_guardia_alerts": [
            "La pérdida de retroalimentación negativa en el eje HPA produce elevación paradójica de ACTH, cortisol, 11-desoxicortisol y andrógenos suprarrenales: las concentraciones de cortisol NO sirven para monitorizar eficacia ni sobredosificación (ajustar por respuesta clínica y glucémica; p. 1906).",
            "El exceso de cortisol y 11-desoxicortisol activa receptores mineralocorticoides (MR), provocando hipertensión e hipopotasemia grave (p. 1906).",
            "Mifepristona posee afinidad antiprogestágena ~88 veces mayor (IC50 ~0.025 nM) y es abortiva: estrictamente contraindicada en el embarazo cuando se emplea para Cushing (pp. 1906, 1910; Cap. 48 pp. 1817-1818).",
        ],
        "cross_reactivity_notes": (
            "Mifepristona bloquea directamente la eficacia de glucocorticoides sistémicos exógenos; "
            "relacorilant y miricorilant se describen en CH-50 p. 1906 como moduladores en desarrollo "
            "sin aprobación ni esquema posológico para síndrome de Cushing (bloqueados en dose gate)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH50}, pp. 1906, 1910; Cap. 48 pp. 1817-1818.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # ------------------------------------------------------------------
    # 1..12: Goodman 14e numeric adult dosing (dosing_source = "Goodman 14e")
    # ------------------------------------------------------------------
    _drug(
        "DRG-CORTISONA",
        "Cortisona",
        "Cortisone",
        "Cortisona",
        ["Cortisone", "Acetato de cortisona", "Cortisone acetate"],
        "FAM-CORTICOESTEROIDES",
        "Glucocorticoide sistémico de acción corta (profármaco 11-ceto)",
        "pp. 1883, 1886, 1892-1893, 1899, 1907",
        "medium",
        [
            "Tratamiento de sustitución glucocorticoide en insuficiencia suprarrenal crónica primaria y secundaria (preferida junto con hidrocortisona; pp. 1899, 1907).",
            "Alternativa de acción corta en estados carenciales suprarrenales cuando la función hepática 11β-HSD1 está conservada (pp. 1883, 1892, 1899).",
        ],
        (
            "Profármaco glucocorticoide 11-ceto biológicamente inactivo (sin unión apreciable a GR ni MR) "
            "que requiere reducción enzimática hepática (y en tejidos locales como adipocitos, hueso, ojo y "
            "piel) mediante 11β-hidroxiesteroide deshidrogenasa tipo 1 (11β-HSD1) a cortisol activo; "
            "potencia antiinflamatoria 0.8 y potencia de retención de Na+ 0.8 respecto a hidrocortisona "
            "(pp. 1883, 1886, 1892-1893)."
        ),
        "Eficaz por vía oral como acetato de cortisona; depende de bioactivación hepática a cortisol (pp. 1891-1892, 1899).",
        "Duración biológica de acción corta: t1/2 biológica de 8 a 12 h (Cuadro 50-2, p. 1893).",
        "El cortisol activo generado circula unido >90% a proteínas plasmáticas (CBG de alta afinidad y albúmina; pp. 1883, 1892).",
        "Activación obligatoria por 11β-HSD1 hepática a cortisol; posterior reducción del anillo A (doble enlace 4,5 y grupo 3-cetona a tetrahidrocortisol) y conjugación con glucurónido/sulfato en hígado y riñón (pp. 1883, 1892).",
        "Excreción urinaria predominante como metabolitos hidrosolubles conjugados (glucurónidos y ésteres de sulfato); excreción biliar/fecal cuantitativamente irrelevante (p. 1892).",
        (
            "Dosis equivalente: 25 mg VO = 20 mg de hidrocortisona (Cuadro 50-2, p. 1893). "
            "Insuficiencia suprarrenal crónica (sustitución oral como acetato de cortisona): "
            "25 a 37.5 mg/día VO en dosis divididas (dos tercios por la mañana y un tercio por la tarde "
            "para imitar el ritmo circadiano; pp. 1899, 1907). Duplicar dosis durante enfermedad "
            "intercurrente leve (p. 1899)."
        ),
        "Goodman 14e",
        "No requiere ajuste específico por filtración glomerular, pero en insuficiencia renal/cardiopatía vigilar retención de sodio/agua (potencia mineralocorticoide 0.8x) y potasio (pp. 1889, 1893, 1896).",
        "EVITAR en insuficiencia hepática grave o deficiencia rara de cortisona reductasa (11β-HSD1): la cortisona es inactiva hasta convertirse en cortisol; sustituir por hidrocortisona o prednisolona (p. 1892).",
        "Atraviesa placenta tras conversión a cortisol; vigilar al neonato por insuficiencia suprarrenal si la madre recibió dosis altas; en embarazo usar la mínima dosis eficaz (pp. 1892, 1897).",
    ),
    _drug(
        "DRG-PREDNISOLONA",
        "Prednisolona",
        "Prednisolone",
        "Prednisolona",
        ["Prednisolone", "Acetato de prednisolona", "Fosfato sódico de prednisolona"],
        "FAM-CORTICOESTEROIDES",
        "Glucocorticoide sistémico y oftálmico de acción intermedia (forma activa)",
        "pp. 1892-1893, 1895, 1898, 1901, 1903, 1907-1908",
        "critical",
        [
            "Enfermedades inflamatorias, autoinmunitarias y reumáticas graves (LES, vasculitis, artritis reumatoide, hepatitis autoinmune; pp. 1901, 1903, 1907).",
            "Glucocorticoide de elección en lugar de prednisona en insuficiencia hepática grave o administración local/intraarticular porque NO requiere bioactivación hepática 11β-HSD1 (pp. 1892, 1901, 1903).",
            "Quimioterapia combinada de neoplasias linfoides (LLA, LLC, linfoma no Hodgkin, mieloma múltiple, timoma) y uso oftálmico antiinflamatorio (pp. 1895, 1903, 1908).",
        ],
        (
            "Glucocorticoide sintético 11β-hidroxi biológicamente activo (metabolito activo de la "
            "prednisona) que se une directamente al receptor citosólico GR, regulando la transcripción "
            "génica (inducción de lipocortinas/anexina-A1, transrepresión de NF-κB, AP-1, COX-2 y "
            "citocinas proinflamatorias); potencia antiinflamatoria 4x y retención de Na+ 0.8x respecto "
            "a hidrocortisona (pp. 1887, 1891-1893)."
        ),
        "82 ± 13% por vía oral (APP-01 p. 2944); disponible en formulaciones orales (base, acetato, fosfato sódico) y oftálmicas (Cuadro 50-3, p. 1895).",
        "t1/2 plasmática 2.2 ± 0.5 h (APP-01 p. 2944); duración biológica de acción intermedia de 12 a 36 h (Cuadro 50-2, p. 1893).",
        "Dependiente de la concentración: 90% a 95% (<200 ng/mL) y ~70% (>1 mcg/mL) por saturación de CBG; disminuye en edad avanzada y hepatopatía (APP-01 p. 2944).",
        "Interconvertible con prednisona vía 11β-HSD1/2; biotransformación hepática (incluye vía CYP3A4 y reducción del anillo A + conjugación); depuración del fármaco libre disminuye en hepatopatía y edad avanzada (p. 1892; APP-01 p. 2944).",
        "26 ± 9% excretada en orina como prednisolona (y 3 ± 2% adicional como prednisona); resto como metabolitos hidrosolubles urinarios (p. 1892; APP-01 p. 2944).",
        (
            "Dosis equivalente: 5 mg VO/IV = 5 mg de prednisona = 20 mg de hidrocortisona (Cuadro 50-2, "
            "p. 1893). Regímenes equivalentes explícitos en CH-50 (preferida sobre prednisona en hepatopatía "
            "grave, p. 1903): hepatitis autoinmune 40 a 60 mg/día inicialmente con reducción a 7.5 a 10 mg/día "
            "de mantenimiento (p. 1903); enfermedades reumáticas inflamatorias graves 1 mg/kg/día inicial "
            "(p. 1901); artritis reumatoide 5 a 10 mg/día (exacerbación aguda 20 a 40 mg/día, p. 1901). "
            "En uso crónico administrar en dosis única matutina o días alternos para reducir supresión HPA (p. 1898)."
        ),
        "Goodman 14e",
        "No requiere reducción rutinaria por TFG, pero vigilar retención hidrosalina, hipertensión e hipopotasemia (potencia mineralocorticoide 0.8x; pp. 1893, 1896).",
        "Fármaco de elección frente a prednisona en insuficiencia hepática grave porque es directamente activa sin requerir reducción 11β-HSD1 (pp. 1892, 1903); no obstante, su fracción libre y semivida pueden aumentar en hepatopatía grave (APP-01 p. 2944), por lo que debe titularse a la mínima dosis eficaz.",
        "La 11β-HSD2 placentaria metaboliza parcialmente prednisolona a prednisona inactiva; vigilar al recién nacido por insuficiencia suprarrenal si la madre recibió dosis elevadas (pp. 1883, 1897).",
        bib_extra="Apéndice I, p. 2944",
    ),
    _drug(
        "DRG-BETAMETASONA",
        "Betametasona",
        "Betamethasone",
        "Betametasona",
        [
            "Betamethasone",
            "Acetato de betametasona",
            "Fosfato sódico de betametasona",
            "Valerato de betametasona",
            "Dipropionato de betametasona",
        ],
        "FAM-CORTICOESTEROIDES",
        "Glucocorticoide sintético fluorado de alta potencia y acción prolongada",
        "pp. 1893, 1902, 1907",
        "critical",
        [
            "Maduración pulmonar fetal ante amenaza definitiva de parto prematuro entre las semanas 26 y 34 de gestación (reduce síndrome de dificultad respiratoria, hemorragia intraventricular y mortalidad neonatal; p. 1902).",
            "Procesos inflamatorios y alérgicos sistémicos que requieren glucocorticoide potente sin retención de sodio (potencia antiinflamatoria 25x, retención Na+ 0; p. 1893).",
            "Dermatosis inflamatorias (dermatitis atópica, psoriasis, pénfigo, vitíligo) en formulaciones tópicas fluoradas de alta penetración cutánea (pp. 1893, 1907).",
        ],
        (
            "Glucocorticoide sintético fluorado (isómero de la dexametasona) de muy alta afinidad por "
            "el receptor GR que regula transcripción génica antiinflamatoria e inmunosupresora y promueve "
            "la síntesis de surfactante pulmonar fetal; potencia antiinflamatoria 25x respecto a "
            "hidrocortisona y actividad mineralocorticoide nula (retención de Na+ = 0; pp. 1893, 1897, 1902)."
        ),
        "Disponible en preparados orales e inyectables (fosfato sódico hidrosoluble de acción rápida, acetato en suspensión IM de acción prolongada) y tópicos (valerato/dipropionato con penetración cutánea superior a hidrocortisona y riesgo de absorción sistémica bajo oclusión; pp. 1892-1893, 1902, 1907).",
        "Duración biológica de acción prolongada: t1/2 biológica de 36 a 72 h (Cuadro 50-2, p. 1893).",
        "Unión a proteínas plasmáticas menor a CBG que cortisol (albúmina predominante; clase glucocorticoides sintéticos, p. 1892).",
        "No requiere activación hepática 11β-HSD1; biotransformación hepática predominante (vía CYP3A4 y conjugación hidrosoluble; pp. 1892, 1899-1900).",
        "Excreción urinaria predominante como metabolitos hidrosolubles conjugados; excreción biliar/fecal mínima (p. 1892).",
        (
            "Dosis equivalente sistémica VO/IV: 0.75 mg = 20 mg de hidrocortisona = 5 mg de prednisona "
            "(Cuadro 50-2, p. 1893). Maduración pulmonar fetal en parto prematuro (26 a 34 semanas de "
            "gestación): 12 mg IM cada 24 h durante 2 dosis (puede considerarse un segundo ciclo único si "
            "persiste riesgo ≥7 días después; p. 1902). Por su t1/2 biológica prolongada (36-72 h), evitar "
            "como terapia crónica de días alternos por supresión persistente del eje HPA (pp. 1893, 1898)."
        ),
        "Goodman 14e",
        "No requiere ajuste específico por función renal; carece de actividad mineralocorticoide (retención Na+ = 0, p. 1893), aunque puede causar hipertensión e hiperglucemia en uso sistémico prolongado (pp. 1890, 1896).",
        "Activa directamente sin requerir bioactivación hepática; en hepatopatía grave puede prolongarse su depuración metabólica, requiriendo vigilancia de toxicidad sistémica (pp. 1892, 1896).",
        "Atraviesa la placenta sin inactivación significativa por 11β-HSD2: indicada específicamente entre las 26 y 34 semanas de gestación ante parto prematuro (12 mg IM c/24 h × 2 dosis); más allá de 34 semanas su beneficio es cuestionable por riesgo neuropsiquiátrico a largo plazo; vigilar insuficiencia suprarrenal neonatal tras dosis altas/repetidas (pp. 1897, 1902).",
    ),
    _drug(
        "DRG-TRIAMCINOLONA",
        "Triamcinolona",
        "Triamcinolone",
        "Triancinolona",
        [
            "Triamcinolone",
            "Acetónido de triamcinolona",
            "Hexacetónido de triamcinolona",
            "Triamcinolone acetonide",
        ],
        "FAM-CORTICOESTEROIDES",
        "Glucocorticoide sintético fluorado de acción intermedia (intraarticular, tópico, oftálmico, nasal e inhalado)",
        "pp. 1893, 1895, 1901, 1907-1908",
        "high",
        [
            "Inyección intraarticular y local en exacerbaciones mono u oligoarticulares de artritis reumatoide, osteoartritis y síndromes de dolor regional como tendinitis o bursitis (acetónido/hexacetónido de muy larga duración local; pp. 1895, 1901).",
            "Enfermedades dermatológicas inflamatorias (tópico/dental), enfermedad macular/uveítis (oftálmico), rinitis alérgica (intranasal) y asma/EPOC (inhalado; pp. 1895, 1907-1908).",
            "Uso sistémico antiinflamatorio sin retención de sodio (potencia antiinflamatoria 5x, retención Na+ 0; p. 1893).",
        ],
        (
            "Glucocorticoide sintético fluorado de potencia antiinflamatoria 5x respecto a hidrocortisona "
            "y actividad mineralocorticoide nula (retención de Na+ = 0) que actúa sobre el receptor GR "
            "reprimiendo mediadores proinflamatorios (COX-2, citocinas, fosfolipasa A2); sus ésteres "
            "acetónido y hexacetónido proveen liberación local prolongada en espacios sinoviales y oculares "
            "(pp. 1892-1893, 1895, 1901)."
        ),
        "Disponible en suspensiones inyectables (acetónido y hexacetónido), preparados tópicos, nasales, dentales, oftálmicos e inhalados; existe absorción sistémica significativa desde espacios sinoviales, piel extensa/oclusiva, saco conjuntival y vías respiratorias (pp. 1892, 1895, 1907-1908).",
        "Duración biológica sistémica intermedia: t1/2 biológica de 12 a 36 h (Cuadro 50-2, p. 1893); acción local intraarticular muy prolongada con acetónido/hexacetónido (p. 1901).",
        "Unión predominantemente a albúmina plasmática (menor afinidad por CBG que cortisol; p. 1892).",
        "Glucocorticoide directamente activo (no requiere bioactivación hepática 11β-HSD1); metabolismo hepático principalmente vía CYP3A4 y conjugación hidrosoluble (pp. 1892, 1901).",
        "Excreción urinaria predominante como metabolitos hidrosolubles conjugados; excreción biliar/fecal mínima (p. 1892).",
        (
            "Dosis equivalente sistémica VO/IV: 4 mg = 20 mg de hidrocortisona = 5 mg de prednisona "
            "(Cuadro 50-2, p. 1893; nota: las potencias difieren tras administración IM o intraarticular). "
            "Inyección intraarticular (acetónido de triamcinolona en artritis/sinovitis localizada): "
            "5 a 20 mg según el tamaño articular, espaciando inyecciones al menos 3 meses para evitar "
            "destrucción articular tipo Charcot (p. 1901)."
        ),
        "Goodman 14e",
        "No requiere ajuste específico por TFG; carece de actividad mineralocorticoide (retención Na+ = 0, p. 1893).",
        "Directamente activa sin requerir conversión hepática 11β-HSD1 (apta para inyección local y hepatopatía; p. 1901); vigilar acumulación sistémica si se coadministra con inhibidores potentes de CYP3A4 (riesgo de síndrome de Cushing yatrógeno incluso tras dosis locales/intraarticulares).",
        "Evitar exposiciones sistémicas innecesarias durante el embarazo; en uso prolongado o altas dosis vigilar supresión suprarrenal neonatal y retraso del crecimiento en niños (pp. 1897, 1908).",
    ),
    _drug(
        "DRG-FLUDROCORTISONA",
        "Fludrocortisona",
        "Fludrocortisone",
        "Fludrocortisona",
        ["Fludrocortisone", "Acetato de fludrocortisona", "9α-fluorocortisol", "Florinef"],
        "FAM-MINERALOCORTICOIDES",
        "Mineralocorticoide oral sintético (9α-fluorocortisol)",
        "pp. 1889, 1893, 1895, 1899-1900, 1907",
        "critical",
        [
            "Tratamiento de sustitución mineralocorticoide en insuficiencia suprarrenal primaria (enfermedad de Addison) junto con hidrocortisona (pp. 1899, 1907).",
            "Hiperplasia suprarrenal congénita (CAH) clásica con pérdida de sal (~75% de pacientes con deficiencia de CYP21A2) para prevenir hipovolemia y choque letal (p. 1900).",
        ],
        (
            "Corticoesteroide fluorado sintético (9α-fluorocortisol) con potencia mineralocorticoide "
            "125 veces mayor y potencia antiinflamatoria 10 veces mayor que hidrocortisona; activa el "
            "receptor nuclear de mineralocorticoides (MR) en túbulos distales y conductos colectores "
            "renales promoviendo reabsorción de Na+ (vía SGK1/ENaC/Na+-K+-ATPasa) y excreción urinaria "
            "de K+ e H+ (pp. 1888-1889, 1893, 1907)."
        ),
        "Administración oral como acetato de fludrocortisona con buena absorción gastrointestinal (Cuadro 50-3 p. 1895; pp. 1899, 1907).",
        "t1/2 biológica ≥24 h (duración intermedia 12-36 h en Cuadro 50-2, p. 1893), por lo que no requiere dividir la dosis diaria (p. 1907).",
        "Unión a proteínas plasmáticas (albúmina/CBG; p. 1892).",
        "Hidrólisis rápida del éster acetato a fludrocortisona activa y metabolismo hepático con conjugación (p. 1892).",
        "Excreción urinaria predominante como metabolitos conjugados hidrosolubles (p. 1892).",
        (
            "Sustitución de mineralocorticoides en adultos (insuficiencia suprarrenal primaria y CAH "
            "perdedora de sal): acetato de fludrocortisona 0.05 a 0.2 mg/día VO en toma única diaria "
            "(iniciar con la dosis más baja y titular según presión arterial, hipotensión postural, "
            "electrolitos séricos, ansiedad por la sal y actividad de renina plasmática; pp. 1899, 1907). "
            "No sustituir por equivalencia glucocorticoide (se usa exclusivamente por su acción "
            "mineralocorticoide; Cuadro 50-2 nota d, p. 1893)."
        ),
        "Goodman 14e",
        "Vigilar estrechamente volumen extracelular, presión arterial, edema y potasio sérico en enfermedad renal o insuficiencia cardiaca; la sobredosificación produce hipertensión, hipopotasemia y alcalosis metabólica (pp. 1889, 1896, 1899).",
        "Usar con precaución en cirrosis/ascitis por retención hidrosalina y riesgo de edema e hipopotasemia (pp. 1889, 1896).",
        "Mantener sustitución en embarazadas con insuficiencia suprarrenal primaria o CAH clásica con vigilancia de presión arterial y potasio; las concentraciones fisiológicas de progesterona en el embarazo antagonizan el MR pudiendo modificar requerimientos (pp. 1892, 1899-1900).",
    ),
    _drug(
        "DRG-COSINTROPINA",
        "Cosintropina",
        "Cosyntropin",
        "Tetracosactida",
        [
            "Cosyntropin",
            "Tetracosactida",
            "Tetracosactide",
            "ACTH 1-24",
            "Cortrosyn",
            "Synacthen",
        ],
        "FAM-PEPTIDOS-EJE-HPA",
        "Péptido sintético análogo de ACTH (residuos 1-24) para diagnóstico suprarrenal",
        "pp. 1882, 1899, 1909",
        "high",
        [
            "Prueba de estimulación rápida para comprobar la integridad del eje HPA y reserva suprarrenocortical en sospecha de insuficiencia suprarrenal (pp. 1882, 1899, 1909).",
            "Bolo o infusión continua durante el muestreo venoso suprarrenal para lateralizar la hipersecreción unilateral vs bilateral de aldosterona en aldosteronismo primario (pp. 1882, 1909).",
            "Fuera de EE.UU., formulación de depósito de liberación lenta (tetracosactida) empleada en espasmos infantiles (p. 1882).",
        ],
        (
            "Péptido sintético correspondiente a los primeros 24 aminoácidos N-terminales de la ACTH "
            "humana (que retienen toda la actividad biológica adrenocorticotropa con menor antigenicidad "
            "que la ACTH natural de 39 aminoácidos); activa receptores MC2R (vía Gs-AMPc-PKA) en la "
            "corteza suprarrenal estimulando al máximo la esteroidogénesis aguda (pp. 1877-1878, 1882, 1909)."
        ),
        "Administración parenteral exclusiva (IV directa, infusión IV o IM); inactivo por vía oral por proteólisis gastrointestinal (pp. 1882, 1909).",
        "t1/2 plasmática muy corta (~15 min tras administración IV de ACTH por rápida hidrólisis enzimática; p. 1882).",
        "No aplicable / unión plasmática no clínicamente limitante en péptido corto de hidrólisis rápida (p. 1882).",
        "Rápida hidrólisis enzimática proteolítica en circulación y tejidos (p. 1882).",
        "Degradación peptídica sistémica a aminoácidos y fragmentos inactivos (p. 1882).",
        (
            "Prueba diagnóstica de estimulación de la reserva suprarrenal (integridad del eje HPA): "
            "dosis suprafisiológica única de 0.25 mg IV o IM; un cortisol sérico >18 a 20 mcg/100 mL "
            "(en inmunoanálisis estándar; menor en plataformas de mayor especificidad) indica respuesta "
            "normal (p. 1882). En muestreo venoso suprarrenal para aldosteronismo primario se emplea en "
            "bolo previo o en infusión continua (pp. 1882, 1909). Nota: en crisis suprarrenal no "
            "confirmada cubrir con dexametasona 4 mg IV en lugar de hidrocortisona para no falsear la "
            "medición de cortisol (p. 1899)."
        ),
        "Goodman 14e",
        "No requiere ajuste por disfunción renal (degradación peptídica proteolítica rápida; p. 1882).",
        "No requiere ajuste por disfunción hepática (p. 1882).",
        "Emplear en embarazo únicamente cuando la confirmación diagnóstica de insuficiencia suprarrenal sea clínicamente necesaria; menor antigenicidad que ACTH natural pero vigilar raras reacciones de hipersensibilidad (p. 1882).",
    ),
    _drug(
        "DRG-PASIREOTIDA",
        "Pasireotida",
        "Pasireotide",
        "Pasireotida",
        ["Pasireotide", "Signifor", "Signifor LAR"],
        "FAM-INHIBIDORES-SECRECION-ACTH",
        "Análogo de somatostatina multirreceptor (inhibidor de secreción de ACTH)",
        "pp. 1904, 1909",
        "medium",
        [
            "Enfermedad de Cushing (adenomas hipofisarios productores de ACTH) en adultos no elegibles para cirugía o con enfermedad recurrente tras cirugía (aprobado por FDA; pp. 1904, 1909).",
            "Acromegalia por inhibición de secreción de hormona del crecimiento (referencia Cap. 46; p. 1904).",
        ],
        (
            "Análogo sintético de somatostatina agonista en cuatro de los cinco subtipos de receptores "
            "de somatostatina con afinidad especialmente alta por SSTR5 (abundante en células "
            "corticotrofas hipofisarias), inhibiendo la secreción de ACTH y reduciendo las "
            "concentraciones circulantes y urinarias de cortisol (pp. 1904, 1909)."
        ),
        "Administración parenteral exclusivamente (inyección SC de liberación inmediata o preparado IM de acción prolongada cada 4 semanas; p. 1904).",
        "Formulación de acción prolongada permite administración cada 4 semanas; formulación SC requiere dosis cada 12 h (p. 1904).",
        "No especificada numéricamente en Goodman 14e Cap. 50.",
        "Estabilidad metabólica prolongada frente a somatostatina nativa; metabolismo hepático limitado.",
        "Eliminación predominantemente hepatobiliar (vigilar colelitiasis frecuente; p. 1904).",
        (
            "Enfermedad de Cushing en adultos no elegibles para cirugía o recurrente: "
            "formulación SC de liberación inmediata 0.6 o 0.9 mg SC dos veces al día (normalización "
            "del cortisol urinario en 15% y 26%, respectivamente), o preparado de acción prolongada "
            "10 a 40 mg IM cada 4 semanas (p. 1904)."
        ),
        "Goodman 14e",
        "Sin ajuste específico por insuficiencia renal reportado en Cap. 50; vigilar glucemia y electrolitos ante diarrea o hiperglucemia grave (p. 1904).",
        "Precaución en enfermedad hepática o biliar por alta incidencia de colelitiasis/barro biliar y eliminación hepatobiliar (p. 1904).",
        "Datos limitados en embarazo y lactancia; evaluar riesgo/beneficio y controlar estrechamente glucemia y estado del eje HPA (p. 1904).",
    ),
    _drug(
        "DRG-CABERGOLINA",
        "Cabergolina",
        "Cabergoline",
        "Cabergolina",
        ["Cabergoline", "Dostinex"],
        "FAM-INHIBIDORES-SECRECION-ACTH",
        "Agonista dopaminérgico D2 ergótico de acción prolongada",
        "pp. 1904-1905, 1909",
        "medium",
        [
            "Hiperprolactinemia y reducción de tamaño de prolactinomas (fármaco preferido por mayor eficacia y menores náuseas frente a bromocriptina; Cap. 46 pp. 1737, 1756).",
            "Enfermedad de Cushing (inhibición de secreción de ACTH en tumores corticotrofos positivos para receptor D2; uso no autorizado por FDA; pp. 1904-1905, 1909).",
            "Acromegalia (sola o con análogos de somatostatina) y enfermedad de Parkinson (Cap. 46 pp. 1737, 1756).",
        ],
        (
            "Derivado del cornezuelo de centeno agonista potente, selectivo y de acción prolongada "
            "del receptor dopaminérgico D2 (con reactividad cruzada agonista sobre receptor 5-HT2B "
            "asociada a valvulopatía cardiaca a dosis elevadas) que inhibe la secreción hipofisaria "
            "de prolactina y de ACTH en adenomas corticotrofos D2-positivos (pp. 1904-1905, 1909; "
            "Cap. 46 pp. 1737-1738, 1756)."
        ),
        "Administración oral con significativo metabolismo hepático de primer paso (Cap. 46 p. 1737).",
        "t1/2 de eliminación prolongada de alrededor de 65 h, lo que permite dosificación 1 a 2 veces por semana (Cap. 46 pp. 1737, 1756).",
        "No especificada numéricamente en Goodman 14e Cap. 46/50.",
        "Significativo metabolismo hepático de primer paso (Cap. 46 p. 1737).",
        "Eliminación predominantemente metabólica/hepatobiliar (t1/2 ~65 h; Cap. 46 p. 1737).",
        (
            "Hiperprolactinemia (indicación aprobada, Cap. 46 p. 1737): iniciar con 0.25 mg VO dos veces "
            "por semana o 0.5 mg VO una vez por semana; aumentar gradualmente (solo una vez cada 4 semanas) "
            "hasta 1.5 a 2 mg dos o tres veces por semana según tolerancia (dosis ≤2 mg/semana normalizan "
            "prolactina en 80%). Enfermedad de Cushing (uso no autorizado por FDA, Cap. 50 pp. 1904-1905): "
            "dosis media en serie clínica retrospectiva de 2.1 mg/semana (normalización de cortisol libre "
            "urinario en 30%)."
        ),
        "Goodman 14e",
        "No requiere ajuste inicial por TFG; vigilar hipotensión postural y mareo (Cap. 46 p. 1738).",
        "Metabolismo hepático extenso de primer paso (Cap. 46 p. 1737): usar con precaución y dosis bajas en insuficiencia hepática.",
        "Alivia la infertilidad por hiperprolactinemia permitiendo el embarazo (Cap. 46 p. 1737); suspender al confirmar embarazo salvo indicación por macroadenoma y evitar durante la lactancia (inhibe secreción de prolactina).",
        bib_extra="Cap. 46, pp. 1737-1738, 1756",
    ),
    _drug(
        "DRG-METIRAPONA",
        "Metirapona",
        "Metyrapone",
        "Metirapona",
        ["Metyrapone", "Metopirone"],
        "FAM-INHIBIDORES-ESTEROIDOGENESIS",
        "Inhibidor selectivo de CYP11B1 (11β-hidroxilasa) diagnóstico y anticortisol",
        "pp. 1905, 1908-1909",
        "high",
        [
            "Valoración diagnóstica de la integridad de todo el eje HPA en sospecha de insuficiencia suprarrenal secundaria (indicación aprobada por FDA; pp. 1905, 1908).",
            "Tratamiento médico del hipercorticalismo endógeno (síndrome de Cushing) y tratamiento complementario tras radiación hipofisaria (uso no autorizado por FDA; pp. 1905, 1909).",
        ],
        (
            "Inhibidor relativamente selectivo de CYP11B1 (11β-hidroxilasa) que bloquea la conversión "
            "de 11-desoxicortisol en cortisol, reduciendo el cortisol plasmático y desencadenando "
            "aumento compensatorio de ACTH y acumulación de precursores esteroideos (11-desoxicortisol, "
            "11-desoxicorticosterona y andrógenos suprarrenales; pp. 1905, 1908-1909)."
        ),
        "Administración oral con un bocadillo para reducir náuseas (prueba diagnóstica a medianoche o dosis divididas; p. 1905).",
        "Acción rápida que permite evaluación diagnóstica nocturna de 8 horas (p. 1905).",
        "No especificada numéricamente en Goodman 14e Cap. 50.",
        "Metabolismo hepático susceptible a inducción enzimática por fármacos inductores CYP (p. ej., difenilhidantoinato, barbitúricos, rifampicina).",
        "Eliminación urinaria de metabolitos glucuronidados.",
        (
            "Prueba diagnóstica de integridad del eje HPA (aprobada FDA): dosis única de 30 mg/kg VO "
            "(dosis máxima 3 g) con un bocadillo a medianoche, midiendo cortisol (<8 mcg/100 mL valida "
            "inhibición de CYP11B1) y 11-desoxicortisol (<7 mcg/100 mL sugiere alteración del eje HPA) "
            "a las 8:00 AM (p. 1905). Hipercorticalismo endógeno (uso off-label): hasta 4 g/día VO en "
            "monoterapia para inhibición máxima, o 500 a 750 mg VO 3 a 4 veces/día en combinación con "
            "otros inhibidores de la esteroidogénesis (pp. 1905, 1909)."
        ),
        "Goodman 14e",
        "Vigilar estrechamente presión arterial y potasio sérico en insuficiencia renal por acumulación de precursores mineralocorticoides (11-desoxicorticosterona; p. 1905).",
        "Precaución en hepatopatía grave (puede alterarse metabolismo y respuesta a prueba diagnóstica).",
        "Evitar salvo indicación endocrina imprescindible; riesgo de precipitar insuficiencia suprarrenal materna/fetal y virilización por exceso de andrógenos suprarrenales (pp. 1904-1905).",
    ),
    _drug(
        "DRG-OSILODROSTAT",
        "Osilodrostat",
        "Osilodrostat",
        "Osilodrostato",
        ["Osilodrostat", "Isturisa"],
        "FAM-INHIBIDORES-ESTEROIDOGENESIS",
        "Inhibidor oral selectivo no esteroideo de CYP11B1 y CYP11B2",
        "pp. 1905, 1911",
        "high",
        [
            "Tratamiento de la enfermedad de Cushing en adultos que no son elegibles para cirugía hipofisaria o presentan enfermedad persistente/recurrente (aprobado por FDA; p. 1905).",
        ],
        (
            "Inhibidor oral no esteroideo selectivo de CYP11B1 (11β-hidroxilasa) y CYP11B2 "
            "(aldosterona sintasa) que suprime de manera potente la síntesis terminal de cortisol "
            "(control mantenido en 86% vs 34% placebo en fase de retiro del estudio LINC-3; pp. 1905, 1911)."
        ),
        "Disponible por vía oral en comprimidos recubiertos (p. 1905).",
        "Permite administración oral cada 12 h (p. 1905).",
        "No especificada numéricamente en Goodman 14e Cap. 50.",
        "Biotransformación hepática múltiple; titulación individualizada guiada por cortisol urinario y tolerabilidad (p. 1905).",
        "Eliminación predominantemente metabólica.",
        (
            "Enfermedad de Cushing en adultos (aprobado FDA): dosis inicial 2 mg VO cada 12 h; "
            "titular en incrementos de 1 a 2 mg cada 12 h cada 2 semanas hasta lograr control "
            "satisfactorio del cortisol (dosis media eficaz en estudio clínico LINC-3: 5 mg cada 12 h; "
            "pp. 1905, 1911)."
        ),
        "Goodman 14e",
        "Vigilar potasio sérico, presión arterial y signos de insuficiencia suprarrenal (efectos frecuentes por hipocortisolismo y precursores suprarrenales; pp. 1904-1905).",
        "Precaución y ajuste de titulación más conservador en disfunción hepática moderada a grave.",
        "Evitar en embarazo y lactancia por riesgo de insuficiencia suprarrenal y desequilibrio de precursores hormonales (pp. 1904-1905).",
    ),
    _drug(
        "DRG-MITOTANO",
        "Mitotano",
        "Mitotane",
        "Mitotano",
        ["Mitotane", "o,p'-DDD", "Lysodren"],
        "FAM-INHIBIDORES-ESTEROIDOGENESIS",
        "Fármaco adrenolítico citotóxico suprarrenal (derivado o,p'-DDD)",
        "pp. 1906, 1909",
        "high",
        [
            "Tratamiento paliativo y adyuvante del carcinoma suprarrenocortical inoperable (beneficio sintomático en 30% a 50%; p. 1906; Cap. 70 p. 2570).",
            "Control del hipercortisolismo secundario a tumor suprarrenocortical o hiperplasia suprarrenal (Cap. 70 p. 2569).",
        ],
        (
            "Compuesto emparentado con DDT/DDD activado por enzimas CYP mitocondriales de la corteza "
            "suprarrenal a un cloruro de acilo altamente reactivo que se une covalentemente a proteínas "
            "celulares generando citólisis selectiva de células corticosuprarrenales normales y "
            "neoplásicas; además inhibe CYP11A1 reduciendo la esteroidogénesis (pp. 1906, 1909; Cap. 70 p. 2569)."
        ),
        "Alrededor de 40% de una dosis oral se absorbe en el tubo digestivo (Cap. 70 p. 2570).",
        "Extremadamente prolongada por acumulación masiva en tejido adiposo: concentraciones plasmáticas medibles 6 a 9 semanas después de suspender el tratamiento (Cap. 70 p. 2570).",
        "Alta afinidad lipofílica con almacenamiento predominante en tejido adiposo (Cap. 70 p. 2570).",
        "Activación metabólica por CYP mitocondriales suprarrenales y biotransformación hepática a metabolito hidrosoluble; acelera el metabolismo de glucocorticoides de sustitución exigiendo dosis más altas de lo habitual (p. 1906; Cap. 70 p. 2570).",
        "~60% de una dosis oral se excreta sin cambios en heces y ~25% como metabolito hidrosoluble en orina (Cap. 70 p. 2570).",
        (
            "Carcinoma suprarrenocortical inoperable en adultos: dosis iniciales de 2 a 6 g/día VO "
            "divididas en 3 o 4 tomas; dosis máxima tolerada hasta 16 g/día (continuar al menos 3 meses "
            "para evaluar eficacia; inicio de acción tarda semanas a meses; p. 1906; Cap. 70 p. 2570). "
            "La insuficiencia suprarrenal primaria es una consecuencia esperada y exige sustitución "
            "glucocorticoide en dosis más altas de lo habitual (p. 1906)."
        ),
        "Goodman 14e",
        "Precaución en insuficiencia renal (25% se excreta como metabolito hidrosoluble urinario); monitorizar toxicidad neurológica y función suprarrenal (Cap. 70 p. 2570).",
        "Usar con extrema precaución en hepatopatía por metabolismo hepático y riesgo de acumulación tóxica prolongada durante semanas tras suspender (Cap. 70 p. 2570).",
        "Evitar en embarazo y lactancia: agente citotóxico lipofílico con persistencia plasmática de 6 a 9 semanas tras suspensión y destrucción corticosuprarrenal (p. 1906; Cap. 70 p. 2570).",
        bib_extra="Cap. 70, pp. 2569-2570",
    ),
    _drug(
        "DRG-MIFEPRISTONA",
        "Mifepristona",
        "Mifepristone",
        "Mifepristona",
        ["Mifepristone", "RU-486", "RU486", "Korlym"],
        "FAM-ANTAGONISTAS-RECEPTOR-GLUCOCORTICOIDES",
        "Antagonista de alta afinidad de receptores de glucocorticoides (GR) y progesterona (PR)",
        "pp. 1906, 1910",
        "high",
        [
            "Control de la hiperglucemia secundaria al síndrome de Cushing endógeno en adultos con diabetes mellitus tipo 2 (indicación aprobada por FDA; p. 1906).",
            "Tratamiento del síndrome de Cushing endógeno inoperable o resistente a otros fármacos (uso off-label en dosis de 300 a 1 200 mg/día; pp. 1906, 1910).",
            "Interrupción temprana del embarazo en dosis más bajas por su potente actividad antiprogestágena (referencia Cap. 48 pp. 1817-1818; p. 1910).",
        ],
        (
            "Antagonista competitivo de alta afinidad del receptor de glucocorticoides (IC50 ~2.2 nM) "
            "y antagonista aún más potente del receptor de progesterona (IC50 ~0.025 nM); al bloquear "
            "los efectos periféricos e hipofisarios del cortisol suprime la retroalimentación negativa "
            "elevando paradójicamente ACTH, cortisol, 11-desoxicortisol y andrógenos suprarrenales "
            "(pp. 1906, 1910; Cap. 48 pp. 1817-1818)."
        ),
        "Administración oral con absorción sistémica en una dosis diaria (pp. 1906, 1910).",
        "Permite dosificación oral una vez al día (p. 1906).",
        "No especificada numéricamente en Goodman 14e Cap. 50.",
        "Biotransformación hepática predominante (vía CYP3A4).",
        "Eliminación predominantemente metabólica/fecal.",
        (
            "Hiperglucemia en síndrome de Cushing endógeno con diabetes tipo 2 (aprobado FDA): dosis "
            "habitual 300 mg VO una vez al día; rango terapéutico en hipercorticalismo inoperable "
            "resistente de 300 a 1 200 mg/día VO (ajustar según mejoría clínica y reducción de "
            "hiperglucemia, NO según cortisol sérico porque se eleva paradójicamente; pp. 1906, 1910)."
        ),
        "Goodman 14e",
        "Vigilar estrechamente presión arterial y potasio sérico en insuficiencia renal o cardiopatía por activación excesiva de MR debida al aumento de cortisol y 11-desoxicortisol (p. 1906).",
        "Precaución en insuficiencia hepática por metabolismo hepático predominante.",
        "ESTRICTAMENTE CONTRAINDICADA en el embarazo para indicaciones endocrinas/Cushing: potente antiprogestágeno (IC50 ~0.025 nM) abortivo utilizado para interrupción temprana del embarazo (pp. 1906, 1910; Cap. 48 pp. 1817-1818).",
        bib_extra="Cap. 48, pp. 1817-1818",
    ),
    # ------------------------------------------------------------------
    # 13..14: NULL numeric adult dose in Goodman 14e -> openFDA Rx label
    #         (dosing_source = "FDA label", exact set_id + date)
    # ------------------------------------------------------------------
    _drug(
        "DRG-CORTICOTROPINA",
        "Corticotropina",
        "Corticotropin",
        "Corticotropina",
        ["ACTH", "Hormona adrenocorticotrópica", "Repository corticotropin", "Acthar Gel"],
        "FAM-PEPTIDOS-EJE-HPA",
        "Hormona peptídica adenohipofisaria (ACTH de 39 aminoácidos)",
        "pp. 1874, 1876-1882",
        "medium",
        [
            "Espasmos infantiles (síndrome de West): tratamiento principal en lactantes/niños pequeños mediante gel inyectable IM (p. 1882).",
            "Exacerbaciones agudas de esclerosis múltiple y enfermedades inflamatorias/autoinmunitarias seleccionadas en adultos cuando los corticoesteroides no son opción (menos predecible que corticoesteroides sintéticos; pp. 1881-1882).",
        ],
        (
            "Péptido hipofisario de 39 aminoácidos derivado de la proopiomelanocortina (POMC) que "
            "se une al receptor MC2R (vía Gs-AMPc-PKA) en la corteza suprarrenal para estimular la "
            "biosíntesis de novo de cortisol, aldosterona y andrógenos suprarrenales (DHEA); en "
            "espasmos infantiles puede ejercer además supresión directa de CRH en el SNC (pp. 1876-1882)."
        ),
        "Absorción parenteral fácil (gel inyectable IM o SC de depósito); inactiva por vía oral (p. 1882).",
        "t1/2 plasmática ~15 min tras administración IV por rápida hidrólisis enzimática; prolongada en gel inyectable de depósito IM/SC (p. 1882).",
        "No clínicamente limitante en péptido circulante (hidrólisis enzimática rápida; p. 1882).",
        "Rápida hidrólisis enzimática proteolítica en circulación (p. 1882).",
        "Degradación proteolítica sistémica (p. 1882).",
        (
            "Goodman 14e p. 1882 describe formulación en gel inyectable IM/SC medida en unidades sin "
            "fijar esquema numérico adulto; esquema oficial en adultos [FDA label: Acthar Gel "
            "(repository corticotropin), setid 7b48ddec-e815-45f4-9ca0-5c0daaf56f30, eff. 2026-12-09]: "
            "exacerbaciones agudas de esclerosis múltiple 80 a 120 unidades IM o SC diarias durante "
            "2 a 3 semanas (considerar reducción gradual); otros trastornos en adultos 40 a 80 unidades "
            "IM o SC cada 24 a 72 horas individualizando según respuesta clínica y reduciendo gradualmente."
        ),
        "FDA label",
        "Precaución en enfermedad renal, hipertensión e insuficiencia cardiaca: la ACTH estimula agudamente mineralocorticoides causando retención de sal y agua e hipopotasemia (pp. 1882, 1896).",
        "Vigilar efectos metabólicos y retención hidrosalina en cirrosis/hepatopatía (pp. 1882, 1896).",
        "Evitar uso innecesario en embarazo por sobreestimulación de cortisol, mineralocorticoides y andrógenos suprarrenales (riesgo de virilización y supresión suprarrenal neonatal; pp. 1882, 1897).",
        bib_extra="FDA label (Acthar Gel, setid 7b48ddec-e815-45f4-9ca0-5c0daaf56f30, eff. 2026-12-09)",
    ),
    _drug(
        "DRG-LEVOKETOCONAZOL",
        "Levoketoconazol",
        "Levoketoconazole",
        "Levoketoconazol",
        ["Levoketoconazole", "2S,4R-ketoconazol", "Recorlev"],
        "FAM-INHIBIDORES-ESTEROIDOGENESIS",
        "Inhibidor enzimático de la esteroidogénesis (enantiómero 2S,4R del ketoconazol)",
        "pp. 1905, 1910",
        "high",
        [
            "Tratamiento del síndrome de Cushing endógeno en adultos en quienes la cirugía no es opción o no ha sido curativa (control exitoso en 36% en estudio fase 3 SONICS; p. 1905).",
        ],
        (
            "Enantiómero 2S,4R purificado del ketoconazol responsable de la mayor parte de la actividad "
            "inhibidora sobre enzimas P450 esteroidógenas (CYP11A1, CYP17A1, CYP11B1), reduciendo la "
            "biosíntesis suprarrenal de cortisol; conserva inhibición potente de CYP3A4 y P-gp (p. 1905)."
        ),
        "Administración oral en comprimidos (con o sin alimentos; p. 1905).",
        "Dosificación oral cada 12 h (p. 1905).",
        "Alta unión a proteínas plasmáticas (enantiómero de ketoconazol).",
        "Metabolismo hepático extenso e inhibidor potente de CYP3A4 y glucoproteína P (riesgo de interacciones graves y lesión hepática; p. 1905).",
        "Eliminación predominantemente metabólica/hepatobiliar.",
        (
            "Goodman 14e p. 1905 cita únicamente la dosis media del estudio clínico fase 3 SONICS "
            "(300 mg dos veces al día) sin esquema de inicio/titulación; posología adulta oficial "
            "[FDA label: Recorlev (levoketoconazole), setid d4c5fead-bc4a-fb02-e053-2a95a90ae4fc, "
            "eff. 2026-03-10]: iniciar con 150 mg VO cada 12 h (con o sin alimentos), titular en "
            "incrementos de 150 mg/día no más frecuente que cada 2 a 3 semanas según cortisol libre "
            "urinario de 24 h y tolerabilidad; dosis máxima recomendada 1 200 mg/día (600 mg cada 12 h). "
            "Obtener hepatograma, ECG basal y corregir hipopotasemia/hipomagnesemia antes de iniciar."
        ),
        "FDA label",
        "Vigilar electrolitos (K+, Mg2+) antes y durante el tratamiento para prevenir prolongación QT; sin ajuste directo por TFG leve.",
        "CONTRAINDICADO / evitar en disfunción hepática significativa: comparte el potencial del ketoconazol de causar disfunción y lesión hepática grave; monitorizar transaminasas y bilirrubina basales y seriadas (p. 1905).",
        "Evitar en embarazo y lactancia por inhibición de esteroidogénesis suprarrenal y gonadal (p. 1905).",
        bib_extra="FDA label (Recorlev, setid d4c5fead-bc4a-fb02-e053-2a95a90ae4fc, eff. 2026-03-10)",
        pk_classifier_families=["FAM-INHIBIDORES-CYP3A4"],
    ),
    # ------------------------------------------------------------------
    # 15: NULL numeric adult dose in Goodman 14e -> DailyMed SPL
    #     (dosing_source = "DailyMed", exact set_id + date)
    # ------------------------------------------------------------------
    _drug(
        "DRG-CORTICORRELINA",
        "Corticorrelina",
        "Corticorelin",
        "Corticorrelina",
        ["Corticorelin", "Corticorelin ovine triflutate", "CRH ovina", "Acthrel"],
        "FAM-PEPTIDOS-EJE-HPA",
        "Péptido sintético análogo de hormona liberadora de corticotropina (CRH ovina)",
        "pp. 1881-1882, 1901, 1909",
        "low",
        [
            "Prueba diagnóstica de estimulación con CRH (sola o durante muestreo del seno petroso inferior) para diferenciar enfermedad de Cushing hipofisaria de síndrome de ACTH ectópica (pp. 1882, 1901, 1909).",
            "Prueba de estimulación con CRH tras supresión con dexametasona para distinguir síndrome de Cushing verdadero de seudosíndrome de Cushing (p. 1882).",
            "Edema cerebral peritumoral posoperatorio (uso no indicado; p. 1909).",
        ],
        (
            "Análogo sintético de la hormona liberadora de corticotropina (CRH ovina) que se une a "
            "receptores de membrana CRH en células corticotrofas de la adenohipófisis activando la "
            "vía Gs-adenilil ciclasa-AMPc para estimular la síntesis y secreción de ACTH hipofisaria "
            "(sin estimular fuentes ectópicas de ACTH; pp. 1881-1882, 1909)."
        ),
        "Administración intravenosa diagnóstica exclusivamente tras reconstitución del liofilizado (pp. 1882, 1909).",
        "Respuesta máxima de ACTH plasmática en 15-60 min y de cortisol en 30-120 min (elevación sostenida hasta 2 h).",
        "Unión a proteína fijadora de CRH / degradación proteolítica plasmática.",
        "Hidrólisis enzimática peptídica sistémica.",
        "Degradación proteolítica a fragmentos peptídicos inactivos.",
        (
            "Goodman 14e pp. 1882, 1909 describe el uso diagnóstico de la CRH ovina sin fijar cifra "
            "posológica adulta; dosis adulta oficial [DailyMed: ACTHREL (corticorelin ovine triflutate) "
            "lyophilized powder for IV injection, setid 3c39dcea-d8f7-8594-01e6-24e8d6fa4d2f, "
            "pub. 2021-12-06]: dosis intravenosa única de 1 mcg/kg para evaluación de la función "
            "corticotropa hipofisaria (no se recomiendan dosis >1 mcg/kg)."
        ),
        "DailyMed",
        "No requiere ajuste específico en dosis diagnóstica única IV (degradación peptídica).",
        "No requiere ajuste específico en dosis diagnóstica única IV.",
        "Uso diagnóstico restringido en embarazo a escenarios indispensables donde el beneficio diagnóstico supere el riesgo potencial sobre el eje HPA materno-fetal (p. 1882).",
        bib_extra="DailyMed (ACTHREL, setid 3c39dcea-d8f7-8594-01e6-24e8d6fa4d2f, pub. 2021-12-06)",
    ),
    # ------------------------------------------------------------------
    # 16..17: Explicitly blocked in NULL (guardia_adult_dosing = None,
    #         dosing_source = None) — dose gate intact!
    # ------------------------------------------------------------------
    _drug(
        "DRG-RELACORILANT",
        "Relacorilant",
        "Relacorilant",
        "Relacorilante",
        ["Relacorilant", "CORT125134"],
        "FAM-ANTAGONISTAS-RECEPTOR-GLUCOCORTICOIDES",
        "Antagonista selectivo oral del receptor de glucocorticoides (en desarrollo endocrino)",
        "p. 1906",
        "low",
        [
            "En estudio clínico para síndrome de Cushing endógeno y carcinoma corticosuprarrenal (p. 1906; sin aprobación ni pauta endocrina establecida en CH-50).",
        ],
        (
            "Antagonista oral selectivo de alta afinidad del receptor de glucocorticoides (GR) que, "
            "a diferencia de la mifepristona, carece de afinidad apreciable por el receptor de "
            "progesterona (PR), por lo que no produce efectos antiprogestágenos (p. 1906)."
        ),
        "Disponible por vía oral (en investigación endocrina; p. 1906).",
        "No especificada en Goodman 14e Cap. 50.",
        "No especificada en Goodman 14e Cap. 50.",
        "No especificada en Goodman 14e Cap. 50.",
        "No especificada en Goodman 14e Cap. 50.",
        None,
        None,
        "Sin datos posológicos ni ajuste renal establecidos en Goodman 14e Cap. 50; bloqueado en dose gate (indicación endocrina de Cushing/carcinoma suprarrenal en fase de estudio clínico, p. 1906).",
        "Sin datos de ajuste hepático en Goodman 14e Cap. 50; bloqueado en dose gate.",
        "Sin datos clínicos de seguridad en embarazo/lactancia en Goodman 14e Cap. 50 (carece de afinidad por PR a diferencia de mifepristona, p. 1906); bloqueado en dose gate.",
    ),
    _drug(
        "DRG-MIRICORILANT",
        "Miricorilant",
        "Miricorilant",
        "Miricorilante",
        ["Miricorilant", "CORT118335"],
        "FAM-ANTAGONISTAS-RECEPTOR-GLUCOCORTICOIDES",
        "Antagonista/modulador dual de GR y MR en desarrollo clínico",
        "p. 1906",
        "low",
        [
            "En desarrollo clínico para esteatohepatitis no alcohólica y aumento de peso inducido por antipsicóticos (p. 1906; no aprobado).",
        ],
        (
            "Antagonista/modulador selectivo de alta afinidad del receptor de glucocorticoides (GR) "
            "que posee además actividad antagonista significativa del receptor de mineralocorticoides "
            "(MR; p. 1906)."
        ),
        "En investigación clínica; no especificada en Goodman 14e Cap. 50.",
        "No especificada en Goodman 14e Cap. 50.",
        "No especificada en Goodman 14e Cap. 50.",
        "No especificada en Goodman 14e Cap. 50.",
        "No especificada en Goodman 14e Cap. 50.",
        None,
        None,
        "Sin datos posológicos ni de ajuste renal en Goodman 14e Cap. 50; 0 etiquetas en openFDA/DailyMed (bloqueado en dose gate).",
        "Sin datos de ajuste hepático en Goodman 14e Cap. 50; 0 etiquetas en openFDA/DailyMed (bloqueado en dose gate).",
        "Sin datos de seguridad en embarazo o lactancia en Goodman 14e Cap. 50; 0 etiquetas en openFDA/DailyMed (bloqueado en dose gate).",
    ),
]
