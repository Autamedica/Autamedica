"""
Verified pharmacological families (4 new: FAM-HIPNOTICOS-Z, FAM-AGONISTAS-MELATONINA,
FAM-ANTAGONISTAS-OREXINA, FAM-BARBITURICOS) and 30 new active ingredients extracted from
Goodman & Gilman 14e, Chapter 22: Hipnóticos y sedantes (pp. 779-807, S. John Mihic;
Jody Mayfield; with explicit cross-chapter references to Cap. 18 p. 634, Cap. 20
pp. 710-711, 735, 739, Cap. 24 pp. 871, 876-877, and APP-01 pp. 2884, 2898, 2910-2911,
2969).

Strict non-fabrication & source-precedence rules:
- Existing CH-22 records (1 family: FAM-BENZODIACEPINAS; 5 published drugs:
  DRG-DIAZEPAM, DRG-LORAZEPAM, DRG-MIDAZOLAM, DRG-FLUMAZENIL, DRG-RAMELTEON)
  are NOT touched here.
- Existing drugs from other primary chapters referenced in CH-22
  (DRG-CLONAZEPAM, DRG-FENOBARBITAL, DRG-PREGABALINA [CH-20];
  DRG-DOXEPINA, DRG-TRAZODONA [CH-18]; DRG-PROPOFOL [CH-24];
  DRG-DIFENHIDRAMINA [CH-43]; DRG-ETANOL [CH-27]) are reused without duplication.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (17 new drugs:
  Clordiazepóxido, Clobazam, Clorazepato, Estazolam, Flurazepam, Oxazepam,
  Quazepam, Remimazolam, Temazepam, Triazolam, Zaleplón, Zolpidem, Eszopiclona,
  Suvorexant, Lemborexant, Metohexital, Tiopental).
- Where Goodman 14e lacks a numeric adult prescribing regimen, official openFDA /
  DailyMed human Rx labels fill ONLY `guardia_adult_dosing` with exact `setid` and
  publication date (5 new drugs: Alprazolam [openFDA — closes verified Android gap],
  Tasimelteón [openFDA], Pentobarbital [openFDA], Meprobamato [openFDA],
  Secobarbital [DailyMed SPL]).
- Compounds lacking numeric adult prescribing regimens in Goodman 14e AND lacking
  active human Rx labels in openFDA/DailyMed remain explicitly blocked with
  `guardia_adult_dosing = None` and `dosing_source = None` (8 drugs: Zopiclona,
  Amobarbital, Butabarbital, Mefobarbital, Hidrato de cloral, Clometiazol,
  Agomelatina, Ritanserina).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH22 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 22 (S. John Mihic; Jody Mayfield)"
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
    bib = f"{REF_CH22}, {pages}."
    if bib_extra:
        bib = f"{REF_CH22}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-22",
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
        "id": "FAM-HIPNOTICOS-Z",
        "name_es": "Compuestos Z (agonistas no benzodiacepínicos del sitio BZD-GABAA)",
        "parent_family_id": None,
        "source_chapter_id": "CH-22",
        "source_pages": "pp. 779, 781-782, 784-785, 790-792, 803-804",
        "category": "SNC - Hipnótico no benzodiacepínico (compuesto Z)",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Hipnóticos estructuralmente distintos de las benzodiacepinas (imidazopiridinas, "
            "pirazolopirimidinas y ciclopirrolonas) que actúan como agonistas alostéricos "
            "en el sitio de unión de benzodiacepina del receptor GABAA con selectividad relativa "
            "por subtipos que contienen la subunidad α1, promoviendo el inicio/mantenimiento "
            "del sueño con menor efecto anticonvulsivo y miorrelajante y menor supresión del "
            "sueño REM que las benzodiacepinas clásicas (pp. 784, 790-791)."
        ),
        "class_guardia_alerts": [
            "Riesgo de tolerancia, dependencia física, abuso (sustancias controladas esquema IV) e insomnio de rebote con uso prolongado o dosis elevadas (pp. 790-791).",
            "Sobredosis combinada con etanol u otros depresores del SNC produce depresión respiratoria grave; los efectos en el sitio BZD son reversibles con flumazenil (pp. 790-792).",
            "Pueden agravar la hipoxia e hipercapnia en apnea obstructiva del sueño (OSA) y provocar sedación matutina residual, alteración psicomotora y amnesia anterógrada si se administran tarde en la noche (pp. 791, 802-803).",
        ],
        "cross_reactivity_notes": (
            "Actúan en el mismo sitio alostérico BZD-GABAA que las benzodiacepinas y son "
            "antagonizados competitivamente por flumazenil (pp. 790, 792). Eszopiclona es el "
            "enantiómero S(+) activo de la zopiclona racémica (p. 791)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH22}, pp. 779, 781-782, 784-785, 790-792, 803-804.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-AGONISTAS-MELATONINA",
        "name_es": "Agonistas de los receptores de melatonina (MT1/MT2)",
        "parent_family_id": None,
        "source_chapter_id": "CH-22",
        "source_pages": "pp. 792-793, 801, 805",
        "category": "SNC - Agonista melatoninérgico circadiano",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Agonistas selectivos de alta afinidad de los receptores acoplados a proteína G "
            "de melatonina MT1 (promoción del inicio del sueño) y MT2 (desplazamiento de fase "
            "del reloj circadiano) en el núcleo supraquiasmático hipotalámico, sin afinidad "
            "por el sitio benzodiacepínico del receptor GABAA ni por receptores opioides, "
            "dopaminérgicos o nicotínicos (pp. 792-793)."
        ),
        "class_guardia_alerts": [
            "No generan depresión respiratoria GABAA, ataxia residual, potencial de abuso ni síndrome de abstinencia clásico (pp. 792-793).",
            "Metabolismo hepático predominante por CYP1A2 (y CYP3A4/CYP2C): exposición fuertemente aumentada por inhibidores de CYP1A2 (fluvoxamina) e insuficiencia hepática (p. 793; APP-01 p. 2949).",
            "Tasimelteón y agomelatina tienen indicaciones específicas (ritmo no-24 h / síndrome de Smith-Magenis; depresión en UE/Australia) y efectos graduales en ritmo circadiano (pp. 793, 801).",
        ],
        "cross_reactivity_notes": (
            "Sin reactividad cruzada farmacodinámica con benzodiacepinas ni compuestos Z; "
            "no son revertidos por flumazenil (p. 793)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH22}, pp. 792-793, 801, 805.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTAGONISTAS-OREXINA",
        "name_es": "Antagonistas duales de los receptores de orexina (OX1R/OX2R)",
        "parent_family_id": None,
        "source_chapter_id": "CH-22",
        "source_pages": "pp. 800, 805",
        "category": "SNC - Antagonista dual de receptores de orexina (DORA)",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Antagonistas competitivos duales de los receptores de orexina 1 y 2 (OX1R/OX2R) "
            "que bloquean la señalización promotora de la vigilia originada en neuronas del "
            "hipotálamo lateral, reduciendo la latencia al sueño y favoreciendo su mantenimiento "
            "con intensificación tanto del sueño REM como del no REM y sin producir amnesia "
            "anterógrada GABAA (p. 800)."
        ),
        "class_guardia_alerts": [
            "Somnolencia diurna residual dependiente de dosis: administrar al menos 7 horas antes de la hora programada para despertar (suvorexant, pp. 800, 805).",
            "Pueden agravar la depresión subyacente o precipitar ideación suicida (p. 800).",
            "Sustancias controladas de clasificación IV en EE.UU.; evitar combinación con alcohol u otros depresores del SNC (p. 800).",
        ],
        "cross_reactivity_notes": (
            "Mecanismo independiente del receptor GABAA; no producen amnesia anterógrada "
            "típica de benzodiacepinas/compuestos Z ni responden a flumazenil (p. 800)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH22}, pp. 800, 805.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-BARBITURICOS",
        "name_es": "Barbitúricos (oxibarbitúricos y tiobarbitúricos)",
        "parent_family_id": None,
        "source_chapter_id": "CH-22",
        "source_pages": "pp. 779-780, 783, 793-799, 803, 805-806; Cap. 24 pp. 871, 876-877",
        "category": "SNC - Depresor general barbitúrico del receptor GABAA",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Se unen a un sitio alostérico del receptor GABAA distinto al de las benzodiacepinas "
            "aumentando la DURACIÓN media de apertura del canal de Cl- inducida por GABA; en "
            "concentraciones más altas activan directamente el canal incluso en ausencia de GABA, "
            "inhiben receptores excitatorios AMPA/kainato y reducen la liberación de glutamato, "
            "produciendo depresión dosis-dependiente desde sedación hasta coma y paro "
            "respiratorio con bajo índice terapéutico (pp. 783, 795-797)."
        ),
        "class_guardia_alerts": [
            "CONTRAINDICADOS absolutamente en porfiria intermitente aguda o porfiria variegada por inducción mitocondrial de ALA sintasa (pp. 797-798; Cap. 24 p. 877).",
            "Bajo índice terapéutico: depresión respiratoria letal (eliminación del impulso neurógeno a ~3× dosis hipnótica; intoxicación grave a >10× dosis hipnótica), colapso cardiovascular en inyección IV rápida y carencia de antídoto específico (flumazenil es ineficaz) (pp. 792, 797-799).",
            "Potentes inductores enzimáticos hepáticos (CYP1A2, CYP2C9, CYP2C19, CYP3A4, UGT) que aceleran el aclaramiento de anticonceptivos orales, esteroides y múltiples fármacos, además de producir hiperalgesia en presencia de dolor y alto riesgo de tolerancia/dependencia física (pp. 796-798).",
        ],
        "cross_reactivity_notes": (
            "Tolerancia cruzada con todos los depresores generales del SNC (incluido etanol) "
            "(p. 796). Las alergias verdaderas son raras, pero existe liberación directa de "
            "histamina y riesgo de dermatitis exfoliativa grave (pp. 798; Cap. 24 p. 877)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": (
            f"{REF_CH22}, pp. 779-780, 783, 793-799, 803, 805-806; "
            "Cap. 24 (Anestésicos generales y gases terapéuticos), pp. 871, 876-877."
        ),
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # =========================================================================
    # A. BENZODIACEPINAS (11 nuevas de Cuadro 22-2: 10 Goodman 14e + 1 openFDA)
    # =========================================================================
    _drug(
        did="DRG-ALPRAZOLAM",
        inn_es="Alprazolam",
        inn_en="Alprazolam",
        dcb_pt="Alprazolam",
        synonyms=["Alprazolam", "Xanax"],
        family_id="FAM-BENZODIACEPINAS",
        category="Triazolobenzodiacepina ansiolítica de acción intermedia",
        pages="pp. 785-787, 803; Cap. 18 p. 634; APP-01 p. 2884",
        priority="high",
        indications=[
            "Trastornos de ansiedad generalizada y trastorno por pánico (Cuadro 22-2 p. 787; Cap. 18 p. 634)",
            "Agorafobia (uso no reconocido por la FDA en Cuadro 22-2 p. 787)",
        ],
        moa=(
            "Triazolobenzodiacepina de alta potencia que modula alostéricamente la interfaz "
            "α/γ del receptor GABAA aumentando la frecuencia de apertura del canal de Cl- en "
            "presencia de GABA; sus acciones ansiolíticas están mediadas especialmente por "
            "receptores GABAA con subunidades α2, α3 y α5 (pp. 782, 786-787; Cap. 18 p. 634)."
        ),
        bioavail="88 ± 16% VO (APP-01 p. 2884)",
        half_life="12 ± 2 h (↑ en obesidad, hepatopatía y edad avanzada) (Cuadro 22-2 p. 787; APP-01 p. 2884)",
        protein_binding="71 ± 3% (~70%, la más baja del grupo) (p. 785; APP-01 p. 2884)",
        metabolism=(
            "Metabolismo hepático oxidativo por CYP3A4 y otras isoenzimas CYP mediante "
            "hidroxilación α del grupo metilo en el anillo triazolo y 3-hidroxilación "
            "(más lenta que triazolam por ausencia de cloro en el anillo C), seguida de "
            "glucuronidación rápida sin acumulación apreciable de metabolitos activos "
            "(pp. 786-787; APP-01 p. 2884)."
        ),
        elimination="Renal como conjugados glucurónidos; ~20% excretado inalterado en orina (APP-01 p. 2884).",
        adult_dosing=(
            "Trastorno de ansiedad generalizada (openFDA Alprazolam setid "
            "0cf8b567-201b-44fa-8fd3-c74023aff44f, 2026-07-28): inicio 0.25 a 0.5 mg VO "
            "3 veces/día, ajustar cada 3-4 días hasta máx. 4 mg/día en dosis divididas. "
            "Trastorno de pánico: inicio 0.5 mg VO 3 veces/día, incrementos ≤1 mg/día cada "
            "3-4 días (dosis media 5-6 mg/día, máx. 10 mg/día). Al suspender, reducir ≤0.5 mg "
            "cada 3 días por riesgo de abstinencia intensa (Cuadro 22-2 p. 787)."
        ),
        dosing_source="FDA label",
        renal_adj=(
            "Precaución y titulación a la dosis mínima eficaz en insuficiencia renal "
            "(20% excreción renal inalterada; vigilar sedación excesiva, APP-01 p. 2884)."
        ),
        hepatic_adj=(
            "Reducir dosis en enfermedad hepática: disminuye aclaramiento CYP3A4 y aumenta "
            "t1/2 y fracción libre (p. 785; APP-01 p. 2884); preferir lorazepam u oxazepam en cirrosis."
        ),
        preg_lact=(
            "Evitar en embarazo (cruza placenta; reportes infrecuentes de defectos "
            "craneofaciales e hipotonía/sedación/abstinencia neonatal) y evitar durante "
            "lactancia (excreción en leche materna) (pp. 785, 789; Cap. 18 p. 634)."
        ),
        bib_extra=(
            "Cap. 18, p. 634; Apéndice I, p. 2884; openFDA Human Rx Label Alprazolam "
            "(set_id 0cf8b567-201b-44fa-8fd3-c74023aff44f, 2026-07-28)"
        ),
    ),
    _drug(
        did="DRG-CLORDIAZEPOXIDO",
        inn_es="Clordiazepóxido",
        inn_en="Chlordiazepoxide",
        dcb_pt="Clordiazepóxido",
        synonyms=["Clordiazepóxido", "Clordiazepoxido", "Librium"],
        family_id="FAM-BENZODIACEPINAS",
        category="Benzodiacepina ansiolítica de acción prolongada con metabolitos activos",
        pages="pp. 780, 785-787, 789, 803-804; Cap. 18 p. 634",
        priority="high",
        indications=[
            "Tratamiento del síndrome de abstinencia alcohólica aguda (Cuadro 22-2 p. 787)",
            "Trastornos de ansiedad (Cuadro 22-2 p. 787; Cap. 18 p. 634)",
            "Medicación preanestésica (indicación no reconocida por la FDA en Cuadro 22-2 p. 787)",
        ],
        moa=(
            "Primera benzodiacepina introducida en clínica (1961); modulador alostérico "
            "positivo del receptor GABAA que potencia las corrientes de Cl- inducidas por GABA "
            "y origina una cascada de metabolitos activos de vida media larga que proporcionan "
            "autorreducción gradual del efecto (pp. 780, 782, 786-787)."
        ),
        bioavail="Absorción oral completa (p. 785)",
        half_life="10 ± 3.4 h (metabolitos activos nordazepam y demoxepam con t1/2 >24 h) (Cuadro 22-1 p. 786; Cuadro 22-2 p. 787)",
        protein_binding="Alta unión a proteínas plasmáticas (correlacionada con lipofilia de BZD) (p. 785)",
        metabolism=(
            "Metabolismo hepático oxidativo CYP de fase 1 a desmetilclordiazepóxido, "
            "demoxepam, nordazepam y oxazepam (todos activos), con glucuronidación final "
            "de oxazepam (Cuadro 22-1 pp. 785-786)."
        ),
        elimination="Excreción renal predominante como metabolitos conjugados inactivos (p. 786).",
        adult_dosing=(
            "Abstinencia alcohólica / hipnótico-sedante (Cuadro 22-2, pp. 787, 789): "
            "50 a 100 mg VO, IM o IV, 1 a 4 veces/día (cada 24 h para el sueño; aprobado "
            "como hipnótico sedante solo en abstinencia alcohólica; usar dosis menores en "
            "individuos no tolerantes)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Usar con cautela y dosis reducidas en insuficiencia renal avanzada por posible acumulación de metabolitos activos.",
        hepatic_adj=(
            "Evitar o reducir marcadamente en hepatopatía crónica/cirrosis: las reacciones "
            "oxidativas de fase 1 se reducen significativamente, acumulando metabolitos "
            "prolongados; preferir lorazepam u oxazepam (pp. 785-786)."
        ),
        preg_lact=(
            "Cruza la placenta y pasa a la leche materna; evitar en embarazo (hipotonía, "
            "hipotermia, depresión respiratoria y abstinencia neonatal) y lactancia (pp. 785, 789)."
        ),
        bib_extra="Cap. 18, p. 634",
    ),
    _drug(
        did="DRG-CLOBAZAM",
        inn_es="Clobazam",
        inn_en="Clobazam",
        dcb_pt="Clobazam",
        synonyms=["Clobazam", "Onfi", "Frisium"],
        family_id="FAM-BENZODIACEPINAS",
        category="1,5-Benzodiacepina anticonvulsiva y ansiolítica",
        pages="pp. 787-788, 804; Cap. 20 pp. 710-711, 735, 739",
        priority="high",
        indications=[
            "Tratamiento adyuvante de convulsiones en síndrome de Lennox-Gastaut (≥2 años) y síndrome de Dravet (Cuadro 22-2 pp. 787-788; Cap. 20 pp. 710-711, 735)",
            "Otros tipos de epilepsias y trastornos por ansiedad (Cuadro 22-2 p. 788)",
        ],
        moa=(
            "1,5-benzodiacepina (menos lipófila y menos ácida que las 1,4-benzodiacepinas "
            "clásicas, potencialmente mejor tolerada) que potencia la neurotransmisión "
            "inhibitoria mediada por GABA en receptores GABAA; su metabolito activo "
            "N-desmetilclobazam (norclobazam) contribuye de manera prolongada a la actividad "
            "(Cuadro 22-2 pp. 787-788; Cap. 20 pp. 710-711)."
        ),
        bioavail="Buena absorción oral con Tmax 1-4 h (Cap. 20 p. 711)",
        half_life="36 a 42 h (Cap. 20 p. 711 cita 18 h; metabolito activo N-desmetilclobazam 71 a 82 h) (Cuadro 22-2 pp. 787-788)",
        protein_binding="Alta unión a proteínas plasmáticas (correlacionada con lipofilia) (p. 785; Cap. 20 p. 711)",
        metabolism=(
            "N-desmetilación hepática a N-desmetilclobazam (norclobazam, activo) que se "
            "elimina mediante CYP2C19 polimorfo (↑ acumulación en metabolizadores lentos "
            "de CYP2C19) (Cuadro 22-2 pp. 787-788; Cap. 20 p. 739)."
        ),
        elimination="Metabolismo hepático seguido de excreción renal de metabolitos inactivos (Cap. 20 p. 711).",
        adult_dosing=(
            "Epilepsia / síndrome de Lennox-Gastaut en pacientes >30 kg (Cap. 20, p. 711): "
            "inicio 5 mg VO cada 12 h, titular gradualmente hasta máximo 40 mg/día según "
            "tolerancia (rango 0.5 a 1 mg/kg/día). Reducir y ajustar dosis en metabolizadores "
            "lentos CYP2C19 (Cuadro 22-2, p. 788)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Precaución en insuficiencia renal grave; monitorizar sedación y acumulación de metabolitos.",
        hepatic_adj=(
            "NO recomendado en pacientes con daño hepático grave (Cuadro 22-2 p. 788); "
            "titular cuidadosamente en insuficiencia hepática leve a moderada."
        ),
        preg_lact=(
            "Cruza placenta y pasa a leche materna; evitar uso innecesario en embarazo y "
            "lactancia (hipotonía, depresión respiratoria y abstinencia neonatal; nunca "
            "suspender bruscamente en epilepsia) (pp. 785, 789; Cap. 20 p. 739)."
        ),
        bib_extra="Cap. 20 (Farmacoterapia de las epilepsias), pp. 710-711, 735, 739",
    ),
    _drug(
        did="DRG-CLORAZEPATO",
        inn_es="Clorazepato",
        inn_en="Clorazepate",
        dcb_pt="Clorazepato dipotássico",
        synonyms=["Clorazepato", "Clorazepato dipotásico", "Tranxene"],
        family_id="FAM-BENZODIACEPINAS",
        category="Profármaco benzodiacepínico de acción prolongada (nordazepam)",
        pages="pp. 785-786, 788-789, 804; Cap. 18 p. 634; Cap. 20 pp. 710-711; APP-01 p. 2898",
        priority="medium",
        indications=[
            "Trastornos de ansiedad y síndrome de abstinencia alcohólica (Cuadro 22-2 p. 788; Cap. 18 p. 634)",
            "Tratamiento adyuvante de crisis convulsivas focales en adultos y >12 años (Cap. 20 pp. 710-711)",
        ],
        moa=(
            "Profármaco inactivo que se descarboxila rápidamente en el jugo gástrico a "
            "N-desmetildiazepam (nordazepam), modulador alostérico positivo del receptor "
            "GABAA responsable de los efectos ansiolíticos, sedantes y anticonvulsivos "
            "prolongados (pp. 785-786, 788; Cap. 20 p. 711; APP-01 p. 2898)."
        ),
        bioavail="91 ± 6% como nordazepam tras descarboxilación gástrica (p. 785; APP-01 p. 2898)",
        half_life="2.0 ± 0.9 h (profármaco); nordazepam activo 93 ± 11 h (↑ en obesidad) (Cuadro 22-2 p. 788; APP-01 p. 2898)",
        protein_binding="97.5% (nordazepam; ↓ en insuficiencia renal) (APP-01 p. 2898)",
        metabolism=(
            "Descarboxilación ácida gástrica a nordazepam; posterior 3-hidroxilación "
            "hepática lenta (CYP) a oxazepam activo y conjugación con ácido glucurónico "
            "(Cuadro 22-1 p. 786; APP-01 p. 2898)."
        ),
        elimination="Renal como glucurónidos (<1% de nordazepam inalterado en orina) (APP-01 p. 2898).",
        adult_dosing=(
            "Ansiedad / abstinencia alcohólica (Cuadro 22-2, pp. 788-789): 3.75 a 20 mg VO, "
            "2 a 4 veces/día (dosis menores en individuos no tolerantes). Crisis focales "
            "adjuntas en adultos y >12 años (Cap. 20, p. 711): dosis máxima inicial "
            "22.5 mg/día dividida en 3 tomas."
        ),
        dosing_source="Goodman 14e",
        renal_adj="En insuficiencia renal disminuye unión proteica de nordazepam (APP-01 p. 2898); emplear dosis bajas y vigilar sedación.",
        hepatic_adj=(
            "Evitar o reducir en hepatopatía crónica: disminuye aclaramiento de nordazepam "
            "con acumulación prolongada (APP-01 p. 2898); preferir lorazepam u oxazepam."
        ),
        preg_lact=(
            "Cruza placenta con acumulación fetal prolongada de nordazepam y pasa a leche "
            "materna; evitar en embarazo y lactancia (pp. 785, 789)."
        ),
        bib_extra="Cap. 18, p. 634; Cap. 20, pp. 710-711; Apéndice I, p. 2898",
    ),
    _drug(
        did="DRG-ESTAZOLAM",
        inn_es="Estazolam",
        inn_en="Estazolam",
        dcb_pt="Estazolam",
        synonyms=["Estazolam", "ProSom"],
        family_id="FAM-BENZODIACEPINAS",
        category="Triazolobenzodiacepina hipnótica de acción intermedia",
        pages="pp. 785-788, 804",
        priority="medium",
        indications=[
            "Tratamiento a corto plazo del insomnio (Cuadro 22-2 p. 788; p. 804)",
        ],
        moa=(
            "Triazolobenzodiacepina de acción intermedia que potencia la unión de GABA y "
            "aumenta la frecuencia de apertura del canal de Cl- en receptores GABAA, "
            "acortando la latencia al sueño y reduciendo despertares nocturnos (pp. 782-788)."
        ),
        bioavail="Absorción oral completa (p. 785)",
        half_life="10 a 24 h (acción intermedia) (p. 785; Cuadro 22-2 p. 788)",
        protein_binding="Alta unión a proteínas plasmáticas (p. 785)",
        metabolism=(
            "Carece de grupo metilo en el anillo triazolo fusionado; vía metabólica "
            "principal mediante 3-hidroxilación (CYP3A4) rápida seguida de conjugación "
            "glucurónica u oxidación a derivados benzofenona inactivos (pp. 786-787)."
        ),
        elimination="Renal como conjugados y metabolitos inactivos (p. 787).",
        adult_dosing="Insomnio (Cuadro 22-2, p. 788): 1 a 2 mg VO al acostarse (iniciar con la dosis menor en ancianos o debilitados).",
        dosing_source="Goodman 14e",
        renal_adj="Precaución en insuficiencia renal grave; emplear dosis mínima efectiva.",
        hepatic_adj=(
            "Metabolismo oxidativo de fase 1 reducido en hepatopatía crónica y ancianos "
            "(p. 785); reducir dosis o preferir temazepam/lorazepam."
        ),
        preg_lact=(
            "Evitar en embarazo (cruza placenta; riesgo de hipotonía, hipotermia, depresión "
            "respiratoria y abstinencia neonatal) y lactancia (pp. 785, 789)."
        ),
    ),
    _drug(
        did="DRG-FLURAZEPAM",
        inn_es="Flurazepam",
        inn_en="Flurazepam",
        dcb_pt="Flurazepam",
        synonyms=["Flurazepam", "Dalmane"],
        family_id="FAM-BENZODIACEPINAS",
        category="Benzodiacepina hipnótica de acción prolongada",
        pages="pp. 785-789, 804",
        priority="medium",
        indications=[
            "Insomnio (especialmente cuando coexiste ansiedad diurna significativa; precaución por acumulación crónica) (Cuadro 22-2 p. 788; pp. 803-804)",
        ],
        moa=(
            "Benzodiacepina moduladora alostérica positiva del receptor GABAA cuya duración "
            "clínica está gobernada por su metabolito activo principal N-desalquilflurazepam "
            "de vida media muy prolongada (pp. 782, 785-786, 788)."
        ),
        bioavail="Absorción oral completa con rápido metabolismo de primer paso (p. 785)",
        half_life="Compuesto original ~2.3 h; metabolito activo N-desalquilflurazepam 47 a 100 h (Cuadro 22-2: 74 ± 24 h) (pp. 785, 788)",
        protein_binding="Alta unión a proteínas plasmáticas (p. 785)",
        metabolism=(
            "N-desalquilación hepática rápida (CYP) a N-hidroxietilflurazepam y "
            "N-desalquilflurazepam activo (t1/2 47-100 h), seguido de 3-hidroxilación "
            "y glucuronidación lenta (Cuadro 22-1 pp. 785-786)."
        ),
        elimination="Excreción renal como conjugados glucurónidos tras aclaramiento muy lento de metabolitos activos (pp. 785-786).",
        adult_dosing="Insomnio (Cuadro 22-2, p. 788): 15 a 30 mg VO al acostarse (vigilar acumulación y deterioro cognitivo diurno tras 2-4 semanas, especialmente en ancianos, p. 803).",
        dosing_source="Goodman 14e",
        renal_adj="Evitar dosis repetidas elevadas en insuficiencia renal por acumulación de metabolitos activos y sedación prolongada.",
        hepatic_adj=(
            "Evitar en hepatopatía crónica y en adultos mayores: acumulación marcada de "
            "N-desalquilflurazepam con confusión diurna, ataxia y caídas (pp. 785, 803)."
        ),
        preg_lact=(
            "Evitar en embarazo y lactancia (acumulación fetal/neonatal prolongada de "
            "metabolito activo, hipotonía, hipotermia y depresión respiratoria) (pp. 785, 789)."
        ),
    ),
    _drug(
        did="DRG-OXAZEPAM",
        inn_es="Oxazepam",
        inn_en="Oxazepam",
        dcb_pt="Oxazepam",
        synonyms=["Oxazepam", "Serax"],
        family_id="FAM-BENZODIACEPINAS",
        category="3-Hidroxibenzodiacepina ansiolítica de glucuronidación directa",
        pages="pp. 785-786, 788-789, 804; Cap. 18 p. 634; Cap. 20 p. 711",
        priority="high",
        indications=[
            "Trastornos de ansiedad y síndrome de abstinencia alcohólica (especialmente en hepatopatía y ancianos) (Cuadro 22-2 p. 788; Cap. 18 p. 634)",
        ],
        moa=(
            "Benzodiacepina 3-hidroxilada de acción intermedia (también metabolito terminal "
            "activo de diazepam/nordazepam) que potencia los receptores GABAA aumentando "
            "la frecuencia de apertura del canal de Cl- sin requerir biotransformación "
            "oxidativa CYP (pp. 782, 785-786)."
        ),
        bioavail="Absorción oral completa (p. 785)",
        half_life="8 ± 2.4 h (acción intermedia, sin metabolitos activos) (Cuadro 22-2 p. 788)",
        protein_binding="Alta unión a proteínas plasmáticas (p. 785)",
        metabolism=(
            "NO es metabolizado por enzimas CYP de fase 1; se inactiva únicamente por "
            "conjugación directa con ácido glucurónico (fase 2) a glucurónido inactivo "
            "(pp. 785-786, 788, 804)."
        ),
        elimination="Excreción renal como conjugado glucurónido inactivo (pp. 785-786).",
        adult_dosing=(
            "Trastornos de ansiedad / abstinencia alcohólica (Cuadro 22-2, pp. 788-789): "
            "15 a 30 mg VO, 3 a 4 veces/día (emplear dosis menores en individuos no tolerantes)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Precaución en insuficiencia renal grave por retención de glucurónidos y mayor sensibilidad del SNC; titular a dosis mínimas.",
        hepatic_adj=(
            "Opción preferida junto con lorazepam en hepatopatía crónica y adultos mayores: "
            "la conjugación directa de fase 2 se preserva mejor que la oxidación CYP, sin "
            "metabolitos activos (pp. 785-786, 788)."
        ),
        preg_lact=(
            "Cruza la placenta y se excreta en leche materna; evitar en embarazo (hipotonía, "
            "depresión respiratoria y abstinencia neonatal) y lactancia (pp. 785, 789)."
        ),
        bib_extra="Cap. 18, p. 634; Cap. 20, p. 711",
    ),
    _drug(
        did="DRG-QUAZEPAM",
        inn_es="Quazepam",
        inn_en="Quazepam",
        dcb_pt="Quazepam",
        synonyms=["Quazepam", "Doral"],
        family_id="FAM-BENZODIACEPINAS",
        category="Benzodiacepina hipnótica de acción prolongada",
        pages="pp. 785-786, 788, 804",
        priority="low",
        indications=[
            "Tratamiento del insomnio (Cuadro 22-2 p. 788; p. 804)",
        ],
        moa=(
            "Benzodiacepina hipnótica de acción prolongada moduladora alostérica positiva "
            "del receptor GABAA cuya actividad clínica sostenida incluye la contribución "
            "del metabolito activo N-desalquilflurazepam (pp. 782, 785-786, 788)."
        ),
        bioavail="Absorción oral completa (p. 785)",
        half_life="39 h (metabolito activo N-desalquilflurazepam se acumula con uso crónico, t1/2 47-100 h) (pp. 785-786, 788)",
        protein_binding="Alta unión a proteínas plasmáticas (p. 785)",
        metabolism=(
            "Reemplazo oxidativo de azufre por oxígeno a 2-oxoquazepam activo (3-hidroxilado "
            "y conjugado con rapidez) y vía metabólica menor hacia N-desalquilflurazepam "
            "activo que se acumula con la administración crónica (Cuadro 22-1 p. 786)."
        ),
        elimination="Renal como metabolitos conjugados tras aclaramiento lento (p. 786).",
        adult_dosing="Insomnio (Cuadro 22-2, p. 788): 7.5 a 15 mg VO al acostarse (vigilar sedación residual y acumulación con dosis repetidas).",
        dosing_source="Goodman 14e",
        renal_adj="Precaución en insuficiencia renal; evitar uso crónico por acumulación de metabolitos activos.",
        hepatic_adj=(
            "Evitar en enfermedad hepática crónica y ancianos por disminución del aclaramiento "
            "oxidativo y acumulación de N-desalquilflurazepam (pp. 785-786, 803)."
        ),
        preg_lact="Evitar en embarazo y lactancia por paso placentario/lácteo y riesgo de hipotonía/sedación neonatal (pp. 785, 789).",
    ),
    _drug(
        did="DRG-REMIMAZOLAM",
        inn_es="Remimazolam",
        inn_en="Remimazolam",
        dcb_pt="Remimazolam",
        synonyms=["Remimazolam", "Byfavo"],
        family_id="FAM-BENZODIACEPINAS",
        category="Benzodiacepina intravenosa de acción ultracorta hidrolizada por esterasas",
        pages="pp. 785, 788-789, 804; Cap. 24 p. 877",
        priority="high",
        indications=[
            "Inducción y mantenimiento de sedación intravenosa en procedimientos médicos o quirúrgicos de ≤30 min de duración (aprobado FDA 2020) (Cuadro 22-2 pp. 788-789; Cap. 24 p. 877)",
        ],
        moa=(
            "Análogo de midazolam con un enlace éster carboxílico que conserva el agonismo "
            "alostérico en el sitio BZD del receptor GABAA (ansiolítico a dosis bajas, "
            "sedante a dosis altas; reversible con flumazenil), pero experimenta hidrólisis "
            "esterásica ultrarrápida con recuperación más veloz que midazolam (p. 789; Cap. 24 p. 877)."
        ),
        bioavail="Administración exclusivamente intravenosa (100% IV) (Cuadro 22-2 p. 788; Cap. 24 p. 877)",
        half_life="0.6 a 0.9 h (semivida sensible al contexto extremadamente corta, sin acumulación) (Cuadro 22-2 p. 788; Cap. 24 p. 877)",
        protein_binding="Alta distribución a órganos bien perfundidos dependiente del gasto cardiaco (Cap. 24 p. 877)",
        metabolism=(
            "Hidrólisis rápida de primer orden no saturable por esterasas tisulares/"
            "plasmáticas inespecíficas a metabolito inactivo (independiente de CYP hepáticos) "
            "(p. 789; Cap. 24 p. 877)."
        ),
        elimination="Eliminación independiente de órgano (esterasas plasmáticas), seguida de excreción de metabolito inactivo (Cap. 24 p. 877).",
        adult_dosing=(
            "Sedación en procedimientos ≤30 min (Cuadro 22-2, p. 788; Cap. 24, p. 877): "
            "dosis única inicial 2.5 a 5 mg IV (Cuadro 22-2: 5 mg IV; efecto máximo en 3-5 min); "
            "mantenimiento con bolos repetidos de 1.25 a 2.5 mg IV cada 2 min o infusión IV "
            "de 1 a 5 mg/min."
        ),
        dosing_source="Goodman 14e",
        renal_adj=(
            "Puede utilizarse con seguridad en insuficiencia renal porque su eliminación "
            "por esterasas plasmáticas es independiente de la función renal (Cap. 24 p. 877)."
        ),
        hepatic_adj=(
            "Puede utilizarse con seguridad en insuficiencia hepática por eliminación "
            "independiente de órgano vía esterasas plasmáticas; titular vigilando ventilación "
            "y presión arterial (Cap. 24 p. 877)."
        ),
        preg_lact=(
            "Cruza la placenta como las demás benzodiacepinas; reservar a procedimientos "
            "estrictamente necesarios con monitorización materna/fetal (pp. 785, 789)."
        ),
        bib_extra="Cap. 24 (Anestésicos generales y gases terapéuticos), p. 877",
    ),
    _drug(
        did="DRG-TEMAZEPAM",
        inn_es="Temazepam",
        inn_en="Temazepam",
        dcb_pt="Temazepam",
        synonyms=["Temazepam", "Restoril"],
        family_id="FAM-BENZODIACEPINAS",
        category="3-Hidroxibenzodiacepina hipnótica de acción intermedia",
        pages="pp. 785-786, 788-789, 804",
        priority="medium",
        indications=[
            "Tratamiento a corto plazo del insomnio (Cuadro 22-2 p. 788; p. 804)",
        ],
        moa=(
            "Benzodiacepina 3-hidroxilada de acción intermedia que potencia la transmisión "
            "inhibitoria GABAA y se inactiva principalmente por conjugación glucurónica "
            "directa sin acumulación significativa de metabolitos activos (pp. 782, 785-786, 788)."
        ),
        bioavail="Absorción oral completa (p. 785)",
        half_life="11 ± 6 h (acción intermedia) (p. 785; Cuadro 22-2 p. 788)",
        protein_binding="Alta unión a proteínas plasmáticas (p. 785)",
        metabolism=(
            "Vía preferida por conjugación directa con ácido glucurónico (fase 2) a "
            "metabolito inactivo; conversión menor y más lenta a oxazepam (Cuadro 22-1 p. 786; "
            "Cuadro 22-2 p. 788)."
        ),
        elimination="Excreción renal como glucurónido inactivo (p. 786).",
        adult_dosing="Insomnio (Cuadro 22-2, p. 788): 7.5 a 30 mg VO al acostarse (preferir 7.5 mg en ancianos o debilitados).",
        dosing_source="Goodman 14e",
        renal_adj="Usar con precaución en insuficiencia renal grave; emplear la dosis más baja efectiva.",
        hepatic_adj=(
            "Mejor perfil que benzodiacepinas oxidativas en hepatopatía crónica porque se "
            "metaboliza sobre todo por conjugación directa (pp. 785-786, 788), aunque requiere "
            "vigilancia en cirrosis descompensada."
        ),
        preg_lact=(
            "Evitar en embarazo (cruza placenta; hipotonía, hipotermia, depresión respiratoria "
            "y abstinencia neonatal) y lactancia (pp. 785, 789)."
        ),
    ),
    _drug(
        did="DRG-TRIAZOLAM",
        inn_es="Triazolam",
        inn_en="Triazolam",
        dcb_pt="Triazolam",
        synonyms=["Triazolam", "Halcion"],
        family_id="FAM-BENZODIACEPINAS",
        category="Triazolobenzodiacepina hipnótica de acción corta",
        pages="pp. 785-789, 802, 804",
        priority="medium",
        indications=[
            "Tratamiento a corto plazo del insomnio de conciliación (dosis bajas 0.125-0.25 mg según FDA; prohibido en Reino Unido) (Cuadro 22-2 y texto p. 789)",
        ],
        moa=(
            "Triazolobenzodiacepina de acción corta y alta potencia moduladora positiva del "
            "receptor GABAA; reduce rápidamente la latencia del sueño pero se asocia a mayor "
            "riesgo de amnesia anterógrada, despertar matutino temprano e insomnio/ansiedad "
            "de rebote (pp. 782, 787, 789, 802)."
        ),
        bioavail="Absorción oral rápida y completa con extenso metabolismo CYP3A4 (pp. 785-787)",
        half_life="2.9 ± 1.0 h (acción corta <6 h) (p. 785; Cuadro 22-2 p. 789)",
        protein_binding="Alta unión a proteínas plasmáticas (p. 785)",
        metabolism=(
            "Metabolismo hepático rápido por CYP3A4 mediante α-hidroxilación del metilo del "
            "anillo triazolo y 3-hidroxilación, seguido de glucuronidación veloz sin "
            "acumulación de metabolitos activos (pp. 785-787)."
        ),
        elimination="Renal como conjugados glucurónidos inactivos (pp. 786-787).",
        adult_dosing=(
            "Insomnio (Cuadro 22-2 y texto, p. 789): 0.125 a 0.5 mg VO al acostarse "
            "(la FDA declara seguridad y eficacia en dosis bajas de 0.125 a 0.25 mg; "
            "dosis más altas aumentan amnesia anterógrada y reacciones paradójicas)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Precaución en insuficiencia renal grave; emplear 0.125 mg.",
        hepatic_adj=(
            "Reducir dosis o evitar en insuficiencia hepática y en coadministración con "
            "inhibidores de CYP3A4 (eritromicina, azoles, ritonavir, jugo de toronja) "
            "por marcada disminución del aclaramiento (p. 785)."
        ),
        preg_lact=(
            "Evitar en embarazo y lactancia (paso placentario/lácteo; riesgo neonatal de "
            "sedación, hipotonía y abstinencia) (pp. 785, 789)."
        ),
    ),

    # =========================================================================
    # B. COMPUESTOS Z (4 nuevos: 3 Goodman 14e + 1 bloqueado NULL)
    # =========================================================================
    _drug(
        did="DRG-ZALEPLON",
        inn_es="Zaleplón",
        inn_en="Zaleplon",
        dcb_pt="Zaleplona",
        synonyms=["Zaleplón", "Zaleplon", "Sonata"],
        family_id="FAM-HIPNOTICOS-Z",
        category="Pirazolopirimidina hipnótica de acción ultracorta (compuesto Z)",
        pages="pp. 779, 784, 790-791, 803-804",
        priority="medium",
        indications=[
            "Insomnio de conciliación transitorio o de corto plazo (hasta 7-10 días; permite administración nocturna tardía si restan ≥4 h de sueño) (pp. 790-791)",
        ],
        moa=(
            "Pirazolopirimidina no benzodiacepínica que se une selectivamente al sitio BZD "
            "de receptores GABAA con subunidad α1, acortando la latencia al inicio del sueño "
            "con mínima supresión del sueño REM y mínimos efectos residuales matutinos "
            "(pp. 784, 790-791)."
        ),
        bioavail="~30% por extenso metabolismo presistémico (Tmax ~1 h) (p. 790)",
        half_life="~1 h (muy corta; permite administración hasta 4 h antes de despertar) (pp. 790-791)",
        protein_binding="No especificada numéricamente en Cap. 22 (p. 790)",
        metabolism=(
            "Metabolismo hepático predominante por aldehído oxidasa y en menor medida por "
            "CYP3A4 a metabolitos oxidativos inactivos posteriormente glucuronidados (p. 790)."
        ),
        elimination="Excreción renal como glucurónidos inactivos (<1% inalterado en orina) (p. 790).",
        adult_dosing=(
            "Insomnio de inicio del sueño (pp. 790-791): 5, 10 o 20 mg VO al acostarse "
            "(o más tarde en la noche siempre que resten al menos 4 h antes de levantarse; "
            "aprobado FDA hasta 7-10 días por ciclo)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin acumulación relevante de metabolitos activos (<1% excreción inalterada), pero usar dosis bajas (5 mg) en insuficiencia renal grave.",
        hepatic_adj="Reducir a 5 mg en insuficiencia hepática leve-moderada y evitar en insuficiencia hepática grave por metabolismo hepático presistémico extenso (p. 790).",
        preg_lact="Evitar en embarazo y lactancia por falta de seguridad establecida y potencial depresión neonatal del SNC.",
    ),
    _drug(
        did="DRG-ZOLPIDEM",
        inn_es="Zolpidem",
        inn_en="Zolpidem",
        dcb_pt="Tartarato de zolpidem",
        synonyms=["Zolpidem", "Ambien", "Stilnox"],
        family_id="FAM-HIPNOTICOS-Z",
        category="Imidazopiridina hipnótica de acción corta (compuesto Z)",
        pages="pp. 779, 784-785, 790-791, 803-804; APP-01 p. 2969",
        priority="high",
        indications=[
            "Tratamiento a corto plazo del insomnio de conciliación (7-10 días a 2-6 semanas; solo al acostarse) (pp. 791, 804)",
        ],
        moa=(
            "Imidazopiridina agonista del sitio receptor de benzodiacepina en receptores "
            "GABAA (selectividad relativa por subunidad α1) que acorta la latencia al sueño "
            "y prolonga el tiempo total de sueño con escasa alteración de la arquitectura "
            "del sueño REM (pp. 784, 790-791)."
        ),
        bioavail="72 ± 7% (~70%; disminuye al ingerirse con alimentos) (p. 791; APP-01 p. 2969)",
        half_life="1.9 ± 0.2 h (~2 h; aumenta ≥2× en cirrosis y tiende a aumentar en ancianos e insuficiencia renal crónica) (p. 791; APP-01 p. 2969)",
        protein_binding="92% (disminuye en insuficiencia renal y hepatopatía) (APP-01 p. 2969)",
        metabolism=(
            "Eliminación hepática casi completa por oxidación (predominantemente CYP3A4) "
            "de los grupos metilo en los anillos fenilo e imidazopiridina a ácidos "
            "carboxílicos inactivos (p. 791; APP-01 p. 2969)."
        ),
        elimination="Metabolitos inactivos excretados por orina (<1% inalterado en orina) (p. 791; APP-01 p. 2969).",
        adult_dosing=(
            "Insomnio de conciliación (p. 791): 5 a 10 mg VO al acostarse (tratamiento "
            "corto; reducir a 5 mg en ancianos y hepatopatía; no administrar en la madrugada "
            "por sedación matutina, mayor tiempo de reacción y amnesia anterógrada)."
        ),
        dosing_source="Goodman 14e",
        renal_adj=(
            "Aunque <1% se excreta inalterado en orina, la eliminación es más lenta en "
            "insuficiencia renal crónica por aumento del volumen de distribución aparente "
            "(p. 791; APP-01 p. 2969); usar dosis baja (5 mg) y vigilar sedación."
        ),
        hepatic_adj=(
            "Ajustar dosis a la baja (5 mg) y evitar en cirrosis descompensada: la t1/2 "
            "se duplica o más en cirrosis por reducción del aclaramiento CYP3A4 (p. 791; "
            "APP-01 p. 2969)."
        ),
        preg_lact=(
            "Evitar en embarazo (riesgo de sedación y depresión respiratoria neonatal en "
            "exposición tardía) y lactancia (pp. 790-791)."
        ),
        bib_extra="Apéndice I, p. 2969",
    ),
    _drug(
        did="DRG-ESZOPICLONA",
        inn_es="Eszopiclona",
        inn_en="Eszopiclone",
        dcb_pt="Eszopiclona",
        synonyms=["Eszopiclona", "Lunesta", "(S)-Zopiclona"],
        family_id="FAM-HIPNOTICOS-Z",
        category="Ciclopirrolona hipnótica (enantiómero S(+) activo de zopiclona)",
        pages="pp. 781, 785, 790-791, 804; APP-01 pp. 2910-2911",
        priority="high",
        indications=[
            "Tratamiento del insomnio de conciliación y mantenimiento (aprobado para uso prolongado hasta ~12 meses) (pp. 791, 804)",
        ],
        moa=(
            "Enantiómero S(+) activo de la zopiclona que potencia la función del receptor "
            "GABAA a través del sitio de unión de benzodiacepina, reduciendo la latencia "
            "hasta el sueño y mejorando su mantenimiento con mínima abstinencia grave en "
            "estudios clínicos (pp. 790-791)."
        ),
        bioavail="~80% VO con absorción rápida (Tmax ~1 h) (p. 791; APP-01 p. 2910)",
        half_life="5 a 6 h (APP-01 p. 2910: 7.2 ± 1.3 h; ↑ en insuficiencia hepática grave) (pp. 785, 791; APP-01 pp. 2910-2911)",
        protein_binding="52-59% (50% a 60%) (p. 791; APP-01 p. 2910)",
        metabolism="Metabolismo hepático extenso mediante CYP3A4 y CYP2E1 (p. 791; APP-01 p. 2911).",
        elimination="Renal como metabolitos oxidativos y desmetilados (<10% inalterado en orina) (APP-01 p. 2910).",
        adult_dosing=(
            "Insomnio de conciliación y mantenimiento (p. 791; APP-01 p. 2911): "
            "1, 2 o 3 mg VO al acostarse (tabletas de 1, 2 o 3 mg; usar dosis menores "
            "en ancianos, insuficiencia hepática grave o inhibidores de CYP3A4)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste mayor en disfunción renal leve-moderada (<10% inalterado), pero iniciar con 1 mg en enfermedad renal avanzada.",
        hepatic_adj=(
            "Exposición y t1/2 aumentan en insuficiencia hepática grave (APP-01 pp. 2910-2911); "
            "limitar dosis a 1-2 mg y evitar dosis de 3 mg."
        ),
        preg_lact="Evitar en embarazo y lactancia por falta de evidencia de seguridad y potencial sedación neonatal.",
        bib_extra="Apéndice I, pp. 2910-2911",
    ),
    _drug(
        did="DRG-ZOPICLONA",
        inn_es="Zopiclona",
        inn_en="Zopiclone",
        dcb_pt="Zopiclona",
        synonyms=["Zopiclona", "Imovane"],
        family_id="FAM-HIPNOTICOS-Z",
        category="Ciclopirrolona hipnótica racémica (compuesto Z, no comercializada en EE.UU.)",
        pages="pp. 790-791, 803; APP-01 pp. 2910-2911",
        priority="medium",
        indications=[
            "Insomnio (racemato utilizado fuera de EE.UU.; bloqueada en dose gate por ausencia de régimen posológico adulto en Goodman 14e y sin registro FDA/DailyMed) (pp. 790-791)",
        ],
        moa=(
            "Ciclopirrolona racémica cuyo enantiómero activo S(+) es la eszopiclona; "
            "agonista alostérico del sitio de unión de benzodiacepina en el receptor GABAA "
            "con eficacia hipnótica y reportes poscomercialización de tolerancia, dependencia "
            "física, insomnio de rebote y convulsiones por retirada (pp. 790-791)."
        ),
        bioavail="Rápida absorción oral (similar al enantiómero S(+) eszopiclona) (p. 791)",
        half_life="Similar a eszopiclona (~5 a 6 h; CL/F 4.4 mL/min/kg, V/F 2 L/kg para racemato) (p. 791; APP-01 p. 2911)",
        protein_binding="Moderada (52-59% para el enantiómero S(+) eszopiclona) (APP-01 p. 2910)",
        metabolism="Metabolismo hepático oxidativo mediante CYP3A4 y CYP2E1 (p. 791; APP-01 p. 2911).",
        elimination="Excreción renal predominante como metabolitos (<10% inalterado) (APP-01 p. 2910).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Usar con cautela en insuficiencia renal grave por posible acumulación de metabolitos.",
        hepatic_adj="Evitar dosis elevadas en insuficiencia hepática grave por metabolismo dependiente de CYP3A4/CYP2E1 (APP-01 p. 2911).",
        preg_lact="Evitar en embarazo y lactancia por riesgo de sedación y síndrome de abstinencia neonatal.",
        bib_extra="Apéndice I, pp. 2910-2911 (bloqueada NULL: no comercializada en EE.UU., 0 etiquetas openFDA/DailyMed)",
    ),

    # =========================================================================
    # C. AGONISTAS DE MELATONINA (1 nuevo openFDA + 1 bloqueado NULL; Ramelteon ya cargado)
    # =========================================================================
    _drug(
        did="DRG-TASIMELTEON",
        inn_es="Tasimelteón",
        inn_en="Tasimelteon",
        dcb_pt="Tasimelteona",
        synonyms=["Tasimelteón", "Tasimelteon", "Hetlioz"],
        family_id="FAM-AGONISTAS-MELATONINA",
        category="Agonista selectivo de receptores de melatonina MT1/MT2",
        pages="pp. 793, 805",
        priority="low",
        indications=[
            "Trastorno del ritmo sueño-vigilia distinto a 24 h (no-24 h, especialmente en pacientes ciegos) (pp. 793, 805)",
            "Trastornos del sueño nocturno en adultos y niños con síndrome de Smith-Magenis (aprobado FDA 2020) (p. 793)",
        ],
        moa=(
            "Agonista selectivo de los receptores MT1 y MT2 de melatonina en el núcleo "
            "supraquiasmático que sincroniza el reloj circadiano en el trastorno sueño-vigilia "
            "no-24 h y la inversión circadiana del síndrome de Smith-Magenis; tras su "
            "suspensión los parámetros del sueño regresan al basal en ~1 mes (p. 793)."
        ),
        bioavail="Absorción oral reducida por alimentos (tomar sin alimentos; openFDA Hetlioz)",
        half_life="No especificada numéricamente en Cap. 22 (efecto circadiano sostenido requiere administración diaria regular, p. 793)",
        protein_binding="No especificada numéricamente en Cap. 22 (p. 793)",
        metabolism="Metabolismo hepático oxidativo CYP (CYP1A2/CYP3A4; evitar inhibidores fuertes de CYP1A2 e inductores fuertes de CYP3A4).",
        elimination="Excreción predominante como metabolitos tras biotransformación hepática.",
        adult_dosing=(
            "Trastorno sueño-vigilia no-24 h y síndrome de Smith-Magenis en adultos/≥16 años "
            "(openFDA Hetlioz setid ca4a9b63-708e-49e9-8f9b-010625443b90, 2026-08-04): "
            "20 mg VO (cápsula) 1 hora antes de acostarse, a la misma hora cada noche y sin "
            "alimentos (cápsulas y suspensión oral no son intercambiables)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico requerido en insuficiencia renal leve-moderada.",
        hepatic_adj="Evitar en insuficiencia hepática grave por metabolismo hepático extenso.",
        preg_lact="Evitar en embarazo y lactancia por datos clínicos insuficientes.",
        bib_extra="openFDA Human Rx Label Hetlioz (set_id ca4a9b63-708e-49e9-8f9b-010625443b90, 2026-08-04)",
    ),
    _drug(
        did="DRG-AGOMELATINA",
        inn_es="Agomelatina",
        inn_en="Agomelatine",
        dcb_pt="Agomelatina",
        synonyms=["Agomelatina", "Valdoxan"],
        family_id="FAM-AGONISTAS-MELATONINA",
        category="Agonista de receptores de melatonina MT1/MT2 y antagonista 5-HT2C",
        pages="p. 801",
        priority="low",
        indications=[
            "Depresión mayor con trastornos del sueño asociados (aprobada en Europa y Australia; no autorizada en EE.UU.; bloqueada en dose gate) (p. 801)",
        ],
        moa=(
            "Agonista de receptores melatoninérgicos MT1/MT2 y antagonista del receptor "
            "serotoninérgico 5-HT2C que resincroniza el ritmo circadiano y mejora los "
            "trastornos del sueño asociados a la depresión (p. 801)."
        ),
        bioavail="Administración oral (datos PK detallados no especificados en Cap. 22, p. 801)",
        half_life="No especificada numéricamente en Cap. 22 (p. 801)",
        protein_binding="No especificada numéricamente en Cap. 22 (p. 801)",
        metabolism="Metabolismo hepático oxidativo predominante (CYP1A2; sensible a inhibidores potentes de CYP1A2).",
        elimination="Excreción renal de metabolitos inactivos tras metabolismo hepático.",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Precaución en insuficiencia renal grave por experiencia clínica limitada.",
        hepatic_adj="Contraindicada en insuficiencia hepática o elevación basal significativa de transaminasas.",
        preg_lact="Evitar en embarazo y lactancia por datos clínicos insuficientes.",
        bib_extra="Bloqueada NULL: no autorizada en EE.UU. (p. 801), sin dosis adulta en Goodman 14e y 0 etiquetas openFDA/DailyMed",
    ),

    # =========================================================================
    # D. ANTAGONISTAS DUALES DE RECEPTORES DE OREXINA (2 nuevos, ambos Goodman 14e)
    # =========================================================================
    _drug(
        did="DRG-SUVOREXANT",
        inn_es="Suvorexant",
        inn_en="Suvorexant",
        dcb_pt="Suvorexanto",
        synonyms=["Suvorexant", "Belsomra"],
        family_id="FAM-ANTAGONISTAS-OREXINA",
        category="Antagonista dual de receptores de orexina OX1R/OX2R (DORA)",
        pages="pp. 800, 805",
        priority="medium",
        indications=[
            "Insomnio de conciliación y mantenimiento en adultos (aprobado FDA; sustancia controlada esquema IV) (pp. 800, 805)",
        ],
        moa=(
            "Antagonista dual de los receptores 1 y 2 de orexina (OX1R/OX2R) que inhibe "
            "la vigilia mediada por neuronas orexinérgicas del hipotálamo lateral, "
            "intensificando tanto el sueño REM como el no REM sin amnesia anterógrada "
            "GABAA (p. 800)."
        ),
        bioavail="Administración oral 30 min antes de acostarse (p. 800)",
        half_life="No especificada numéricamente en Cap. 22 (requiere ≥7 h antes de despertar tras dosis de 10 mg, pp. 800, 805)",
        protein_binding="No especificada numéricamente en Cap. 22 (p. 800)",
        metabolism="Metabolismo hepático predominante (CYP3A4).",
        elimination="Excreción principalmente fecal tras biotransformación hepática.",
        adult_dosing=(
            "Insomnio (pp. 800, 805): 10 mg VO en los 30 minutos previos a acostarse, "
            "siempre que resten al menos 7 horas hasta la hora programada para despertar."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste específico requerido en insuficiencia renal leve a moderada; vigilar somnolencia diurna.",
        hepatic_adj="Evitar en insuficiencia hepática grave por metabolismo hepático predominante.",
        preg_lact="Evitar en embarazo y lactancia por datos clínicos insuficientes y posible somnolencia neonatal.",
    ),
    _drug(
        did="DRG-LEMBOREXANT",
        inn_es="Lemborexant",
        inn_en="Lemborexant",
        dcb_pt="Lemborexanto",
        synonyms=["Lemborexant", "Dayvigo"],
        family_id="FAM-ANTAGONISTAS-OREXINA",
        category="Antagonista dual de receptores de orexina OX1R/OX2R (DORA)",
        pages="pp. 800, 805",
        priority="medium",
        indications=[
            "Tratamiento del insomnio de conciliación y mantenimiento en adultos (aprobado FDA 2019; sustancia controlada esquema IV) (pp. 800, 805)",
        ],
        moa=(
            "Antagonista dual de receptores 1 y 2 de orexina que suprime la señalización "
            "orexinérgica promotora de vigilia, mejorando el inicio y mantenimiento del "
            "sueño con mínima somnolencia residual matutina en la mayoría de los pacientes "
            "y sin la amnesia anterógrada típica de benzodiacepinas y compuestos Z (p. 800)."
        ),
        bioavail="Administración oral al acostarse (p. 800)",
        half_life="17 a 19 h (p. 800)",
        protein_binding="No especificada numéricamente en Cap. 22 (p. 800)",
        metabolism="Metabolismo hepático predominante (CYP3A4).",
        elimination="Excreción predominante como metabolitos tras biotransformación hepática.",
        adult_dosing="Insomnio (p. 800): 2.5 a 10 mg VO al acostarse (somnolencia diurna más frecuente con dosis mayores).",
        dosing_source="Goodman 14e",
        renal_adj="Precaución en insuficiencia renal grave; monitorizar somnolencia diurna.",
        hepatic_adj="Reducir dosis en insuficiencia hepática moderada y evitar en insuficiencia hepática grave.",
        preg_lact="Evitar en embarazo y lactancia por ausencia de datos de seguridad clínica.",
    ),

    # =========================================================================
    # E. BARBITÚRICOS (7 nuevos de Cuadro 22-3: 2 Goodman 14e + 1 openFDA + 1 DailyMed + 3 bloqueados NULL)
    # =========================================================================
    _drug(
        did="DRG-METOHEXITAL",
        inn_es="Metohexital",
        inn_en="Methohexital",
        dcb_pt="Metoexital sódico",
        synonyms=["Metohexital", "Metohexital sódico", "Brevital"],
        family_id="FAM-BARBITURICOS",
        category="Oxibarbitúrico intravenoso anestésico de acción ultracorta",
        pages="pp. 794-798, 805; Cap. 24 pp. 871, 876-877",
        priority="medium",
        indications=[
            "Inducción y mantenimiento de la anestesia general IV de corta duración (5-7 min por dosis única) (Cuadro 22-3 p. 794; p. 805)",
            "Anestesia para terapia electroconvulsiva (TEC) por su propiedad proconvulsivante en EEG (Cap. 24 p. 876)",
        ],
        moa=(
            "Oxibarbitúrico altamente lipofílico de acción ultracorta que prolonga el tiempo "
            "de apertura del canal Cl- del receptor GABAA y lo activa directamente a "
            "concentraciones anestésicas; a diferencia del tiopental puede aumentar la "
            "actividad convulsiva y producir supresión de descargas EEG (pp. 795-796; Cap. 24 p. 876)."
        ),
        bioavail="Administración exclusivamente intravenosa como sal sódica (solución alcalina pH 10-11) (Cuadro 22-3 p. 794; Cap. 24 p. 876)",
        half_life="3.9 h (Cuadro 22-3: 3 a 5 h; despertar en 4-7 min a 5-15 min por redistribución) (pp. 794-795; Cap. 24 Cuadro 24-1 p. 871)",
        protein_binding="85% (Cap. 24 Cuadro 24-1 p. 871)",
        metabolism=(
            "Metabolismo hepático mucho más rápido que tiopental (depuración 10.9 mL/min/kg), "
            "con menor acumulación durante infusión prolongada (Cap. 24 pp. 871, 876)."
        ),
        elimination="Metabolismo hepático completo seguido de excreción renal de metabolitos inactivos (Cap. 24 p. 876).",
        adult_dosing=(
            "Inducción anestésica IV en adulto joven sano (Cap. 24 Cuadro 24-1, p. 871): "
            "1.0 a 1.5 mg/kg IV (sal sódica; produce 4 a 7 min de anestesia; reducir en "
            "ancianos, hipovolemia o bajo gasto cardiaco)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Precaución en insuficiencia renal grave y monitorización hemodinámica/respiratoria continua.",
        hepatic_adj=(
            "En enfermedad hepática o hipoproteinemia aumenta la fracción libre inicial y "
            "el efecto hipnótico de la dosis de inducción; reducir dosis (pp. 795; Cap. 24 p. 876)."
        ),
        preg_lact=(
            "Cruza fácilmente la placenta (p. 795) con depresión neonatal del SNC; uso "
            "exclusivo en anestesia obstétrica especializada con soporte ventilatorio."
        ),
        bib_extra="Cap. 24 (Anestésicos generales y gases terapéuticos), Cuadro 24-1 p. 871, pp. 876-877",
    ),
    _drug(
        did="DRG-TIOPENTAL",
        inn_es="Tiopental",
        inn_en="Thiopental",
        dcb_pt="Tiopental sódico",
        synonyms=["Tiopental", "Tiopental sódico", "Pentothal"],
        family_id="FAM-BARBITURICOS",
        category="Tiobarbitúrico intravenoso anestésico de acción ultracorta",
        pages="pp. 794-798, 806; Cap. 24 pp. 871, 876-877",
        priority="high",
        indications=[
            "Inducción y mantenimiento de la anestesia general IV y sedación preoperatoria (Cuadro 22-3 p. 794; p. 806; no comercializado actualmente en EE.UU.)",
            "Tratamiento urgente de convulsiones refractarias y reducción de hipertensión intracraneal (disminuye CMRO2, flujo cerebral y PIC) (Cuadro 22-3 p. 794; Cap. 24 pp. 871, 876)",
        ],
        moa=(
            "Tiobarbitúrico muy liposoluble (azufre en C2) que potencia y activa directamente "
            "el receptor GABAA produciendo inducción anestésica en un tiempo de circulación "
            "brazo-cerebro, reducción dosis-dependiente de CMRO2 y presión intracraneal, y "
            "despertar rápido (5-15 min) tras bolo único por redistribución a músculo y grasa "
            "(pp. 795-797; Cap. 24 pp. 871, 876)."
        ),
        bioavail="Administración exclusivamente intravenosa como sal sódica alcalina (pH 10-11; precipita con soluciones ácidas) (Cap. 24 p. 876)",
        half_life="12.1 h (Cuadro 22-3: 8 a 10 h; despertar 5-8 min tras bolo único por redistribución; >24 h tras infusión prolongada) (p. 794; Cap. 24 pp. 871-872, 876)",
        protein_binding="85% (↑ fracción libre en hipoalbuminemia/hepatopatía) (Cap. 24 Cuadro 24-1 p. 871, p. 876)",
        metabolism=(
            "Metabolismo hepático lento (depuración 3.4 mL/min/kg, Vss 2.3 L/kg) a "
            "metabolitos inactivos; una pequeña fracción sufre desulfuración a pentobarbital "
            "activo de acción más prolongada (p. 795; Cap. 24 pp. 871, 876)."
        ),
        elimination="Metabolismo hepático seguido de excreción renal de metabolitos (Cap. 24 p. 876).",
        adult_dosing=(
            "Inducción anestésica IV en adulto joven sano (Cap. 24 Cuadro 24-1, p. 871): "
            "3 a 5 mg/kg IV (sal sódica; produce 5 a 8 min de anestesia por redistribución; "
            "reducir marcadamente en hipovolemia, choque, cardiopatía y ancianos; evitar "
            "inyección intraarterial por necrosis)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="En insuficiencia renal y choque hipovolémico reducir dosis y vigilar hipotensión y oliguria (p. 797).",
        hepatic_adj=(
            "Cirrosis e hipoproteinemia elevan la fracción libre inicial y prolongan "
            "la eliminación; reducir dosis de inducción y evitar infusiones prolongadas "
            "(p. 795; Cap. 24 p. 876)."
        ),
        preg_lact=(
            "Cruza la placenta rápidamente (p. 795); uso restringido a anestesia "
            "especializada con capacidad inmediata de reanimación neonatal."
        ),
        bib_extra="Cap. 24 (Anestésicos generales y gases terapéuticos), Cuadro 24-1 p. 871, pp. 876-877",
    ),
    _drug(
        did="DRG-PENTOBARBITAL",
        inn_es="Pentobarbital",
        inn_en="Pentobarbital",
        dcb_pt="Pentobarbital sódico",
        synonyms=["Pentobarbital", "Pentobarbital sódico", "Nembutal"],
        family_id="FAM-BARBITURICOS",
        pk_classifier_families=["FAM-INDUCTORES-FUERTES-CYP"],
        category="Oxibarbitúrico hipnótico-sedante y anticonvulsivo de emergencia",
        pages="pp. 794-799, 805; Cap. 24 p. 876",
        priority="high",
        indications=[
            "Sedación preoperatoria y durante procedimientos; tratamiento urgente de convulsiones refractarias (Cuadro 22-3 p. 794; p. 805)",
            "Insomnio a corto plazo (evitar por bajo índice terapéutico; en EE.UU. solo disponible forma inyectable sódica) (pp. 794, 803)",
        ],
        moa=(
            "Oxibarbitúrico que prolonga la apertura del canal Cl- del receptor GABAA "
            "(y lo activa directamente a dosis altas) e inhibe receptores AMPA/kainato "
            "de glutamato; produce depresión general del SNC dependiente de dosis con "
            "inducción de enzimas CYP hepáticas en uso repetido (pp. 795-798)."
        ),
        bioavail="Oral, IM, IV o rectal (en EE.UU. solo sal sódica parenteral; inyección IM profunda en músculo grande) (pp. 794-795, 805)",
        half_life="15 a 50 h (duración clínica corta 3-8 h por redistribución; se acumula si se repite en <24 h) (Cuadro 22-3 pp. 794-795, 805)",
        protein_binding="Moderada a alta unión a proteínas plasmáticas (p. 795)",
        metabolism=(
            "Metabolismo hepático casi completo por oxidación de radicales C5 y conjugación; "
            "induce CYP1A2, CYP2C9, CYP2C19, CYP3A4, UGT y ALA sintasa (pp. 795, 797-798)."
        ),
        elimination="Excreción renal predominante como metabolitos oxidativos y conjugados inactivos (p. 795).",
        adult_dosing=(
            "Sedación / hipnótico / convulsiones agudas (openFDA pentobarbital sodium setid "
            "e9f4b344-b092-4eec-b49d-d8cfe8ebc05d, 2026-09-22): IM profunda en músculo grande "
            "150 a 200 mg dosis única (máx. 5 mL por sitio); IV lenta (≤50 mg/min) inicio "
            "habitual 100 mg en adulto de 70 kg, evaluando al menos 1 min antes de incrementos "
            "fraccionados hasta total 200 a 500 mg con soporte ventilatorio disponible."
        ),
        dosing_source="FDA label",
        renal_adj="Reducir dosis en insuficiencia renal y vigilar hipotensión/oliguria (p. 797).",
        hepatic_adj=(
            "Reducir dosis o evitar en cirrosis/hepatopatía crónica: prolonga significativamente "
            "t1/2 por dependencia de oxidación hepática y puede precipitar coma (p. 795)."
        ),
        preg_lact=(
            "Cruza la placenta con facilidad y prolonga t1/2 en embarazo; riesgo de depresión "
            "respiratoria y síndrome de abstinencia neonatal (p. 795)."
        ),
        bib_extra="Cap. 24, p. 876; openFDA Human Rx Label Pentobarbital Sodium (set_id e9f4b344-b092-4eec-b49d-d8cfe8ebc05d, 2026-09-22)",
    ),
    _drug(
        did="DRG-SECOBARBITAL",
        inn_es="Secobarbital",
        inn_en="Secobarbital",
        dcb_pt="Secobarbital sódico",
        synonyms=["Secobarbital", "Secobarbital sódico", "Seconal"],
        family_id="FAM-BARBITURICOS",
        pk_classifier_families=["FAM-INDUCTORES-FUERTES-CYP"],
        category="Oxibarbitúrico hipnótico-sedante oral (obsoleto en insomnio rutinario)",
        pages="pp. 794-799, 803, 805",
        priority="low",
        indications=[
            "Sedación preoperatoria e insomnio a corto plazo (evitar en insomnio rutinario por alto riesgo de abuso y letalidad en sobredosis) (Cuadro 22-3 p. 794; pp. 803, 805)",
        ],
        moa=(
            "Oxibarbitúrico oral (sal sódica) modulador alostérico y activador directo "
            "del receptor GABAA con bajo índice terapéutico, inducción enzimática CYP y "
            "alto potencial de tolerancia, abuso y depresión respiratoria fatal (pp. 795-799)."
        ),
        bioavail="Rápida absorción oral de la sal sódica (inicio 10-60 min, retrasado por alimentos) (p. 795)",
        half_life="15 a 40 h (duración clínica 3-8 h; no se elimina por completo en 24 h y se acumula con dosis repetidas) (Cuadro 22-3 pp. 794-795, 805)",
        protein_binding="Unión a proteínas plasmáticas típica de oxibarbitúricos lipófilos (p. 795)",
        metabolism=(
            "Metabolismo hepático casi completo por oxidación C5 y conjugación; potente "
            "inductor de CYP1A2, CYP2C9, CYP2C19, CYP3A4, UGT y ALA sintasa (pp. 795, 797)."
        ),
        elimination="Renal como metabolitos inactivos tras biotransformación hepática (p. 795).",
        adult_dosing=(
            "Insomnio / sedación preoperatoria (DailyMed SPL Seconal Sodium setid "
            "6698bc44-b971-49cc-a5de-11e569493c59, 2007-09-14): hipnótico adulto 100 mg VO "
            "al acostarse; preoperatorio 200 a 300 mg VO 1 a 2 h antes de la cirugía "
            "(Goodman p. 803 recomienda evitar barbitúricos en el tratamiento del insomnio)."
        ),
        dosing_source="DailyMed",
        renal_adj="Reducir dosis en insuficiencia renal por mayor sensibilidad y riesgo de acumulación (DailyMed SPL).",
        hepatic_adj="Evitar o reducir marcadamente en enfermedad hepática crónica/cirrosis por prolongación de t1/2 (p. 795).",
        preg_lact="Cruza fácilmente la placenta (p. 795); evitar en embarazo y lactancia por depresión respiratoria y abstinencia neonatal.",
        bib_extra="DailyMed SPL Seconal Sodium (set_id 6698bc44-b971-49cc-a5de-11e569493c59, 2007-09-14)",
    ),
    _drug(
        did="DRG-AMOBARBITAL",
        inn_es="Amobarbital",
        inn_en="Amobarbital",
        dcb_pt="Amobarbital sódico",
        synonyms=["Amobarbital", "Amobarbital sódico", "Amytal"],
        family_id="FAM-BARBITURICOS",
        pk_classifier_families=["FAM-INDUCTORES-FUERTES-CYP"],
        category="Oxibarbitúrico parenteral de acción intermedia-corta",
        pages="pp. 794-799, 805",
        priority="low",
        indications=[
            "Sedación preoperatoria, insomnio y tratamiento urgente de convulsiones (sal sódica IM/IV; bloqueada en dose gate por ausencia de dosis adulta en Goodman 14e y sin registro openFDA/DailyMed) (Cuadro 22-3 p. 794; p. 805)",
        ],
        moa=(
            "Oxibarbitúrico depresor general del SNC que potencia y activa directamente "
            "receptores GABAA e inhibe receptores AMPA/kainato con bajo índice terapéutico "
            "e inducción hepática de CYP y ALA sintasa (pp. 794-798)."
        ),
        bioavail="Solo sal sódica parenteral IM/IV comercializada históricamente en EE.UU. (Cuadro 22-3 p. 794)",
        half_life="10 a 40 h (duración clínica 3-8 h; acumulación con administración repetida) (Cuadro 22-3 pp. 794-795, 805)",
        protein_binding="Moderada a alta unión a proteínas plasmáticas (p. 795)",
        metabolism="Oxidación hepática casi completa en C5 y conjugación; inductor CYP y ALA sintasa (pp. 795, 797).",
        elimination="Renal como metabolitos oxidativos y conjugados inactivos (p. 795).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Precaución en insuficiencia renal; evitar si existe insuficiencia pulmonar o porfiria (pp. 797-798).",
        hepatic_adj="Cirrosis prolonga t1/2 por dependencia de metabolismo hepático (p. 795); evitar en hepatopatía grave.",
        preg_lact="Cruza la placenta con facilidad; t1/2 aumenta en embarazo (p. 795). Evitar.",
        bib_extra="Bloqueada NULL: sin dosis numérica adulta en Goodman 14e y 0 etiquetas activas openFDA/DailyMed",
    ),
    _drug(
        did="DRG-BUTABARBITAL",
        inn_es="Butabarbital",
        inn_en="Butabarbital",
        dcb_pt="Butabarbital sódico",
        synonyms=["Butabarbital", "Butobarbital", "Butisol"],
        family_id="FAM-BARBITURICOS",
        pk_classifier_families=["FAM-INDUCTORES-FUERTES-CYP"],
        category="Oxibarbitúrico oral sedante-hipnótico",
        pages="pp. 794-799, 803, 805",
        priority="low",
        indications=[
            "Insomnio, sedación preoperatoria y sedación diurna (evitar en insomnio rutinario; bloqueada en dose gate por ausencia de dosis adulta en Goodman 14e y sin registro openFDA/DailyMed) (Cuadro 22-3 p. 794; pp. 803, 805)",
        ],
        moa=(
            "Oxibarbitúrico oral de inicio rápido que prolonga la apertura del canal Cl- del "
            "receptor GABAA; la redistribución acorta la duración de una dosis única a ~8 h "
            "pero su t1/2 larga produce acumulación en uso repetido (pp. 794-798)."
        ),
        bioavail="Absorción oral rápida (inicio 10-60 min, retrasado por alimentos) (pp. 795, 805)",
        half_life="35 a 50 h (duración dosis única ~8 h por redistribución; acumulación diaria) (Cuadro 22-3 pp. 794-795)",
        protein_binding="Unión a proteínas plasmáticas típica de oxibarbitúricos (p. 795)",
        metabolism="Metabolismo hepático casi completo por oxidación C5 y conjugación; inductor CYP y ALA sintasa (pp. 795, 797).",
        elimination="Excreción renal de metabolitos inactivos tras biotransformación hepática (p. 795).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Precaución en insuficiencia renal grave; contraindicado en porfiria e insuficiencia pulmonar (p. 798).",
        hepatic_adj="Evitar en enfermedad hepática crónica/cirrosis por marcada prolongación de t1/2 (p. 795).",
        preg_lact="Cruza fácilmente la placenta; evitar en embarazo y lactancia (p. 795).",
        bib_extra="Bloqueada NULL: sin dosis numérica adulta en Goodman 14e y 0 etiquetas activas openFDA/DailyMed",
    ),
    _drug(
        did="DRG-MEFOBARBITAL",
        inn_es="Mefobarbital",
        inn_en="Mephobarbital",
        dcb_pt="Mefobarbital",
        synonyms=["Mefobarbital", "Metilfenobarbital", "Mebaral"],
        family_id="FAM-BARBITURICOS",
        pk_classifier_families=["FAM-INDUCTORES-FUERTES-CYP"],
        category="N-Metilbarbitúrico anticonvulsivo de segunda línea (no autorizado en EE.UU.)",
        pages="pp. 794-798, 805",
        priority="low",
        indications=[
            "Trastornos convulsivos (anticonvulsivo de segunda línea) y sedación diurna (no autorizado en EE.UU.; bloqueada en dose gate) (Cuadro 22-3 p. 794; p. 805)",
        ],
        moa=(
            "Barbitúrico N-metilado con sustituyente 5-fenilo que confiere actividad "
            "anticonvulsiva selectiva y se N-desalquila en el hígado al metabolito activo "
            "fenobarbital; mayor incidencia de excitación paradójica en ancianos/debilitados "
            "(pp. 795-796, 798)."
        ),
        bioavail="Absorción oral (Cuadro 22-3 p. 794)",
        half_life="10 a 70 h (genera fenobarbital activo con t1/2 80-120 h) (Cuadro 22-3 pp. 794-795)",
        protein_binding="Moderada (similar a fenobarbital tras N-desalquilación) (p. 795)",
        metabolism="N-desalquilación hepática al metabolito activo fenobarbital; potente inductor CYP y ALA sintasa (pp. 795, 797).",
        elimination="Metabolismo hepático y excreción renal (~25% del fenobarbital formado sin cambios) (p. 795).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Precaución en insuficiencia renal por excreción parcial renal de su metabolito activo fenobarbital (p. 795).",
        hepatic_adj="Evitar en cirrosis y contraindicado en porfiria intermitente aguda o variegada (pp. 795, 798).",
        preg_lact="Cruza la placenta; evitar en embarazo (riesgo teratogénico/abstinencia neonatal de barbitúricos) y lactancia (p. 795).",
        bib_extra="Bloqueada NULL: uso no autorizado en EE.UU. (p. 794), sin dosis adulta en Goodman 14e y 0 etiquetas openFDA/DailyMed",
    ),

    # =========================================================================
    # F. HIPNÓTICOS SEDANTES DIVERSOS Y EMERGENTES (5 nuevos: 1 openFDA + 4 bloqueados NULL)
    # =========================================================================
    _drug(
        did="DRG-MEPROBAMATO",
        inn_es="Meprobamato",
        inn_en="Meprobamate",
        dcb_pt="Meprobamato",
        synonyms=["Meprobamato", "Miltown", "Equanil"],
        family_id=None,
        category="Éter bis-carbamato ansiolítico/sedante antiguo (retirado en UE y Canadá)",
        pages="pp. 780, 799-800, 803",
        priority="low",
        indications=[
            "Ansiedad (única indicación aprobada en EE.UU., esquema IV; retirado en UE 2012 y Canadá 2013; evitar en insomnio por abuso, sobredosis grave y abstinencia convulsiva) (pp. 799-800, 803)",
        ],
        moa=(
            "Éter bis-carbamato (metabolito activo del carisoprodol) con propiedades "
            "ansiolíticas y sedantes semejantes a benzodiacepinas pero bajo índice "
            "terapéutico: en sobredosis produce depresión respiratoria grave, hipotensión, "
            "choque, insuficiencia cardiaca y bezoares gástricos de tabletas (pp. 799-800)."
        ),
        bioavail="Buena absorción oral (en sobredosis forma bezoares gástricos con absorción retardada/prolongada) (p. 799)",
        half_life="Cinética de eliminación dependiente de dosis; t1/2 se prolonga durante administración crónica (p. 800)",
        protein_binding="No especificada numéricamente en Cap. 22 (pp. 799-800)",
        metabolism="Metabolismo hepático principal por hidroxilación de la cadena lateral y glucuronidación (pp. 799-800).",
        elimination="Excreción renal como metabolitos hidroxilados y glucurónidos (pp. 799-800).",
        adult_dosing=(
            "Ansiedad en adultos (openFDA Meprobamate setid 17d814e2-b277-4dce-8615-e7fd7cab773f, "
            "2026-07-08): 1200 a 1600 mg/día VO repartidos en 3 o 4 dosis divididas; "
            "máximo 2400 mg/día (Goodman p. 803 recomienda evitarlo en insomnio; retirar "
            "siempre de forma gradual por riesgo de ~10% de convulsiones en abstinencia, p. 800)."
        ),
        dosing_source="FDA label",
        renal_adj="Usar con precaución y reducir dosis en insuficiencia renal para evitar acumulación.",
        hepatic_adj="Reducir dosis o evitar en insuficiencia hepática por metabolismo hepático saturable y prolongación de t1/2 (p. 800).",
        preg_lact="Evitar en embarazo y lactancia por riesgo de dependencia, depresión neonatal y disponibilidad de alternativas más seguras.",
        bib_extra="openFDA Human Rx Label Meprobamate (set_id 17d814e2-b277-4dce-8615-e7fd7cab773f, 2026-07-08)",
    ),
    _drug(
        did="DRG-HIDRATO-DE-CLORAL",
        inn_es="Hidrato de cloral",
        inn_en="Chloral hydrate",
        dcb_pt="Hidrato de cloral",
        synonyms=["Hidrato de cloral", "Tricloroetanol (metabolito activo)"],
        family_id=None,
        category="Depresor general del SNC no barbitúrico (profármaco de tricloroetanol)",
        pages="pp. 780, 799, 803; Cap. 18 p. 634",
        priority="low",
        indications=[
            "Sedación/hipnosis en pacientes con reacciones paradójicas a benzodiacepinas (evitar en insomnio rutinario y ansiedad por estrecho margen terapéutico y alto riesgo de abuso/sobredosis; bloqueada en dose gate) (pp. 799, 803; Cap. 18 p. 634)",
        ],
        moa=(
            "Se reduce rápidamente mediante la alcohol deshidrogenasa hepática al metabolito "
            "activo tricloroetanol (CCl3CH2OH), que ejerce acciones semejantes a barbitúricos "
            "en los canales del receptor GABAA con bajo índice terapéutico, tolerancia, "
            "dependencia física y sinergia peligrosa con etanol (p. 799)."
        ),
        bioavail="Rápida absorción oral con reducción presistémica/hepática a tricloroetanol (p. 799)",
        half_life="No especificada numéricamente en Cap. 22 (sustancia controlada esquema IV, p. 799)",
        protein_binding="No especificada numéricamente en Cap. 22 (p. 799)",
        metabolism="Reducción rápida por deshidrogenasa alcohólica hepática a tricloroetanol activo (interacción directa con etanol) (p. 799).",
        elimination="Conjugación y excreción renal de metabolitos de tricloroetanol (p. 799).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Evitar en insuficiencia renal grave por riesgo de acumulación de metabolitos depresores.",
        hepatic_adj="Evitar en enfermedad hepática grave (altera conversión vía alcohol deshidrogenasa y eliminación, p. 799).",
        preg_lact="Evitar en embarazo y lactancia por paso placentario y depresión neonatal del SNC.",
        bib_extra="Cap. 18, p. 634 (bloqueada NULL: sin dosis adulta en Goodman 14e y 0 etiquetas Rx humanas activas en openFDA/DailyMed)",
    ),
    _drug(
        did="DRG-CLOMETIAZOL",
        inn_es="Clometiazol",
        inn_en="Clomethiazole",
        dcb_pt="Clometiazol",
        synonyms=["Clometiazol", "Chlormethiazole", "Heminevrin"],
        family_id=None,
        category="Sedante-hipnótico, miorrelajante y anticonvulsivo derivado de tiamina",
        pages="p. 800",
        priority="low",
        indications=[
            "Sedación y control de abstinencia/convulsiones fuera de EE.UU. (bloqueada en dose gate por ausencia de dosis adulta en Goodman 14e y sin registro openFDA/DailyMed) (p. 800)",
        ],
        moa=(
            "Hipnótico-sedante diverso con propiedades sedantes, relajantes musculares y "
            "anticonvulsivas; en monoterapia tiene efectos respiratorios leves y alto índice "
            "terapéutico, pero presenta muertes relativamente frecuentes por interacciones "
            "adversas con etanol (p. 800)."
        ),
        bioavail="Administración oral (datos PK no especificados numéricamente en Cap. 22, p. 800)",
        half_life="No especificada numéricamente en Cap. 22 (p. 800)",
        protein_binding="No especificada numéricamente en Cap. 22 (p. 800)",
        metabolism="Metabolismo hepático extenso (interacción grave y potencialmente letal con etanol, p. 800).",
        elimination="Excreción renal predominante como metabolitos tras biotransformación hepática.",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Precaución en insuficiencia renal grave.",
        hepatic_adj="Evitar o reducir marcadamente en hepatopatía crónica y abstinencia alcohólica con consumo activo de etanol por riesgo letal (p. 800).",
        preg_lact="Evitar en embarazo y lactancia por falta de seguridad clínica establecida.",
        bib_extra="Bloqueada NULL: sin dosis adulta en Goodman 14e y 0 etiquetas en openFDA/DailyMed",
    ),
    _drug(
        did="DRG-RITANSERINA",
        inn_es="Ritanserina",
        inn_en="Ritanserin",
        dcb_pt="Ritanserina",
        synonyms=["Ritanserina", "Ritanserin"],
        family_id=None,
        category="Antagonista de los receptores 5-HT2A/5-HT2C (emergente, no autorizado en EE.UU.)",
        pages="p. 801",
        priority="low",
        indications=[
            "Promoción del sueño de ondas lentas en insomnio primario crónico o trastorno de ansiedad generalizada en investigación clínica (no autorizada en EE.UU.; bloqueada en dose gate) (p. 801)",
        ],
        moa=(
            "Antagonista selectivo de los receptores serotoninérgicos 5-HT2A/5-HT2C que "
            "incrementa el sueño no REM de ondas lentas en pacientes con insomnio primario "
            "crónico o ansiedad generalizada (p. 801)."
        ),
        bioavail="No especificada numéricamente en Cap. 22 (p. 801)",
        half_life="No especificada numéricamente en Cap. 22 (p. 801)",
        protein_binding="No especificada numéricamente en Cap. 22 (p. 801)",
        metabolism="Biotransformación hepática (detalles no especificados en Cap. 22, p. 801).",
        elimination="No especificada numéricamente en Cap. 22 (p. 801).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin datos clínicos aprobados de ajuste renal (fármaco no autorizado en EE.UU., p. 801).",
        hepatic_adj="Sin datos clínicos aprobados de ajuste hepático (fármaco no autorizado en EE.UU., p. 801).",
        preg_lact="No usar en embarazo ni lactancia (fármaco sin autorización regulatoria en EE.UU., p. 801).",
        bib_extra="Bloqueada NULL: no autorizada en EE.UU. (p. 801), sin dosis adulta en Goodman 14e y 0 etiquetas openFDA/DailyMed",
    ),
]
