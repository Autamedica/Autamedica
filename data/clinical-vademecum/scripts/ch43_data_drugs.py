"""
Verified pharmacological families (5 new: FAM-ANTAGONISTAS-H3,
FAM-INHIBIDORES-CALICREINA, FAM-INHIBIDORES-C1-ESTERASA,
FAM-ANTAGONISTAS-BRADICININA-B2, FAM-INHIBIDORES-FXIIA) and 33 new active
ingredients extracted from Goodman & Gilman 14e, Chapter 43: Histamina,
bradicinina y sus antagonistas (pp. 1594-1629, Bruce L. Zuraw; Sandra C.
Christiansen; with explicit cross-chapter references to APP-01 pp. 2894,
2913, 2929; Cap. 22 p. 800; Cap. 54 pp. 2066, 2069-2070, 2079; Cap. 74 p. 2744).

Strict non-fabrication & source-precedence rules:
- Existing CH-43 records (2 families: FAM-ANTAGONISTAS-H1-PRIMERA-GEN,
  FAM-ANTAGONISTAS-H1-SEGUNDA-GEN; 6 published drugs: DRG-CETIRIZINA,
  DRG-CLORFENAMINA, DRG-DIFENHIDRAMINA, DRG-HIDROXIZINA, DRG-LORATADINA,
  DRG-PROMETAZINA) are NOT touched here.
- Existing drugs from other primary chapters referenced in CH-43
  (DRG-DOXEPINA [CH-18]; DRG-ADRENALINA, DRG-PSEUDOEFEDRINA [CH-14];
  DRG-CIMETIDINA, DRG-FAMOTIDINA, DRG-RANITIDINA [CH-53]; DRG-FLUTICASONA [CH-44];
  FAM-IECA, FAM-ARA2, DRG-SACUBITRIL-VALSARTAN [CH-30]; DRG-CICLOSPORINA [CH-39];
  DRG-ERITROMICINA [CH-60]; DRG-KETOCONAZOL [CH-61]; DRG-MORFINA [CH-23])
  are reused without duplication.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (26 new drugs).
- Where Goodman 14e lacks a numeric adult prescribing regimen, official openFDA
  labels fill ONLY `guardia_adult_dosing` with exact `set_id` and publication
  date (4 new drugs: Dexclorfeniramina, Dexbromfeniramina, Pitolisant,
  Garadacimab).
- Withdrawn agents lacking numeric adult dosing in Goodman 14e and lacking
  active systemic human monotherapy labels in openFDA/DailyMed remain explicitly
  blocked with `guardia_adult_dosing = None` and `dosing_source = None`
  (3 drugs: Aprotinina, Terfenadina, Astemizol).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH43 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 43 (Bruce L. Zuraw; Sandra C. Christiansen)"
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
    bib = f"{REF_CH43}, {pages}."
    if bib_extra:
        bib = f"{REF_CH43}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-43",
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
        "id": "FAM-ANTAGONISTAS-H3",
        "name_es": "Antagonistas y agonistas inversos del receptor H3 de histamina",
        "parent_family_id": None,
        "source_chapter_id": "CH-43",
        "source_pages": "1597, 1600-1601, 1612",
        "category": "SNC - Promotor de la vigilia / Antagonista-agonista inverso H3",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Antagonistas/agonistas inversos selectivos de los autorreceptores presinápticos H3 "
            "(acoplados a Gi/o con alta actividad constitutiva) en neuronas histaminérgicas del núcleo "
            "tuberomamilar y heterorreceptores presinápticos del SNC; al retirar la inhibición tónica "
            "aumentan la liberación de histamina y otros neurotransmisores promotores de la vigilia "
            "(pp. 1597, 1600-1601, 1612)."
        ),
        "class_guardia_alerts": [
            "Pitolisant (único miembro aprobado por FDA; Ki = 1 nM en H3) está indicado en somnolencia diurna excesiva y cataplexia en narcolepsia (p. 1612).",
            "Los antagonistas H1 de primera generación que penetran al SNC antagonizan directamente la eficacia promotora de la vigilia de pitolisant (p. 1612).",
            "Vigilar prolongación del intervalo QTc dependiente de la exposición y ajustes obligatorios con inhibidores fuertes de CYP2D6, inductores de CYP3A4 o disfunción hepática/renal (FDA label Wakix).",
        ],
        "cross_reactivity_notes": (
            "Los antagonistas H3 no imidazólicos como pitolisant carecen de afinidad apreciable por "
            "receptores H1, H2 o H4 (Ki > 10 mcM), a diferencia de ligandos imidazólicos experimentales "
            "como tioperamida o clobenpropit (p. 1612)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH43}, pp. 1597, 1600-1601, 1612.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-CALICREINA",
        "name_es": "Inhibidores de la calicreína plasmática",
        "parent_family_id": None,
        "source_chapter_id": "CH-43",
        "source_pages": "1594, 1615, 1620-1621, 1626",
        "category": "Inmunología / Urgencias - Modulador del sistema calicreína-cinina (AEH)",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Inhiben selectivamente la actividad proteolítica de la calicreína plasmática activa, "
            "impidiendo el desdoblamiento del cininógeno de alto peso molecular (HMW) y bloqueando "
            "la generación excesiva de bradicinina responsable del edema microvascular en el "
            "angioedema hereditario (pp. 1594, 1615, 1620-1621, 1626)."
        ),
        "class_guardia_alerts": [
            "Ecalantida conlleva riesgo de anafilaxia (~4% en la primera hora) e inmunogenicidad (~20% anticuerpos anti-fármaco): debe administrarla un profesional sanitario con soporte para anafilaxia (pp. 1620-1621, 1626).",
            "Berotralstat interactúa con inhibidores de P-gp o BCRP (p. ej., ciclosporina; reducir a 110 mg/día) y puede prolongar el intervalo QT a dosis >150 mg/día (pp. 1621, 1626).",
            "Lanadelumab y berotralstat son para profilaxis a largo plazo (>=12 años), NO para rescate agudo de crisis laríngeas de AEH; ecalantida es a demanda (pp. 1620-1621, 1626).",
        ],
        "cross_reactivity_notes": (
            "Clase estructuralmente heterogénea (péptido recombinante ecalantida, anticuerpo monoclonal "
            "IgG1 humano lanadelumab, molécula pequeña oral berotralstat); la hipersensibilidad a "
            "ecalantida no implica reactividad cruzada con lanadelumab, berotralstat ni icatibant (pp. 1620-1621)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH43}, pp. 1594, 1615, 1620-1621, 1626.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-C1-ESTERASA",
        "name_es": "Inhibidores de la esterasa C1 del complemento (derivados de plasma y recombinante)",
        "parent_family_id": None,
        "source_chapter_id": "CH-43",
        "source_pages": "1615, 1618, 1620-1621, 1626",
        "category": "Inmunología / Urgencias - Terapia de reemplazo C1-INH (AEH)",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Restituyen la inhibición fisiológica de las dos serina proteasas clave del sistema "
            "de contacto plasmático (calicreína plasmática y factor XII activado [FXIIa]), "
            "frenando la cascada de generación de bradicinina en el angioedema hereditario por "
            "deficiencia de inhibidor de C1 (pp. 1615, 1618, 1621, 1626)."
        ),
        "class_guardia_alerts": [
            "Disponibles en formulaciones a demanda IV (Berinert 20 UI/kg; Ruconest recombinante 50 UI/kg) y profilácticas IV/SC (Cinryze 1000 UI IV c/3-4 d; Haegarda 60 UI/kg SC c/3-4 d; pp. 1620-1621).",
            "A dosis muy altas el inhibidor de C1 puede ser trombógeno; vigilar pacientes con factores de riesgo trombótico o catéteres venosos centrales (p. 1621).",
            "En crisis agudas de angioedema laríngeo la vía aérea es prioridad; los antihistamínicos H1 y corticoides no revierten el angioedema mediado por bradicinina (pp. 1618, 1621).",
        ],
        "cross_reactivity_notes": (
            "Los concentrados derivados de plasma humano (Berinert, Cinryze, Haegarda) y el inhibidor "
            "C1 humano recombinante (conestat alfa / Ruconest) presentan reacciones alérgicas "
            "extremadamente raras (p. 1621)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH43}, pp. 1615, 1618, 1620-1621, 1626.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTAGONISTAS-BRADICININA-B2",
        "name_es": "Antagonistas del receptor B2 de bradicinina",
        "parent_family_id": None,
        "source_chapter_id": "CH-43",
        "source_pages": "1594, 1614, 1620, 1622, 1626",
        "category": "Inmunología / Urgencias - Antagonista de receptor de cinina B2 (AEH)",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Antagonistas competitivos selectivos del receptor constitutivo B2 de bradicinina "
            "(BDKRB2, acoplado a Gq/PLC-Ca2+ y eNOS) que bloquean la vasodilatación, la rotura "
            "de uniones interendoteliales y la extravasación microvascular mediadas por bradicinina "
            "y calidina (pp. 1594, 1614, 1617-1618, 1622)."
        ),
        "class_guardia_alerts": [
            "Icatibant (30 mg SC en abdomen; máx. 3 dosis/24 h separadas >=6 h) está aprobado en >=18 años para ataques agudos de AEH y permite autoadministración entrenada (pp. 1620, 1622, 1626).",
            "Estudios aleatorizados demostraron que icatibant CARECE de utilidad clínica para el angioedema inducido por inhibidores de la ACE (p. 1622).",
            "Reacciones locales en el sitio de inyección son muy frecuentes; seguridad no establecida en embarazo o lactancia (p. 1622).",
        ],
        "cross_reactivity_notes": (
            "Icatibant (HOE-140) es un decapéptido sintético resistente a peptidasas; no presenta "
            "reactividad cruzada con ecalantida ni con concentrados de inhibidor de C1 (pp. 1614, 1622)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH43}, pp. 1594, 1614, 1620, 1622, 1626.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-FXIIA",
        "name_es": "Inhibidores del factor XII activado (FXIIa)",
        "parent_family_id": None,
        "source_chapter_id": "CH-43",
        "source_pages": "1615, 1622",
        "category": "Inmunología - Inhibidor de la vía de contacto FXIIa (AEH)",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Anticuerpos monoclonales IgG4 completamente humanos dirigidos contra el sitio activo "
            "catalítico del factor XII activado (FXIIa), bloqueando el paso iniciador de la vía "
            "de contacto plasmática (activación de precalicreína a calicreína y generación de "
            "bradicinina; pp. 1615, 1622)."
        ),
        "class_guardia_alerts": [
            "Indicado para profilaxis mensual subcutánea de ataques de angioedema hereditario por déficit de C1-INH (p. 1622; FDA label ANDEMBRY).",
            "La inhibición de FXIIa prolonga artificialmente el tiempo de tromboplastina parcial activada (aPTT) in vitro sin causar diátesis hemorrágica, interfiriendo con pruebas basadas en aPTT (FDA label ANDEMBRY).",
            "No está indicado para el tratamiento agudo de rescate de ataques de angioedema hereditario.",
        ],
        "cross_reactivity_notes": (
            "Anticuerpo monoclonal IgG4 completamente humano frente a FXIIa (garadacimab); diana "
            "molecular distinta de calicreína (lanadelumab) y receptor B2 (icatibant) (p. 1622)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH43}, pp. 1615, 1622.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # ==================================================================
    # A. FIRST-GENERATION H1 ANTAGONISTS — GOODMAN 14e NUMERIC DOSING (9)
    #    (Preserves untouched: Difenhidramina, Clorfenamina, Hidroxizina,
    #     Prometazina; reuses DRG-DOXEPINA from CH-18)
    # ==================================================================
    _drug(
        "DRG-CARBINOXAMINA", "Carbinoxamina", "Carbinoxamine", "Carbinoxamina",
        ["Carbinoxamina", "Maleato de carbinoxamina", "Carbinoxamine maleate"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (etanolamina)",
        "pp. 1605-1606, 1608-1610, 1623",
        "medium",
        [
            "Síntomas de respuesta alérgica aguda (rinitis, conjuntivitis, urticaria leve; p. 1623)",
            "Coadyuvante de la epinefrina en anafilaxia (p. 1623)",
        ],
        (
            "Agonista inverso competitivo de receptores H1 de la clase de las etanolaminas con "
            "importante actividad antimuscarínica y marcada penetración en el SNC, lo que induce "
            "sedación pronunciada en ~50% de los pacientes con baja incidencia de efectos GI "
            "(pp. 1603, 1605, 1610, 1623)."
        ),
        "Buena absorción oral; concentraciones plasmáticas máximas en 1 a 3 h (p. 1605).",
        "Duración de acción clínica 3 a 6 h (Cuadro 43-2, p. 1606).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso mediante enzimas del citocromo P450 (CYP) (p. 1608).",
        "Excreción urinaria predominante como metabolitos (p. 1608).",
        (
            "Dosis única (adulto): 4 a 8 mg VO (sólido o líquido oral); liberación sostenida (SR): "
            "6 a 16 mg VO (duración de acción 3 a 6 h; Cuadro 43-2, p. 1606)."
        ),
        "Goodman 14e",
        "Precaución en insuficiencia renal grave por posible acumulación de metabolitos (p. 1608).",
        "Eliminación más lenta en hepatopatía grave por metabolismo CYP hepático predominante; reducir dosis o preferir H1 de 2.ª generación (p. 1608).",
        "Atraviesa la placenta y se excreta en leche materna; los H1 de 1.ª generación en madres lactantes pueden causar irritabilidad, somnolencia o depresión respiratoria en el lactante; evitar en niños pequeños (pp. 1609-1610).",
    ),
    _drug(
        "DRG-CLEMASTINA", "Clemastina", "Clemastine", "Clemastina",
        ["Clemastina", "Fumarato de clemastina", "Clemastine fumarate"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (etanolamina)",
        "pp. 1605-1606, 1608-1610, 1623",
        "medium",
        [
            "Síntomas de respuesta alérgica (rinitis alérgica, urticaria leve; p. 1623)",
        ],
        (
            "Agonista inverso de receptores H1 perteneciente a las etanolaminas con acción "
            "prolongada (~12 h), actividad antimuscarínica significativa y tendencia pronunciada "
            "a causar sedación central, con baja frecuencia de efectos secundarios gastrointestinales "
            "(pp. 1605-1606, 1610, 1623)."
        ),
        "Buena absorción oral; concentraciones máximas en 1 a 3 h (p. 1605).",
        "Duración de acción clínica 12 h (Cuadro 43-2, p. 1606).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso vía enzimas CYP450 (p. 1608).",
        "Excreción urinaria principalmente como metabolitos (p. 1608).",
        "Dosis única (adulto): 1.34 a 2.68 mg VO (fumarato de clemastina; duración de acción 12 h; Cuadro 43-2, p. 1606).",
        "Goodman 14e",
        "Precaución en insuficiencia renal avanzada por retención de metabolitos (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave; reducir dosis o sustituir por H1 de 2.ª generación (p. 1608).",
        "Precaución en embarazo; en lactancia puede inducir irritabilidad, somnolencia o depresión respiratoria en el lactante; evitar en adultos >65 años y niños pequeños (pp. 1609-1610).",
    ),
    _drug(
        "DRG-DIMENHIDRINATO", "Dimenhidrinato", "Dimenhydrinate", "Dimenidrinato",
        ["Dimenhidrinato", "Dimenidrinato", "Dramamine", "Teoclato de difenhidramina"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (etanolamina) / Anticinetósico",
        "pp. 1605-1606, 1608-1610, 1623",
        "high",
        [
            "Profilaxia y tratamiento de la cinetosis (mareo por movimiento; administrar ~1 h antes del viaje, p. 1609)",
            "Trastornos vestibulares como enfermedad de Ménière y vértigo verdadero (p. 1609)",
        ],
        (
            "Combinación en proporciones equimoleculares de difenhidramina y 8-cloroteofilina "
            "(Cuadro 43-2 nota d, p. 1608); ejerce antagonismo H1 central y bloqueo muscarínico "
            "en aferentes vestibulares y tronco encefálico con marcada sedación (pp. 1605, 1609-1610, 1623)."
        ),
        "Buena absorción oral; disponible también por vía parenteral (O, I; Cuadro 43-2, p. 1606).",
        "Duración de acción clínica 4 a 6 h (Cuadro 43-2, p. 1606).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso por enzimas CYP450 (similar a difenhidramina, p. 1608).",
        "Excreción urinaria predominante como metabolitos (p. 1608).",
        "Dosis única (adulto): 50 a 100 mg VO o parenteral (duración de acción 4 a 6 h; administrar ~1 h antes del movimiento previsto; Cuadro 43-2 p. 1606, p. 1609).",
        "Goodman 14e",
        "Precaución en insuficiencia renal grave (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave; vigilar sedación excesiva y efectos anticolinérgicos (p. 1608).",
        "Evitar en lactancia por riesgo de sedación/irritabilidad neonatal; evitar en adultos >65 años por riesgo anticolinérgico y demencia acumulada (pp. 1609-1610).",
    ),
    _drug(
        "DRG-DOXILAMINA", "Doxilamina", "Doxylamine", "Doxilamina",
        ["Doxilamina", "Succinato de doxilamina", "Diclegis", "Doxylamine succinate"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (etanolamina) / Antiemético del embarazo e hipnótico OTC",
        "pp. 1605, 1609-1610; Cap. 22 p. 800; Cap. 54 pp. 2069-2070, 2079",
        "high",
        [
            "Náusea y vómito del embarazo en formulación de dosis fija y liberación prolongada con piridoxina (vitamina B6) (p. 1609; Cap. 54 pp. 2069-2070, 2079)",
            "Auxiliar de venta sin receta para inducción del sueño (aprobado FDA, Cap. 22 p. 800)",
        ],
        (
            "Antagonista/agonista inverso H1 de primera generación de la familia de las etanolaminas "
            "con potente penetración en el SNC y actividad antimuscarínica que produce sedación y "
            "efectos antieméticos centrales sinérgicos con piridoxina (p. 1609; Cap. 22 p. 800; Cap. 54 p. 2069)."
        ),
        "Absorción oral adecuada; formulada en tabletas de liberación prolongada con piridoxina (p. 1609; Cap. 54 p. 2070).",
        "t1/2 de eliminación ~9 a 10 h (Cap. 22 p. 800) a 10 a 12 h (Cap. 54 p. 2069); puede producir somnolencia residual matutina.",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático por N-desalquilación (Cap. 54 p. 2069; vía CYP p. 1608).",
        "Excreción urinaria (Cap. 54 p. 2069).",
        (
            "Náusea y vómito del embarazo (combinación de liberación prolongada con piridoxina): "
            "iniciar con 20 mg VO de doxilamina (2 tabletas de 10 mg/10 mg) al acostarse; puede "
            "aumentarse hasta 40 mg/día (4 tabletas: 1 mañana, 1 tarde, 2 al acostarse) (Cap. 43 p. 1609; "
            "Cap. 54 p. 2070)."
        ),
        "Goodman 14e",
        "Precaución en insuficiencia renal avanzada por excreción urinaria (Cap. 54 p. 2069).",
        "Aclaramiento reducido en enfermedad hepática grave por metabolismo hepático por N-desalquilación (p. 1608; Cap. 54 p. 2069).",
        "Estudios amplios demostraron que doxilamina + piridoxina NO incrementa el riesgo de defectos congénitos mayores y fue reaprobada por la FDA en 2013 para náusea/vómito del embarazo (p. 1609). Precaución en lactancia por sedación del lactante.",
        bib_extra="Cap. 22 p. 800; Cap. 54 pp. 2069-2070, 2079",
    ),
    _drug(
        "DRG-PIRILAMINA", "Pirilamina", "Pyrilamine", "Pirilamina",
        ["Pirilamina", "Mepiramina", "Maleato de pirilamina", "Mepyramine", "Pyrilamine maleate"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (etilendiamina)",
        "pp. 1603, 1606, 1608-1610, 1623",
        "low",
        [
            "Síntomas de respuesta alérgica (solo disponible en preparados combinados de venta sin receta; Cuadro 43-2 p. 1606, p. 1623)",
        ],
        (
            "Antagonista/agonista inverso H1 prototipo del grupo de etilendiaminas (descrito por "
            "Bovet en 1944); alta especificidad por receptores H1 con efectos centrales relativamente "
            "más débiles que las etanolaminas pero somnolencia frecuente, actividad anticolinérgica "
            "y efectos secundarios gastrointestinales comunes (pp. 1603, 1610, 1623)."
        ),
        "Buena absorción oral; concentraciones máximas en 1 a 3 h (p. 1605).",
        "Duración de acción clínica 4 a 6 h (Cuadro 43-2, p. 1606).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso por enzimas CYP450 (p. 1608).",
        "Excreción urinaria como metabolitos (p. 1608).",
        "Dosis única (adulto): 7.5 a 30 mg VO (disponible solo en productos combinados OTC; duración de acción 4 a 6 h; Cuadro 43-2 p. 1606, p. 1623).",
        "Goodman 14e",
        "Precaución en insuficiencia renal grave (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave (p. 1608).",
        "Precaución en embarazo; evitar en lactancia, niños <4 años (mezclas OTC) y adultos >65 años (pp. 1609-1610).",
    ),
    _drug(
        "DRG-BROMFENIRAMINA", "Bromfeniramina", "Brompheniramine", "Bronfeniramina",
        ["Bromfeniramina", "Maleato de bromfeniramina", "Brompheniramine maleate"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (alquilamina)",
        "pp. 1606, 1608-1611, 1623",
        "medium",
        [
            "Rinitis alérgica, conjuntivitis alérgica, urticaria, prurito, dermatografismo y estornudos (p. 1623)",
            "Coadyuvante en anafilaxia y angioedema mediado por histamina (p. 1623)",
        ],
        (
            "Alquilamina de primera generación de alta potencia antagonista H1; produce menos "
            "somnolencia que etanolaminas o fenotiazinas, aunque mantiene sedación en proporción "
            "significativa de pacientes y presenta mayor tendencia a estimulación paradójica del "
            "SNC que otros grupos (pp. 1611, 1623)."
        ),
        "Buena absorción oral; disponible en formas orales, líquidas, inyectables y liberación sostenida (O, L, I, SR; Cuadro 43-2, p. 1606).",
        "Duración de acción clínica 4 a 6 h (Cuadro 43-2, p. 1606).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso mediante enzimas CYP450 (p. 1608).",
        "Excreción urinaria predominante como metabolitos (p. 1608).",
        "Dosis única (adulto): 2 mg VO o parenteral (duración de acción 4 a 6 h; Cuadro 43-2, p. 1606).",
        "Goodman 14e",
        "Precaución en insuficiencia renal grave (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave; considerar H1 de 2.ª generación (p. 1608).",
        "Precaución en embarazo; evitar en lactancia por sedación/irritabilidad neonatal y en mezclas OTC para resfriado en niños <4 años (pp. 1609-1610).",
    ),
    _drug(
        "DRG-CICLIZINA", "Ciclizina", "Cyclizine", "Ciclizina",
        ["Ciclizina", "Clorhidrato de ciclizina", "Lactato de ciclizina", "Cyclizine hydrochloride"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (piperazina) / Anticinetósico",
        "pp. 1606, 1609, 1611, 1623-1624; Cap. 54 pp. 2066, 2079",
        "low",
        [
            "Profilaxia y tratamiento de la cinetosis (mareo por movimiento; administrar ~1 h antes del viaje, pp. 1609, 1611, 1623-1624)",
            "Náusea, vómito y vértigo (incluyendo emesis posoperatoria; Cap. 54 pp. 2066, 2079; descontinuada en EE. UU. pp. 1623-1624)",
        ],
        (
            "Antagonista H1 piperazínico de primera generación con prominentes propiedades "
            "anticolinérgicas sobre aferentes vestibulares y tallo encefálico; menor tendencia a "
            "sedación que etanolaminas/fenotiazinas, aunque menos eficaz que escopolamina, "
            "prometazina o difenhidramina para cinetosis grave (pp. 1609, 1611, 1623-1624; Cap. 54 p. 2066)."
        ),
        "Absorción oral adecuada (clorhidrato O) y forma parenteral (lactato I, no disponible en EE. UU.; Cuadro 43-2 p. 1606).",
        "Duración de acción clínica 4 a 6 h (Cuadro 43-2, p. 1606).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático por enzimas CYP450 (p. 1608).",
        "Excreción urinaria predominante como metabolitos (p. 1608).",
        "Dosis única (adulto): 50 mg VO (clorhidrato) o parenteral (lactato, no disponible en EE. UU.; duración de acción 4 a 6 h; Cuadro 43-2, p. 1606).",
        "Goodman 14e",
        "Precaución en insuficiencia renal grave (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave (p. 1608).",
        "Precaución en embarazo y evitar en lactancia, niños pequeños y adultos >65 años por riesgo anticolinérgico y sedación (pp. 1609-1610).",
        bib_extra="Cap. 54 pp. 2066, 2079",
    ),
    _drug(
        "DRG-MECLIZINA", "Meclizina", "Meclizine", "Meclizina",
        ["Meclizina", "Meclozina", "Clorhidrato de meclizina", "Meclizine hydrochloride", "Bonine"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (piperazina) / Antivertiginoso y anticinetósico",
        "pp. 1607, 1609, 1611, 1624; Cap. 54 pp. 2066, 2079",
        "high",
        [
            "Prevención y tratamiento de cinetosis leve y náusea/vómito (administrar ~1 h antes del viaje, pp. 1609, 1624)",
            "Trastornos vestibulares: enfermedad de Ménière y vértigo verdadero (pp. 1609, 1624)",
        ],
        (
            "Antagonista H1 piperazínico de primera generación de acción prolongada (>=8 a 24 h) "
            "con prominentes propiedades anticolinérgicas vestibulares y menor propensión a "
            "somnolencia que otros antagonistas H1 de primera generación (pp. 1607, 1609, 1611, 1624)."
        ),
        "Buena absorción oral (sólidos orales O; Cuadro 43-2, p. 1607).",
        "Duración de acción prolongada de 12 a 24 h (Cuadro 43-2 p. 1607; >=8 h p. 1624).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático por enzimas CYP450 (p. 1608).",
        "Excreción urinaria y fecal como metabolitos (p. 1608).",
        "Dosis única (adulto): 25 a 50 mg VO (duración de acción 12 a 24 h; no usar en niños; Cuadro 43-2 p. 1607, p. 1624).",
        "Goodman 14e",
        "Precaución en insuficiencia renal grave (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave; vigilar somnolencia y sequedad anticolinérgica (p. 1608).",
        "NO USAR EN NIÑOS (Cuadro Resumen p. 1624). Precaución en embarazo y lactancia; evitar en adultos >65 años por carga anticolinérgica (pp. 1609-1610).",
        bib_extra="Cap. 54 pp. 2066, 2079",
    ),
    _drug(
        "DRG-CIPROHEPTADINA", "Ciproheptadina", "Cyproheptadine", "Ciproeptadina",
        ["Ciproheptadina", "Clorhidrato de ciproheptadina", "Cyproheptadine hydrochloride", "Periactin"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (piperidina) y antagonista 5-HT2A",
        "pp. 1607-1609, 1611, 1624",
        "high",
        [
            "Rinitis alérgica, rinitis vasomotora, conjuntivitis alérgica, urticaria, prurito y dermatografismo (p. 1624)",
            "Coadyuvante en anafilaxia y angioedema mediado por histamina (p. 1624)",
            "Antagonismo serotoninérgico 5-HT2A (actividad dual única; pp. 1607, 1611, 1624)",
        ],
        (
            "Antagonista/agonista inverso H1 piperidínico de primera generación con actividad dual "
            "única como potente antagonista de receptores de serotonina 5-HT2A e importante bloqueo "
            "anticolinérgico muscarínico; estimula el apetito y provoca somnolencia (pp. 1607-1609, 1611, 1624)."
        ),
        "Buena absorción oral (sólidos y líquidos orales O, L; Cuadro 43-2, p. 1607).",
        "Duración de acción clínica 4 a 6 h (Cuadro 43-2, p. 1607).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso vía CYP450 y conjugación (p. 1608).",
        "Excreción urinaria y fecal como metabolitos (p. 1608).",
        "Dosis única (adulto): 1 a 6.5 mg VO (duración de acción 4 a 6 h; Cuadro 43-2, p. 1607).",
        "Goodman 14e",
        "Precaución en insuficiencia renal grave (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave (p. 1608).",
        "Precaución en embarazo; evitar en lactancia y adultos >65 años por sedación y marcada actividad anticolinérgica (pp. 1609-1611, 1624).",
    ),

    # ==================================================================
    # B. SECOND-GENERATION H1 ANTAGONISTS (ORAL) — GOODMAN 14e NUMERIC (4)
    #    (Preserves untouched: DRG-CETIRIZINA, DRG-LORATADINA)
    # ==================================================================
    _drug(
        "DRG-ACRIVASTINA", "Acrivastina", "Acrivastine", "Acrivastina",
        ["Acrivastina", "Acrivastine", "Semprex-D"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 de segunda generación (alquilamina; comercializada con seudoefedrina)",
        "pp. 1607-1608, 1611, 1624",
        "low",
        [
            "Rinitis alérgica, congestión nasal y síntomas alérgicos (comercializada solo en combinación con seudoefedrina; p. 1624)",
        ],
        (
            "Antagonista/agonista inverso H1 de segunda generación derivado de triprolidina; "
            "mínimos efectos anticolinérgicos, aunque puede producir una incidencia algo mayor "
            "de sedación leve que otros antagonistas H1 de segunda generación (pp. 1607-1608, 1611, 1624)."
        ),
        "Buena absorción oral (O; Cuadro 43-2, p. 1607).",
        "Duración de acción clínica 6 a 8 h (Cuadro 43-2, p. 1607).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático limitado (<40% metabolizado por CYP, lo que reduce el potencial de interacciones; pp. 1608, 1624).",
        "Excreción predominantemente renal en orina (p. 1608).",
        "Dosis única (adulto): 8 mg VO (duración de acción 6 a 8 h; solo comercializada en combinación con seudoefedrina; Cuadro 43-2 p. 1607, p. 1624).",
        "Goodman 14e",
        "Ajustar o evitar en insuficiencia renal moderada a grave debido a excreción predominantemente urinaria (p. 1608).",
        "Menor dependencia hepática (<40% CYP); precaución si coexiste insuficiencia renal (pp. 1608, 1624).",
        "Precaución en embarazo y lactancia (pp. 1609, 1624).",
    ),
    _drug(
        "DRG-LEVOCETIRIZINA", "Levocetirizina", "Levocetirizine", "Levocetirizina",
        ["Levocetirizina", "Diclorhidrato de levocetirizina", "Xyzal", "Levocetirizine dihydrochloride"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 de segunda generación (piperazina; R-enantiómero activo de cetirizina)",
        "pp. 1607-1608, 1611, 1624; APP-01 p. 2894",
        "high",
        [
            "Rinitis alérgica estacional y perenne (p. 1624)",
            "Urticaria crónica idiopática y urticaria aguda (pp. 1608-1609, 1624)",
        ],
        (
            "Enantiómero R activo de cetirizina; agonista inverso selectivo de receptores H1 "
            "periféricos con potencia ligeramente mayor que el racemato, permitiendo la mitad "
            "de la dosis con menor riesgo de sedación, efectos anticolinérgicos mínimos y "
            "propiedades estabilizadoras de mastocitos y antiinflamatorias (pp. 1605, 1611, 1624)."
        ),
        ">68% por vía oral (basado en recuperación urinaria de fármaco inalterado; APP-01 p. 2894).",
        "7.8 ± 1.6 h en adultos sanos (duración de acción 12 a 24 h; APP-01 p. 2894; Cuadro 43-2 p. 1607).",
        "92.0 ± 0.3% unida a proteínas plasmáticas (APP-01 p. 2894).",
        "Metabolismo hepático mínimo (<10% p. 1608; ~1% por CYP p. 1624), lo que minimiza interacciones metabólicas.",
        "Excreción urinaria predominante sin cambios (68.1 ± 10.2% inalterada en orina por filtración y secreción tubular; p. 1608, APP-01 p. 2894).",
        "Dosis única (adulto): 2.5 a 5 mg VO una vez al día (duración de acción 12 a 24 h; Cuadro 43-2 p. 1607, p. 1624).",
        "Goodman 14e",
        "AJUSTE OBLIGATORIO: CL/F disminuido y t1/2 prolongada en insuficiencia renal (APP-01 p. 2894); reducir dosis/espaciar intervalo según función renal y evitar en nefropatía terminal.",
        "Metabolismo hepático mínimo (~1%); sin ajuste aislado en hepatopatía salvo disfunción renal concomitante (p. 1624; APP-01 p. 2894).",
        "Precaución en embarazo (revisión sistemática sin asociación con defectos congénitos mayores; cetirizina/loratadina cuentan con mayor experiencia, p. 1609). Excretada en pequeñas cantidades en leche materna.",
        bib_extra="APP-01 p. 2894",
    ),
    _drug(
        "DRG-DESLORATADINA", "Desloratadina", "Desloratadine", "Desloratadina",
        ["Desloratadina", "Clarinex", "Aerius", "Desloratadine"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 de segunda generación (piperidina; metabolito activo de loratadina)",
        "pp. 1605, 1607-1608, 1611, 1625; APP-01 pp. 2929, 2970",
        "high",
        [
            "Rinitis alérgica estacional y perenne (p. 1625)",
            "Urticaria crónica idiopática y prurito alérgico (p. 1625)",
        ],
        (
            "Metabolito O-desmetilado activo de loratadina; agonista inverso periférico selectivo "
            "de receptores H1 sin efectos anticolinérgicos significativos ni penetración cerebral "
            "apreciable (sustrato de P-gp), con propiedades estabilizadoras de mastocitos y "
            "antiinflamatorias y duración de 24 h (pp. 1605, 1611, 1625; APP-01 p. 2970)."
        ),
        "Desconocida biodisponibilidad absoluta en humanos; Tmax 3.2 ± 1.8 h tras 5 mg VO (APP-01 p. 2929).",
        "21 a 24 h (duración clínica de 24 h; APP-01 p. 2929; Cuadro 43-2 p. 1607, p. 1625).",
        "82% a 87% unida a proteínas plasmáticas (metabolito 3-hidroxidesloratadina 85% a 89%; APP-01 p. 2929).",
        "Metabolismo hepático hacia el metabolito activo 3-hidroxidesloratadina; 7% a 20% de los pacientes son metabolizadores lentos según origen étnico (APP-01 p. 2929).",
        "Eliminación predominante por metabolismo y posterior excreción urinaria/fecal de conjugados (APP-01 p. 2929).",
        "Dosis única (adulto): 5 mg VO una vez al día (duración de acción 24 h; Cuadro 43-2 p. 1607, p. 1625).",
        "Goodman 14e",
        "CL/F disminuido en enfermedad renal (APP-01 p. 2929): espaciar administración (p. ej., 5 mg en días alternos) en insuficiencia renal significativa.",
        "CL/F disminuido en hepatopatía (APP-01 p. 2929): espaciar administración o vigilar somnolencia en enfermedad hepática crónica.",
        "Precaución en embarazo y lactancia (evaluar riesgo-beneficio; loratadina/cetirizina tienen mayor respaldo en embarazo, p. 1609).",
        bib_extra="APP-01 pp. 2929, 2970",
    ),
    _drug(
        "DRG-FEXOFENADINA", "Fexofenadina", "Fexofenadine", "Fexofenadina",
        ["Fexofenadina", "Clorhidrato de fexofenadina", "Allegra", "Fexofenadine hydrochloride"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 de segunda generación (piperidina; metabolito activo no cardiotóxico de terfenadina)",
        "pp. 1605, 1607-1609, 1611, 1625; APP-01 p. 2913",
        "high",
        [
            "Rinitis alérgica estacional y perenne (p. 1625)",
            "Urticaria crónica idiopática (p. 1625)",
        ],
        (
            "Metabolito carboxílico activo de terfenadina que conserva las propiedades "
            "antialérgicas H1 (y estabilizadoras de mastocitos/antiinflamatorias), carece de "
            "bloqueo cardiaco IKr/cardiotoxicidad, carece de acciones anticolinérgicas y no "
            "cruza la barrera hematoencefálica por ser sustrato de P-gp (pp. 1605, 1608, 1611, 1625)."
        ),
        "Biodisponibilidad absoluta desconocida; Tmax 1.3 ± 0.6 h; sustrato de transportadores intestinales de captación (OATP) y eflujo (P-gp) (APP-01 p. 2913).",
        "14 ± 6 h (dosis oral; duración de acción 12 a 24 h; APP-01 p. 2913; Cuadro 43-2 p. 1607).",
        "60% a 70% unida a proteínas plasmáticas (APP-01 p. 2913).",
        "Metabolismo hepático mínimo (<10% p. 1608; solo ~8% metabolizado por CYP p. 1625), reduciendo el potencial de interacciones CYP450.",
        "Excreción predominante en heces sin cambios (85% inalterada en heces) y 12% inalterada en orina (p. 1608; APP-01 p. 2913).",
        "Dosis única (adulto): 60 a 180 mg VO (60 mg c/12 h o 180 mg c/24 h; duración 12 a 24 h; Cuadro 43-2 p. 1607; APP-01 p. 2913).",
        "Goodman 14e",
        "Semivida aumentada incluso en deterioro renal leve (↑ t1/2 en RD, APP-01 p. 2913): iniciar con dosis más baja (60 mg VO una vez al día) en insuficiencia renal.",
        "No requiere ajuste hepático mayor por metabolismo CYP insignificante (~8%; p. 1625, APP-01 p. 2913).",
        "Mostró efectos teratogénicos en estudios animales (p. 1609): en embarazo preferir loratadina o cetirizina cuando se requiera antihistamínico.",
        bib_extra="APP-01 p. 2913",
    ),

    # ==================================================================
    # C. SECOND-GENERATION H1 ANTAGONISTS (TOPICAL) — GOODMAN 14e NUMERIC (7)
    #    (All 7 carry explicit quantity + unit "1 gota" in Cuadro 43-2 p. 1607)
    # ==================================================================
    _drug(
        "DRG-OLOPATADINA", "Olopatadina", "Olopatadine", "Olopatadina",
        ["Olopatadina", "Clorhidrato de olopatadina", "Patanol", "Pataday", "Patanase"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 tópico de segunda generación (dibenzoxepina tricíclica; nasal y oftálmica)",
        "pp. 1605, 1607, 1610, 1624; Cap. 74 p. 2744",
        "medium",
        [
            "Conjuntivitis alérgica y prurito ocular (colirio; pp. 1610, 1624; Cap. 74 p. 2744)",
            "Rinitis alérgica, rinorrea y estornudos (atomizador nasal; pp. 1610, 1624)",
        ],
        (
            "Antagonista/agonista inverso H1 tópico de segunda generación de estructura "
            "dibenzoxepina tricíclica con propiedades adicionales estabilizadoras de mastocitos "
            "y antiinflamatorias; disponible únicamente por vía oftálmica y nasal (pp. 1605, 1610, 1624)."
        ),
        "Administración exclusivamente tópica (oftálmica y nasal); absorción sistémica limitada, aunque el aerosol nasal puede provocar cierta somnolencia (pp. 1607, 1624).",
        "Duración de acción clínica 6 a 12 h (Cuadro 43-2 p. 1607); aprobada también para dosificación oftálmica una vez al día (p. 1624).",
        "No especificada numéricamente en Goodman 14e.",
        "Exposición sistémica baja por vía tópica; fracción absorbida con metabolismo limitado (pp. 1607-1608).",
        "Eliminación renal predominante de la pequeña fracción absorbida sistémicamente.",
        "Uso tópico (adulto): 2 atomizaciones en cada narina (aerosol nasal) o 1 gota en cada ojo (colirio; aprobado 1 vez/día según concentración; duración 6 a 12 h; Cuadro 43-2 p. 1607, p. 1624).",
        "Goodman 14e",
        "Sin ajuste sistémico requerido en uso tópico oftálmico/nasal habitual.",
        "Sin ajuste sistémico requerido en uso tópico oftálmico/nasal habitual.",
        "Precaución en embarazo y lactancia por exposición sistémica potencial; vigilar epistaxis o ulceración nasal con aerosol nasal (pp. 1609, 1624).",
        bib_extra="Cap. 74 p. 2744",
    ),
    _drug(
        "DRG-ALCAFTADINA", "Alcaftadina", "Alcaftadine", "Alcaftadina",
        ["Alcaftadina", "Lastacaft", "Alcaftadine"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 y H4 tópico oftálmico de segunda generación (piperidina)",
        "pp. 1605, 1607, 1611, 1625; Cap. 74 p. 2744",
        "low",
        [
            "Prevención y alivio del prurito ocular asociado a conjuntivitis alérgica (solo oftálmica; pp. 1611, 1625; Cap. 74 p. 2744)",
        ],
        (
            "Antagonista H1 piperidínico tópico oftálmico de segunda generación con propiedades "
            "estabilizadoras de mastocitos, antiinflamatorias y actividad antagonista adicional "
            "sobre receptores H4, lo que contribuye a superior alivio del prurito ocular "
            "(pp. 1605, 1611, 1625)."
        ),
        "Uso exclusivamente tópico oftálmico con absorción sistémica mínima (pp. 1607, 1625).",
        "Duración de acción 16 a 24 h (aprobada para dosificación 1 vez/día; Cuadro 43-2 p. 1607, p. 1625).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo sistémico mínimo por exposición tópica ocular muy baja.",
        "Eliminación de metabolitos de la mínima fracción absorbida sin repercusión sistémica.",
        "Uso oftálmico (adulto): 1 gota en cada ojo una vez al día (duración de acción 16 a 24 h; Cuadro 43-2 p. 1607, p. 1625).",
        "Goodman 14e",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Precaución en embarazo y lactancia (exposición sistémica mínima en uso oftálmico; p. 1609).",
        bib_extra="Cap. 74 p. 2744",
    ),
    _drug(
        "DRG-BEPOTASTINA", "Bepotastina", "Bepotastine", "Bepotastina",
        ["Bepotastina", "Besilato de bepotastina", "Bepreve", "Bepotastine besilate"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 tópico oftálmico de segunda generación (piperidina)",
        "pp. 1607, 1625; Cap. 74 p. 2744",
        "low",
        [
            "Conjuntivitis alérgica y prurito ocular (solo oftálmica; p. 1625; Cap. 74 p. 2744)",
        ],
        (
            "Antagonista H1 tópico oftálmico de segunda generación (grupo piperidina) con "
            "propiedades estabilizadoras de mastocitos y antiinflamatorias; efecto adverso más "
            "frecuente es sabor suave (~25%) (pp. 1607, 1625; Cap. 74 p. 2744)."
        ),
        "Uso exclusivamente tópico oftálmico con mínima absorción sistémica (p. 1607).",
        "Duración de acción 8 h (Cuadro 43-2, p. 1607).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo mínimo por exposición sistémica muy baja en uso ocular.",
        "Excreción urinaria predominante de la fracción mínima absorbida.",
        "Uso oftálmico (adulto): 1 gota en cada ojo (duración de acción 8 h; Cuadro 43-2 p. 1607, p. 1625).",
        "Goodman 14e",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Precaución en embarazo y lactancia (p. 1609).",
        bib_extra="Cap. 74 p. 2744",
    ),
    _drug(
        "DRG-KETOTIFENO", "Ketotifeno", "Ketotifen", "Cetotifeno",
        ["Ketotifeno", "Fumarato de ketotifeno", "Cetotifeno", "Zaditor", "Ketotifen fumarate"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 tópico oftálmico de segunda generación y estabilizador de mastocitos (piperidina)",
        "pp. 1605, 1607, 1625; Cap. 74 p. 2744",
        "medium",
        [
            "Conjuntivitis alérgica y prurito ocular (solo oftálmico en Goodman 14e; p. 1625; Cap. 74 p. 2744)",
        ],
        (
            "Antagonista/agonista inverso H1 de segunda generación (piperidina) con propiedades "
            "estabilizadoras de mastocitos y antiinflamatorias, empleado en colirio para alivio "
            "de la conjuntivitis alérgica (pp. 1605, 1607, 1625; Cap. 74 p. 2744)."
        ),
        "Uso tópico oftálmico (Cuadro 43-2 p. 1607, p. 1625) con absorción sistémica mínima.",
        "Duración de acción 8 a 12 h (Cuadro 43-2, p. 1607).",
        "No especificada numéricamente en Goodman 14e.",
        "Exposición sistémica despreciable en administración oftálmica.",
        "Sin relevancia sistémica en administración ocular tópica.",
        "Uso oftálmico (adulto): 1 gota en cada ojo (duración de acción 8 a 12 h; Cuadro 43-2 p. 1607, p. 1625).",
        "Goodman 14e",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Precaución en embarazo y lactancia; reacciones adversas más comunes (10%-25%): hiperemia ocular, cefalea leve o rinitis (pp. 1609, 1625).",
        bib_extra="Cap. 74 p. 2744",
    ),
    _drug(
        "DRG-AZELASTINA", "Azelastina", "Azelastine", "Azelastina",
        ["Azelastina", "Clorhidrato de azelastina", "Astelin", "Astepro", "Optivar", "Azelastine hydrochloride"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 tópico de segunda generación (nasal y oftálmica)",
        "pp. 1607, 1609, 1611-1612, 1625; Cap. 74 p. 2744",
        "high",
        [
            "Rinitis alérgica (sola o combinada con fluticasona) y rinitis vasomotora (atomizador nasal; pp. 1612, 1625)",
            "Conjuntivitis alérgica y prurito ocular (colirio; pp. 1612, 1625; Cap. 74 p. 2744)",
        ],
        (
            "Antagonista H1 tópico de segunda generación de estructura divergente (ftalazinona) "
            "con propiedades estabilizadoras de mastocitos y antiinflamatorias; el atomizador "
            "nasal conlleva cierto aumento del riesgo de somnolencia leve (pp. 1607, 1611-1612, 1625)."
        ),
        "Uso tópico nasal y oftálmico; la vía nasal presenta absorción sistémica parcial suficiente para causar somnolencia leve en algunos pacientes (pp. 1607, 1625).",
        "Duración de acción 12 a 24 h (Cuadro 43-2, p. 1607).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático por CYP450 de la fracción absorbida sistémicamente (p. 1608).",
        "Excreción fecal/urinaria de metabolitos de la fracción absorbida.",
        "Uso tópico (adulto): 2 atomizaciones en cada narina (aerosol nasal) o 1 gota en cada ojo (colirio; duración de acción 12 a 24 h; Cuadro 43-2 p. 1607, p. 1625).",
        "Goodman 14e",
        "Sin ajuste específico en uso tópico habitual.",
        "Vigilar somnolencia con aerosol nasal en hepatopatía grave (pp. 1608, 1625).",
        "Tuvo efectos teratogénicos en estudios con animales (p. 1609): evitar o preferir alternativas más estudiadas (loratadina, cetirizina) durante el embarazo.",
        bib_extra="Cap. 74 p. 2744",
    ),
    _drug(
        "DRG-EMEDASTINA", "Emedastina", "Emedastine", "Emedastina",
        ["Emedastina", "Difumarato de emedastina", "Emadine", "Emedastine difumarate"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 tópico oftálmico de segunda generación muy selectivo",
        "pp. 1607, 1611-1612, 1625; Cap. 74 p. 2744",
        "low",
        [
            "Conjuntivitis alérgica y prurito ocular (solo oftálmica; pp. 1612, 1625; Cap. 74 p. 2744)",
        ],
        (
            "Antagonista H1 tópico oftálmico de segunda generación muy selectivo que carece de "
            "propiedades estabilizadoras de mastocitos y antiinflamatorias adicionales "
            "(pp. 1611-1612, 1625)."
        ),
        "Uso exclusivamente tópico oftálmico con absorción sistémica mínima (pp. 1607, 1612).",
        "Duración de acción 8 a 12 h (Cuadro 43-2, p. 1607).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático de la mínima fracción absorbida por vía ocular.",
        "Excreción urinaria predominante como metabolitos.",
        "Uso oftálmico (adulto): 1 gota en cada ojo (duración de acción 8 a 12 h; Cuadro 43-2 p. 1607, p. 1625).",
        "Goodman 14e",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Precaución en embarazo y lactancia; efecto secundario más común: cefalea (11%) (pp. 1609, 1625).",
        bib_extra="Cap. 74 p. 2744",
    ),
    _drug(
        "DRG-EPINASTINA", "Epinastina", "Epinastine", "Epinastina",
        ["Epinastina", "Clorhidrato de epinastina", "Elestat", "Epinastine hydrochloride"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 y H2 tópico oftálmico de segunda generación",
        "pp. 1607-1608, 1611-1612, 1625-1626; Cap. 74 p. 2744",
        "low",
        [
            "Conjuntivitis alérgica y prurito ocular (solo oftálmica; pp. 1612, 1625-1626; Cap. 74 p. 2744)",
        ],
        (
            "Antagonista tópico oftálmico de segunda generación con actividad dual antagonista "
            "H1 y H2 (que puede contribuir a reducir el edema palpebral), más propiedades "
            "estabilizadoras de mastocitos y antiinflamatorias (pp. 1612, 1625-1626; Cap. 74 p. 2744)."
        ),
        "Uso exclusivamente tópico oftálmico con baja absorción sistémica (pp. 1607, 1612).",
        "Duración de acción 8 a 12 h (Cuadro 43-2, p. 1607).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático mínimo (<10% metabolizado por CYP, p. 1608).",
        "La fracción absorbida se excreta inalterada tanto en orina (55%) como en heces (30%) (p. 1608).",
        "Uso oftálmico (adulto): 1 gota en cada ojo (duración de acción 8 a 12 h; Cuadro 43-2 p. 1607, pp. 1625-1626).",
        "Goodman 14e",
        "Sin ajuste requerido en uso tópico oftálmico.",
        "Sin ajuste requerido en uso tópico oftálmico (<10% metabolismo hepático, p. 1608).",
        "Precaución en embarazo y lactancia (p. 1609).",
        bib_extra="Cap. 74 p. 2744",
    ),

    # ==================================================================
    # D. KALLIKREIN-KININ SYSTEM DRUGS — GOODMAN 14e NUMERIC DOSING (6)
    # ==================================================================
    _drug(
        "DRG-ECALANTIDA", "Ecalantida", "Ecallantide", "Ecalantida",
        ["Ecalantida", "Kalbitor", "Ecallantide"],
        "FAM-INHIBIDORES-CALICREINA",
        "Inhibidor recombinante específico de la calicreína plasmática (AEH)",
        "pp. 1594, 1620-1621, 1626",
        "critical",
        [
            "Tratamiento agudo a demanda de episodios de angioedema hereditario en pacientes >=12 años (pp. 1594, 1620-1621, 1626)",
        ],
        (
            "Inhibidor peptídico recombinante sintético específico de la calicreína plasmática "
            "que bloquea el desdoblamiento del cininógeno de alto peso molecular y detiene la "
            "generación de bradicinina en crisis agudas de angioedema hereditario (pp. 1594, 1620-1621)."
        ),
        "Administración exclusivamente subcutánea por profesional sanitario con soporte para anafilaxia (pp. 1620, 1626).",
        "Acción aguda a demanda; puede repetirse 1 dosis adicional de 30 mg dentro de 24 h si persiste el ataque (p. 1620).",
        "No especificada numéricamente en Goodman 14e.",
        "Catabolismo proteolítico peptídico (no dependiente de CYP450).",
        "Eliminación renal/proteolítica de péptido recombinante.",
        (
            "Ataque agudo de angioedema hereditario (adultos y >=12 años): 30 mg SC divididos en "
            "3 inyecciones de 10 mg (1 mL cada una), administrados únicamente por profesional sanitario "
            "con soporte médico para anafilaxia; puede administrarse 1 dosis adicional de 30 mg en 24 h "
            "si el ataque persiste (Cuadro 43-4 p. 1620, pp. 1620-1621)."
        ),
        "Goodman 14e",
        "No se reporta ajuste renal específico en Goodman 14e (p. 1620).",
        "No se reporta ajuste hepático específico en Goodman 14e (p. 1620).",
        "No se ha comprobado la seguridad en mujeres embarazadas o lactantes (p. 1621). Riesgo de anafilaxia (~4% en la primera hora) y anticuerpos anti-fármaco (~20%, pp. 1621, 1626).",
    ),
    _drug(
        "DRG-LANADELUMAB", "Lanadelumab", "Lanadelumab", "Lanadelumabe",
        ["Lanadelumab", "Lanadelumabe", "Takhzyro", "Lanadelumab-flyo"],
        "FAM-INHIBIDORES-CALICREINA",
        "Anticuerpo monoclonal IgG1/kappa anti-calicreína plasmática (profilaxis AEH)",
        "pp. 1620-1621, 1626",
        "high",
        [
            "Profilaxis a largo plazo de ataques de angioedema hereditario en pacientes >=12 años (pp. 1620-1621, 1626)",
        ],
        (
            "Anticuerpo monoclonal IgG1/kappa completamente humano producido en células CHO que "
            "inhibe rápidamente la calicreína plasmática activa, impidiendo el desdoblamiento "
            "del cininógeno de alto peso molecular y la generación de bradicinina (pp. 1621, 1626)."
        ),
        "Administración subcutánea (Cuadro 43-4 p. 1620, p. 1621).",
        "Semivida prolongada de anticuerpo monoclonal que permite dosificación cada 2 a 4 semanas (pp. 1620-1621).",
        "Anticuerpo IgG1 plasmático (no relevante unión a proteínas clásica).",
        "Catabolismo proteolítico reticuloendotelial propio de inmunoglobulinas IgG (sin metabolismo CYP450).",
        "Degradación catabólica a péptidos/aminoácidos (sin excreción renal inalterada).",
        (
            "Profilaxis de angioedema hereditario (adultos y >=12 años): dosis inicial 300 mg SC "
            "cada 2 semanas (dos veces al mes); puede reducirse a 300 mg SC cada 4 semanas "
            "(mensual) si el paciente evoluciona bien tras 6 meses (Cuadro 43-4 p. 1620, p. 1621)."
        ),
        "Goodman 14e",
        "Sin ajuste renal requerido (catabolismo de IgG; p. 1621).",
        "Sin ajuste hepático requerido (catabolismo de IgG; p. 1621).",
        "Bien tolerado con raras reacciones de hipersensibilidad descritas (p. 1621); evaluar riesgo-beneficio en embarazo/lactancia por paso transplacentario de IgG.",
    ),
    _drug(
        "DRG-BEROTRALSTAT", "Berotralstat", "Berotralstat", "Berotralstate",
        ["Berotralstat", "Berotralstate", "Orladeyo", "Berotralstat dihydrochloride"],
        "FAM-INHIBIDORES-CALICREINA",
        "Inhibidor oral de molécula pequeña de la calicreína plasmática (profilaxis AEH)",
        "pp. 1620-1621, 1626",
        "high",
        [
            "Profilaxis a largo plazo de ataques de angioedema hereditario en pacientes >=12 años (pp. 1620-1621, 1626)",
        ],
        (
            "Inhibidor oral de molécula pequeña de la calicreína plasmática que bloquea la "
            "segmentación del cininógeno de alto peso molecular y previene la generación excesiva "
            "de bradicinina (pp. 1621, 1626)."
        ),
        "Disponible por vía oral; administrar con alimentos para optimizar tolerabilidad y exposición (p. 1621).",
        "Dosificación oral una vez al día (p. 1621).",
        "No especificada numéricamente en Goodman 14e.",
        "Sustrato de glucoproteína P (P-gp) y BCRP; exposición elevada por inhibidores de P-gp/BCRP (p. ej., ciclosporina; pp. 1621, 1626).",
        "Eliminación hepática/biliar y renal de fármaco y metabolitos.",
        (
            "Profilaxis de angioedema hereditario (adultos y >=12 años): 150 mg VO una vez al día "
            "con alimentos. En administración crónica concomitante con inhibidores de P-gp o BCRP "
            "(p. ej., ciclosporina): reducir a 110 mg VO una vez al día con alimentos (no superar "
            "150 mg/día por prolongación del intervalo QT; Cuadro 43-4 p. 1620, p. 1621)."
        ),
        "Goodman 14e",
        "Precaución en insuficiencia renal grave; evitar exceder 150 mg/día por riesgo de prolongación QT (p. 1621).",
        "Reducir dosis (110 mg/día) si aumenta la exposición sistémica por riesgo de prolongación del intervalo QT >150 mg/día (p. 1621).",
        "Evaluar riesgo-beneficio en embarazo/lactancia; efectos adversos frecuentes transitorios: dolor abdominal, vómito, diarrea, lumbalgia y ERGE (p. 1621).",
    ),
    _drug(
        "DRG-INHIBIDOR-C1-HUMANO", "Inhibidor de la C1 esterasa (humano derivado de plasma)", "C1 esterase inhibitor (human, plasma-derived)", "Inibidor de C1 esterase humano",
        ["Inhibidor de C1 esterasa humano", "C1-INH derivado de plasma", "Berinert", "Cinryze", "Haegarda"],
        "FAM-INHIBIDORES-C1-ESTERASA",
        "Concentrado de inhibidor de C1 esterasa derivado de plasma humano (AEH)",
        "pp. 1615, 1618, 1620-1621, 1626",
        "critical",
        [
            "Tratamiento agudo a demanda de crisis de angioedema hereditario en adultos y niños (Berinert IV; pp. 1620-1621, 1626)",
            "Profilaxis a largo plazo del angioedema hereditario IV (Cinryze) o SC (Haegarda) en adultos y niños (pp. 1620-1621, 1626)",
        ],
        (
            "Concentrado purificado de inhibidor fisiológico de la esterasa C1 derivado de plasma "
            "humano que inactiva la calicreína plasmática y el factor XII activado (FXIIa), "
            "reduciendo la generación excesiva de bradicinina (pp. 1615, 1621, 1626)."
        ),
        "Administración IV lenta (Berinert, Cinryze) o subcutánea concentrada (Haegarda) (pp. 1620-1621).",
        "Permite dosificación profiláctica cada 3 a 4 días (dos veces por semana; pp. 1620-1621).",
        "Proteína plasmática endógena humana (inhibidor de serina proteasa).",
        "Catabolismo proteico fisiológico endógeno (sin metabolismo CYP450).",
        "Catabolismo hepático/reticuloendotelial fisiológico.",
        (
            "Adultos (Cuadro 43-4 p. 1620, p. 1621): a demanda en crisis aguda (Berinert) 20 UI/kg "
            "IV por inyección lenta; profilaxis IV (Cinryze) 1000 UI IV cada 3 a 4 días (dos veces/semana); "
            "profilaxis SC (Haegarda) 60 UI/kg SC cada 3 a 4 días (dos veces/semana)."
        ),
        "Goodman 14e",
        "Sin ajuste renal requerido (proteína plasmática endógena; p. 1621).",
        "Sin ajuste hepático requerido (proteína plasmática endógena; p. 1621).",
        "Bien tolerado y aprobado para adultos y población pediátrica; opción preferida de reemplazo fisiológico en embarazo/lactancia frente a fármacos sin datos de seguridad (pp. 1621-1622, 1626). Evitar dosis excesivas por potencial trombógeno.",
    ),
    _drug(
        "DRG-CONESTAT-ALFA", "Conestat alfa", "Conestat alfa", "Conestate alfa",
        ["Conestat alfa", "Inhibidor de C1 esterasa recombinante", "Ruconest", "rhC1-INH"],
        "FAM-INHIBIDORES-C1-ESTERASA",
        "Inhibidor de la C1 esterasa humano recombinante (AEH a demanda)",
        "pp. 1620-1621",
        "critical",
        [
            "Tratamiento agudo a demanda de episodios de angioedema hereditario en adultos y adolescentes (Ruconest IV; pp. 1620-1621)",
        ],
        (
            "Inhibidor de la esterasa C1 humano recombinante que inactiva la calicreína plasmática "
            "y el factor XII activado (FXIIa), inhibiendo la cascada de generación de bradicinina "
            "durante ataques agudos de angioedema hereditario (pp. 1620-1621)."
        ),
        "Administración intravenosa lenta (Cuadro 43-4 p. 1620, p. 1621).",
        "Acción aguda a demanda por vía IV (p. 1621).",
        "Glucoproteína recombinante análoga a C1-INH humano.",
        "Catabolismo proteico fisiológico (sin metabolismo CYP450).",
        "Catabolismo proteico endógeno.",
        "Ataque agudo de angioedema hereditario a demanda (adultos y adolescentes): 50 UI/kg IV mediante inyección intravenosa lenta (Ruconest; Cuadro 43-4 p. 1620, p. 1621).",
        "Goodman 14e",
        "Sin ajuste renal requerido (p. 1621).",
        "Sin ajuste hepático requerido (p. 1621).",
        "Generalmente seguro y bien tolerado; raras reacciones alérgicas y potencial trombógeno solo a dosis muy altas (p. 1621).",
    ),
    _drug(
        "DRG-ICATIBANT", "Icatibant", "Icatibant", "Icatibanto",
        ["Icatibant", "Icatibanto", "HOE-140", "Firazyr", "Acetato de icatibant"],
        "FAM-ANTAGONISTAS-BRADICININA-B2",
        "Antagonista competitivo selectivo del receptor B2 de bradicinina (AEH)",
        "pp. 1594, 1614, 1620, 1622, 1626",
        "critical",
        [
            "Tratamiento agudo a demanda de episodios de angioedema hereditario en adultos >=18 años (incluye autoadministración tras entrenamiento; pp. 1594, 1620, 1622, 1626)",
        ],
        (
            "Decapéptido sintético (HOE-140) antagonista competitivo selectivo del receptor B2 "
            "de bradicinina que bloquea el aumento de permeabilidad microvascular y edema "
            "mediados por bradicinina; carece de eficacia clínica en angioedema por IECA "
            "(pp. 1594, 1614, 1622)."
        ),
        "Administración subcutánea en abdomen (30 mg en 3 mL; p. 1622).",
        "Permite dosis adicionales a intervalos >=6 h si respuesta inadecuada o recurrencia (p. 1622).",
        "No especificada numéricamente en Goodman 14e.",
        "Degradación por enzimas proteolíticas a metabolitos inactivos (sin dependencia relevante de CYP450).",
        "Excreción urinaria predominante como metabolitos peptídicos inactivos.",
        (
            "Ataque agudo de angioedema hereditario (adultos >=18 años): 30 mg (en 3 mL) por inyección "
            "subcutánea en el abdomen; pueden administrarse dosis adicionales a intervalos de al menos "
            "6 h si la respuesta es inadecuada o reaparecen síntomas, sin exceder 3 dosis (90 mg) en "
            "24 h (Cuadro 43-4 p. 1620, p. 1622)."
        ),
        "Goodman 14e",
        "Sin ajuste renal específico reportado en Goodman 14e (p. 1622).",
        "Vigilar transaminasas si hay hepatopatía (un pequeño porcentaje presenta elevación de transaminasas; p. 1622).",
        "No se ha comprobado la seguridad en mujeres embarazadas o lactantes (p. 1622); aprobado solo en >=18 años (pp. 1622, 1626).",
    ),

    # ==================================================================
    # E. GOODMAN 14e NULL ADULT DOSING -> FILLED STRICTLY FROM openFDA (4)
    #    (Exact set_id + effective_time verified live; never overrides Goodman)
    # ==================================================================
    _drug(
        "DRG-DEXCLORFENIRAMINA", "Dexclorfeniramina", "Dexchlorpheniramine", "Dexclorfeniramina",
        ["Dexclorfeniramina", "Maleato de dexclorfeniramina", "Polaramine", "Corphena", "Ryclora"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (alquilamina; d-enantiómero de clorfeniramina)",
        "pp. 1608-1611, 1623",
        "high",
        [
            "Rinitis alérgica, conjuntivitis alérgica, urticaria, prurito y reacciones alérgicas agudas (Cuadro Resumen p. 1623)",
        ],
        (
            "Enantiómero dextrógiro activo de clorfeniramina; alquilamina antagonista/agonista "
            "inverso H1 de alta potencia con actividad antimuscarínica, menor sedación relativa "
            "que etanolaminas pero mayor propensión a estimulación paradójica del SNC (pp. 1611, 1623)."
        ),
        "Buena absorción oral (p. 1605).",
        "Dosificación cada 4 a 6 h (FDA label Corphena).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso vía enzimas CYP450 (p. 1608).",
        "Excreción urinaria predominante como metabolitos (p. 1608).",
        (
            "Goodman 14e p. 1623 lista dexclorfeniramina en el Cuadro Resumen sin cifra posológica; "
            "dosis adulta oficial: 2 mg VO cada 4 a 6 h en adultos y >=12 años [FDA label: Corphena "
            "(dexchlorpheniramine maleate oral solution), setid 4694616b-4ef4-28a4-e063-6394a90ac5f6, "
            "pub. 2026-10-15]."
        ),
        "FDA label",
        "Precaución en insuficiencia renal grave (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave; reducir dosis o preferir H1 de 2.ª generación (p. 1608).",
        "Precaución en embarazo; evitar en lactancia por sedación/irritabilidad neonatal y evitar en adultos >65 años por riesgo anticolinérgico (pp. 1609-1610).",
        bib_extra="FDA label Corphena (setid 4694616b-4ef4-28a4-e063-6394a90ac5f6, pub. 2026-10-15)",
    ),
    _drug(
        "DRG-DEXBROMFENIRAMINA", "Dexbromfeniramina", "Dexbrompheniramine", "Dexbronfeniramina",
        ["Dexbromfeniramina", "Maleato de dexbromfeniramina", "Ala-Hist IR", "Dexbrompheniramine maleate"],
        "FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        "Antagonista H1 de primera generación (alquilamina; componente de antigripales)",
        "pp. 1608-1611, 1623",
        "low",
        [
            "Síntomas de rinitis alérgica y respuesta alérgica (frecuente como componente de medicamentos para el resfriado; p. 1623)",
        ],
        (
            "Enantiómero dextrógiro de bromfeniramina; alquilamina antagonista H1 de primera "
            "generación con actividad anticolinérgica y sedación moderada (con posible estimulación "
            "central paradójica; pp. 1611, 1623)."
        ),
        "Buena absorción oral (p. 1605).",
        "Dosificación cada 4 a 6 h (FDA label Ala-Hist IR).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático extenso vía enzimas CYP450 (p. 1608).",
        "Excreción urinaria predominante como metabolitos (p. 1608).",
        (
            "Goodman 14e p. 1623 cita dexbromfeniramina sin cifra posológica; dosis adulta oficial: "
            "2 mg (1 tableta) VO cada 4 a 6 h, sin exceder 12 mg (6 tabletas) en 24 h en adultos y "
            ">=12 años [FDA label: ALA-HIST IR (dexbrompheniramine maleate 2 mg tablet), setid "
            "0d203b5c-8b10-428b-8703-17be6b4ce6eb, pub. 2026-11-20]."
        ),
        "FDA label",
        "Precaución en insuficiencia renal grave (p. 1608).",
        "Eliminación enlentecida en hepatopatía grave (p. 1608).",
        "No usar productos OTC para el resfriado con antihistamínicos en niños <4 años; evitar en lactancia y adultos >65 años (pp. 1609-1610).",
        bib_extra="FDA label ALA-HIST IR (setid 0d203b5c-8b10-428b-8703-17be6b4ce6eb, pub. 2026-11-20)",
    ),
    _drug(
        "DRG-PITOLISANT", "Pitolisant", "Pitolisant", "Pitolisanto",
        ["Pitolisant", "Pitolisanto", "Wakix", "Clorhidrato de pitolisant"],
        "FAM-ANTAGONISTAS-H3",
        "Antagonista y agonista inverso selectivo del receptor H3 de histamina",
        "pp. 1597, 1601, 1612",
        "medium",
        [
            "Somnolencia diurna excesiva o cataplexia en adultos con narcolepsia (aprobado FDA, p. 1612)",
            "Somnolencia diurna asociada a apnea obstructiva del sueño (evidencia clínica citada, p. 1612)",
        ],
        (
            "Antagonista/agonista inverso no imidazólico de alta afinidad y selectividad por "
            "autorreceptores y heterorreceptores presinápticos H3 en el SNC (Ki = 1 nM; Ki >10 mcM "
            "en H1/H2/H4), retirando la inhibición tónica y promoviendo la liberación de histamina "
            "y la vigilia (pp. 1597, 1601, 1612)."
        ),
        "Absorción oral rápida; Tmax mediano 3.5 h (FDA label Wakix).",
        "Estado estacionario alcanzado al día 7 con administración matutina diaria (FDA label Wakix).",
        "No especificada numéricamente en Goodman 14e.",
        "Metabolismo hepático predominante vía CYP2D6 y menor vía CYP3A4 (FDA label Wakix).",
        "Excreción urinaria predominante como metabolitos inactivos (FDA label Wakix).",
        (
            "Goodman 14e p. 1612 confirma aprobación FDA en narcolepsia sin cifra posológica; "
            "esquema adulto oficial (VO una vez al día por la mañana al despertar): semana 1 iniciar "
            "8.9 mg/día; semana 2 aumentar a 17.8 mg/día; semana 3 puede aumentarse hasta dosis "
            "máxima recomendada de 35.6 mg/día (máx. 17.8 mg/día en IH moderada Child-Pugh B, "
            "eGFR <60 mL/min o uso con inhibidores fuertes de CYP2D6) [FDA label: Wakix (pitolisant "
            "hydrochloride), setid 8daa5562-824e-476c-9652-26ceef3d4b0e, pub. 2026-02-13]."
        ),
        "FDA label",
        "En eGFR <60 mL/min/1.73 m2 limitar dosis máxima a 17.8 mg/día; no recomendado en enfermedad renal terminal (eGFR <15 mL/min) (FDA label Wakix).",
        "CONTRAINDICADO en insuficiencia hepática grave (Child-Pugh C); en IH moderada (Child-Pugh B) iniciar 8.9 mg/día y limitar máximo a 17.8 mg/día tras 14 días (FDA label Wakix).",
        "Datos limitados en embarazo (registro de exposición Wakix); puede reducir eficacia de anticonceptivos hormonales (usar método no hormonal durante tratamiento y 21 días después; FDA label Wakix).",
        bib_extra="FDA label Wakix (setid 8daa5562-824e-476c-9652-26ceef3d4b0e, pub. 2026-02-13)",
    ),
    _drug(
        "DRG-GARADACIMAB", "Garadacimab", "Garadacimab", "Garadacimabe",
        ["Garadacimab", "Garadacimabe", "Andembry", "Garadacimab-gxii"],
        "FAM-INHIBIDORES-FXIIA",
        "Anticuerpo monoclonal IgG4 humano inhibidor del factor XII activado (FXIIa)",
        "p. 1622",
        "high",
        [
            "Profilaxis de ataques de angioedema hereditario por deficiencia de inhibidor de C1 en adultos y >=12 años (p. 1622; FDA label ANDEMBRY)",
        ],
        (
            "Anticuerpo monoclonal IgG4 completamente humano dirigido contra el dominio catalítico "
            "del factor XII activado (FXIIa), inhibiendo la activación de precalicreína a calicreína "
            "y previniendo la generación de bradicinina en el angioedema hereditario (p. 1622)."
        ),
        "Administración subcutánea mensual (autoadministrable tras entrenamiento; p. 1622, FDA label ANDEMBRY).",
        "Semivida prolongada de IgG4 que permite dosificación subcutánea una vez al mes (p. 1622, FDA label ANDEMBRY).",
        "Anticuerpo monoclonal IgG4 plasmático.",
        "Catabolismo proteico reticuloendotelial propio de anticuerpos IgG4 (sin metabolismo CYP450).",
        "Degradación catabólica a péptidos/aminoácidos.",
        (
            "Goodman 14e p. 1622 lo describe en estudios fase II/III cada 4 semanas sin cifra posológica; "
            "esquema adulto oficial (profilaxis de AEH, adultos y >=12 años): dosis inicial de carga de "
            "400 mg SC (dos inyecciones de 200 mg) seguida de dosis de mantenimiento de 200 mg SC una "
            "vez al mes [FDA label: ANDEMBRY (garadacimab-gxii), setid "
            "07b0b671-db81-49f0-a402-0c0219db7fa2, pub. 2025-06-30]."
        ),
        "FDA label",
        "Sin ajuste renal esperado por metabolismo catabólico de anticuerpo IgG4.",
        "Sin ajuste hepático esperado por metabolismo catabólico de anticuerpo IgG4.",
        "Sin datos humanos suficientes en embarazo; como IgG4 atraviesa la placenta en el tercer trimestre (evaluar riesgo-beneficio; FDA label ANDEMBRY). Prolonga artificialmente el aPTT en laboratorio.",
        bib_extra="FDA label ANDEMBRY (setid 07b0b671-db81-49f0-a402-0c0219db7fa2, pub. 2025-06-30)",
    ),

    # ==================================================================
    # F. EXPLICITLY BLOCKED IN NULL — DOSE GATE INTACT (3)
    #    (Withdrawn compounds: 0 numeric dose in Goodman 14e, 0 active
    #     systemic monotherapy labels in openFDA/DailyMed)
    # ==================================================================
    _drug(
        "DRG-APROTININA", "Aprotinina", "Aprotinin", "Aprotinina",
        ["Aprotinina", "Trasylol", "Aprotinin"],
        "FAM-INHIBIDORES-CALICREINA",
        "Inhibidor natural de serina proteasas (calicreína y plasmina) — RETIRADO sistémico",
        "p. 1621",
        "low",
        [
            "Uso histórico para reducción de hemorragia en cirugía de derivación arterial coronaria (dejó de utilizarse por estadísticas de supervivencia desfavorables; p. 1621)",
        ],
        (
            "Inhibidor polipeptídico natural de serina proteinasas que bloquea mediadores "
            "inflamatorios, fibrinólisis y generación de trombina, incluidas la calicreína "
            "plasmática y la plasmina (p. 1621)."
        ),
        "No aplicable (administración IV histórica; retirada del mercado sistémico, p. 1621).",
        "No especificada en Goodman 14e.",
        "No especificada en Goodman 14e.",
        "Catabolismo proteolítico renal/lisosómico.",
        "Excreción renal tras degradación proteolítica.",
        None,
        None,
        "Retirada sistémicamente por mortalidad/supervivencia desfavorable; bloqueada en dose gate sin dosis adulta.",
        "No aplicable (fármaco retirado de uso sistémico; p. 1621).",
        "No aplicable (fármaco sistémico discontinuado por perfil de seguridad desfavorable; p. 1621).",
    ),
    _drug(
        "DRG-TERFENADINA", "Terfenadina", "Terfenadine", "Terfenadina",
        ["Terfenadina", "Seldane", "Terfenadine"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 de segunda generación (profármaco piperidínico) — RETIRADO por cardiotoxicidad",
        "pp. 1608, 1611, 1625",
        "low",
        [
            "Histórico: primer antagonista H1 de segunda generación para alergias (RETIRADO del comercio por torsades de pointes; sustituido por fexofenadina; pp. 1608, 1611, 1625)",
        ],
        (
            "Profármaco piperidínico metabolizado por CYP3A4 hepático hacia fexofenadina; el "
            "compuesto original sin metabolizar bloquea el conducto cardiaco de K+ IKr (hERG), "
            "prolongando el QTc e induciendo taquicardia ventricular polimorfa (torsades de "
            "pointes) potencialmente mortal (pp. 1608, 1611)."
        ),
        "Absorción oral con extenso metabolismo presistémico por CYP3A4 a fexofenadina (p. 1608).",
        "No especificada en Goodman 14e (fármaco retirado del comercio).",
        "No especificada en Goodman 14e.",
        "Metabolismo hepático obligatorio por CYP3A4 a fexofenadina; su inhibición por fármacos CYP3A4 o hepatopatía dispara concentraciones cardiotóxicas del profármaco (p. 1608).",
        "Eliminación metabólica dependiente de CYP3A4 (p. 1608).",
        None,
        None,
        "RETIRADO DEL COMERCIO por cardiotoxicidad (torsades de pointes); bloqueado en dose gate (usar fexofenadina; pp. 1608, 1611, 1625).",
        "CONTRAINDICADO en hepatopatía por acumulación del profármaco bloqueador de IKr; retirado del mercado (p. 1608).",
        "Retirado del mercado; no prescribir (bloqueado en dose gate; pp. 1608, 1611).",
    ),
    _drug(
        "DRG-ASTEMIZOL", "Astemizol", "Astemizole", "Astemizol",
        ["Astemizol", "Hismanal", "Astemizole"],
        "FAM-ANTAGONISTAS-H1-SEGUNDA-GEN",
        "Antagonista H1 de segunda generación (piperidina) — RETIRADO por cardiotoxicidad",
        "pp. 1608, 1611",
        "low",
        [
            "Histórico: antagonista H1 de segunda generación para rinitis/urticaria (RETIRADO del comercio por torsades de pointes; pp. 1608, 1611)",
        ],
        (
            "Antagonista H1 de segunda generación de semivida extremadamente larga (con metabolito "
            "activo hidroxilado) que inhibe el conducto cardiaco de K+ IKr (hERG), causando "
            "prolongación del intervalo QTc y torsades de pointes letales cuando se inhibe CYP3A "
            "o existe enfermedad hepática (pp. 1608, 1611)."
        ),
        "Absorción oral con metabolismo dependiente de CYP3A (p. 1608).",
        "Semivida naturalmente muy larga para astemizol y su metabolito activo hidroxilado (p. 1608).",
        "No especificada en Goodman 14e.",
        "Metabolismo hepático por la familia CYP3A hacia metabolito activo hidroxilado de vida media prolongada (p. 1608).",
        "Eliminación metabólica lenta dependiente de CYP3A (p. 1608).",
        None,
        None,
        "RETIRADO DEL COMERCIO por riesgo de torsades de pointes; bloqueado en dose gate (pp. 1608, 1611).",
        "CONTRAINDICADO en enfermedad hepática por acumulación arritmogénica; retirado del comercio (p. 1608).",
        "Retirado del mercado; no prescribir (bloqueado en dose gate; pp. 1608, 1611).",
    ),
]
