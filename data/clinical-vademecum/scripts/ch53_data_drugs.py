"""
Verified pharmacological families (2 new) and 14 new active ingredients extracted
from Goodman & Gilman 14e, Chapter 53: Farmacología del tubo digestivo
(pp. 2003-2027, Keith A. Sharkey; Wallace K. MacNaughton) and Appendix I
(p. 2912 for Famotidina).

Strict non-fabrication & source-precedence rules:
- Existing CH-53 records (3 families: FAM-IBP, FAM-ANTAGONISTAS-H2,
  FAM-CATIONES-ANTIACIDOS; 8 published drugs: DRG-CIMETIDINA, DRG-ESOMEPRAZOL,
  DRG-HIDROXIDO-AL-MG, DRG-LANSOPRAZOL, DRG-MISOPROSTOL, DRG-OMEPRAZOL,
  DRG-PANTOPRAZOL, DRG-RANITIDINA) are NOT modified here.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (8 new drugs).
- Where Goodman 14e lacks numeric adult dose+unit, official labels fill ONLY
  `guardia_adult_dosing` with exact `setid` and publication date:
  - 2 via openFDA (`DRG-BICARBONATO-SODIO`, `DRG-CARBONATO-CALCIO`)
- Drugs lacking numeric adult dose+unit in Goodman 14e and without active numeric
  dose+unit labels in openFDA/DailyMed remain explicitly blocked with
  `guardia_adult_dosing = None` and `dosing_source = None` (4 new drugs:
  `DRG-MAGALDRATO`, `DRG-REBAMIPIDA`, `DRG-ECABET`, `DRG-CARBENOXOLONA`).
- Zero cross-chapter stubs are created here; compounds belonging primarily to
  Cap. 11 (pirenzepina, telenzepina) or Cap. 54 (bismuto, simeticona) are
  explicitly deferred to their chapters and logged in CH-53.audit.json.
"""

from __future__ import annotations

REF_CH53 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 53 (Keith A. Sharkey; Wallace K. MacNaughton)"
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
    bib = f"{REF_CH53}, {pages}."
    if bib_extra and bib_extra not in pages:
        bib = f"{REF_CH53}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-53",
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
        "id": "FAM-BLOQUEADORES-ACIDO-POTASIO",
        "name_es": "Bloqueadores de la producción de ácido que compiten con potasio (P-CAB)",
        "parent_family_id": None,
        "source_chapter_id": "CH-53",
        "source_pages": "pp. 2011-2012, 2017, 2024-2025",
        "category": "gastrointestinal_acid_suppression",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Bases débiles que se acumulan a altas concentraciones en los canalículos de la célula parietal, "
            "se protonan y se unen de forma competitiva y reversible al sitio de unión de K+ de la H+/K+-ATPasa "
            "(tanto en conformación activa como inactiva), logrando supresión ácida máxima desde la primera dosis "
            "sin necesidad de activación ácida ni dependencia de las comidas (pp. 2011-2012)."
        ),
        "class_guardia_alerts": [
            "Efecto máximo desde el día 1 de tratamiento y mayor supresión ácida nocturna que los IBP por disociación lenta del objetivo (pp. 2011-2012).",
            "Eliminación independiente de CYP2C19 (menor variabilidad farmacogenética que los IBP); vonoprazan se metaboliza principalmente por CYP3A4/5 (p. 2012).",
            "Disponibilidad regulatoria variable por país (descritos en Goodman 14e principalmente en Asia y estudios en EE. UU./Europa; pp. 2011-2012, 2024).",
        ],
        "cross_reactivity_notes": (
            "Estructura heterogénea dentro de la clase (derivado pirimidínico revaprazan, bencimidazol tegoprazan "
            "y pirrólico vonoprazan); comparten mecanismo competitivo de K+ sin alergia cruzada estructural obligada (p. 2011)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH53}, pp. 2011-2012, 2017, 2024-2025.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-PROTECTORES-MUCOSA-GASTRICA",
        "name_es": "Fármacos protectores de la mucosa gástrica y citoprotectores",
        "parent_family_id": None,
        "source_chapter_id": "CH-53",
        "source_pages": "pp. 2013-2014, 2018, 2023, 2025",
        "category": "gastrointestinal_mucosal_protection",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Agentes con acción local o citoprotectora que refuerzan la barrera mucosa gastroduodenal formando "
            "polímeros adherentes resistentes a pepsina sobre el cráter ulceroso (sucralfato) o incrementando "
            "la generación mucosa de prostaglandinas y factores de defensa (rebamipida, ecabet, carbenoxolona) "
            "(pp. 2013-2014)."
        ),
        "class_guardia_alerts": [
            "Sucralfato requiere pH <4 para formar gel protector y puede disminuir la absorción de múltiples fármacos (fenitoína, digoxina, cimetidina, ketoconazol, fluoroquinolonas): separar >=2 h y evitar antiácidos +/-30 min (p. 2013).",
            "Evitar sucralfato en insuficiencia renal por riesgo de sobrecarga de aluminio (p. 2013).",
            "Carbenoxolona inhibe la 11beta-hidroxiesteroide deshidrogenasa provocando hipopotasemia e hipertensión por exceso mineralocorticoide (p. 2014).",
        ],
        "cross_reactivity_notes": (
            "Estructuras químicamente diversas (polisacárido sulfatado con Al(OH)3, derivados aminoacídicos y "
            "triterpenoide derivado de regaliz) sin reactividad cruzada inmune compartida (pp. 2013-2014)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH53}, pp. 2013-2014, 2018, 2023, 2025.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # -------------------------------------------------------------------------
    # INHIBIDORES DE LA BOMBA DE PROTONES (2 nuevos: ambos Goodman 14e)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-DEXLANSOPRAZOL",
        "Dexlansoprazol",
        "Dexlansoprazole",
        "Dexlansoprazol",
        ["Dexlansoprazol", "Dexlansoprazole", "Dexilant", "R-lansoprazol"],
        "FAM-IBP",
        "Inhibidor de la bomba de protones (enantiómero R de lansoprazol)",
        "pp. 2006-2009, 2017, 2020, 2024",
        "high",
        [
            "Enfermedad por reflujo gastroesofágico (ERGE) no erosiva sintomática (Cuadro 53-2 p. 2017; p. 2024)",
            "Curación y tratamiento de mantenimiento de la esofagitis erosiva (Cuadro 53-2 p. 2017; p. 2024)",
        ],
        (
            "Enantiómero R de lansoprazol formulado en cápsulas de liberación prolongada; profármaco que se "
            "concentra en los canalículos ácidos de la célula parietal, se convierte en sulfenamida tetracíclica "
            "e inactiva de manera covalente e irreversible la H+,K+-ATPasa gástrica (pp. 2007-2008)."
        ),
        "Absorción rápida en el intestino delgado mediante cápsula de liberación prolongada; los alimentos pueden reducir la tasa sin importancia clínica (pp. 2007-2008).",
        "0.5 a 3 h plasmática de clase (supresión ácida dura 24 a 48 h por unión covalente irreversible a la bomba; p. 2007).",
        "Unión elevada a proteínas plasmáticas (p. 2008; no cuantificada por fármaco en Cap. 53).",
        "Metabolismo hepático extenso por CYP2C19 y CYP3A4 (pp. 2008, 2024).",
        "Metabolismo hepático CYP2C19/CYP3A4 con aclaramiento renal no acumulado cuando se administra cada 24 h (p. 2008).",
        (
            "ERGE no erosiva en adultos (Cuadro 53-2 p. 2017): 30 mg VO diarios durante 4 semanas. "
            "ERGE erosiva en adultos (Cuadro 53-2 p. 2017): 60 mg VO diarios hasta 6 meses, seguido de 30 mg VO "
            "diarios hasta 6 meses como mantenimiento. Nota (Cuadro 53-3 nota b p. 2020): no autorizado para el "
            "tratamiento de úlceras gastroduodenales activas."
        ),
        "Goodman 14e",
        "La insuficiencia renal crónica no produce acumulación farmacológica con dosificación de IBP cada 24 h (p. 2008).",
        "Metabolismo hepático amplio por CYP2C19 y CYP3A4; evaluar reducción de dosis en enfermedad hepática grave según perfil de clase (p. 2008).",
        "Reservar en embarazo para ERGE refractaria a antiácidos, alginatos, sucralfato o antagonistas H2; consultar prospecto actualizado (p. 2018).",
    ),
    _drug(
        "DRG-RABEPRAZOL",
        "Rabeprazol",
        "Rabeprazole",
        "Rabeprazol",
        ["Rabeprazol", "Rabeprazole", "Pariet", "Aciphex"],
        "FAM-IBP",
        "Inhibidor de la bomba de protones (IBP)",
        "pp. 2006-2009, 2017, 2020, 2022-2024",
        "high",
        [
            "Enfermedad por reflujo gastroesofágico (ERGE) erosiva en adultos y población pediátrica (Cuadro 53-2 p. 2017; p. 2024)",
            "Úlcera duodenal activa (hasta 4 semanas) y úlcera gástrica (uso no autorizado por FDA; Cuadro 53-3 p. 2020)",
            "Erradicación de Helicobacter pylori en terapia combinada (Cuadro 53-4 p. 2022; p. 2024)",
            "Síndrome de Zollinger-Ellison (p. 2023; p. 2024)",
        ],
        (
            "Profármaco benzimidazol sustituido disponible en gránulos con cubierta entérica y tabletas de "
            "liberación prolongada que se protona a sulfenamida en el canalículo ácido parietal e inhibe "
            "covalentemente e irreversiblemente la H+,K+-ATPasa gástrica (pp. 2006-2007)."
        ),
        "Absorción rápida en intestino delgado tras disolución entérica a pH alcalino; administrar 30 min antes de la primera comida del día (pp. 2007-2008).",
        "0.5 a 3 h plasmática de clase (supresión ácida sostenida 24 a 48 h; p. 2007).",
        "Unión elevada a proteínas plasmáticas (p. 2008; no cuantificada por fármaco en Cap. 53).",
        "Metabolizado ampliamente por citocromos hepáticos (CYP2C19 y CYP3A4) y vías de reducción; puede interactuar con warfarina, atazanavir/nelfinavir y ciclosporina (pp. 2008, 2024).",
        "Depuración metabólica hepática sin acumulación en insuficiencia renal crónica con pauta cada 24 h (p. 2008).",
        (
            "ERGE erosiva en adultos (Cuadro 53-2 p. 2017): 20 mg VO diarios. "
            "Úlcera duodenal en adultos (Cuadro 53-3 p. 2020): 20 mg VO cada 24 h hasta 4 semanas (úlcera gástrica: "
            "20 mg VO cada 24 h, uso no autorizado por FDA). Erradicación de H. pylori (Cuadro 53-4 p. 2022): "
            "20 mg VO cada 12 h durante 7 días con antibacterianos. Síndrome de Zollinger-Ellison (p. 2023): "
            "iniciar 60 mg VO diarios."
        ),
        "Goodman 14e",
        "La insuficiencia renal crónica no conduce a acumulación de IBP cuando se administra cada 24 h (p. 2008).",
        "Metabolismo hepático extenso; vigilar tolerabilidad en hepatopatía grave (p. 2008).",
        "Reservar en embarazo para síntomas refractarios a antiácidos, sucralfato o antagonistas H2 (p. 2018).",
    ),

    # -------------------------------------------------------------------------
    # ANTAGONISTAS DE LOS RECEPTORES H2 (2 nuevos: ambos Goodman 14e)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-FAMOTIDINA",
        "Famotidina",
        "Famotidine",
        "Famotidina",
        ["Famotidina", "Famotidine", "Pepcid"],
        "FAM-ANTAGONISTAS-H2",
        "Antagonista competitivo selectivo del receptor H2 de histamina (VO/IV/IM)",
        "pp. 2009-2011, 2017, 2024; APP-01 p. 2912",
        "critical",
        [
            "Enfermedad por reflujo gastroesofágico (ERGE) no erosiva y pirosis (prescripción y OTC; Cuadro 53-2 p. 2017; pp. 2009-2010)",
            "Curación de úlcera gástrica y duodenal no complicada (pp. 2010, 2024)",
            "Prevención de úlceras por estrés en pacientes graves mediante vía intravenosa (Cuadro 53-1 p. 2010; p. 2023)",
        ],
        (
            "Inhibe de manera competitiva y reversible la unión de histamina al receptor H2 acoplado a Gs en la "
            "membrana basolateral de la célula parietal, suprimiendo casi 70% de la secreción ácida basal, "
            "nocturna y de 24 h sin afinidad clínicamente relevante por CYP450 ni efecto antiandrogénico (pp. 2009-2010)."
        ),
        "37% (intervalo 20-66%) tras administración oral (APP-01 p. 2912; Tmax 1 a 3 h en Cap. 53 p. 2010, 2.3 [1-4] h en APP-01 p. 2912).",
        "2.5 a 4 h (APP-01 p. 2912; efecto terapéutico IV se mantiene 10 a 12 h, Cap. 53 p. 2010; t1/2 aumenta en insuficiencia renal).",
        "20% unido a proteínas plasmáticas (APP-01 p. 2912; Vd 1.1 a 1.4 L/kg).",
        "Metabolismo hepático mínimo (<10% a 35% para la clase H2; famotidina muestra la menor interacción CYP junto con nizatidina; p. 2010).",
        "65% a 80% excretada en orina sin cambios por filtración glomerular y secreción tubular activa (CL 4.3-6.9 mL/min/kg; ni hemodiálisis ni diálisis peritoneal la eliminan significativamente; p. 2010; APP-01 p. 2912).",
        (
            "ERGE en adultos (Cuadro 53-2 p. 2017): 10 a 20 mg VO cada 12 h durante un máximo de 12 semanas "
            "(no indicado en enfermedad erosiva). Parenteral en pacientes graves (Cuadro 53-1 p. 2010): bolo IV "
            "intermitente 20 mg cada 12 h o goteo continuo IV de 1.7 mg/h."
        ),
        "Goodman 14e",
        (
            "IMPORTANTE reducir dosis en pacientes con disminución de la depuración de creatinina: excreción renal "
            "65-80% y la hemodiálisis/diálisis peritoneal no eliminan cantidades significativas; riesgo de confusión "
            "o delirio en SNC si se acumula (p. 2010; APP-01 p. 2912)."
        ),
        "La enfermedad hepática aislada no suele ser indicación para ajustar la dosis (p. 2010).",
        "Cruza la placenta y se excreta en la leche materna; usar con precaución en embarazo tras medidas iniciales (antiácidos/sucralfato; pp. 2010, 2018).",
        "APP-01 p. 2912",
    ),
    _drug(
        "DRG-NIZATIDINA",
        "Nizatidina",
        "Nizatidine",
        "Nizatidina",
        ["Nizatidina", "Nizatidine", "Axid"],
        "FAM-ANTAGONISTAS-H2",
        "Antagonista competitivo del receptor H2 de histamina (oral)",
        "pp. 2009-2011, 2017-2018, 2024",
        "low",
        [
            "Enfermedad por reflujo gastroesofágico (ERGE) no erosiva en adultos y adolescentes >12 años (Cuadro 53-2 p. 2017; p. 2024)",
            "Curación de úlcera gástrica y duodenal no complicada (pp. 2010, 2024)",
        ],
        (
            "Antagonista reversible selectivo de los receptores H2 de histamina en la célula parietal gástrica que "
            "suprime la secreción ácida basal y nocturna en ~70%, con mínima afinidad por citocromos hepáticos "
            "comparado con cimetidina y ranitidina (pp. 2009-2010)."
        ),
        "Absorción rápida por vía oral (concentraciones séricas máximas en 1 a 3 h; disponible solo para administración oral en Cap. 53 pp. 2009-2010).",
        "1 a 3 h tras administración oral en adultos (rango de clase; p. 2010).",
        "Solo una pequeña fracción se une a proteínas plasmáticas (p. 2010).",
        "Metabolismo hepático minoritario (<10% a 35%); muy bajo potencial de inhibición CYP hepática (p. 2010).",
        "Excreción renal por filtración glomerular y secreción tubular activa (ni hemodiálisis ni diálisis peritoneal eliminan cantidades significativas; p. 2010).",
        (
            "ERGE en adultos y >12 años (Cuadro 53-2 p. 2017): 150 mg VO cada 12 h (no indicado en enfermedad "
            "erosiva). Nota regulatoria (p. 2009): algunos preparados de nizatidina fueron retirados del comercio "
            "por problemas de contaminación."
        ),
        "Goodman 14e",
        "Reducir dosis en pacientes con disminución de la depuración de creatinina por excreción renal predominante (p. 2010).",
        "La hepatopatía por sí misma no suele requerir ajuste de dosis (p. 2010).",
        "EVITAR EN EMBARAZO por efectos secundarios observados en estudios en animales (preferir famotidina o cimetidina si se requiere un H2; p. 2018); se excreta en leche materna (p. 2010).",
    ),

    # -------------------------------------------------------------------------
    # BLOQUEADORES DE ÁCIDO COMPETITIVOS DE POTASIO / P-CAB (3 nuevos: Goodman 14e)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-VONOPRAZAN",
        "Vonoprazan",
        "Vonoprazan",
        "Vonoprazana",
        ["Vonoprazan", "Vonoprazol", "Fumarato de vonoprazan", "Takecab", "Voquezna"],
        "FAM-BLOQUEADORES-ACIDO-POTASIO",
        "Bloqueador de ácido competitivo de potasio (P-CAB, derivado pirrólico)",
        "pp. 2011-2012, 2017, 2025",
        "medium",
        [
            "Tratamiento de úlceras gastroduodenales y esofagitis erosiva (curación y prevención; pp. 2012, 2017, 2025)",
            "Gastroprotección en pacientes que reciben ácido acetilsalicílico o AINEs (p. 2012)",
            "Erradicación de infección por Helicobacter pylori (pp. 2012, 2025)",
            "Enfermedad por reflujo gastroesofágico (p. 2025)",
        ],
        (
            "Derivado pirrólico base débil que se une de forma competitiva y reversible al sitio de K+ en la "
            "H+/K+-ATPasa (activa e inactiva) con disociación lenta, logrando supresión ácida completa desde la "
            "primera dosis sin requerir activación ácida (pp. 2011-2012)."
        ),
        "Absorción oral rápida tanto en ayuno como con alimentos; Tmax 0.5 a 2 h, efecto máximo en 1 día (p. 2012).",
        "2 a 9 h (intervalo de clase P-CAB tras administración oral en adultos; disociación lenta de H+/K+-ATPasa prolonga su efecto; p. 2012).",
        "No cuantificada en Cap. 53.",
        "Metabolizado principalmente en el hígado a través de CYP3A4/5; eliminación independiente de CYP2C19 (p. 2012).",
        "Eliminación hepática predominante vía CYP3A4/5 independiente del polimorfismo CYP2C19 (p. 2012).",
        (
            "Úlceras gastroduodenales, esofagitis erosiva, gastroprotección con AAS/AINEs y erradicación de H. pylori "
            "en adultos (p. 2012; Cuadro 53-2 p. 2017): 10 a 20 mg VO diarios (eficacia similar en ayuno o con comidas)."
        ),
        "Goodman 14e",
        "Sin ajuste renal cuantificado en Cap. 53 (metabolismo hepático predominante CYP3A4/5; p. 2012).",
        "Metabolismo hepático principal por CYP3A4/5 (p. 2012); vigilar exposición en disfunción hepática.",
        "Sin respaldo específico en embarazo y lactancia en Cap. 53 (disponible en Japón y en estudios clínicos en EE. UU./Europa según Goodman 14e p. 2011-2012).",
    ),
    _drug(
        "DRG-TEGOPRAZAN",
        "Tegoprazan",
        "Tegoprazan",
        "Tegoprazana",
        ["Tegoprazan", "Tegoprazol"],
        "FAM-BLOQUEADORES-ACIDO-POTASIO",
        "Bloqueador de ácido competitivo de potasio (P-CAB, derivado bencimidazol)",
        "pp. 2011-2012, 2017, 2024",
        "low",
        [
            "Esofagitis erosiva (p. 2012)",
            "Enfermedad por reflujo gastroesofágico no erosivo y úlceras gastroduodenales (pp. 2012, 2017, 2024)",
        ],
        (
            "Derivado de bencimidazol competitivo por el sitio de K+ en la H+/K+-ATPasa gástrica tanto en su forma "
            "activa como inactiva, con inicio de acción rápido desde la primera dosis y mayor supresión nocturna "
            "que los IBP (pp. 2011-2012)."
        ),
        "Absorción oral rápida en ayuno y después de alimentos; Tmax 0.5 a 2 h, efecto máximo en 1 día (p. 2012).",
        "2 a 9 h (rango de clase P-CAB tras administración oral en adultos; p. 2012).",
        "No cuantificada en Cap. 53.",
        "Eliminación independiente de la actividad de CYP2C19 (p. 2012).",
        "No especificada por fármaco individual en Cap. 53 (rango de clase independiente de CYP2C19; p. 2012).",
        (
            "Esofagitis erosiva y enfermedad por reflujo no erosivo en adultos (p. 2012; Cuadro 53-2 p. 2017): "
            "50 mg VO al día (aprobado en Corea del Sur; sin dependencia de comidas)."
        ),
        "Goodman 14e",
        "Sin datos específicos de ajuste renal en Cap. 53.",
        "Sin datos específicos de ajuste hepático en Cap. 53.",
        "Sin datos en embarazo ni lactancia en Cap. 53 (aprobado únicamente en Asia según Cap. 53 pp. 2011, 2024).",
    ),
    _drug(
        "DRG-REVAPRAZAN",
        "Revaprazan",
        "Revaprazan",
        "Revaprazana",
        ["Revaprazan", "Revaprazol"],
        "FAM-BLOQUEADORES-ACIDO-POTASIO",
        "Bloqueador de ácido competitivo de potasio (P-CAB, derivado pirimidínico)",
        "pp. 2011-2012, 2017, 2024",
        "low",
        [
            "Tratamiento de la úlcera gástrica, gastritis y úlcera duodenal (pp. 2012, 2017, 2024)",
        ],
        (
            "Derivado pirimidínico que compite reversiblemente con el potasio en la H+/K+-ATPasa de la célula "
            "parietal tras protonación canalicular, inhibiendo la bomba activa e inactiva desde la primera dosis (pp. 2011-2012)."
        ),
        "Absorción oral rápida en ayuno y tras alimentos; Tmax 0.5 a 2 h, efecto máximo en 1 día (p. 2012).",
        "2 a 9 h (rango de clase P-CAB tras administración oral en adultos; p. 2012).",
        "No cuantificada en Cap. 53.",
        "Eliminación independiente de la actividad de CYP2C19 (p. 2012).",
        "No especificada por fármaco individual en Cap. 53 (p. 2012).",
        (
            "Úlcera gástrica, gastritis y úlcera duodenal en adultos (p. 2012; Cuadro 53-2 p. 2017): "
            "200 mg VO diarios (aprobado en India y Corea del Sur; sin dependencia de comidas)."
        ),
        "Goodman 14e",
        "Sin datos específicos de ajuste renal en Cap. 53.",
        "Sin datos específicos de ajuste hepático en Cap. 53.",
        "Sin datos en embarazo ni lactancia en Cap. 53 (solo disponible en Asia según Cap. 53 pp. 2011, 2024).",
    ),

    # -------------------------------------------------------------------------
    # PROTECTORES DE LA MUCOSA GÁSTRICA (4 nuevos: 1 Goodman 14e + 3 bloqueados NULL)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-SUCRALFATO",
        "Sucralfato",
        "Sucralfate",
        "Sucralfato",
        ["Sucralfato", "Sucralfate", "Carafate", "Antepsin"],
        "FAM-PROTECTORES-MUCOSA-GASTRICA",
        "Protector tópico de la mucosa gástrica (octasulfato de sacarosa con Al(OH)3)",
        "pp. 2013, 2018, 2023, 2025",
        "high",
        [
            "Tratamiento inicial de primera línea de la enfermedad por reflujo gastroesofágico durante el embarazo (pp. 2013, 2018, 2025)",
            "Profilaxis de úlceras por estrés en pacientes críticos sin elevar el pH gástrico ni aumentar neumonía nosocomial (pp. 2013, 2023)",
            "Mucositis secundaria a radioterapia/quimioterapia, enteropatía pélvica por radiación y proctitis crónica (enema) (p. 2013)",
        ],
        (
            "Octasulfato de sacarosa con Al(OH)3 que a pH ácido (<4) forma enlaces cruzados generando un polímero "
            "viscoso adherente que recubre células epiteliales y cráteres ulcerosos hasta 6 h, inhibe la hidrólisis "
            "por pepsina, une sales biliares y estimula prostaglandinas y EGF locales (p. 2013)."
        ),
        "Absorción gastrointestinal muy escasa (acción tópica intraluminal; requiere estómago vacío 1 h antes de comidas y ambiente ácido sin antiácidos en ±30 min; p. 2013).",
        "No aplicable sistémicamente (adhesión local al cráter ulceroso hasta por 6 h tras dosis única; p. 2013).",
        "No aplicable (acción local intraluminal).",
        "Sin metabolismo sistémico significativo; polimerización dependiente de ácido gástrico (pH <4; p. 2013).",
        "Excreción fecal casi completa; la mínima fracción absorbida de aluminio se elimina por vía renal (p. 2013).",
        (
            "ERGE durante el embarazo (p. 2013): 1 g VO tres veces al día (1 h antes de comidas). "
            "Profilaxis de úlceras por estrés (p. 2013): 1 g VO cuatro a seis veces al día hasta un máximo de "
            "14 días. Prevención de enteropatía por radiación pélvica (p. 2013): 500 mg VO cada 12 h. "
            "Evitar antiácidos dentro de los 30 min de la dosis y tomar sucralfato >=2 h después de otros fármacos."
        ),
        "Goodman 14e",
        (
            "EVITAR en pacientes con insuficiencia renal por riesgo de sobrecarga y toxicidad sistémica de "
            "aluminio; no combinar con antiácidos que contengan aluminio en nefrópatas (p. 2013)."
        ),
        "Sin ajuste hepático descrito en Cap. 53 (absorción mínima y acción luminal; p. 2013).",
        "Considerado tratamiento farmacológico inicial de primera línea para la ERGE durante el embarazo y lactancia por su escasa absorción sistémica (pp. 2013, 2018, 2025).",
    ),
    _drug(
        "DRG-REBAMIPIDA",
        "Rebamipida",
        "Rebamipide",
        "Rebamipida",
        ["Rebamipida", "Rebamipide"],
        "FAM-PROTECTORES-MUCOSA-GASTRICA",
        "Citoprotector mucoso gástrico (sin pauta posológica en Goodman 14e ni FDA/DailyMed)",
        "p. 2014",
        "low",
        [
            "Tratamiento de la enfermedad ulcerosa gástrica/duodenal en India, partes de Asia y Rusia (p. 2014)",
        ],
        (
            "Citoprotector mucoso que incrementa la generación endógena de prostaglandinas en la mucosa gástrica "
            "y depura moléculas reactivas de oxígeno (p. 2014)."
        ),
        "No cuantificada en Cap. 53.",
        "No cuantificada en Cap. 53.",
        "No cuantificada en Cap. 53.",
        "No especificada en Cap. 53.",
        "No especificada en Cap. 53.",
        None,
        None,
        "Sin datos posológicos ni de ajuste renal en Goodman 14e, openFDA (HTTP 404) ni DailyMed (0 registros).",
        "Sin datos posológicos ni de ajuste hepático en Goodman 14e, openFDA ni DailyMed.",
        "Sin datos en embarazo ni lactancia en Goodman 14e, openFDA ni DailyMed; permanece bloqueada en dose gate.",
    ),
    _drug(
        "DRG-ECABET",
        "Ecabet",
        "Ecabet",
        "Ecabet",
        ["Ecabet", "Ecabet sódico"],
        "FAM-PROTECTORES-MUCOSA-GASTRICA",
        "Citoprotector mucoso gástrico (sin pauta posológica en Goodman 14e ni FDA/DailyMed)",
        "p. 2014",
        "low",
        [
            "Tratamiento de la enfermedad ulcerosa, utilizado sobre todo en Japón (p. 2014)",
        ],
        (
            "Agente citoprotector tópico que parece incrementar la formación local de prostaglandinas E2 (PGE2) "
            "y prostaciclina (PGI2) en la mucosa gástrica (p. 2014)."
        ),
        "No cuantificada en Cap. 53.",
        "No cuantificada en Cap. 53.",
        "No cuantificada en Cap. 53.",
        "No especificada en Cap. 53.",
        "No especificada en Cap. 53.",
        None,
        None,
        "Sin datos posológicos ni de ajuste renal en Goodman 14e, openFDA (HTTP 404) ni DailyMed (0 registros).",
        "Sin datos posológicos ni de ajuste hepático en Goodman 14e, openFDA ni DailyMed.",
        "Sin datos en embarazo ni lactancia en Goodman 14e, openFDA ni DailyMed; permanece bloqueado en dose gate.",
    ),
    _drug(
        "DRG-CARBENOXOLONA",
        "Carbenoxolona",
        "Carbenoxolone",
        "Carbenoxolona",
        ["Carbenoxolona", "Carbenoxolone"],
        "FAM-PROTECTORES-MUCOSA-GASTRICA",
        "Derivado del ácido glicirrícico (sin pauta posológica en Goodman 14e ni FDA/DailyMed)",
        "p. 2014",
        "low",
        [
            "Tratamiento histórico de la enfermedad ulcerosa en Europa (descrito con poco éxito y toxicidad mineralocorticoide en Cap. 53 p. 2014)",
        ],
        (
            "Derivado del ácido glicirrícico de la raíz de regaliz; además de efecto mucoprotector, inhibe la "
            "isoenzima 11beta-hidroxiesteroide deshidrogenasa tipo I/II que protege al receptor mineralocorticoide "
            "de la activación por cortisol en la nefrona distal (p. 2014)."
        ),
        "Absorción sistémica suficiente para producir actividad mineralocorticoide renal (p. 2014; sin PK numérica en Cap. 53).",
        "No cuantificada en Cap. 53.",
        "No cuantificada en Cap. 53.",
        "Inhibición sistémica de 11beta-hidroxiesteroide deshidrogenasa (p. 2014).",
        "No especificada en Cap. 53.",
        None,
        None,
        "Evitar por pseudohiperaldosteronismo (hipopotasemia e hipertensión); sin dosis adulta numérica en Goodman 14e, openFDA (HTTP 404) ni DailyMed (0 registros).",
        "Sin datos posológicos ni de ajuste hepático en Goodman 14e, openFDA ni DailyMed.",
        "Evitar por hipopotasemia e hipertensión inducidas por activación mineralocorticoide; sin datos en embarazo/lactancia ni aprobación FDA.",
    ),

    # -------------------------------------------------------------------------
    # ANTIÁCIDOS (3 nuevos: 2 rellenados openFDA + 1 bloqueado NULL)
    # -------------------------------------------------------------------------
    _drug(
        "DRG-BICARBONATO-SODIO",
        "Bicarbonato de sodio",
        "Sodium bicarbonate",
        "Bicarbonato de sódio",
        ["Bicarbonato de sodio", "Sodium bicarbonate", "NaHCO3"],
        "FAM-CATIONES-ANTIACIDOS",
        "Antiácido oral soluble absorbible de acción rápida",
        "pp. 2013-2014, 2025",
        "medium",
        [
            "Alivio sintomático rápido y temporal de pirosis, indigestión ácida y reflujo ácido leve agudo (pp. 2013-2014, 2025; FDA label)",
        ],
        (
            "Base débil altamente hidrosoluble que neutraliza de manera rápida el HCl intraluminal gástrico "
            "generando liberación de CO2 y absorción rápida de cargas alcalinas y sodio sistémicos (pp. 2013-2014)."
        ),
        "Muy soluble en agua y de rápida absorción gástrica y sistémica comparado con antiácidos de Al3+/Ca2+/Mg2+ (pp. 2013-2014).",
        "Eliminación gástrica ~30 min en ayunas (prolongada ~2 a 3 h con alimentos; p. 2014).",
        "No aplicable (electrolito/bicarbonato sistémico).",
        "Reacción ácido-base gástrica (HCl -> NaCl + H2O + CO2) y equilibrio ácido-base sistémico (pp. 2013-2014).",
        "Excreción renal de carga de sodio y bicarbonato, elevando el pH urinario ~1 unidad de pH (p. 2014).",
        (
            "Antiácido oral en adultos (comprimidos de 650 mg; tragar enteros o disolver en agua): adultos <60 años: "
            "1 a 4 comprimidos (650 a 2600 mg) VO cada 4 h (máx. 24 comprimidos / 15.6 g en 24 h); adultos >=60 años: "
            "1 a 2 comprimidos (650 a 1300 mg) VO cada 4 h (máx. 12 comprimidos / 7.8 g en 24 h). No usar dosis "
            "máxima >2 semanas; precaución en dieta hiposódica, insuficiencia cardiaca o renal "
            "[FDA label: Sodium Bicarbonate 10 gr. (650 mg), setid 0a0cc46d-372e-4175-932a-065e82d8d353, pub. 2026-04-13]."
        ),
        "FDA label",
        (
            "PRECAUCIÓN / EVITAR USO REPETIDO en insuficiencia renal: la rápida absorción de cargas de sodio y "
            "álcali produce retención hidrosalina, alcalosis metabólica y riesgo en nefrópatas e insuficiencia "
            "cardiaca (pp. 2013-2014, 2025)."
        ),
        "Vigilar retención hidrosalina en cirrosis con ascitis por sobrecarga de sodio (p. 2013).",
        "Evitar antiácidos con alta carga de Na+ en embarazo si existe hipertensión o edema; preferir antiácidos de Ca2+/Mg2+/Al3+ o sucralfato (pp. 2013, 2018).",
        "FDA label setid 0a0cc46d-372e-4175-932a-065e82d8d353 (2026-04-13)",
    ),
    _drug(
        "DRG-CARBONATO-CALCIO",
        "Carbonato de calcio",
        "Calcium carbonate",
        "Carbonato de cálcio",
        ["Carbonato de calcio", "Calcium carbonate", "CaCO3", "Tums"],
        "FAM-CATIONES-ANTIACIDOS",
        "Antiácido oral de acción rápida con liberación de CO2 y absorción parcial de Ca2+",
        "pp. 2013-2014, 2025",
        "high",
        [
            "Alivio sintomático rápido y temporal de acidez gástrica, pirosis y reflujo ácido leve episódico (pp. 2013-2014, 2025; FDA label)",
        ],
        (
            "Neutraliza rápida y eficazmente el H+ gástrico liberando CO2 en la luz gástrica; ~15% del Ca2+ "
            "oral se absorbe y puede estimular secreción ácida de rebote (pp. 2013-2014)."
        ),
        "Casi 15% del Ca2+ administrado por vía oral se absorbe, pudiendo provocar hipercalcemia transitoria (p. 2014).",
        "Eliminación gástrica ~30 min en ayunas (prolongada ~2 a 3 h con alimentos; p. 2014).",
        "No aplicable como fármaco orgánico (Ca2+ sérico circula libre, unido a albúmina y en complejos).",
        "Reacción intraluminal con HCl formando CaCl2 + H2O + CO2 (pp. 2013-2014).",
        "Excreción fecal mayoritaria del calcio no absorbido y excreción renal de la fracción absorbida; eleva el pH urinario ~1 unidad (p. 2014).",
        (
            "Antiácido oral en adultos y >=12 años (comprimidos masticables de 750 mg): masticar 2 a 4 comprimidos "
            "(1500 a 3000 mg) VO al aparecer síntomas (máx. 10 comprimidos / 7500 mg en 24 h; en embarazo máx. "
            "6 comprimidos / 4500 mg en 24 h; no usar dosis máxima >2 semanas; separar >=2 h de otros fármacos) "
            "[FDA label: TUMS extra strength, smoothies (Calcium Carbonate 750 mg), setid 11078d7c-373b-4c7b-b33b-f1deba613fc1, pub. 2024-03-14]."
        ),
        "FDA label",
        (
            "PRECAUCIÓN en uremia/insuficiencia renal: tan solo 3 a 4 g/día pueden causar hipercalcemia problemática; "
            "dosis altas crónicas con leche provocan síndrome de leche y alcalinos (alcalosis, hipercalcemia e "
            "insuficiencia renal; p. 2014)."
        ),
        "Sin ajuste hepático específico en Cap. 53; vigilar estreñimiento y calcemia si se emplea crónicamente.",
        "Utilizable como antiácido ocasional de primera línea en ERGE del embarazo respetando tope diario (máx. 6 comp. de 750 mg/24 h en etiqueta FDA) y separando >=2 h de hierro o tiroxina (pp. 2014, 2018).",
        "FDA label setid 11078d7c-373b-4c7b-b33b-f1deba613fc1 (2024-03-14)",
    ),
    _drug(
        "DRG-MAGALDRATO",
        "Magaldrato",
        "Magaldrate",
        "Magaldrato",
        ["Magaldrato", "Magaldrate", "Complejo aluminato hidromagnésico"],
        "FAM-CATIONES-ANTIACIDOS",
        "Antiácido complejo de aluminato hidromagnésico (sin dosis numérica en Goodman 14e ni FDA/DailyMed)",
        "p. 2014",
        "low",
        [
            "Alivio sintomático de acidez y reflujo leve agudo mediante conversión rápida intragástrica a Mg(OH)2 y Al(OH)3 (p. 2014)",
        ],
        (
            "Complejo de aluminato hidromagnésico que se convierte con rapidez en el ácido gástrico en Mg(OH)2 "
            "y Al(OH)3 pobremente absorbibles, proporcionando neutralización ácida equilibrada y sostenida (p. 2014)."
        ),
        "Pobremente absorbible tras conversión a hidróxidos de magnesio y aluminio en el estómago (p. 2014).",
        "Eliminación gástrica ~30 min en ayunas (prolongada ~2 a 3 h con alimentos; p. 2014).",
        "No aplicable (acción intraluminal local).",
        "Conversión rápida en ácido gástrico a Mg(OH)2 y Al(OH)3 (p. 2014).",
        "Excreción predominantemente fecal; la pequeña fracción absorbida de Al3+ y Mg2+ se depura por vía renal (p. 2014).",
        None,
        None,
        "Evitar en insuficiencia renal por riesgo de acumulación de Al3+ (osteoporosis, encefalopatía, miopatía) y Mg2+; sin dosis adulta numérica en Goodman 14e ni etiquetas activas en openFDA/DailyMed.",
        "Sin ajuste hepático descrito en Cap. 53 (acción luminal; vigilar estreñimiento por Al3+).",
        "Sin datos posológicos específicos propios en Goodman 14e ni openFDA/DailyMed; permanece bloqueado en dose gate.",
    ),
]
