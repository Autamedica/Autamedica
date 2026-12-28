"""
Verified pharmacological families (6 new) and 37 new active ingredients
extracted from Goodman & Gilman 14e, Chapter 44: Farmacología pulmonar
(pp. 1630-1679, Peter J. Barnes), with cross-chapter PK/class notes from
CH-11 (pp. 375-387), CH-36 (p. 1332), CH-41 (pp. 1514, 1516), and
CH-50 (pp. 1893-1895, 1908).

Strict non-fabrication & source-precedence rules:
- Existing CH-44 records (4 families: FAM-AGONISTAS-BETA2, FAM-ANTILEUCOTRIENOS,
  FAM-CORTICOIDES-INHALADOS, FAM-METILXANTINAS; 9 published drugs:
  DRG-AMINOFILINA, DRG-BECLOMETASONA, DRG-BUDESONIDA, DRG-FLUTICASONA,
  DRG-FORMOTEROL, DRG-IPRATROPIO, DRG-MONTELUKAST, DRG-SALBUTAMOL, DRG-TEOFILINA)
  and all drugs owned by other chapters (incl. 11 beta-agonists in CH-14)
  are NOT modified or duplicated here.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (10 drugs:
  Tiotropio, Umeclidinio, Aclidinio, Glucopirrolato, Ciclesonida, Zafirlukast,
  Zileutón, Tezepelumab, Benzonatato, Doxapram).
- Where Goodman 14e lacks a valid numeric adult regimen (or contains a 1000x
  Spanish print erratum on Roflumilast p. 1646: '500 mg' instead of '500 mcg'),
  official openFDA human monograph labels fill ONLY `guardia_adult_dosing`
  with exact `set_id` and publication date (11 drugs: Roflumilast, Ensifentrina,
  Mometasona, Omalizumab, Mepolizumab, Reslizumab, Benralizumab, Dupilumab,
  Cromoglicato sódico, Dornasa alfa, Guaifenesina).
- Drugs lacking numeric adult pulmonary dosing in Goodman 14e and having 0
  active human pulmonary/monograph labels in openFDA/DailyMed remain explicitly
  blocked with `guardia_adult_dosing = None` and `dosing_source = None`
  (16 drugs: Flunisolida, Sulfato de magnesio, Nedocromil, Doxofilina,
  Enprofilina, Pranlukast, Bambuterol, Tulobuterol, Rimiterol, Carbocisteína,
  Metilcisteína, Erdosteína, Bromhexina, Moguisteína, Gefapixant, Almitrina).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH44 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 44 (Peter J. Barnes)"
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
    bib = f"{REF_CH44}, {pages}."
    if bib_extra:
        bib = f"{REF_CH44}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-44",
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
        "id": "FAM-ANTICOLINERGICOS-INHALADOS",
        "name_es": "Antagonistas muscarínicos inhalados de acción prolongada (LAMA)",
        "parent_family_id": "FAM-ANTIMUSCARINICOS",
        "source_chapter_id": "CH-44",
        "source_pages": "1642-1645, 1669-1670",
        "category": "Broncodilatador anticolinérgico muscarínico inhalado (LAMA)",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Compuestos de amonio cuaternario que antagonizan competitivamente la acetilcolina endógena "
            "en receptores muscarínicos M3 del músculo liso bronquial (vía Gq-PLC-IP3-Ca2+), inhibiendo el "
            "tono broncomotor vagal y la secreción de moco traqueobronquial con disociación lenta de M3/M1 "
            "y escasa absorción sistémica (pp. 1642-1644; Cap. 11 pp. 375, 377-380)."
        ),
        "class_guardia_alerts": [
            "Broncodilatadores de elección para mantenimiento en EPOC y tratamiento adicional en asma grave no controlada con ICS/LABA; NO sirven como rescate de broncoespasmo agudo por inicio lento (pp. 1644, 1669).",
            "Precaución en adultos mayores, hiperplasia prostática benigna (retención urinaria) y glaucoma de ángulo estrecho; evitar contacto ocular con el aerosol (pp. 1644-1645, 1669).",
            "Xerostomía frecuente (10% a 15% de los pacientes), habitualmente transitoria durante el tratamiento continuado (p. 1645).",
            "Evitar duplicación terapéutica crónica entre LAMA y SAMA (ipratropio) o múltiples antimuscarínicos por riesgo aditivo de efectos anticolinérgicos (pp. 1644-1645).",
        ],
        "cross_reactivity_notes": (
            "Efectos anticolinérgicos periféricos compartidos con otros antagonistas muscarínicos cuaternarios "
            "(ipratropio) y terciarios (atropina); mínima penetración a SNC por carga cuaternaria (pp. 1642, 1644-1645; Cap. 11 pp. 375, 380)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH44}, pp. 1642-1645, 1669-1670; Cap. 11 pp. 375-387.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-PDE4",
        "name_es": "Inhibidores de la fosfodiesterasa 4 (PDE4 y PDE3/4) respiratorios",
        "parent_family_id": None,
        "source_chapter_id": "CH-44",
        "source_pages": "1645-1646, 1671",
        "category": "Antiinflamatorio / broncodilatador inhibidor de fosfodiesterasa",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhiben la fosfodiesterasa PDE4 (isoforma predominante en neutrófilos, macrófagos, eosinófilos, "
            "linfocitos T y epitelio respiratorio; y además PDE3 en el caso de ensifentrina inhalada), elevando "
            "el cAMP intracelular para atenuar la inflamación neutrofílica y relajar el músculo liso bronquial (pp. 1645-1646)."
        ),
        "class_guardia_alerts": [
            "NO utilizar nunca como rescate del broncoespasmo agudo: son terapias de mantenimiento en EPOC (pp. 1646, 1671).",
            "Efectos adversos gastrointestinales limitantes de dosis (diarrea, náusea, cefalea) mediados por inhibición de PDE4D en vía sistémica (pp. 1645-1646).",
            "Roflumilast contraindicado en insuficiencia hepática moderada o grave (Child-Pugh B o C) y sujeto a interacciones fuertes con inhibidores e inductores de CYP3A4/CYP1A2 (pp. 1646, 1671).",
        ],
        "cross_reactivity_notes": (
            "Intolerancia GI y cefalea compartidas con metilxantinas por inhibición de PDE4; ensifentrina inhalada "
            "reduce exposición sistémica frente a roflumilast oral (pp. 1645-1646, 1650)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH44}, pp. 1645-1646, 1671.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-BIOLOGICOS-ASMA",
        "name_es": "Anticuerpos monoclonales biológicos para asma grave (anti-IgE, anti-IL-5/IL-5Rα, anti-IL-4Rα, anti-TSLP)",
        "parent_family_id": None,
        "source_chapter_id": "CH-44",
        "source_pages": "1660-1664, 1671-1672",
        "category": "Inmunomodulador biológico monoclonal respiratorio",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Anticuerpos monoclonales humanizados o humanos que bloquean mediadores clave de la inflamación "
            "asmática grave tipo 2 y epitelial: IgE circulante (omalizumab), IL-5 (mepolizumab, reslizumab), "
            "receptor IL-5Rα (benralizumab), receptor común IL-4Rα de IL-4/IL-13 (dupilumab) o alarmina epitelial "
            "TSLP (tezepelumab), reduciendo exacerbaciones y necesidad de corticoesteroides orales (pp. 1660-1664, 1671-1672)."
        ),
        "class_guardia_alerts": [
            "Tratamientos de mantenimiento complementarios para asma grave: NO utilizar para broncoespasmo agudo ni estado asmático; reducir corticoides sistémicos solo de forma gradual (pp. 1660-1662, 1671-1672).",
            "Riesgo de reacciones anafilácticas (especialmente omalizumab <0.1%, reslizumab IV y anti-IL-5 ocasional): administrar en entorno preparado para tratar anafilaxia (pp. 1661-1662).",
            "Evaluar y tratar infecciones helmínticas preexistentes antes de iniciar biológicos anti-T2/anti-TSLP y evitar vacunas de microorganismos vivos atenuados según ficha (pp. 1662, 1671-1672).",
            "Los tratamientos anti-IL-5 y biológicos de asma no se recomiendan de forma sistemática en EPOC (pp. 1660-1661).",
        ],
        "cross_reactivity_notes": (
            "Biológicos proteicos dirigidos a dianas inmunológicas distintas (IgE, IL-5, IL-5Rα, IL-4Rα, TSLP) "
            "sin metabolismo por CYP; posible hipersensibilidad idiosincrásica a anticuerpos monoclonales o excipientes (pp. 1660-1664)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH44}, pp. 1660-1664, 1671-1672.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-CROMONAS",
        "name_es": "Cromonas estabilizadoras de mastocitos (cromoglicato y nedocromil)",
        "parent_family_id": None,
        "source_chapter_id": "CH-44",
        "source_pages": "1634, 1663",
        "category": "Profiláctico antiasmático estabilizador de mastocitos",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Derivados de la quelina administrados por vía tópica/inhalada que regulan la actividad de los "
            "mastocitos y protegen frente a la exposición a alérgenos sin ejercer efecto broncodilatador directo (pp. 1634, 1663)."
        ),
        "class_guardia_alerts": [
            "Sin efecto broncodilatador directo: ineficaces para aliviar crisis asmáticas agudas (p. 1663).",
            "Ya no se recomiendan de rutina para el tratamiento del asma debido a la superior eficacia de los corticoesteroides inhalados (p. 1663).",
        ],
        "cross_reactivity_notes": (
            "Perfil farmacológico y de seguridad similar entre cromoglicato sódico y nedocromil sódico; "
            "administración inhalada obligatoria para efecto en vías respiratorias (pp. 1634, 1663)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH44}, pp. 1634, 1663.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-MUCOLITICOS-EXPECTORANTES",
        "name_es": "Mucolíticos y expectorantes respiratorios",
        "parent_family_id": None,
        "source_chapter_id": "CH-44",
        "source_pages": "1665-1666",
        "category": "Mucolítico / expectorante mucorregulador",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Reducen la viscosidad del esputo rompiendo enlaces disulfuro de glucoproteínas (derivados de "
            "cisteína), hidrolizando DNA extracelular en secreciones purulentas de fibrosis quística (dornasa alfa) "
            "o modulando el aclaramiento mucoso y sensibilidad tusígena (guaifenesina) (pp. 1665-1666)."
        ),
        "class_guardia_alerts": [
            "Evidencia clínica escasa o decepcionante de mucolíticos orales y expectorantes en bronquitis crónica, asma, bronquiectasias y EPOC (p. 1665).",
            "Dornasa alfa indicada específicamente en fibrosis quística tras ciclo de prueba con mejoría clínica/funcional; sin eficacia en asma ni EPOC (p. 1665).",
        ],
        "cross_reactivity_notes": (
            "Grupo heterogéneo sin reactividad cruzada inmunitaria de clase; en dificultad de expectoración, "
            "Goodman prioriza hidratación adecuada e inhalación de vapor sobre expectorantes sin eficacia probada (p. 1665)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH44}, pp. 1665-1666.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ESTIMULANTES-RESPIRATORIOS",
        "name_es": "Estimulantes respiratorios (analépticos ventilatorios)",
        "parent_family_id": None,
        "source_chapter_id": "CH-44",
        "source_pages": "1667-1668",
        "category": "Estimulante respiratorio de quimiorreceptores / bulbar",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Estimulan quimiorreceptores carotídeos periféricos (doxapram a dosis bajas, almitrina ante hipoxia) "
            "y centros respiratorios bulbares (doxapram a dosis altas) para incrementar la ventilación minuto (pp. 1667-1668)."
        ),
        "class_guardia_alerts": [
            "Rara vez indicados en EPOC porque el impulso ventilatorio ya es máximo y pueden ser contraproducentes al aumentar el gasto energético respiratorio; sustituidos en gran medida por ventilación no invasiva (p. 1667).",
            "Doxapram IV aumenta la presión arterial pulmonar y sistémica a dosis altas y provoca ansiedad/alucinaciones; limitar infusión en EPOC a máximo 2 horas (p. 1667).",
            "Almitrina asociada a neuropatía periférica en uso prolongado, con disponibilidad restringida (pp. 1667-1668).",
        ],
        "cross_reactivity_notes": (
            "Mecanismos analépticos distintos a los antagonistas específicos de sobredosis (naloxona para opioides, "
            "flumazenil para benzodiacepinas), que deben preferirse cuando la depresión ventilatoria tiene causa antagonizable (pp. 1667-1668)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH44}, pp. 1667-1668.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # ==================================================================
    # GROUP 1 (1..10): Goodman & Gilman 14e numeric adult dosing
    #                  (dosing_source = "Goodman 14e")
    # ==================================================================
    _drug(
        "DRG-TIOTROPIO",
        "Tiotropio",
        "Tiotropium bromide",
        "Brometo de tiotrópio",
        ["Bromuro de tiotropio", "Tiotropium", "Spiriva", "LAMA"],
        "FAM-ANTICOLINERGICOS-INHALADOS",
        "Broncodilatador anticolinérgico muscarínico de acción prolongada (LAMA)",
        "pp. 1644-1645, 1665, 1669-1670; Cap. 11 pp. 375, 377-378, 380-381, 387",
        "critical",
        [
            "Tratamiento broncodilatador de mantenimiento de primera elección en EPOC (reduce atrapamiento aéreo, exacerbaciones y mortalidad por todas las causas; pp. 1644, 1669).",
            "Tratamiento broncodilatador adicional en asma grave no controlada de forma adecuada con ICS + LABA (p. 1644).",
            "Combinación fija LABA/LAMA con olodaterol una vez al día en EPOC (pp. 1644, 1669-1670).",
        ],
        (
            "Antagonista muscarínico de amonio cuaternario de acción prolongada (>24 h) que bloquea los "
            "receptores M1, M2 y M3 pero se disocia lentamente de M3 y M1 frente a M2 (selectividad cinética "
            "M3/M1), inhibiendo la broncoconstricción vagal sin incrementar la liberación presináptica de ACh "
            "ni alterar la depuración mucociliar (pp. 1644-1645, 1665; Cap. 11 pp. 377-380)."
        ),
        "Amina cuaternaria con absorción sistémica limitada tras inhalación; ~90% de la dosis inhalada se deglute con absorción GI mínima y excreción fecal predominante (p. 1644; Cap. 11 pp. 375, 380).",
        "Duración broncodilatadora >24 h (administración una vez al día) por disociación lenta del receptor M3; inicio más lento que ipratropio (p. 1644; Cap. 11 p. 380).",
        "No cuantificada en Cap. 44/Cap. 11; exposición sistémica muy baja por vía inhalada (p. 1644; Cap. 11 p. 380).",
        "Metabolismo sistémico mínimo; la fracción deglutida se excreta inalterada en heces (Cap. 11 p. 380).",
        "Excreción fecal predominante de la fracción deglutida y eliminación renal de la pequeña fracción absorbida desde el pulmón (p. 1644; Cap. 11 p. 380).",
        (
            "Inhalación oral (inhalador de niebla suave): 2.5 mcg (2 inhalaciones de 1.25 mcg/sesión) una vez "
            "al día (p. 1669). En combinación fija tiotropio/olodaterol para mantenimiento de EPOC: 2 inhalaciones "
            "(2.5 mcg de tiotropio / 2.5 mcg de olodaterol por inhalación) una vez al día (pp. 1669-1670). "
            "También disponible en inhalador de polvo seco (DPI) una vez al día (p. 1644)."
        ),
        "Goodman 14e",
        "No se especifica reducción numérica de dosis en Cap. 44; vigilar efectos anticolinérgicos sistémicos en deterioro renal moderado a grave dada la baja absorción sistémica (pp. 1644-1645).",
        "No requiere ajuste específico por hepatopatía descrito en Cap. 44 (p. 1644).",
        "No se detallan restricciones teratogénicas específicas en Cap. 44; absorción sistémica mínima por vía inhalada, valorar relación riesgo-beneficio en embarazo y lactancia (p. 1644).",
        "Cap. 11 pp. 375, 377-378, 380-381, 387",
    ),
    _drug(
        "DRG-UMECLIDINIO",
        "Umeclidinio",
        "Umeclidinium bromide",
        "Brometo de umeclidínio",
        ["Bromuro de umeclidinio", "Umeclidinium", "Incruse", "LAMA"],
        "FAM-ANTICOLINERGICOS-INHALADOS",
        "Broncodilatador anticolinérgico muscarínico de acción prolongada (LAMA)",
        "pp. 1644-1645, 1669; Cap. 11 pp. 375, 377, 380, 387",
        "high",
        [
            "Tratamiento broncodilatador de mantenimiento una vez al día en EPOC moderada a grave (pp. 1644, 1669).",
            "Combinación fija dual con vilanterol (LABA/LAMA) o triple con furoato de fluticasona/vilanterol (ICS/LABA/LAMA) una vez al día en EPOC (pp. 1644-1645, 1669).",
        ],
        (
            "Antagonista competitivo de amonio cuaternario de acción prolongada (>24 h) de los receptores "
            "muscarínicos M3 del músculo liso bronquial, con efectos broncodilatadores clínicos muy similares "
            "al tiotropio y escasa absorción sistémica o paso al SNC (p. 1644; Cap. 11 pp. 375, 377, 380)."
        ),
        "Amina cuaternaria de absorción sistémica muy limitada por vía inhalada u oral; no atraviesa barrera hematoencefálica (p. 1644; Cap. 11 pp. 375, 380).",
        "Duración broncodilatadora >=24 h apta para dosificación una vez al día en DPI (p. 1644; Cap. 11 p. 380).",
        "No cuantificada en Cap. 44/Cap. 11; exposición plasmática mínima (Cap. 11 p. 380).",
        "Exposición sistémica muy baja por vía inhalada; fracción deglutida se elimina sin absorción significativa (p. 1644; Cap. 11 p. 380).",
        "Predominantemente fecal para la fracción deglutida; mínima exposición sistémica renal/hepática (p. 1644; Cap. 11 p. 380).",
        (
            "Inhalado (DPI) para mantenimiento de EPOC: 62.5 mcg (1 inhalación) una vez al día (p. 1669). "
            "En combinación fija umeclidinio/vilanterol: 1 inhalación (62.5 mcg de umeclidinio / 25 mcg de "
            "vilanterol) una vez al día (p. 1669)."
        ),
        "Goodman 14e",
        "No se requiere ajuste específico en Cap. 44; precaución clínica en retención urinaria y glaucoma de ángulo estrecho (pp. 1644-1645, 1669).",
        "No se especifica ajuste por hepatopatía en Cap. 44 (p. 1644).",
        "Sin datos específicos en embarazo o lactancia en Cap. 44; absorción sistémica escasa por vía inhalada, evaluar beneficio-riesgo (p. 1644).",
        "Cap. 11 pp. 375, 377, 380, 387",
    ),
    _drug(
        "DRG-ACLIDINIO",
        "Aclidinio",
        "Aclidinium bromide",
        "Brometo de aclidínio",
        ["Bromuro de aclidinio", "Aclidinium", "Tudorza", "LAMA"],
        "FAM-ANTICOLINERGICOS-INHALADOS",
        "Broncodilatador anticolinérgico muscarínico de acción prolongada (LAMA)",
        "pp. 1644-1645, 1669; Cap. 11 pp. 375, 377-378, 380, 387",
        "high",
        [
            "Tratamiento broncodilatador de mantenimiento dos veces al día en EPOC (pp. 1644, 1669).",
            "Combinación fija dual LABA/LAMA con formoterol dos veces al día en EPOC (p. 1644).",
        ],
        (
            "Antagonista muscarínico de amonio cuaternario de acción prolongada administrado cada 12 h en DPI, "
            "con menor afinidad por M2 y disociación más rápida de M2 que de M3; se hidroliza rápidamente en "
            "plasma a metabolitos inactivos, minimizando la exposición sistémica (p. 1644; Cap. 11 pp. 378, 380)."
        ),
        "Amina cuaternaria con muy baja biodisponibilidad sistémica tras inhalación y rápida hidrólisis plasmática a metabolitos inactivos (Cap. 11 pp. 375, 378, 380).",
        "Duración broncodilatadora local de ~12 h (dos veces al día) con vida media plasmática muy corta por hidrólisis rápida en plasma (p. 1644; Cap. 11 pp. 378, 380).",
        "No cuantificada en Cap. 44/Cap. 11; exposición sistémica muy reducida por hidrólisis plasmática rápida (Cap. 11 p. 378).",
        "Hidrólisis plasmática rápida a metabolitos inactivos independientes de CYP (Cap. 11 p. 378).",
        "Excreción de metabolitos inactivos tras hidrólisis rápida y eliminación fecal de la fracción deglutida (Cap. 11 pp. 378, 380).",
        "Inhalado (DPI) para mantenimiento de EPOC: 400 mcg (1 inhalación) dos veces al día (p. 1669).",
        "Goodman 14e",
        "Exposición sistémica mínima por hidrólisis plasmática rápida; mantener precaución en retención urinaria y glaucoma de ángulo estrecho (pp. 1644-1645; Cap. 11 p. 378).",
        "No requiere ajuste hepático específico en Cap. 44 por hidrólisis plasmática rápida (Cap. 11 p. 378).",
        "Sin datos específicos en embarazo o lactancia en Cap. 44; valorar beneficio-riesgo dada su exposición sistémica mínima (p. 1644; Cap. 11 p. 378).",
        "Cap. 11 pp. 375, 377-378, 380, 387",
    ),
    _drug(
        "DRG-GLUCOPIRROLATO",
        "Glucopirrolato",
        "Glycopyrrolate",
        "Brometo de glicopirrônio",
        ["Bromuro de glucopirrolato", "Glicopirronio", "Glycopyrronium", "Seebri", "LAMA"],
        "FAM-ANTICOLINERGICOS-INHALADOS",
        "Broncodilatador anticolinérgico muscarínico de acción prolongada (LAMA)",
        "pp. 1644-1645, 1669; Cap. 11 pp. 382-384, 387",
        "high",
        [
            "Tratamiento broncodilatador de mantenimiento en EPOC en inhalador de polvo seco (pp. 1644, 1669).",
            "Combinación fija LABA/LAMA (indacaterol/glucopirrolato o formoterol/glucopirrolato) y terapia triple ICS/LABA/LAMA (budesonida o beclometasona + formoterol + glucopirrolato) en EPOC (pp. 1644-1645, 1669).",
            "Usos extrapulmonares documentados en Cap. 11: bloqueo de efectos muscarínicos de neostigmina, sialorrea e hiperhidrosis axilar (Cap. 11 pp. 382-384, 387).",
        ],
        (
            "Antagonista competitivo de amonio cuaternario de los receptores muscarínicos M3 en músculo liso "
            "bronquial (efectos clínicos en EPOC muy similares a tiotropio) con muy baja penetración al SNC "
            "por su estructura cuaternaria (pp. 1644-1645; Cap. 11 pp. 382-383, 387)."
        ),
        "Amina cuaternaria con baja absorción sistémica por vía inhalada u oral y mínima penetración a SNC (pp. 1644-1645; Cap. 11 pp. 383, 387).",
        "Duración broncodilatadora de 12 a 24 h según formulación (esquema DPI 15.6 mcg dos veces al día en Cuadro resumen p. 1669; una vez al día en otras formulaciones p. 1644).",
        "No cuantificada en Cap. 44/Cap. 11.",
        "Mínimo metabolismo sistémico por vía inhalada (p. 1644).",
        "Eliminación predominante fecal de fracción deglutida y renal de la fracción absorbida; escasa exposición sistémica en uso inhalado normal (pp. 1644-1645).",
        (
            "Inhalado (DPI) para mantenimiento de EPOC: 1 cápsula (15.6 mcg) inhalada dos veces al día (p. 1669). "
            "En combinación fija glucopirrolato/indacaterol: 1 inhalación (15.6 mcg de glucopirrolato / 27.5 mcg "
            "de indacaterol) dos veces al día (p. 1669)."
        ),
        "Goodman 14e",
        "Precaución en adultos mayores y retención urinaria; vigilar efectos anticolinérgicos periféricos si existe deterioro renal relevante (pp. 1644-1645; Cap. 11 p. 382).",
        "No se describe ajuste hepático específico en Cap. 44 (p. 1644).",
        "Sin datos específicos en embarazo o lactancia en Cap. 44; evaluar riesgo-beneficio considerando su baja absorción sistémica inhalada (p. 1644).",
        "Cap. 11 pp. 382-384, 387",
    ),
    _drug(
        "DRG-CICLESONIDA",
        "Ciclesonida",
        "Ciclesonide",
        "Ciclesonida",
        ["Alvesco", "Desciclesonida", "ICS"],
        "FAM-CORTICOIDES-INHALADOS",
        "Corticoesteroide inhalado (ICS) profármaco de activación pulmonar",
        "pp. 1635, 1654-1657, 1670; Cap. 50 pp. 1894, 1908",
        "high",
        [
            "Tratamiento antiinflamatorio de mantenimiento de primera línea en asma persistente (MDI; pp. 1654-1655, 1657, 1670).",
            "Rinitis alérgica en formulación intranasal (p. 1654; Cap. 50 p. 1894).",
        ],
        (
            "Profármaco glucocorticoide inactivo que es hidrolizado localmente por esterasas del aparato "
            "respiratorio a su metabolito activo desciclesonida, uniéndose al receptor de glucocorticoides (GR) "
            "para reclutar HDAC2, inhibir NF-κB/AP-1 y suprimir la inflamación eosinofílica con el menor perfil "
            "de efectos sistémicos entre los ICS (pp. 1635, 1652, 1654, 1657, 1670; Cap. 50 p. 1908)."
        ),
        "Baja biodisponibilidad oral por extenso metabolismo hepático de primer paso y activación pulmonar selectiva como profármaco (pp. 1635, 1654, 1657; Cap. 50 p. 1908).",
        "Duración pulmonar prolongada apta para 1 o 2 administraciones diarias; efecto antiinflamatorio en esputo en pocas horas (pp. 1654-1655, 1670).",
        "No cuantificada en Cap. 44; alto índice terapéutico con mínima supresión del eje HPA (p. 1657; Cap. 50 p. 1908).",
        "Activación por esterasas pulmonares a desciclesonida y rápido metabolismo hepático de primer paso (CYP3A4) de la fracción deglutida/absorbida (pp. 1635, 1654, 1657; Cap. 50 p. 1908).",
        "Metabolismo hepático rápido a metabolitos inactivos tras absorción sistémica (p. 1657; Cap. 50 p. 1908).",
        (
            "Inhalado (MDI) en mantenimiento de asma: 80 mcg dos veces al día (p. 1670); puede ser eficaz una "
            "vez al día en asma leve cuando se requieren dosis equivalentes <=400 mcg/día (pp. 1655, 1670)."
        ),
        "Goodman 14e",
        "No requiere ajuste renal específico en Cap. 44 (eliminación metabólica hepática; p. 1657).",
        "Metabolismo hepático extenso; vigilar signos de exposición sistémica en hepatopatía grave o coadministración con inhibidores potentes de CYP3A4 (pp. 1654, 1657).",
        "Menor supresión del eje HPA y efectos sistémicos entre los ICS (p. 1670); utilizar la dosis mínima eficaz para controlar el asma durante embarazo y lactancia (pp. 1655-1657).",
        "Cap. 50 pp. 1894, 1908",
    ),
    _drug(
        "DRG-ZAFIRLUKAST",
        "Zafirlukast",
        "Zafirlukast",
        "Zafirlucaste",
        ["Accolate", "LTRA", "Antileucotrieno"],
        "FAM-ANTILEUCOTRIENOS",
        "Antagonista selectivo de los receptores CysLT1 de leucotrienos (LTRA)",
        "pp. 1649, 1659-1660, 1671; Cap. 36 p. 1332; Cap. 41 p. 1516",
        "medium",
        [
            "Tratamiento oral de mantenimiento del asma persistente leve a moderada (menos eficaz que los ICS; pp. 1659, 1671).",
            "Asma sensible al ácido acetilsalicílico (aunque inferior a los ICS; p. 1659). Sin utilidad en EPOC (p. 1659).",
        ],
        (
            "Antagonista competitivo selectivo del receptor cisteinil-leucotrieno CysLT1 en vías respiratorias, "
            "inhibiendo broncoconstricción, hiperreactividad, exudación plasmática, secreción de moco e "
            "inflamación eosinofílica inducidas por LTC4/LTD4/LTE4 (pp. 1658-1659; Cap. 41 p. 1516)."
        ),
        "Administración oral bien tolerada (p. 1659); biodisponibilidad numérica no detallada en Cap. 44.",
        "Compatible con administración oral dos veces al día (p. 1671).",
        "No cuantificada en Cap. 44.",
        "Metabolismo hepático e inhibición de enzimas CYP (incluyendo CYP2C9 y metabolismo de teofilina; p. 1649 Cuadro 44-2; Cap. 36 p. 1332).",
        "Eliminación principalmente metabólica hepática (p. 1649).",
        "Oral (mantenimiento del asma): 20 mg dos veces al día (p. 1671).",
        "Goodman 14e",
        "No se reporta ajuste renal específico en Cap. 44 (p. 1659).",
        "Precaución en hepatopatía por metabolismo hepático e inhibición CYP (p. 1649).",
        "Sin datos teratogénicos específicos detallados en Cap. 44; menos eficaz que los ICS, que constituyen la primera línea en asma durante el embarazo (pp. 1655, 1659).",
        "Cap. 36 p. 1332; Cap. 41 p. 1516",
    ),
    _drug(
        "DRG-ZILEUTON",
        "Zileutón",
        "Zileuton",
        "Zileutona",
        ["Zileuton", "Zyflo", "Inhibidor 5-LO"],
        "FAM-ANTILEUCOTRIENOS",
        "Inhibidor selectivo de la 5-lipoxigenasa (5-LO / modificador de leucotrienos)",
        "pp. 1649, 1659-1660, 1671; Cap. 41 pp. 1514, 1516",
        "medium",
        [
            "Tratamiento oral de mantenimiento del asma persistente y asma sensible al ácido acetilsalicílico (p. 1659, 1671).",
            "Sin beneficio claro demostrado en EPOC pese a reducir síntesis de LTB4 (pp. 1659-1660).",
        ],
        (
            "Inhibidor selectivo de la enzima 5'-lipoxigenasa (5-LO) sin inhibir vías de ciclooxigenasa, "
            "bloqueando la síntesis tanto de cisteinil-leucotrienos (LTC4/LTD4/LTE4) como de LTB4 (quimiotáctico "
            "de neutrófilos) y 5-Oxo-ETE (quimiotáctico de eosinófilos) (p. 1659; Cap. 41 pp. 1514, 1516)."
        ),
        "Oral; requiere dosificación frecuente (4 veces al día en liberación inmediata o 2 veces al día en liberación prolongada; pp. 1659, 1671).",
        "Corta en liberación inmediata (exige 4 dosis/día; p. 1659); formulación de liberación prolongada cada 12 h (p. 1671).",
        "No cuantificada en Cap. 44.",
        "Metabolismo hepático e inhibición de enzimas CYP (disminuye depuración de teofilina en Cuadro 44-2 p. 1649).",
        "Eliminación principalmente hepática (pp. 1649, 1659, 1671).",
        "Oral (mantenimiento del asma): 600 mg cuatro veces al día (liberación inmediata) o 1200 mg dos veces al día (liberación prolongada) (p. 1671).",
        "Goodman 14e",
        "No se describe ajuste renal específico en Cap. 44 (p. 1659).",
        "CONTRAINDICADO / NO USAR si existe disfunción hepática o elevación de alanino aminotransferasa (ALT) por hepatotoxicidad documentada (pp. 1659, 1671).",
        "No recomendado como primera línea en embarazo/lactancia por riesgo de hepatotoxicidad y disponibilidad de corticoesteroides inhalados más seguros y eficaces (pp. 1655, 1659).",
        "Cap. 41 pp. 1514, 1516",
    ),
    _drug(
        "DRG-TEZEPELUMAB",
        "Tezepelumab",
        "Tezepelumab-ekko",
        "Tezepelumabe",
        ["Tezepelumab-ekko", "Tezspire", "Anti-TSLP"],
        "FAM-BIOLOGICOS-ASMA",
        "Anticuerpo monoclonal humano anti-linfopoyetina del estroma tímico (anti-TSLP)",
        "pp. 1664, 1671-1672",
        "high",
        [
            "Tratamiento complementario de mantenimiento para asma grave en adultos y adolescentes >=12 años, eficaz tanto en asma eosinofílica T2 (~70% reducción de agudizaciones) como en asma no tipo 2 (pp. 1664, 1671-1672).",
        ],
        (
            "Anticuerpo monoclonal humano que bloquea la alarmina epitelial TSLP (linfopoyetina del estroma "
            "tímico), inhibiendo en paralelo la cascada de IL-5 (disminuye eosinófilos en sangre), IL-4/IL-13 "
            "(reduce FeNO) y vías inflamatorias no-T2 en las vías respiratorias (p. 1664)."
        ),
        "Administración subcutánea cada 4 semanas (pp. 1671-1672).",
        "Compatible con administración subcutánea cada 4 semanas (pp. 1671-1672).",
        "Anticuerpo monoclonal IgG; sin unión competitiva relevante a proteínas plasmáticas de fármacos pequeños.",
        "Catabolismo proteico proteolítico similar a inmunoglobulinas endógenas (no metabolizado por CYP).",
        "Degradación catabólica en péptidos/aminoácidos; no depende de excreción renal ni metabolismo CYP.",
        "Asma grave (tratamiento complementario de mantenimiento en adultos y >=12 años): 210 mg por vía subcutánea cada 4 semanas (pp. 1671-1672).",
        "Goodman 14e",
        "No requiere ajuste renal específico (catabolismo de IgG independiente de filtración glomerular).",
        "No requiere ajuste hepático específico (sin metabolismo CYP).",
        "Sin datos específicos en embarazo o lactancia en Cap. 44; los anticuerpos IgG atraviesan la placenta, valorar riesgo-beneficio. Tratar infecciones helmínticas antes de iniciar y evitar vacunas vivas atenuadas (pp. 1671-1672).",
    ),
    _drug(
        "DRG-BENZONATATO",
        "Benzonatato",
        "Benzonatate",
        "Benzonatato",
        ["Tessalon", "Antitusivo periférico"],
        None,
        "Antitusígeno anestésico local de acción periférica (derivado del ácido paraaminobenzoico)",
        "p. 1666",
        "medium",
        [
            "Alivio sintomático de la tos mediante supresión periférica del reflejo tusígeno (p. 1666).",
        ],
        (
            "Anestésico local estructuralmente relacionado con la tetracaína/PABA que actúa periféricamente "
            "anestesiando los receptores de estiramiento situados en vías respiratorias, pulmones y pleura, "
            "amortiguando así el reflejo de la tos (p. 1666)."
        ),
        "Oral; acción periférica tras absorción sistémica (p. 1666).",
        "Compatible con dosificación tres veces al día (p. 1666).",
        "No cuantificada en Cap. 44.",
        "Hidrólisis metabólica que genera ácido paraaminobenzoico (PABA), implicado en reacciones alérgicas graves (p. 1666).",
        "Excreción de metabolitos (incluyendo PABA); detalle PK no especificado en Cap. 44 (p. 1666).",
        "Oral (antitusígeno en adultos): 100 mg tres veces al día, hasta un máximo de 600 mg/día si es necesario (p. 1666).",
        "Goodman 14e",
        "No se detalla ajuste renal específico en Cap. 44 (p. 1666).",
        "No se detalla ajuste hepático específico en Cap. 44 (p. 1666).",
        "Sin datos específicos de seguridad en embarazo o lactancia en Cap. 44; evitar uso innecesario y recordar que la tos es un reflejo defensivo en infección bacteriana (pp. 1665-1666).",
    ),
    _drug(
        "DRG-DOXAPRAM",
        "Doxapram",
        "Doxapram",
        "Doxapram",
        ["Dopram", "Estimulante respiratorio"],
        "FAM-ESTIMULANTES-RESPIRATORIOS",
        "Estimulante respiratorio intravenoso (analéptico carotídeo y bulbar)",
        "p. 1667",
        "medium",
        [
            "Depresión respiratoria posanestésica, sobredosis de sedantes (cuando no existe antagonista específico) e hipoventilación idiopática (p. 1667).",
            "Insuficiencia ventilatoria en EPOC solo de forma excepcional y limitada a 2 horas (sustituido en gran medida por ventilación no invasiva; p. 1667).",
        ],
        (
            "A dosis bajas (0.5 mg/kg IV) estimula quimiorreceptores carotídeos periféricos; a dosis más altas "
            "estimula directamente los centros respiratorios del bulbo raquídeo, con efecto transitorio que "
            "exige infusión intravenosa continua para respuesta sostenida (p. 1667)."
        ),
        "Administración estrictamente intravenosa (bolo inicial seguido de goteo IV continuo; p. 1667).",
        "Efecto clínico transitorio tras bolo IV que requiere goteo continuo para sostener la estimulación ventilatoria (p. 1667).",
        "No cuantificada en Cap. 44.",
        "Eliminación mixta hepática y renal (p. 1667).",
        "Participan tanto el riñón como el hígado en la eliminación del doxapram (p. 1667).",
        (
            "IV: dosis baja inicial de 0.5 mg/kg IV; para efecto sostenido, goteo intravenoso continuo de "
            "0.3 a 3 mg/kg por minuto. En pacientes con EPOC, limitar el goteo continuo a un máximo de 2 horas (p. 1667)."
        ),
        "Goodman 14e",
        "Precaución en deterioro de la función renal porque el riñón participa en su eliminación (p. 1667).",
        "Precaución en deterioro de la función hepática porque el hígado participa en su eliminación (p. 1667).",
        "Sin datos específicos en embarazo o lactancia en Cap. 44; reservar para indicaciones críticas hospitalarias ante riesgo de hipertensión sistémica/pulmonar y neurotoxicidad (p. 1667).",
    ),
    # ==================================================================
    # GROUP 2 (11..21): Goodman NULL (or print erratum on Roflumilast)
    #                   filled strictly from openFDA label with set_id/date
    #                   (dosing_source = "FDA label")
    # ==================================================================
    _drug(
        "DRG-ROFLUMILAST",
        "Roflumilast",
        "Roflumilast",
        "Roflumilaste",
        ["Daliresp", "Daxas", "N-óxido de roflumilast", "Inhibidor PDE4"],
        "FAM-INHIBIDORES-PDE4",
        "Inhibidor oral no selectivo de la fosfodiesterasa 4 (PDE4)",
        "pp. 1645-1646, 1671",
        "high",
        [
            "Tratamiento antiinflamatorio oral complementario en EPOC grave (FEV1 <50% predicho) con bronquitis crónica y agudizaciones frecuentes pese a triple terapia inhalada ICS + LABA + LAMA (~20% reducción de agudizaciones; pp. 1646, 1671).",
            "Asma leve a moderada-grave con inflamación predominantemente neutrofílica (pp. 1646, 1671). NO usar para broncoespasmo agudo.",
        ],
        (
            "Inhibidor oral no selectivo de la PDE4 convertido extensamente en su metabolito más activo y de "
            "acción prolongada, el N-óxido de roflumilast, que eleva el cAMP en neutrófilos, macrófagos y "
            "células estructurales pulmonares para atenuar la inflamación crónica (pp. 1645-1646)."
        ),
        "Buena absorción oral con biodisponibilidad cercana a 80% (p. 1646).",
        "Acción prolongada mediada por su metabolito activo N-óxido de roflumilast, permitiendo dosificación una vez al día (pp. 1645-1646).",
        "No cuantificada en Cap. 44.",
        "Metabolismo hepático extenso al metabolito activo N-óxido por CYP3A4 y CYP1A2 (nota: p. 1671 imprime errata 'CYP4A3', corresponde a CYP3A4 según p. 1646).",
        "Roflumilast y su metabolito activo N-óxido se excretan en gran medida como conjugados en la orina (p. 1646).",
        (
            "Oral (mantenimiento de EPOC grave): 500 mcg una vez al día con o sin alimentos (puede iniciarse "
            "con 250 mcg una vez al día durante 4 semanas para disminuir intolerancia/discontinuación antes de "
            "pasar a la dosis terapéutica de mantenimiento de 500 mcg/día; nota de seguridad: Goodman 14e "
            "edición española p. 1646 contiene errata de imprenta '500 mg', verificada como 500 mcg en etiqueta "
            "FDA Roflumilast, setid 30dd6eae-6435-cae1-e063-6294a90a003b, 2026-12-17)."
        ),
        "FDA label",
        "No se reporta ajuste renal obligatorio en Cap. 44 pese a excreción urinaria de conjugados (p. 1646).",
        "CONTRAINDICADO en insuficiencia hepática moderada o grave (Child-Pugh B o C) por acumulación sistémica (pp. 1646, 1671).",
        "Datos insuficientes de seguridad durante el embarazo: utilizar con precaución y solo si los beneficios superan el riesgo fetal (p. 1646).",
        "FDA label: Roflumilast (setid 30dd6eae-6435-cae1-e063-6294a90a003b, 2026-12-17)",
    ),
    _drug(
        "DRG-ENSIFENTRINA",
        "Ensifentrina",
        "Ensifentrine",
        "Ensifentrina",
        ["RPL554", "Ohtuvayre", "Inhibidor dual PDE3/4"],
        "FAM-INHIBIDORES-PDE4",
        "Inhibidor inhalado dual de fosfodiesterasas PDE3 y PDE4",
        "p. 1646",
        "medium",
        [
            "Tratamiento de mantenimiento nebulizado de la EPOC en adultos (broncodilatación adicional al LAMA y reducción de síntomas; p. 1646). NO usar como rescate en broncoespasmo agudo.",
        ],
        (
            "Inhibidor inhalado dual de PDE3 y PDE4 con selectividad de 3.5 órdenes de magnitud para PDE3 "
            "sobre PDE4, induciendo broncodilatación en EPOC y asma principalmente vía inhibición de PDE3 con "
            "actividad antiinflamatoria PDE4 modesta (p. 1646)."
        ),
        "Administración inhalada mediante nebulizador de chorro estándar con boquilla; formulaciones en polvo seco/pMDI en desarrollo (p. 1646).",
        "Compatible con administración nebulizada cada 12 horas.",
        "No cuantificada en Cap. 44.",
        "Acción local inhalada con exposición sistémica limitada frente a inhibidores PDE4 orales (p. 1646).",
        "No detallada en Cap. 44 (descrito en estudios fase III al cierre editorial de Goodman 14e p. 1646).",
        (
            "Inhalación oral (nebulizador de chorro estándar con boquilla, mantenimiento de EPOC en adultos): "
            "3 mg (1 ampolla unidosis) dos veces al día, mañana y noche; NO usar para rescate de broncoespasmo "
            "agudo (FDA label: Ohtuvayre, setid e6433c98-41a0-4f99-8f7f-d0e9db6e3f40, 2026-10-13)."
        ),
        "FDA label",
        "No se reporta ajuste renal específico en Cap. 44 (p. 1646).",
        "Precaución en hepatopatía moderada a grave (datos limitados en Cap. 44; evaluar balance beneficio-riesgo).",
        "Sin datos específicos en embarazo o lactancia en Cap. 44; evaluar riesgo-beneficio (p. 1646).",
        "FDA label: Ohtuvayre (setid e6433c98-41a0-4f99-8f7f-d0e9db6e3f40, 2026-10-13)",
    ),
    _drug(
        "DRG-MOMETASONA",
        "Mometasona",
        "Mometasone furoate",
        "Furoato de mometasona",
        ["Furoato de mometasona", "Asmanex", "Nasonex", "ICS"],
        "FAM-CORTICOIDES-INHALADOS",
        "Corticoesteroide inhalado e intranasal (ICS)",
        "pp. 1654-1655, 1657; Cap. 50 pp. 1895, 1908",
        "high",
        [
            "Tratamiento antiinflamatorio de mantenimiento de primera línea en asma persistente en adultos y niños (DPI/HFA; pp. 1654-1655, 1657).",
            "Rinitis alérgica, rinosinusitis y poliposis nasal en formulación intranasal (Cap. 50 p. 1908).",
        ],
        (
            "Glucocorticoide sintético inhalado que activa el receptor GR citosólico, recluta HDAC2 e inhibe "
            "NF-κB y la transcripción de citocinas TH2, induciendo apoptosis eosinofílica y reduciendo edema e "
            "hiperreactividad bronquial con alto metabolismo hepático de primer paso (pp. 1652-1654, 1657)."
        ),
        "Baja biodisponibilidad oral por extenso metabolismo hepático de primer paso (mayor que beclometasona), reduciendo efectos sistémicos (pp. 1654, 1657; Cap. 50 p. 1908).",
        "Eficaz en administración una vez al día en asma leve o dos veces al día según gravedad/dispositivo (p. 1655).",
        "No cuantificada en Cap. 44.",
        "Elevado metabolismo hepático de primer paso mediado principalmente por CYP3A4 (pp. 1654, 1657).",
        "Eliminación principalmente metabólica hepática a metabolitos inactivos (p. 1657; Cap. 50 p. 1908).",
        (
            "Asma en adultos y >=12 años — DPI (Twisthaler): inicio 220 mcg inhalados una vez al día por la "
            "noche, máximo 440 mcg/día (en pacientes con corticoides orales previos: 440 mcg cada 12 h, máximo "
            "880 mcg/día); HFA (pMDI): 2 inhalaciones cada 12 h de 100 mcg (400 mcg/día) o 200 mcg (800 mcg/día) "
            "según terapia previa; enjuagar la boca tras cada inhalación (FDA label: ASMANEX HFA setid "
            "0c6d63da-41bc-4894-bead-198e66c848ac y ASMANEX TWISTHALER setid 10b36fb2-6b0d-4f20-b197-3564d6f594b9, 2026-07-07)."
        ),
        "FDA label",
        "No requiere ajuste renal específico (metabolismo hepático extenso; p. 1657).",
        "Metabolismo hepático extenso por CYP3A4: vigilar signos de hipercortisolismo/supresión HPA en hepatopatía grave o junto a inhibidores fuertes de CYP3A4 (pp. 1654, 1657).",
        "Usar la dosis mínima eficaz para mantener control del asma en embarazo y lactancia; menor absorción sistémica que beclometasona a dosis equivalentes (pp. 1655-1657).",
        "Cap. 50 pp. 1895, 1908; FDA label: ASMANEX HFA/TWISTHALER (setid 0c6d63da-41bc-4894-bead-198e66c848ac / 10b36fb2-6b0d-4f20-b197-3564d6f594b9, 2026-07-07)",
    ),
    _drug(
        "DRG-OMALIZUMAB",
        "Omalizumab",
        "Omalizumab",
        "Omalizumabe",
        ["Xolair", "Anti-IgE"],
        "FAM-BIOLOGICOS-ASMA",
        "Anticuerpo monoclonal humanizado anti-IgE",
        "pp. 1660-1661, 1671",
        "high",
        [
            "Asma alérgica grave mal controlada pese a dosis altas de ICS/LABA o corticoesteroides orales (reduce agudizaciones y necesidad de esteroides; pp. 1661, 1671).",
            "Asma no atópica con IgE circulante normal (reducción de IgE local en mucosa bronquial) y prevención preestacional de agudizaciones (p. 1661).",
            "Protección contra anafilaxia durante inmunoterapia específica y rinitis alérgica grave concomitante (p. 1661).",
        ],
        (
            "Anticuerpo monoclonal humanizado que se une a la IgE circulante e impide su fijación a receptores "
            "de alta afinidad (FcεRI) en mastocitos/células dendríticas y de baja afinidad (FcεRII/CD23), "
            "reduciendo la IgE libre y potenciando respuestas antivirales de interferón tipo 1 frente a rinovirus (pp. 1660-1661)."
        ),
        "Administración subcutánea cada 2 o 4 semanas; dosis individualizada por IgE sérica total basal y peso (p. 1661).",
        "Vida media prolongada de IgG compatible con administración SC cada 2 a 4 semanas (p. 1661).",
        "Anticuerpo monoclonal IgG1; forma complejos inmunes solubles con IgE libre.",
        "Catabolismo proteico proteolítico / sistema reticuloendotelial (no metabolizado por CYP).",
        "Aclaramiento catabólico de complejos IgG/IgE sin dependencia de función renal ni CYP.",
        (
            "Asma alérgica persistente moderada a grave: 75 a 375 mg por vía subcutánea cada 2 o 4 semanas, "
            "determinando dosis exacta (mg) y frecuencia según IgE sérica total basal (UI/mL) y peso corporal (kg) "
            "conforme a las tablas oficiales; realizar prueba terapéutica habitualmente >4 meses (Goodman p. 1661; "
            "FDA label: XOLAIR, setid 7f6a2191-adfb-48b9-9bfa-0d9920479f0d, 2026-11-13)."
        ),
        "FDA label",
        "No requiere ajuste renal específico (catabolismo de inmunoglobulinas).",
        "No requiere ajuste hepático específico (sin metabolismo CYP).",
        "Sin contraindicación absoluta en Cap. 44; los anticuerpos IgG atraviesan la placenta y pasan en pequeña proporción a leche materna, evaluar riesgo-beneficio en asma grave mal controlada (p. 1661).",
        "FDA label: XOLAIR (setid 7f6a2191-adfb-48b9-9bfa-0d9920479f0d, 2026-11-13)",
    ),
    _drug(
        "DRG-MEPOLIZUMAB",
        "Mepolizumab",
        "Mepolizumab",
        "Mepolizumabe",
        ["Nucala", "Anti-IL-5"],
        "FAM-BIOLOGICOS-ASMA",
        "Anticuerpo monoclonal humanizado anti-interleucina 5 (anti-IL-5)",
        "pp. 1661-1662, 1671",
        "high",
        [
            "Asma eosinofílica grave (eosinófilos en sangre >300 células/μL): reduce agudizaciones en ~50% y disminuye la dosis de mantenimiento de corticoides orales en >=50% (pp. 1661, 1671).",
            "No eficaz para reducir exacerbaciones en EPOC (p. 1661).",
        ],
        (
            "Anticuerpo monoclonal humanizado dirigido contra la interleucina-5 (IL-5) circulante, impidiendo "
            "su unión al receptor IL-5Rα en eosinófilos y suprimiendo la maduración, cebado, supervivencia e "
            "inflamación eosinofílica de las vías respiratorias (pp. 1661-1662)."
        ),
        "Administración subcutánea cada 4 semanas (p. 1661).",
        "Vida media prolongada de IgG compatible con administración SC cada 4 semanas (p. 1661).",
        "Anticuerpo monoclonal IgG; sin unión relevante a proteínas plasmáticas de moléculas pequeñas.",
        "Catabolismo proteico por enzimas proteolíticas distribuidas ampliamente (no metabolizado por CYP).",
        "Degradación catabólica en péptidos pequeños y aminoácidos.",
        (
            "Asma eosinofílica grave en adultos y >=12 años: 100 mg por vía subcutánea una vez cada 4 semanas "
            "(FDA label: Nucala, setid fefb887c-e4ac-431e-8893-e9d1a5a63fea, 2025-08-06)."
        ),
        "FDA label",
        "No requiere ajuste renal específico (catabolismo de IgG).",
        "No requiere ajuste hepático específico (sin metabolismo CYP).",
        "Sin datos concluyentes en embarazo/lactancia en Cap. 44; los anticuerpos IgG atraviesan la placenta, valorar riesgo-beneficio. Vigilar helmintiasis preexistentes en zonas endémicas (p. 1662).",
        "FDA label: Nucala (setid fefb887c-e4ac-431e-8893-e9d1a5a63fea, 2025-08-06)",
    ),
    _drug(
        "DRG-RESLIZUMAB",
        "Reslizumab",
        "Reslizumab",
        "Reslizumabe",
        ["Cinqair", "Anti-IL-5 IV"],
        "FAM-BIOLOGICOS-ASMA",
        "Anticuerpo monoclonal humanizado anti-interleucina 5 (anti-IL-5 intravenoso)",
        "pp. 1661-1662, 1671",
        "medium",
        [
            "Asma eosinofílica grave (eosinófilos en sangre >300 células/μL) en adultos: reduce agudizaciones en ~50% y necesidad de corticoides orales (pp. 1661, 1671).",
            "No eficaz para reducir agudizaciones en EPOC (p. 1661).",
        ],
        (
            "Anticuerpo monoclonal humanizado administrado por vía intravenosa que neutraliza la IL-5 "
            "circulante, bloqueando la activación y supervivencia de los eosinófilos en la inflamación "
            "asmática grave tipo 2 (pp. 1661-1662)."
        ),
        "Biodisponibilidad 100% por infusión intravenosa cada 4 semanas (p. 1661).",
        "Vida media prolongada de IgG compatible con administración IV cada 4 semanas (p. 1661).",
        "Anticuerpo monoclonal IgG4; sin interacción competitiva por proteínas plasmáticas.",
        "Degradación proteolítica catabólica (independiente de CYP).",
        "Catabolismo proteico a péptidos y aminoácidos.",
        (
            "Asma eosinofílica grave (adultos >=18 años): 3 mg/kg por infusión intravenosa durante 20 a 50 "
            "minutos una vez cada 4 semanas (NO administrar en bolo IV; administrar por personal preparado para "
            "manejar anafilaxia; FDA label: CINQAIR, setid 053b9158-2a5b-48b9-bf47-5fa78a35ec33, 2020-02-29)."
        ),
        "FDA label",
        "No requiere ajuste renal específico (catabolismo de IgG).",
        "No requiere ajuste hepático específico (sin metabolismo CYP).",
        "Sin datos específicos en embarazo/lactancia en Cap. 44; los anticuerpos IgG atraviesan la placenta, valorar riesgo-beneficio y vigilar anafilaxia e infecciones helmínticas (p. 1662).",
        "FDA label: CINQAIR (setid 053b9158-2a5b-48b9-bf47-5fa78a35ec33, 2020-02-29)",
    ),
    _drug(
        "DRG-BENRALIZUMAB",
        "Benralizumab",
        "Benralizumab",
        "Benralizumabe",
        ["Fasenra", "Anti-IL-5Rα"],
        "FAM-BIOLOGICOS-ASMA",
        "Anticuerpo monoclonal humanizado anti-receptor alfa de IL-5 (IL-5Rα)",
        "pp. 1661-1662, 1671",
        "high",
        [
            "Asma eosinofílica grave (eosinófilos en sangre >300 células/μL): reduce agudizaciones en ~50% y permite reducir o suspender corticoides orales de mantenimiento (pp. 1661, 1671).",
            "No eficaz para reducir exacerbaciones en EPOC (p. 1661).",
        ],
        (
            "Anticuerpo monoclonal humanizado dirigido contra la subunidad α del receptor de IL-5 (IL-5Rα) en "
            "eosinófilos, bloqueando la señalización de IL-5 e induciendo apoptosis y rápida depleción de los "
            "eosinófilos en vías respiratorias y sangre (pp. 1661-1662, 1671)."
        ),
        "Administración subcutánea (mantenimiento cada 8 semanas tras dosis iniciales; p. 1661).",
        "Vida media prolongada de IgG compatible con mantenimiento SC cada 8 semanas (p. 1661).",
        "Anticuerpo monoclonal IgG1; sin unión competitiva a proteínas plasmáticas.",
        "Degradación catabólica por enzimas proteolíticas (independiente de CYP).",
        "Catabolismo proteico a péptidos y aminoácidos.",
        (
            "Asma eosinofílica grave (adultos y >=12 años): 30 mg por vía subcutánea cada 4 semanas las "
            "primeras 3 dosis, seguido de 30 mg por vía subcutánea una vez cada 8 semanas (FDA label: FASENRA, "
            "setid da6aca1a-19ed-44a4-abb7-696c7d58b784, 2026-05-13)."
        ),
        "FDA label",
        "No requiere ajuste renal específico (catabolismo de IgG).",
        "No requiere ajuste hepático específico (sin metabolismo CYP).",
        "Sin datos concluyentes en embarazo/lactancia en Cap. 44; los anticuerpos IgG atraviesan la placenta, valorar balance beneficio-riesgo y vigilar anafilaxia ocasional o helmintiasis (p. 1662).",
        "FDA label: FASENRA (setid da6aca1a-19ed-44a4-abb7-696c7d58b784, 2026-05-13)",
    ),
    _drug(
        "DRG-DUPILUMAB",
        "Dupilumab",
        "Dupilumab",
        "Dupilumabe",
        ["Dupixent", "Anti-IL-4Rα", "Anti-IL-4/IL-13"],
        "FAM-BIOLOGICOS-ASMA",
        "Anticuerpo monoclonal humano anti-receptor IL-4Rα (bloqueador de IL-4 e IL-13)",
        "pp. 1662, 1671",
        "high",
        [
            "Asma eosinofílica moderada a grave o dependiente de corticoesteroides orales: reduce agudizaciones, mejora función pulmonar y reduce requerimiento de esteroides orales (pp. 1662, 1671).",
            "Ventaja clínica destacada cuando coexisten dermatitis atópica o rinosinusitis crónica con asma grave (pp. 1662, 1671).",
        ],
        (
            "Anticuerpo monoclonal humano que bloquea la subunidad α del receptor común de IL-4 e IL-13 "
            "(IL-4Rα), inhibiendo la señalización dual de ambas citocinas tipo 2, reduciendo la síntesis de "
            "IgE y la FeNO (vía reducción de iNOS) sin disminuir el recuento de eosinófilos en sangre (p. 1662)."
        ),
        "Administración subcutánea cada 2 semanas (p. 1662).",
        "Vida media prolongada de IgG4 compatible con administración SC cada 2 semanas (p. 1662).",
        "Anticuerpo monoclonal IgG4; sin unión competitiva relevante a proteínas plasmáticas.",
        "Degradación catabólica proteolítica (independiente de CYP).",
        "Catabolismo proteico a péptidos pequeños y aminoácidos.",
        (
            "Asma moderada a grave (adultos y >=12 años): dosis inicial de carga de 400 mg SC (dos inyecciones "
            "de 200 mg) seguida de 200 mg SC cada 2 semanas, O carga de 600 mg SC (dos inyecciones de 300 mg) "
            "seguida de 300 mg SC cada 2 semanas; en asma dependiente de corticoides orales o con dermatitis "
            "atópica/CRSwNP comórbida, usar carga de 600 mg SC seguida de 300 mg SC cada 2 semanas (FDA label: "
            "Dupixent, setid 595f437d-2729-40bb-9c62-c8ece1f82780, 2026-04-22)."
        ),
        "FDA label",
        "No requiere ajuste renal específico (catabolismo de IgG).",
        "No requiere ajuste hepático específico (sin metabolismo CYP).",
        "Sin datos concluyentes en embarazo/lactancia en Cap. 44; los anticuerpos IgG atraviesan la placenta, evaluar riesgo-beneficio en asma grave (p. 1662).",
        "FDA label: Dupixent (setid 595f437d-2729-40bb-9c62-c8ece1f82780, 2026-04-22)",
    ),
    _drug(
        "DRG-CROMOGLICATO-SODICO",
        "Cromoglicato sódico",
        "Cromolyn sodium",
        "Cromoglicato dissódico",
        ["Cromoglicato disódico", "Cromolyn", "Cromolina", "Intal"],
        "FAM-CROMONAS",
        "Cromona estabilizadora de mastocitos profiláctica",
        "pp. 1634, 1663",
        "low",
        [
            "Profilaxis histórica frente a exposición a alérgenos en asma bronquial sin efecto broncodilatador directo (ya no recomendado de rutina frente a los ICS; pp. 1634, 1663).",
        ],
        (
            "Derivado sintético de la quelina que regula/estabiliza la actividad de los mastocitos y previene "
            "la respuesta a alérgenos cuando se administra exclusivamente por vía tópica/inhalada, careciendo "
            "de actividad broncodilatadora directa (pp. 1634, 1663)."
        ),
        "Debe administrarse por inhalación para acción en vías respiratorias (absorción sistémica escasa; p. 1634).",
        "Corta; requiere administración regular 4 veces al día para mantenimiento profiláctico.",
        "No cuantificada en Cap. 44.",
        "No se metaboliza de forma significativa tras mínima absorción.",
        "Excreción inalterada (renal y biliar) de la pequeña fracción absorbida.",
        (
            "Prevención de asma bronquial (adultos y >=2 años): 20 mg (1 vial unidosis de 2 mL) administrados "
            "por nebulización 4 veces al día a intervalos regulares; iniciar una vez controlado el episodio "
            "agudo (FDA label: Cromolyn Sodium Inhalation Solution USP, setid 0209cd6c-5c43-0b93-e063-6294a90ac964, 2025-12-10)."
        ),
        "FDA label",
        "Considerar reducción o vigilancia en deterioro renal grave por excreción inalterada de la fracción absorbida.",
        "Considerar vigilancia en hepatopatía grave por excreción biliar de la fracción absorbida.",
        "Buen perfil histórico de seguridad (p. 1663); no obstante, los corticoesteroides inhalados son primera línea preferida en asma durante embarazo y lactancia (pp. 1655, 1663).",
        "FDA label: Cromolyn Sodium Inhalation Solution (setid 0209cd6c-5c43-0b93-e063-6294a90ac964, 2025-12-10)",
    ),
    _drug(
        "DRG-DORNASA-ALFA",
        "Dornasa alfa",
        "Dornase alfa",
        "Alfadornaase",
        ["rhDNase", "DNAsa recombinante", "Pulmozyme"],
        "FAM-MUCOLITICOS-EXPECTORANTES",
        "Mucolítico enzimático recombinante (desoxirribonucleasa I humana)",
        "p. 1665",
        "medium",
        [
            "Reducción de la viscosidad del esputo en pacientes con fibrosis quística que muestran mejoría sintomática y de función pulmonar tras un ciclo terapéutico de prueba (p. 1665).",
            "Sin eficacia demostrada en EPOC ni en asma (p. 1665).",
        ],
        (
            "Desoxirribonucleasa I humana recombinante (DNAsa) nebulizada que hidroliza el DNA extracelular "
            "liberado por neutrófilos degenerados en las secreciones purulentas de la fibrosis quística, "
            "disminuyendo la viscoelasticidad del esputo (p. 1665)."
        ),
        "Administración exclusivamente inhalada/nebulizada con acción local en secreciones bronquiales y absorción sistémica mínima (p. 1665).",
        "Acción local diaria en vías respiratorias.",
        "Enzima proteica de acción local inhalada; sin exposición sistémica relevante.",
        "Degradación local por proteasas en vías respiratorias.",
        "Aclaramiento mucociliar local y degradación proteolítica.",
        (
            "Fibrosis quística (inhalación oral mediante nebulizador de chorro o malla vibrante recomendado): "
            "2.5 mg (1 ampolla unidosis) una vez al día; algunos pacientes pueden beneficiarse de 2.5 mg dos "
            "veces al día (FDA label: Pulmozyme, setid d8c78a7e-ff99-48f3-8952-643ec2ea0f86, 2025-12-17)."
        ),
        "FDA label",
        "No requiere ajuste renal (acción local inhalada con exposición sistémica despreciable).",
        "No requiere ajuste hepático (acción local inhalada).",
        "Absorción sistémica despreciable tras nebulización; evaluar beneficio-riesgo en embarazo y lactancia en pacientes con fibrosis quística.",
        "FDA label: Pulmozyme (setid d8c78a7e-ff99-48f3-8952-643ec2ea0f86, 2025-12-17)",
    ),
    _drug(
        "DRG-GUAIFENESINA",
        "Guaifenesina",
        "Guaifenesin",
        "Guaifenesina",
        ["Guaifenesin", "Mucinex", "Guayacolato de glicerilo"],
        "FAM-MUCOLITICOS-EXPECTORANTES",
        "Expectorante oral (único expectorante aprobado por la FDA)",
        "pp. 1665-1666",
        "low",
        [
            "Expectorante oral de venta libre para ayudar a fluidificar secreciones respiratorias (único fármaco aprobado como expectorante en EE.UU., aunque con evidencia objetiva limitada; p. 1665).",
            "Reducción modesta superior a placebo en tos viral aguda al inhibir la sensibilidad del reflejo tusígeno en infecciones de vías respiratorias altas (p. 1666).",
        ],
        (
            "Expectorante oral propuesto para facilitar el aclaramiento mucoso e inhibir la sensibilidad del "
            "reflejo de la tos en infecciones agudas de vías respiratorias altas, aunque la evidencia objetiva "
            "de eficacia expectorante es limitada (pp. 1665-1666)."
        ),
        "Absorción oral rápida.",
        "Corta en liberación inmediata; formulación bicapa de liberación prolongada cada 12 horas.",
        "No cuantificada en Cap. 44.",
        "Metabolismo hepático rápido por oxidación y desmetilación.",
        "Excreción renal predominante de metabolitos inactivos.",
        (
            "Oral (comprimidos de liberación prolongada de 600 mg, adultos y >=12 años): 600 a 1200 mg "
            "(1 a 2 comprimidos) cada 12 horas con un vaso lleno de agua; no triturar ni masticar; dosis "
            "máxima 2400 mg (4 comprimidos) en 24 horas (FDA label: Mucinex, setid 0129f47d-abc2-414c-b4e1-1064c5d6a623, 2024-07-25)."
        ),
        "FDA label",
        "Sin ajuste específico documentado en Cap. 44; mantener hidratación adecuada (p. 1665).",
        "Sin ajuste específico documentado en Cap. 44.",
        "Sin datos concluyentes en embarazo/lactancia en Cap. 44; priorizar medidas no farmacológicas (hidratación e inhalación de vapor; p. 1665).",
        "FDA label: Mucinex (setid 0129f47d-abc2-414c-b4e1-1064c5d6a623, 2024-07-25)",
    ),
    # ==================================================================
    # GROUP 3 (22..37): Explicitly blocked NULL — dose gate intact
    #                   (guardia_adult_dosing = None, dosing_source = None)
    # ==================================================================
    _drug(
        "DRG-FLUNISOLIDA",
        "Flunisolida",
        "Flunisolide",
        "Flunisolida",
        ["AeroSpan", "AeroBid", "ICS"],
        "FAM-CORTICOIDES-INHALADOS",
        "Corticoesteroide inhalado e intranasal (ICS)",
        "p. 1657; Cap. 50 pp. 1894, 1908",
        "low",
        [
            "Tratamiento antiinflamatorio inhalado histórico del asma persistente (formulación pulmonar inhalada descontinuada en EE.UU.; persiste uso intranasal en rinitis; p. 1657; Cap. 50 pp. 1894, 1908).",
        ],
        (
            "Glucocorticoide sintético que activa el receptor GR para suprimir la transcripción de citocinas "
            "inflamatorias en mucosa respiratoria con eficacia antiasmática comparable a otros ICS (p. 1657)."
        ),
        "Absorción pulmonar y nasal con metabolismo hepático de primer paso (p. 1657; Cap. 50 p. 1908).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "Rápido metabolismo hepático tras absorción en sangre (Cap. 50 p. 1908).",
        "Eliminación metabólica hepática (Cap. 50 p. 1908).",
        None,
        None,
        "No se reporta ajuste renal en Cap. 44; bloqueada en dose gate por ausencia de pauta inhalada pulmonar numérica en Goodman 14e y descontinuación de la formulación pulmonar en openFDA/DailyMed.",
        "Metabolismo hepático extenso; vigilar efectos sistémicos en hepatopatía grave (Cap. 50 p. 1908).",
        "Bloqueada para prescripción pulmonar (sin dosis pulmonar verificada); preferir ICS con monografía y dosis verificada (budesonida, beclometasona, fluticasona, ciclesonida o mometasona; pp. 1655-1657).",
        "Cap. 50 pp. 1894, 1908",
    ),
    _drug(
        "DRG-SULFATO-MAGNESIO",
        "Sulfato de magnesio",
        "Magnesium sulfate",
        "Sulfato de magnésio",
        ["MgSO4", "Magnesio sulfato IV/nebulizado"],
        None,
        "Broncodilatador coadyuvante en asma aguda grave",
        "p. 1651",
        "high",
        [
            "Broncodilatador coadyuvante IV o nebulizado en adultos y niños con exacerbaciones graves de asma (FEV1 <30% del valor esperado) añadido a agonistas β2 nebulizados: mejora función pulmonar y reduce hospitalizaciones (p. 1651).",
            "Efectos mínimos en EPOC; evidencia insuficiente para recomendación firme en EPOC (p. 1651).",
        ],
        (
            "Reduce las concentraciones citosólicas de Ca2+ en las células del músculo liso de las vías "
            "respiratorias, promoviendo broncodilatación adicional al agonista β2 en crisis asmáticas graves "
            "(aunque la mejoría clínica no se correlaciona directamente con los niveles séricos de Mg2+; p. 1651)."
        ),
        "Administración intravenosa o nebulizada en asma aguda grave (p. 1651).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "Ion inorgánico no metabolizado.",
        "Excreción fundamentalmente renal (vigilar acumulación en insuficiencia renal).",
        None,
        None,
        "Excreción renal exclusiva: precaución extrema en insuficiencia renal por riesgo de hipermagnesemia. Bloqueado en dose gate de CH-44: Cap. 44 p. 1651 no especifica dosis numérica para asma y la etiqueta FDA IV solo aprueba hipomagnesemia y eclampsia.",
        "No requiere ajuste hepático (ion inorgánico de excreción renal).",
        "Cap. 44 p. 1651 no detalla posología obstétrica ni asmática; uso parenteral prolongado >5-7 días en embarazo conlleva riesgo fetal (bloqueado en dose gate de CH-44 por falta de dosis asmática aprobada).",
    ),
    _drug(
        "DRG-NEDOCROMIL",
        "Nedocromil sódico",
        "Nedocromil sodium",
        "Nedocromil sódico",
        ["Nedocromil", "Tilade", "Cromona"],
        "FAM-CROMONAS",
        "Cromona estabilizadora de mastocitos profiláctica",
        "p. 1663",
        "low",
        [
            "Profilaxis histórica del asma con perfil farmacológico similar al cromoglicato sódico; ya no recomendado para el tratamiento del asma (p. 1663).",
        ],
        (
            "Compuesto estructuralmente similar al cromoglicato sódico que regula la activación de los "
            "mastocitos frente a estímulos alergénicos sin ejercer acción broncodilatadora directa (p. 1663)."
        ),
        "Administración tópica/inhalada con absorción sistémica limitada (p. 1663).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "Metabolismo mínimo.",
        "Excreción inalterada; sin datos PK cuantitativos en Cap. 44 (p. 1663).",
        None,
        None,
        "Sin datos específicos en Cap. 44; bloqueado en dose gate por ausencia de dosis adulta en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos específicos en Cap. 44 (p. 1663).",
        "Ya no se recomienda para el asma (p. 1663); preferir corticoesteroides inhalados.",
    ),
    _drug(
        "DRG-DOXOFILINA",
        "Doxofilina",
        "Doxofylline",
        "Doxofilina",
        ["Doxofylline", "Metilxantina"],
        "FAM-METILXANTINAS",
        "Metilxantina broncodilatadora inhibidora de PDE",
        "p. 1647",
        "low",
        [
            "Broncodilatador metilxantínico disponible en algunos países fuera de EE.UU. para asma y EPOC con menor antagonismo de adenosina y perfil de efectos secundarios más favorable que teofilina (p. 1647).",
        ],
        (
            "Derivado metilxantínico que inhibe las fosfodiesterasas (PDE) de forma similar a la teofilina, "
            "pero con menor actividad antagonista sobre los receptores de adenosina (p. 1647)."
        ),
        "Oral (disponible fuera de EE.UU.; p. 1647).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "Metabolismo hepático no detallado cuantitativamente en Cap. 44 (p. 1647).",
        "No cuantificada en Cap. 44 (p. 1647).",
        None,
        None,
        "Sin datos de ajuste renal en Cap. 44; bloqueada en dose gate por ausencia de dosis numérica en Goodman 14e y 0 etiquetas en openFDA/DailyMed.",
        "Sin datos de ajuste hepático en Cap. 44; precaución de clase en hepatopatía (pp. 1647, 1649).",
        "Sin datos en embarazo/lactancia en Cap. 44; bloqueada por falta de dosis verificada.",
    ),
    _drug(
        "DRG-ENPROFILINA",
        "Enprofilina",
        "Enprofylline",
        "Enprofilina",
        ["Enprofylline", "3-propilxantina"],
        "FAM-METILXANTINAS",
        "Metilxantina broncodilatadora sin antagonismo significativo de adenosina",
        "p. 1647",
        "low",
        [
            "Derivado metilxantínico broncodilatador más potente que teofilina y con menor toxicidad por adenosina (sin comercialización en EE.UU.; p. 1647).",
        ],
        (
            "Derivado sustituido de la xantina que produce broncodilatación más potente que la teofilina "
            "con menos efectos tóxicos porque no antagoniza los receptores de adenosina (p. 1647)."
        ),
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueada en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1647).",
        "Sin datos en embarazo/lactancia en Cap. 44; bloqueada en dose gate.",
    ),
    _drug(
        "DRG-PRANLUKAST",
        "Pranlukast",
        "Pranlukast",
        "Pranlucaste",
        ["Onon", "LTRA", "Antileucotrieno"],
        "FAM-ANTILEUCOTRIENOS",
        "Antagonista de los receptores CysLT1 de leucotrienos (LTRA)",
        "p. 1659; Cap. 41 p. 1516",
        "low",
        [
            "Mantenimiento del asma leve a moderada fuera de EE.UU. (explícitamente no disponible en Estados Unidos; menos eficaz que los ICS; p. 1659; Cap. 41 p. 1516).",
        ],
        (
            "Antagonista selectivo oral de los receptores de cisteinil-leucotrienos CysLT1 que bloquea la "
            "broncoconstricción e inflamación mediadas por leucotrienos (p. 1659; Cap. 41 p. 1516)."
        ),
        "Oral (no disponible en EE.UU.; p. 1659).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueado en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1659).",
        "Sin datos en embarazo/lactancia en Cap. 44; preferir ICS o montelukast con posología verificada.",
        "Cap. 41 p. 1516",
    ),
    _drug(
        "DRG-BAMBUTEROL",
        "Bambuterol",
        "Bambuterol",
        "Bambuterol",
        ["Bambec", "Profármaco oral de terbutalina"],
        "FAM-AGONISTAS-BETA2",
        "Agonista adrenérgico β2 oral de liberación lenta",
        "p. 1638",
        "low",
        [
            "Broncodilatador β2 oral de liberación lenta indicado ocasionalmente en asma nocturna fuera de EE.UU. (no disponible en EE.UU.; mayor riesgo de efectos secundarios sistémicos que vía inhalada; p. 1638).",
        ],
        (
            "Agonista adrenérgico β2 selectivo oral de liberación prolongada que activa la vía Gs-cAMP-PKA "
            "para relajar el músculo liso bronquial (p. 1638)."
        ),
        "Administración oral (no disponible en EE.UU.; mayor tasa de efectos adversos sistémicos frente a inhalación; p. 1638).",
        "Liberación lenta apta para cobertura nocturna (p. 1638).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueado en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1638).",
        "Sin datos en embarazo/lactancia en Cap. 44; preferir agonistas β2 inhalados con dosis verificada (salbutamol, formoterol).",
    ),
    _drug(
        "DRG-TULOBUTEROL",
        "Tulobuterol",
        "Tulobuterol",
        "Tulobuterol",
        ["SABA"],
        "FAM-AGONISTAS-BETA2",
        "Agonista adrenérgico β2 selectivo de acción corta (SABA)",
        "p. 1638",
        "low",
        [
            "Broncodilatador β2 selectivo de acción corta (3 a 4 h) no disponible en EE.UU. (p. 1638).",
        ],
        (
            "Agonista adrenérgico β2 selectivo resistente a COMT y MAO que activa Gs-adenilil ciclasa-cAMP-PKA "
            "para relajar el músculo liso bronquial (pp. 1637-1638)."
        ),
        "Vía inhalada u oral (no disponible en EE.UU.; p. 1638).",
        "Duración de acción ~3 a 4 h similar a otros SABA (p. 1638).",
        "No cuantificada en Cap. 44.",
        "Resistente a degradación por COMT y MAO (p. 1638).",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueado en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1638).",
        "Sin datos en embarazo/lactancia en Cap. 44; preferir salbutamol inhalado.",
    ),
    _drug(
        "DRG-RIMITEROL",
        "Rimiterol",
        "Rimiterol",
        "Rimiterol",
        ["SABA"],
        "FAM-AGONISTAS-BETA2",
        "Agonista adrenérgico β2 selectivo de acción corta (SABA)",
        "p. 1638",
        "low",
        [
            "Broncodilatador β2 selectivo de acción corta no disponible en EE.UU. (p. 1638).",
        ],
        (
            "Agonista adrenérgico β2 selectivo que relaja el músculo liso bronquial mediante activación de la "
            "vía Gs-adenilil ciclasa-cAMP-PKA (pp. 1637-1638)."
        ),
        "Vía inhalada (no disponible en EE.UU.; p. 1638).",
        "Duración de acción corta (~3 a 4 h; p. 1638).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueado en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1638).",
        "Sin datos en embarazo/lactancia en Cap. 44; preferir salbutamol inhalado.",
    ),
    _drug(
        "DRG-CARBOCISTEINA",
        "Carbocisteína",
        "Carbocisteine",
        "Carbocisteína",
        ["Carbocysteine", "S-carboximetilcisteína", "Mucolítico"],
        "FAM-MUCOLITICOS-EXPECTORANTES",
        "Mucolítico oral derivado de cisteína",
        "p. 1665",
        "low",
        [
            "Mucolítico oral disponible fuera de EE.UU.; estudios clínicos en bronquitis crónica, asma y bronquiectasias han sido decepcionantes (p. 1665).",
        ],
        (
            "Derivado de la cisteína que reduce enlaces disulfuro en glucoproteínas del moco in vitro y "
            "ejerce actividad antioxidante leve (p. 1665)."
        ),
        "Administración oral bien tolerada (disponible fuera de EE.UU.; p. 1665).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueada en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1665).",
        "Sin datos en embarazo/lactancia en Cap. 44; evidencia clínica de eficacia insuficiente (p. 1665).",
    ),
    _drug(
        "DRG-METILCISTEINA",
        "Metilcisteína",
        "Methylcysteine",
        "Metilcisteína",
        ["Mecisteína", "Mucolítico"],
        "FAM-MUCOLITICOS-EXPECTORANTES",
        "Mucolítico oral derivado de cisteína",
        "p. 1665",
        "low",
        [
            "Mucolítico oral disponible fuera de EE.UU.; evidencia clínica decepcionante en bronquitis crónica, asma y bronquiectasias (p. 1665).",
        ],
        (
            "Derivado de la cisteína que reduce puentes disulfuro de glucoproteínas mucosas in vitro y posee "
            "efecto antioxidante débil (p. 1665)."
        ),
        "Administración oral (disponible fuera de EE.UU.; p. 1665).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueada en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1665).",
        "Sin datos en embarazo/lactancia en Cap. 44 (p. 1665).",
    ),
    _drug(
        "DRG-ERDOSTEINA",
        "Erdosteína",
        "Erdosteine",
        "Erdosteína",
        ["Erdosteine", "Mucolítico"],
        "FAM-MUCOLITICOS-EXPECTORANTES",
        "Mucolítico oral derivado tiólico",
        "p. 1665",
        "low",
        [
            "Mucolítico oral disponible fuera de EE.UU.; resultados clínicos en bronquitis crónica, asma y bronquiectasias han sido decepcionantes en Cap. 44 (p. 1665).",
        ],
        (
            "Mucolítico derivado de la cisteína/tiol que reduce puentes disulfuro en glucoproteínas del moco "
            "y actúa como antioxidante en vías respiratorias (p. 1665)."
        ),
        "Administración oral (disponible fuera de EE.UU.; p. 1665).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueada en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1665).",
        "Sin datos en embarazo/lactancia en Cap. 44 (p. 1665).",
    ),
    _drug(
        "DRG-BROMHEXINA",
        "Bromhexina",
        "Bromhexine",
        "Bromexina",
        ["Bromhexine", "Bisolvon", "Mucolítico"],
        "FAM-MUCOLITICOS-EXPECTORANTES",
        "Mucolítico oral respiratorio",
        "p. 1665",
        "low",
        [
            "Mucolítico oral disponible fuera de EE.UU.; estudios clínicos en bronquitis crónica, asma y bronquiectasias considerados decepcionantes en Cap. 44 (p. 1665).",
        ],
        (
            "Fármaco mucolítico oral que reduce la viscosidad del esputo in vitro (citado junto a derivados "
            "mucolíticos disponibles fuera de EE.UU.; p. 1665)."
        ),
        "Administración oral bien tolerada (disponible fuera de EE.UU.; p. 1665).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueada en dose gate por ausencia de dosis numérica en Goodman 14e, 0 etiquetas en openFDA y solo registros de principio activo a granel (API powder) en DailyMed.",
        "Sin datos en Cap. 44 (p. 1665).",
        "Sin datos en embarazo/lactancia en Cap. 44 (p. 1665).",
    ),
    _drug(
        "DRG-MOGUISTEINA",
        "Moguisteína",
        "Moguisteine",
        "Moguisteína",
        ["Moguisteine", "Antitusivo periférico"],
        None,
        "Antitusígeno periférico abridor de conductos de potasio sensibles a ATP",
        "p. 1666",
        "low",
        [
            "Antitusígeno de acción periférica (no disponible en EE.UU.) con pequeño beneficio frente a retos tusígenos (p. 1666).",
        ],
        (
            "Antitusígeno no opioide de acción periférica que parece abrir conductos de K+ sensibles a ATP en "
            "vías aferentes respiratorias, evitando sedación central (p. 1666)."
        ),
        "Oral (no disponible en EE.UU.; p. 1666).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueada en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1666).",
        "Sin datos en embarazo/lactancia en Cap. 44 (p. 1666).",
    ),
    _drug(
        "DRG-GEFAPIXANT",
        "Gefapixant",
        "Gefapixant",
        "Gefapixante",
        ["Lyfnua", "Antagonista P2X3"],
        None,
        "Antitusígeno antagonista de receptores purinérgicos P2X3",
        "p. 1667",
        "low",
        [
            "Tos crónica idiopática refractaria (eficaz para reducir frecuencia de tos; disgeusia frecuente; p. 1667).",
        ],
        (
            "Antagonista periférico de los receptores purinérgicos P2X3 en nervios aferentes de las vías "
            "respiratorias, bloqueando la activación tusígena mediada por ATP (p. 1667)."
        ),
        "Oral (sin aprobación FDA vigente al corte; p. 1667).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueado en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (p. 1667).",
        "Sin datos en embarazo/lactancia en Cap. 44 (p. 1667).",
    ),
    _drug(
        "DRG-ALMITRINA",
        "Almitrina",
        "Almitrine",
        "Almitrina",
        ["Bismesilato de almitrina", "Almitrine bismesylate", "Vectarion"],
        "FAM-ESTIMULANTES-RESPIRATORIOS",
        "Estimulante respiratorio selectivo de quimiorreceptores periféricos",
        "pp. 1667-1668",
        "low",
        [
            "Estimulación selectiva de quimiorreceptores periféricos únicamente en presencia de hipoxia; disponibilidad restringida en la mayoría de los países (incluido EE.UU.) por neuropatía periférica en uso prolongado (pp. 1667-1668).",
        ],
        (
            "Derivado piperazínico que estimula selectivamente los quimiorreceptores periféricos sin acciones "
            "centrales, incrementando la ventilación solo ante hipoxia (pp. 1667-1668)."
        ),
        "Oral (disponibilidad restringida en la mayoría de los países, incluido EE.UU.; p. 1668).",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        "No cuantificada en Cap. 44.",
        None,
        None,
        "Sin datos en Cap. 44; bloqueada en dose gate por ausencia de dosis numérica en Goodman 14e y 0 registros en openFDA/DailyMed.",
        "Sin datos en Cap. 44 (pp. 1667-1668).",
        "Sin datos en embarazo/lactancia en Cap. 44; restringida por neuropatía periférica (p. 1668).",
    ),
]
