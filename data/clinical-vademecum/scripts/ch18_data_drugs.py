"""
Verified pharmacological families and 29 new active ingredients extracted from
Goodman & Gilman 14e, Chapter 18: Farmacoterapia de la depresión y trastornos por
ansiedad (pp. 620-641, James M. O'Donnell, Robert R. Bies, Aislinn J. Williams)
and Appendix I (pp. 2886, 2909, 2935, 2955, 2963, 2966-2967).

Strict non-fabrication & source-precedence rules:
- Existing CH-18 records (3 families, 8 published drugs, and DRG-BUSPIRONA with
  FDA dosing completed in PR #1332 / 20261226163000) are NOT touched here.
- Goodman & Gilman 14e is the sole primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (18 drugs).
- Where Goodman 14e lacks a complete numeric adult regimen, openFDA official labels
  fill ONLY `guardia_adult_dosing` with exact `setid` and publication date (7 drugs).
- Drugs lacking numeric adult dosing in Goodman 14e and having 0 active labels in
  openFDA/DailyMed remain explicitly blocked with `guardia_adult_dosing = None` and
  `dosing_source = None` (4 drugs: Mianserina, Reboxetina, Moclobemida, Brexanolona).
- Zero cross-chapter stubs are created here (cross-chapter agents belong to their own
  primary chapter PRs).
"""

from __future__ import annotations

REF_CH18 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 18 (James M. O'Donnell, Robert R. Bies, Aislinn J. Williams)"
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
    bib = f"{REF_CH18}, {pages}."
    if bib_extra and bib_extra not in pages:
        bib = f"{REF_CH18}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-18",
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
        "id": "FAM-IMAO",
        "name_es": "Inhibidores de la monoaminooxidasa (IMAO)",
        "parent_family_id": None,
        "source_chapter_id": "CH-18",
        "source_pages": "pp. 621, 623, 626-627, 630, 632-633, 635",
        "category": "Antidepresivos inhibidores de MAO-A y MAO-B",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Inhiben el catabolismo oxidativo intraneuronal y gastrointestinal/hepático de serotonina (5-HT), "
            "norepinefrina (NE) y dopamina (DA) mediante bloqueo irreversible no selectivo de MAO-A y MAO-B "
            "(fenelzina, tranilcipromina, isocarboxazida), inhibición selectiva de MAO-B a dosis bajas "
            "(selegilina) o inhibición reversible competitiva de MAO-A (moclobemida) (pp. 621, 623, 626-627, 635)."
        ),
        "class_guardia_alerts": [
            "Síndrome serotoninérgico letal con ISRS, IRSN, ATC, trazodona/mirtazapina/vortioxetina, tramadol, meperidina, dextrometorfano, linezolid o azul de metileno: respetar lavado >=14 días (>=5 semanas tras fluoxetina) (pp. 633, 635).",
            "Crisis hipertensiva potencialmente mortal por tiramina dietética (quesos añejados, embutidos, vino tinto, cerveza de barril, soya, encurtidos/fermentados) y aminas simpaticomiméticas (pp. 626-627, 632-633).",
            "Hepatotoxicidad grave asociada a administración crónica de IMAO clásicos (p. 632).",
            "Riesgo de ideación o conducta suicida emergente en jóvenes y posible viraje a manía en trastorno bipolar (pp. 624, 635).",
        ],
        "cross_reactivity_notes": (
            "Los IMAO no selectivos irreversibles requieren hasta 2 semanas tras suspender para regenerar nueva "
            "enzima MAO; los inhibidores selectivos de MAO-B en parche transdérmico y los inhibidores reversibles "
            "de MAO-A (moclobemida) reducen, sin anular por completo en dosis altas, el riesgo dietético por tiramina (pp. 627, 630, 632)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH18}, pp. 621, 623, 626-627, 630, 632-633, 635.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTAGONISTAS-5HT2",
        "name_es": "Antagonistas de los receptores de serotonina 5-HT2 (antidepresivos atípicos)",
        "parent_family_id": None,
        "source_chapter_id": "CH-18",
        "source_pages": "pp. 623, 626, 629-633, 636",
        "category": "Antidepresivos atípicos antagonistas 5-HT2 / α2",
        "clinical_domain": "neurology_psychiatry",
        "mechanism_of_action": (
            "Bloquean receptores serotoninérgicos 5-HT2 (5-HT2A/5-HT2C) y ejercen acciones adicionales variables "
            "sobre SERT y adrenorreceptores α1 (trazodona, nefazodona) o sobre autorreceptores α2, receptores 5-HT3 "
            "y receptores H1 de histamina (mirtazapina, mianserina) con marcado efecto sedante (pp. 626, 631, 636)."
        ),
        "class_guardia_alerts": [
            "Somnolencia marcada y sedación por potente antagonismo H1 (mirtazapina, mianserina) o α1/H1 (trazodona): administrar preferentemente al acostarse (pp. 626, 631-632, 636).",
            "Eventos adversos graves específicos por fármaco: insuficiencia hepática grave con nefazodona, agranulocitosis rara con mirtazapina y priapismo con trazodona (pp. 632, 636).",
            "No combinar con IMAO ni iniciar dentro de los 14 días posteriores a un IMAO por riesgo de síndrome serotoninérgico (pp. 633, 636).",
            "Riesgo de eventos cerebrovasculares adversos en ancianos con demencia e incremento inicial de pensamientos suicidas (pp. 624, 636).",
        ],
        "cross_reactivity_notes": (
            "Trazodona y nefazodona son análogos estructurales piperazínicos pero difieren en hepatotoxicidad grave "
            "(alerta de insuficiencia hepática y retiro en varios países para nefazodona) e inhibición potente de "
            "CYP3A3/4 (nefazodona) frente a metabolismo dependiente de CYP3A4/CYP2D6 (trazodona, mirtazapina) (pp. 626, 629, 632-633)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH18}, pp. 623, 626, 629-633, 636.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # =========================================================================
    # A) 18 principios nuevos con dosis numérica adulta explícita en Goodman 14e
    # =========================================================================
    _drug(
        "DRG-CITALOPRAM",
        "Citalopram",
        "Citalopram",
        "Citalopram",
        ["Citalopram", "R,S-Citalopram", "Hidrobromuro de citalopram"],
        "FAM-ISRS",
        "ISRS (mezcla racémica)",
        "pp. 623, 625, 628-629, 631, 635; APP-01 p. 2909",
        "high",
        ["Trastorno depresivo mayor", "Trastornos por ansiedad"],
        (
            "ISRS mezcla racémica (R,S) con alta selectividad por SERT frente a NET (cociente SERT/NET 3643, "
            "Cuadro 18-2, p. 625) y mínima afinidad sobre receptores muscarínicos M1, H1 o α1 (Cuadro 18-4, p. 631). "
            "Es un inhibidor menos potente de CYP2C19 que otros ISRS sobre sus dianas principales (Cuadro 18-3, p. 629)."
        ),
        "80 ± 13% (APP-01 p. 2909)",
        "36 h (Cuadro 18-3 p. 628; 33 ± 4 h en EM CYP2C19, prolongada en PM/ancianos/hepatopatía, APP-01 p. 2909)",
        "80% (APP-01 p. 2909)",
        (
            "Metabolismo hepático por CYP2C19 (polimorfo; CL/F ~44% menor en metabolizadores lentos) y CYP3A4 hacia "
            "desmetilcitalopram; la depuración del enantiómero R es menor en mujeres que en varones (pp. 628-629; APP-01 p. 2909)."
        ),
        "Renal (10.5 ± 1.4% excretado inalterado en orina) y metabólica hepática (APP-01 p. 2909).",
        (
            "20 a 40 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 623). "
            "Dosificar con cautela en ancianos por reducción dependiente de la edad en el metabolismo CYP2C19 (p. 629)."
        ),
        "Goodman 14e",
        "Prolongación de t1/2 en disfunción renal (APP-01 p. 2909); precaución en insuficiencia renal grave.",
        "Reducción del aclaramiento oral y prolongación de t1/2 en hepatopatía (APP-01 p. 2909): usar dosis menores.",
        "Evaluar riesgo-beneficio en embarazo; posible hipertensión pulmonar persistente del recién nacido y adaptación neonatal (p. 632).",
        "APP-01 p. 2909",
    ),
    _drug(
        "DRG-ESCITALOPRAM",
        "Escitalopram",
        "Escitalopram",
        "Escitalopram",
        ["Escitalopram", "S-Citalopram", "Oxalato de escitalopram", "Escitalopram oxalato"],
        "FAM-ISRS",
        "ISRS (enantiómero S activo de citalopram; alta selectividad SERT)",
        "pp. 623, 625, 628-629, 631, 635; APP-01 p. 2909",
        "high",
        ["Trastorno depresivo mayor", "Trastorno de ansiedad generalizada y otros trastornos por ansiedad"],
        (
            "Enantiómero S activo del citalopram con la mayor selectividad por SERT frente a NET entre los antidepresivos "
            "clínicos (cociente SERT/NET 7127, Cuadro 18-2, p. 625) y afinidad despreciable por receptores muscarínicos "
            "(1240 nM), H1 (1970 nM) y α1 (3870 nM) (Cuadro 18-4, p. 631)."
        ),
        None,
        "30 h (Cuadro 18-3 p. 628; 22 ± 6 h en EM CYP2C19, prolongada en PM/ancianos/hepatopatía, APP-01 p. 2909)",
        "56% (APP-01 p. 2909)",
        (
            "Metabolismo hepático mediado por CYP2C19 (polimorfo: metabolizadores lentos muestran CL/F ~44% menor y t1/2 "
            "prolongada) y CYP3A4 hacia desmetilcitalopram (p. 628; APP-01 p. 2909)."
        ),
        "Renal (8% excretado inalterado en orina) y metabólica hepática (APP-01 p. 2909).",
        (
            "10 a 20 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 623). "
            "Dosificar con cuidado en pacientes geriátricos debido al decremento dependiente de la edad en el metabolismo por CYP2C19 (p. 629)."
        ),
        "Goodman 14e",
        "Prolongación de t1/2 en disfunción renal (APP-01 p. 2909); precaución en insuficiencia renal grave.",
        "Reducción de CL/F y aumento de t1/2 en hepatopatía (APP-01 p. 2909): ajustar dosis con cautela en disfunción hepática.",
        "Evaluar riesgo-beneficio en embarazo; riesgo pequeño de hipertensión pulmonar persistente neonatal y síndrome de adaptación neonatal (p. 632).",
        "APP-01 p. 2909",
    ),
    _drug(
        "DRG-CLOMIPRAMINA",
        "Clomipramina",
        "Clomipramine",
        "Clomipramina",
        ["Clomipramina", "Clomipramine", "Clorimipramina"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tricíclico (amina terciaria con potente inhibición SERT)",
        "pp. 622, 625-626, 628, 630-635",
        "medium",
        ["Trastorno obsesivo-compulsivo (TOC)", "Trastorno depresivo mayor refractario"],
        (
            "ATC amina terciaria que bloquea potentemente SERT (cociente SERT/NET 123, Cuadro 18-2 p. 625) además de NET, "
            "con antagonismo intenso sobre receptores colinérgicos muscarínicos (Ki 37 nM), H1 (31.2 nM), α1 (39 nM) "
            "(Cuadro 18-4 p. 631) y canales rápidos de Na+ cardiacos (Cuadro 18-1 p. 622)."
        ),
        None,
        "32 h (metabolito activo 70 h, Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático extenso por CYP2D6, CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628); ventana terapéutica estrecha (Cp típica 150 a 500 ng/mL, p. 628, 630).",
        "Eliminación hepática predominante por CYP hacia metabolitos conjugados (p. 628, 630).",
        "100 a 200 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 622).",
        "Goodman 14e",
        "Sin ajuste numérico específico detallado en Cap. 18; precaución por acumulación de metabolitos activos de t1/2 muy prolongada (70 h, p. 628).",
        "Eliminación hepática por CYP2D6/2C19/3A4/1A2 (p. 628): reducir dosis en hepatopatía o metabolizadores lentos CYP2D6 (p. 630).",
        "Evitar si es posible en embarazo/lactancia; alto riesgo anticolinérgico, convulsivo (grado 3) y cardiotoxicidad en sobredosis (Cuadro 18-1 p. 622, p. 634).",
    ),
    _drug(
        "DRG-DOXEPINA",
        "Doxepina",
        "Doxepin",
        "Doxepina",
        ["Doxepina", "Doxepin"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tricíclico (amina terciaria / potente antihistamínico H1)",
        "pp. 622, 625-626, 628, 630-635",
        "medium",
        ["Trastorno depresivo mayor refractario", "Insomnio (en dosis bajas)"],
        (
            "ATC amina terciaria inhibidor de NET y SERT (SERT/NET 2.3, Cuadro 18-2 p. 625) con bloqueo extremo sobre "
            "receptores H1 de histamina (Ki 0.24 nM, sedación marcada), α1 (24 nM), muscarínicos (83.3 nM) (Cuadro 18-4 "
            "p. 631) y conducción cardiaca tipo quinidina (pp. 622, 626, 632)."
        ),
        None,
        "18 h (metabolito activo 30 h, Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático extenso por CYP2D6, CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628; Cp típica 150 a 250 ng/mL).",
        "Eliminación metabólica hepática vía CYP (pp. 628, 630).",
        "100 a 200 mg/día VO (dosis terapéutica usual en depresión, Cuadro 18-1, p. 622; usada en dosis bajas para insomnio, p. 626).",
        "Goodman 14e",
        "Sin ajuste numérico específico en Cap. 18; vigilar sedación/efectos anticolinérgicos en ERC avanzada.",
        "Metabolismo hepático dependiente de CYP (p. 628): reducir dosis en disfunción hepática y metabolizadores lentos CYP2D6 (p. 630).",
        "Evitar si es posible en embarazo/lactancia; sedación intensa, ortostatismo y letalidad cardiovascular en sobredosis (pp. 632, 634).",
    ),
    _drug(
        "DRG-IMIPRAMINA",
        "Imipramina",
        "Imipramine",
        "Imipramina",
        ["Imipramina", "Imipramine"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tricíclico (amina terciaria prototipo)",
        "pp. 622, 625-626, 628, 630-635",
        "medium",
        ["Trastorno depresivo mayor refractario", "Trastorno de pánico y dolor neuropático"],
        (
            "ATC amina terciaria que bloquea SERT y NET (SERT/NET 26, Cuadro 18-2 p. 625; se desmetila a desipramina "
            "activa selectiva por NET) con antagonismo sobre receptores H1 (11 nM), muscarínicos (91 nM), α1 (91 nM) "
            "(Cuadro 18-4 p. 631) y canales de Na+ cardiacos (pp. 622, 632)."
        ),
        None,
        "12 h (metabolito activo desipramina 30 h, Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático extenso por CYP2D6, CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628; Cp típica 175 a 300 ng/mL).",
        "Metabolismo hepático CYP y excreción de metabolitos conjugados (pp. 628, 630).",
        "100 a 200 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 622).",
        "Goodman 14e",
        "Sin ajuste numérico específico en Cap. 18; precaución por acumulación de metabolitos activos en ERC avanzada.",
        "Eliminación hepática por CYP2D6/2C19/3A4/1A2 (p. 628): reducir dosis en hepatopatía y en metabolizadores lentos CYP2D6 (p. 630).",
        "Evitar si es posible en embarazo/lactancia; efectos anticolinérgicos, hipotensión ortostática y cardiotoxicidad grave en sobredosis (p. 632).",
    ),
    _drug(
        "DRG-TRIMIPRAMINA",
        "Trimipramina",
        "Trimipramine",
        "Trimipramina",
        ["Trimipramina", "Trimipramine"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tricíclico (amina terciaria sedante)",
        "pp. 622, 628, 630-635",
        "low",
        ["Trastorno depresivo mayor refractario"],
        (
            "ATC amina terciaria con perfil inhibidor mixto sobre recaptación de NE/5-HT (p. 622) y bloqueo muy potente "
            "de receptores H1 de histamina (Ki 0.3 nM), α1-adrenérgicos (23.8 nM) y muscarínicos (59 nM) (Cuadro 18-4 p. 631)."
        ),
        None,
        "16 h (metabolito activo 30 h, Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático por CYP2D6, CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628; Cp típica 100 a 300 ng/mL).",
        "Metabolismo hepático CYP (pp. 628, 630).",
        "75 a 200 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 622).",
        "Goodman 14e",
        "Sin ajuste numérico específico en Cap. 18; precaución en disfunción renal avanzada.",
        "Metabolismo hepático por CYP (p. 628): reducir dosis en hepatopatía y metabolizadores lentos CYP2D6 (p. 630).",
        "Evitar si es posible en embarazo/lactancia; marcada sedación, ortostatismo, carga anticolinérgica y riesgo cardiaco en sobredosis (pp. 622, 632).",
    ),
    _drug(
        "DRG-AMOXAPINA",
        "Amoxapina",
        "Amoxapine",
        "Amoxapina",
        ["Amoxapina", "Amoxapine"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tricíclico (amina secundaria con antagonismo dopaminérgico D2)",
        "pp. 622, 625-626, 628, 630-635",
        "low",
        ["Trastorno depresivo mayor refractario", "Depresión psicótica"],
        (
            "ATC amina secundaria inhibidor selectivo de NET sobre SERT (cociente NET/SERT 3.6, Cuadro 18-2 p. 625) "
            "que bloquea además receptores dopaminérgicos D2 (con riesgo de síntomas extrapiramidales y discinesia tardía, "
            "p. 626) y receptores H1 (25 nM) y α1 (50 nM) (Cuadro 18-4 p. 631)."
        ),
        None,
        "8 h (metabolito activo 30 h, Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático por CYP2D6, CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628; Cp típica 200 a 500 ng/mL).",
        "Eliminación metabólica hepática (pp. 628, 630).",
        "200 a 300 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 622).",
        "Goodman 14e",
        "Sin ajuste numérico específico en Cap. 18; precaución en nefropatía avanzada por metabolitos activos (t1/2 30 h, p. 628).",
        "Metabolismo hepático CYP (p. 628): reducir dosis en hepatopatía y metabolizadores lentos CYP2D6 (p. 630).",
        "Evitar si es posible en embarazo/lactancia; riesgo de toxicidad extrapiramidal (discinesia tardía), convulsiones y arritmias (pp. 626, 632).",
    ),
    _drug(
        "DRG-DESIPRAMINA",
        "Desipramina",
        "Desipramine",
        "Desipramina",
        ["Desipramina", "Desipramine"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tricíclico (amina secundaria selectiva de NET)",
        "pp. 622, 625-626, 628, 630-635",
        "medium",
        ["Trastorno depresivo mayor refractario", "Dolor neuropático"],
        (
            "ATC amina secundaria (metabolito N-desmetilado de imipramina) altamente selectivo para NET frente a SERT "
            "(cociente NET/SERT 22, Cuadro 18-2 p. 625), con menor bloqueo muscarínico (196 nM), H1 (110 nM) y α1 "
            "(130 nM) que las aminas terciarias (Cuadro 18-4 p. 631), pero mantiene toxicidad cardiaca en sobredosis (p. 632)."
        ),
        None,
        "30 h (Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático por CYP2D6 (hidroxilación), CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628; Cp típica 125 a 300 ng/mL).",
        "Metabolismo hepático CYP y excreción renal de metabolitos conjugados (pp. 628, 630).",
        "100 a 200 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 622).",
        "Goodman 14e",
        "Sin ajuste numérico específico en Cap. 18; precaución en ERC avanzada por menor excreción de metabolitos hidroxilados.",
        "Eliminación hepática CYP2D6 (p. 628): reducir dosis en hepatopatía y vigilar niveles plasmáticos en metabolizadores lentos (p. 630).",
        "Evitar si es posible en embarazo/lactancia; riesgo de arritmias letales en sobredosis y conducción cardiaca tipo quinidina (p. 632).",
    ),
    _drug(
        "DRG-MAPROTILINA",
        "Maprotilina",
        "Maprotiline",
        "Maprotilina",
        ["Maprotilina", "Maprotiline"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tetracíclico / inhibidor selectivo de NET",
        "pp. 622, 625, 628, 630-635",
        "low",
        ["Trastorno depresivo mayor refractario"],
        (
            "Inhibidor muy selectivo de NET frente a SERT (cociente NET/SERT 532, Cuadro 18-2 p. 625), clasificado en "
            "Cap. 18 junto a aminas tricíclicas secundarias; presenta marcado bloqueo H1 (2.0 nM) y riesgo elevado de "
            "convulsiones (grado 3, Cuadro 18-1 p. 622) y efectos antimuscarínicos/cardiacos."
        ),
        None,
        "48 h (Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático por CYP2D6, CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628; Cp típica 200 a 400 ng/mL).",
        "Metabolismo hepático CYP lento con t1/2 prolongada de 48 h (pp. 628, 630).",
        "100 a 150 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 622).",
        "Goodman 14e",
        "Sin ajuste numérico específico en Cap. 18; precaución en disfunción renal avanzada.",
        "Metabolismo hepático por CYP (p. 628): reducir dosis en hepatopatía y en metabolizadores lentos CYP2D6 (p. 630).",
        "Evitar si es posible en embarazo/lactancia; alto riesgo convulsivo dosis-dependiente y toxicidad cardiaca en sobredosis (pp. 622, 632).",
    ),
    _drug(
        "DRG-NORTRIPTILINA",
        "Nortriptilina",
        "Nortriptyline",
        "Nortriptilina",
        ["Nortriptilina", "Nortriptyline"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tricíclico (amina secundaria; metabolito activo de amitriptilina)",
        "pp. 623, 625-626, 628, 630-635",
        "high",
        ["Trastorno depresivo mayor refractario", "Dolor neuropático"],
        (
            "ATC amina secundaria selectivo para NET sobre SERT (cociente NET/SERT 4.2, Cuadro 18-2 p. 625) con "
            "menor bloqueo α1 (58.8 nM) y muscarínico (149 nM) que amitriptilina (Cuadro 18-4 p. 631), aunque conserva "
            "bloqueo H1 (10 nM) y efecto tipo quinidina sobre conducción cardiaca (pp. 628, 632)."
        ),
        None,
        "31 h (Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático por CYP2D6 (hidroxilación), CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628; ventana estrecha Cp 60 a 150 ng/mL).",
        "Metabolismo hepático CYP y excreción renal de metabolitos conjugados (pp. 628, 630).",
        "75 a 150 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 623).",
        "Goodman 14e",
        "Sin ajuste numérico específico en Cap. 18; precaución en ERC avanzada por acumulación de metabolitos.",
        "Metabolismo hepático CYP2D6 (p. 628): reducir dosis en hepatopatía y vigilar niveles en metabolizadores lentos (p. 630).",
        "Evitar si es posible en embarazo/lactancia; mantener suministro limitado por riesgo letal de arritmias en sobredosis (p. 632).",
    ),
    _drug(
        "DRG-PROTRIPTILINA",
        "Protriptilina",
        "Protriptyline",
        "Protriptilina",
        ["Protriptilina", "Protriptyline"],
        "FAM-ANTIDEPRESIVOS-TRICICLICOS",
        "Antidepresivo tricíclico (amina secundaria activadora de semivida muy larga)",
        "pp. 623, 625-626, 628, 630-635",
        "low",
        ["Trastorno depresivo mayor refractario"],
        (
            "ATC amina secundaria selectivo para NET sobre SERT (cociente NET/SERT 14, Cuadro 18-2 p. 625) con "
            "potente bloqueo muscarínico M1 (25 nM) y H1 (25 nM), menor sedación relativa pero mayor agitación (grado 2) "
            "y toxicidad cardiaca (grado 3) (Cuadro 18-1 p. 623, Cuadro 18-4 p. 631)."
        ),
        None,
        "80 h (Cuadro 18-3 p. 628)",
        None,
        "Metabolismo hepático por CYP2D6, CYP2C19, CYP3A3/4 y CYP1A2 (Cuadro 18-3 p. 628; Cp típica 100 a 250 ng/mL).",
        "Metabolismo hepático lento con semivida de 80 h (pp. 628, 630).",
        "15 a 40 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 623).",
        "Goodman 14e",
        "Sin ajuste numérico específico en Cap. 18; precaución en disfunción renal avanzada.",
        "Eliminación hepática por CYP (p. 628): reducir dosis en hepatopatía y metabolizadores lentos CYP2D6 (p. 630).",
        "Evitar si es posible en embarazo/lactancia; alta carga anticolinérgica y riesgo de arritmias/convulsiones (pp. 623, 632).",
    ),
    _drug(
        "DRG-MIRTAZAPINA",
        "Mirtazapina",
        "Mirtazapine",
        "Mirtazapina",
        ["Mirtazapina", "Mirtazapine"],
        "FAM-ANTAGONISTAS-5HT2",
        "Antidepresivo atípico antagonista α2 / 5-HT2 / 5-HT3 / H1",
        "pp. 623, 626, 629, 631-634, 636; APP-01 p. 2935",
        "high",
        ["Trastorno depresivo mayor (especialmente con insomnio)", "Trastornos por ansiedad"],
        (
            "Antagonista potente de receptores H1 de histamina (Ki 0.1 nM, Cuadro 18-4 p. 631) que bloquea receptores "
            "presinápticos α2-adrenérgicos (incrementando liberación de NE y 5-HT) y receptores serotoninérgicos 5-HT2A, "
            "5-HT2C y 5-HT3 sin inhibir SERT ni receptores muscarínicos (pp. 623, 626, 631)."
        ),
        "50 ± 10% (APP-01 p. 2935)",
        "16 a 30 h (p. 629; 16.3 ± 4.6 h, más prolongada en mujeres y hepatopatía/nefropatía, APP-01 p. 2935)",
        "85% (APP-01 p. 2935)",
        (
            "Metabolismo hepático por CYP2D6, CYP1A2 (8-hidroxilación) y CYP3A4 (N-desmetilación, N-oxidación) "
            "(p. 633; APP-01 p. 2935)."
        ),
        "Eliminación hepática predominante vía CYP con menor aclaramiento en mujeres, ancianos e insuficiencia renal o hepática (p. 629; APP-01 p. 2935).",
        (
            "15 a 45 mg/día VO al acostarse (inicio 15 mg/día, dosis máxima recomendada 45 mg/día; no ajustar la dosis "
            "con frecuencia mayor a cada 1 o 2 semanas por t1/2 prolongada; Cuadro 18-1 p. 623, pp. 629, 636)."
        ),
        "Goodman 14e",
        "Aclaramiento disminuido en daño renal moderado a grave (p. 629; APP-01 p. 2935): reducir dosis y titular despacio.",
        "Aclaramiento reducido en insuficiencia hepática moderada a grave (p. 629; APP-01 p. 2935): reducir dosis.",
        "Evaluar riesgo-beneficio en embarazo/lactancia; somnolencia (>10%) y ganancia de peso frecuentes; vigilar agranulocitosis rara (p. 632).",
        "APP-01 p. 2935",
    ),
    _drug(
        "DRG-TRAZODONA",
        "Trazodona",
        "Trazodone",
        "Trazodona",
        ["Trazodona", "Trazodone", "Clorhidrato de trazodona"],
        "FAM-ANTAGONISTAS-5HT2",
        "Antagonista 5-HT2 / α1-adrenérgico e inhibidor débil de SERT",
        "pp. 621, 623, 625-626, 629, 631-634, 636; APP-01 p. 2963",
        "high",
        ["Insomnio (dosis bajas, solo o con ISRS/IRSN)", "Trastorno depresivo mayor", "Trastornos por ansiedad"],
        (
            "Antagonista potente de receptores serotoninérgicos 5-HT2 (acción principal) y receptores adrenérgicos α1 "
            "(Ki 35.7 nM, Cuadro 18-4 p. 631), con inhibición menos potente sobre SERT (SERT/NET 52, Cuadro 18-2 p. 625); "
            "su metabolito activo m-clorofenilpiperazina es un agonista triptaminérgico (pp. 626, 629; APP-01 p. 2963)."
        ),
        "81 ± 6% (APP-01 p. 2963)",
        "6 h (Cuadro 18-3 y texto p. 629; 5.9 ± 0.4 h, APP-01 p. 2963)",
        "93% (APP-01 p. 2963)",
        "Metabolismo hepático extenso por CYP2D6 y CYP3A4 hacia m-clorofenilpiperazina activa (pp. 629, 633; APP-01 p. 2963).",
        "Metabolismo hepático con <1% excretado inalterado en orina; menor aclaramiento en varones ancianos y obesidad (APP-01 p. 2963).",
        (
            "Depresión: inicio 150 mg/día VO en dosis divididas (rango usual 150 a 200 mg/día, Cuadro 18-1 p. 623), "
            "con incrementos de 50 mg cada 3 a 4 días hasta máx. 400 mg/día en ambulatorios y 600 mg/día en hospitalizados (p. 629) | "
            "Insomnio (dosis bajas): 50 a 200 mg VO al acostarse (pp. 626, 636)."
        ),
        "Goodman 14e",
        "Excreción inalterada urinaria <1% (APP-01 p. 2963); usar con cautela en disfunción renal avanzada.",
        "Metabolismo hepático por CYP3A4/2D6 (pp. 629, 633): reducir dosis en hepatopatía o con inhibidores potentes de CYP3A4.",
        "Evaluar riesgo-beneficio en embarazo/lactancia; sedación, hipotensión ortostática por bloqueo α1 y riesgo raro de priapismo (pp. 631-632, 636).",
        "APP-01 p. 2963",
    ),
    _drug(
        "DRG-NEFAZODONA",
        "Nefazodona",
        "Nefazodone",
        "Nefazodona",
        ["Nefazodona", "Nefazodone"],
        "FAM-ANTAGONISTAS-5HT2",
        "Antagonista 5-HT2 / Inhibidor potente CYP3A4 (restringida por hepatotoxicidad)",
        "pp. 623, 626, 629-634, 636",
        "low",
        ["Trastorno depresivo mayor (restringida/retirada en varios países por insuficiencia hepática)", "Trastornos por ansiedad"],
        (
            "Análogo estructural de trazodona cuya acción principal es el antagonismo potente de receptores 5-HT2, con "
            "afinidad sobre receptores α1 (25.6 nM) y H1 (21 nM) (Cuadro 18-4 p. 631) y sin afinidad muscarínica relevante; "
            "es inhibidor potente de CYP3A3/4 (pp. 626, 629)."
        ),
        None,
        "2 a 4 h (metabolito hidroxinefazodona 1.5 a 4 h, Cuadro 18-3 y pp. 629-630)",
        None,
        "Metabolismo hepático rápido por CYP3A3/4 hacia hidroxinefazodona activa; inhibidor potente de CYP3A3/4 (pp. 629-630).",
        "Eliminación hepática (pp. 629-630).",
        (
            "200 a 400 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 623). "
            "Retirada voluntariamente en varios países y sujeta a alerta de hepatotoxicidad/insuficiencia hepática en EE.UU. (pp. 632, 636)."
        ),
        "Goodman 14e",
        "Sin ajuste numérico especificado en Cap. 18; precaución en disfunción renal avanzada.",
        "CONTRAINDICADA O EVITAR EN HEPATOPATÍA: vinculada a casos raros de insuficiencia hepática grave/mortal (pp. 632, 636).",
        "Evitar si existen alternativas seguras; somnolencia, hepatotoxicidad grave e inhibición potente CYP3A4 (pp. 629, 632, 636).",
        "",
        ["FAM-INHIBIDORES-CYP3A4"],
    ),
    _drug(
        "DRG-ATOMOXETINA",
        "Atomoxetina",
        "Atomoxetine",
        "Atomoxetina",
        ["Atomoxetina", "Atomoxetine", "Tomoxetina"],
        None,
        "Inhibidor selectivo de la recaptación de norepinefrina (NET)",
        "pp. 623, 625, 629, 631; APP-01 p. 2886",
        "medium",
        ["Trastorno por déficit de atención e hiperactividad (TDAH / ADHD)", "Uso clasificado en cuadro de antidepresivos atípicos"],
        (
            "Inhibidor selectivo del transportador de norepinefrina (NET/SERT 12, Cuadro 18-2 p. 625) con afinidad "
            "despreciable (>=1000 nM) sobre receptores muscarínicos, H1 y α1 (Cuadro 18-4 p. 631)."
        ),
        "EM CYP2D6: 63% · PM CYP2D6: 94% (APP-01 p. 2886)",
        "5 a 20 h (EM 5.3 h, PM 20 h; niños 3 h, Cuadro 18-3 p. 629; APP-01 p. 2886)",
        "98.7 ± 0.3% (APP-01 p. 2886)",
        "Metabolismo hepático extenso por CYP2D6 (polimorfo: exposición marcada en metabolizadores lentos) y CYP3A3/4 (p. 629; APP-01 p. 2886).",
        "Renal como metabolitos conjugados (1% a 2% excretado inalterado en orina, APP-01 p. 2886).",
        "40 a 80 mg/día VO en adultos (niños: 0,5 a 1 mg/kg hasta 70 kg; advertencia en recuadro negro sobre ideación suicida, Cuadro 18-1 p. 623).",
        "Goodman 14e",
        "Sin ajuste numérico en Cap. 18/APP-01; eliminación predominantemente metabólica hepática (1-2% renal inalterada, APP-01 p. 2886).",
        "Reducir dosis en disfunción hepática y en metabolizadores lentos de CYP2D6 (t1/2 se cuadruplica de 5.3 a 20 h, APP-01 p. 2886).",
        "Advertencia en recuadro negro de ideación suicida en niños y adolescentes (Cuadro 18-1 p. 623); evaluar riesgo-beneficio en embarazo/lactancia.",
        "APP-01 p. 2886",
    ),
    _drug(
        "DRG-FENELZINA",
        "Fenelzina",
        "Phenelzine",
        "Fenelzina",
        ["Fenelzina", "Phenelzine"],
        "FAM-IMAO",
        "Inhibidor irreversible no selectivo de la monoaminooxidasa (MAO-A/MAO-B)",
        "pp. 623, 626-627, 630, 632-633, 635",
        "medium",
        ["Trastornos depresivos mayores resistentes a otros antidepresivos"],
        (
            "Inhibidor irreversible de MAO-A y MAO-B que bloquea la desaminación oxidativa de serotonina, norepinefrina "
            "y dopamina en terminaciones presinápticas e impide la degradación intestinal/hepática de la tiramina dietética (pp. 626-627, 635)."
        ),
        None,
        None,
        None,
        "Metabolismo por acetilación hepática (50% de población europea y mayor proporción en asiáticos son acetiladores lentos con niveles elevados, p. 630); recuperación de MAO requiere hasta 2 semanas.",
        "Fármaco original excretado en 24 h pero inhibición enzimática irreversible sostenida hasta ~2 semanas (p. 630).",
        "30 a 60 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 623).",
        "Goodman 14e",
        "Precaución en disfunción renal; vigilar acumulación en acetiladores lentos (p. 630).",
        "Riesgo de hepatotoxicidad grave en administración crónica (p. 632) y exposición aumentada en acetiladores lentos/hepatopatía: evitar en enfermedad hepática activa.",
        "Evitar si es posible en embarazo/lactancia; dieta estricta baja en tiramina, riesgo de crisis hipertensiva y síndrome serotoninérgico (pp. 632-633, 635).",
    ),
    _drug(
        "DRG-TRANILCIPROMINA",
        "Tranilcipromina",
        "Tranylcypromine",
        "Tranilcipromina",
        ["Tranilcipromina", "Tranylcypromine"],
        "FAM-IMAO",
        "Inhibidor irreversible no selectivo de la monoaminooxidasa (MAO-A/MAO-B)",
        "pp. 623, 626-627, 630, 632-633, 635",
        "medium",
        ["Trastornos depresivos mayores resistentes a otros antidepresivos"],
        (
            "Inhibidor irreversible no selectivo de MAO-A y MAO-B con actividad estimulante/agitación leve (grado 2 en "
            "Cuadro 18-1 p. 623) que incrementa monoaminas centrales y bloquea el metabolismo de aminas biógenas exógenas (pp. 626-627, 635)."
        ),
        None,
        None,
        None,
        "Metabolismo hepático por acetilación (concentraciones elevadas en acetiladores lentos); la regeneración de MAO exige hasta 2 semanas tras suspender (p. 630).",
        "Fármaco original excretado en 24 h pero efecto irreversible persistente hasta ~2 semanas (p. 630).",
        "20 a 30 mg/día VO (dosis terapéutica usual, Cuadro 18-1, p. 623).",
        "Goodman 14e",
        "Precaución en disfunción renal; vigilar tolerancia en acetiladores lentos (p. 630).",
        "Riesgo de hepatotoxicidad grave con uso crónico (p. 632): evitar en enfermedad hepática activa.",
        "Evitar si es posible en embarazo/lactancia; crisis hipertensiva por tiramina y riesgo de síndrome serotoninérgico fatal (pp. 632-633, 635).",
    ),
    _drug(
        "DRG-SELEGILINA",
        "Selegilina",
        "Selegiline",
        "Selegilina",
        ["Selegilina", "Selegiline", "L-Deprenil", "L-(-)-Selegilina"],
        "FAM-IMAO",
        "Inhibidor irreversible selectivo de MAO-B (a dosis bajas)",
        "pp. 623, 627, 630, 632-633, 635; APP-01 p. 2955",
        "medium",
        ["Trastorno depresivo mayor (parche transdérmico aprobado para depresión; oral en dosis bajas)", "Enfermedad de Parkinson (Cap. 21)"],
        (
            "Inhibidor irreversible de la MAO con selectividad por MAO-B en dosis bajas (evitando inhibir MAO-A "
            "intestinal y reduciendo riesgo de crisis hipertensiva por tiramina; en dosis altas inhibe también MAO-A, "
            "pp. 627, 632). Su administración transdérmica reduce el primer paso y el riesgo dietético por tiramina (p. 627)."
        ),
        "Insignificante por extenso primer paso oral (APP-01 p. 2955)",
        "1.91 ± 1.0 h (fármaco original y N-desmetilselegilina; metabolitos metanfetamina 21 h y anfetamina 18 h, APP-01 p. 2955)",
        "94% (APP-01 p. 2955)",
        "Metabolismo hepático extenso de primer paso a L-(-)-desmetilselegilina (activa sobre MAO-B), metanfetamina y anfetamina (APP-01 p. 2955).",
        "Renal (excreción urinaria insignificante como fármaco inalterado, APP-01 p. 2955).",
        (
            "10 mg/día VO (Cuadro 18-1, p. 623; a dosis bajas es selectiva por MAO-B, y en dosis mayores inhibe MAO-A; "
            "disponible también en parche transdérmico aprobado para depresión para reducir riesgo hipertensivo dietético, pp. 623, 627, 632)."
        ),
        "Goodman 14e",
        "Sin ajuste específico en Cap. 18/APP-01; precaución en disfunción renal grave por acumulación de metabolitos anfetamínicos.",
        "Extenso primer paso hepático (APP-01 p. 2955): vigilar exposición en hepatopatía y evitar en disfunción hepática grave.",
        "Evitar si es posible en embarazo/lactancia; mantener lavado >=14 días frente a antidepresivos serotoninérgicos por pérdida de selectividad a dosis altas (pp. 627, 633, 635).",
        "APP-01 p. 2955",
    ),

    # =========================================================================
    # B) 7 sin dosis numérica adulta completa en Goodman 14e -> rellenado
    #    exclusivamente con openFDA (setid + fecha exactos, nunca pisa Goodman)
    # =========================================================================
    _drug(
        "DRG-VILAZODONA",
        "Vilazodona",
        "Vilazodone",
        "Vilazodona",
        ["Vilazodona", "Vilazodone", "Clorhidrato de vilazodona"],
        "FAM-ISRS",
        "ISRS con agonismo parcial 5-HT1A",
        "p. 635",
        "medium",
        ["Trastorno depresivo mayor en adultos"],
        (
            "Inhibidor selectivo potente de SERT con escaso efecto sobre NET que actúa además como agonista parcial de "
            "receptores serotoninérgicos 5-HT1A; presenta menor aumento de peso que otros ISRS (Tabla Resumen, p. 635)."
        ),
        None,
        None,
        None,
        "Metabolismo hepático extenso por CYP (principalmente CYP3A4, menor contribución de CYP2C19/CYP2D6) y vías no-CYP [FDA label setid 061efdcc-40ea-4647-8cc8-01cd1ccca68b, pub. 2026-11-02].",
        "Excreción inalterada mínima (1% en orina y 2% en heces) tras metabolismo hepático extenso [FDA label setid 061efdcc-40ea-4647-8cc8-01cd1ccca68b, pub. 2026-11-02].",
        (
            "Trastorno depresivo mayor en adultos VO (administrar con alimentos; descartar trastorno bipolar antes de iniciar "
            "y reducir gradualmente al suspender): inicio 10 mg VO cada 24 h con alimentos durante 7 días, luego aumentar "
            "a 20 mg VO cada 24 h; puede incrementarse hasta 40 mg VO cada 24 h tras un mínimo de 7 días entre incrementos "
            "(rango objetivo 20 a 40 mg/día) [FDA label: vilazodone hydrochloride oral, setid 061efdcc-40ea-4647-8cc8-01cd1ccca68b, pub. 2026-11-02]."
        ),
        "FDA label",
        "Excreción renal inalterada 1%; considerar interacciones con inhibidores/inductores CYP3A4.",
        "Metabolismo hepático CYP3A4 predominante; vigilar tolerancia clínica en disfunción hepática y reducir dosis con inhibidores fuertes de CYP3A4.",
        "Tercer trimestre puede aumentar riesgo de hipertensión pulmonar persistente neonatal y síndrome de adaptación/abstinencia neonatal (p. 632; FDA label setid 061efdcc-40ea-4647-8cc8-01cd1ccca68b).",
        "FDA label setid 061efdcc-40ea-4647-8cc8-01cd1ccca68b (pub. 2026-11-02)",
    ),
    _drug(
        "DRG-DESVENLAFAXINA",
        "Desvenlafaxina",
        "Desvenlafaxine",
        "Desvenlafaxina",
        ["Desvenlafaxina", "Desvenlafaxine", "O-Desmetilvenlafaxina", "ODV", "Succinato de desvenlafaxina"],
        "FAM-ANTIDEPRESIVOS-ISRS-IRSN",
        "IRSN (metabolito activo O-desmetilado de venlafaxina)",
        "pp. 625, 629, 632, 635; APP-01 pp. 2966-2967",
        "high",
        ["Trastorno depresivo mayor en adultos", "Trastornos por ansiedad"],
        (
            "Metabolito O-desmetilado activo equipotente de venlafaxina comercializado en liberación prolongada; inhibe "
            "SERT y NET (pp. 625, 635; APP-01 p. 2967) y es inhibidor débil de CYP2D6 (no contraindicado con tamoxifeno, p. 629)."
        ),
        "80% (APP-01 p. 2967)",
        "10.3 ± 4.3 h (APP-01 pp. 2966-2967; 11 h, p. 629)",
        "30 ± 12% (APP-01 p. 2966)",
        "Metabolismo principalmente por conjugación UGT y vía oxidativa menor por CYP3A4 (sin participación de CYP2D6, p. 629; APP-01 pp. 2966-2967).",
        "Renal predominante (~45% inalterado + ~19% glucurónido en orina) y metabolismo hepático (APP-01 p. 2966).",
        (
            "Trastorno depresivo mayor en adultos VO (comprimidos de liberación prolongada; tragar enteros sin partir, triturar "
            "ni masticar, con o sin alimentos; reducir gradualmente al suspender): dosis recomendada 50 mg VO cada 24 h "
            "(sin beneficio adicional demostrado >50 mg/día) · IR moderada (ClCr 30–50 mL/min): máx. 50 mg/día · IR grave/ERCT: "
            "máx. 25 mg/día o 50 mg cada 48 h · IH moderada-grave: máx. 100 mg/día "
            "[FDA label: Pristiq Extended-Release (desvenlafaxine succinate), setid 0f43610c-f290-46ea-d186-4f998ed99fce, pub. 2026-04-28]."
        ),
        "FDA label",
        "Eliminación renal predominante (p. 629; APP-01 p. 2966): máx. 50 mg/día si ClCr 30–50 mL/min; máx. 25 mg/día o 50 mg c/48 h en IR grave/ERCT.",
        "Reducir dosis en insuficiencia hepática (p. 629; APP-01 p. 2966); máx. 100 mg/día en IH moderada-grave según FDA label.",
        "Síndrome de abstinencia intenso al suspender bruscamente (p. 632); exposición en tercer trimestre puede causar adaptación neonatal y hemorragia posparto.",
        "FDA label setid 0f43610c-f290-46ea-d186-4f998ed99fce (pub. 2026-04-28)",
    ),
    _drug(
        "DRG-MILNACIPRAN",
        "Milnaciprán",
        "Milnacipran",
        "Milnaciprana",
        ["Milnaciprán", "Milnacipran", "Clorhidrato de milnaciprán"],
        "FAM-ANTIDEPRESIVOS-ISRS-IRSN",
        "IRSN (inhibidor dual SERT/NET equilibrado)",
        "pp. 625, 635",
        "low",
        ["Fibromialgia (indicación FDA)", "Depresión y dolor crónico (aprobado en Europa/otros mercados, p. 625, 635)"],
        (
            "Inhibidor dual no tricíclico de SERT y NET con potencia muy equilibrada (cociente SERT/NET 1.6, Cuadro 18-2 "
            "p. 625) sin afinidad significativa por receptores α-adrenérgicos, muscarínicos o H1; contraindicado en "
            "glaucoma no controlado de ángulo estrecho o cerrado (Tabla Resumen, p. 635)."
        ),
        None,
        None,
        None,
        "Metabolismo hepático limitado (conjugación carbamoil-O-glucurónido y N-desetilación menor) sin inhibir CYP ni MAO [FDA label setid 16a4a314-f97e-4e91-95e9-576a3773d284, pub. 2025-09-10].",
        "Excreción renal predominante (~55% inalterado en orina) [FDA label setid 16a4a314-f97e-4e91-95e9-576a3773d284, pub. 2025-09-10].",
        (
            "Adultos VO (en 2 tomas diarias, con o sin alimentos; tomar con alimentos mejora tolerancia; reducir gradualmente al suspender): "
            "titulación día 1: 12,5 mg una vez · días 2–3: 25 mg/día (12,5 mg cada 12 h) · días 4–7: 50 mg/día (25 mg cada 12 h) · "
            "después del día 7 (dosis recomendada): 100 mg/día (50 mg cada 12 h), pudiendo aumentarse hasta 200 mg/día (100 mg cada 12 h) · "
            "IR grave (ClCr 5–29 mL/min): reducir mantenimiento 50% a 50 mg/día (máx. 100 mg/día); no recomendado en ERCT "
            "[FDA label: Savella (milnacipran hydrochloride), setid 16a4a314-f97e-4e91-95e9-576a3773d284, pub. 2025-09-10]."
        ),
        "FDA label",
        "Eliminación renal predominante: precaución en IR moderada; reducir 50% (50 mg/día, máx. 100 mg/día) si ClCr 5–29 mL/min; evitar en ERCT.",
        "No requiere ajuste rutinario en IH leve-moderada; precaución en insuficiencia hepática grave.",
        "Tercer trimestre asociado a adaptación neonatal y posible hemorragia posparto; excreción en leche materna (FDA label setid 16a4a314-f97e-4e91-95e9-576a3773d284).",
        "FDA label setid 16a4a314-f97e-4e91-95e9-576a3773d284 (pub. 2025-09-10)",
    ),
    _drug(
        "DRG-LEVOMILNACIPRAN",
        "Levomilnaciprán",
        "Levomilnacipran",
        "Levomilnaciprana",
        ["Levomilnaciprán", "Levomilnacipran"],
        "FAM-ANTIDEPRESIVOS-ISRS-IRSN",
        "IRSN (enantiómero activo de milnaciprán)",
        "pp. 625, 635",
        "low",
        ["Trastorno depresivo mayor en adultos"],
        (
            "Enantiómero activo no tricíclico inhibidor potente de SERT y NET aprobado en EE.UU. y Europa para el "
            "tratamiento de la depresión mayor (p. 625, Tabla Resumen p. 635) sin afinidad relevante por receptores "
            "muscarínicos, histaminérgicos ni adrenérgicos."
        ),
        None,
        None,
        None,
        "Metabolismo hepático por desetilación (principalmente CYP3A4) e hidroxilación hacia metabolitos inactivos conjugados [FDA label setid f371258d-91b3-4b6a-ac99-434a1964c3af, pub. 2024-04-30].",
        "Excreción renal predominante (~58% inalterado y ~18% como N-desetil-levomilnaciprán en orina) [FDA label setid f371258d-91b3-4b6a-ac99-434a1964c3af, pub. 2024-04-30].",
        (
            "Trastorno depresivo mayor en adultos VO (cápsulas de liberación prolongada; tragar enteras sin abrir, masticar "
            "ni triturar, con o sin alimentos; reducir gradualmente al suspender): inicio 20 mg VO cada 24 h por 2 días, luego "
            "40 mg VO cada 24 h; rango recomendado 40 a 120 mg/día (incrementos de 40 mg cada >=2 días; máx. 120 mg/día) · "
            "IR moderada: máx. 80 mg/día · IR grave: máx. 40 mg/día "
            "[FDA label: Fetzima (levomilnacipran hydrochloride), setid f371258d-91b3-4b6a-ac99-434a1964c3af, pub. 2024-04-30]."
        ),
        "FDA label",
        "Eliminación renal predominante: máximo 80 mg/día en IR moderada y máximo 40 mg/día en IR grave.",
        "Metabolismo parcial por CYP3A4: reducir dosis en combinación con inhibidores fuertes de CYP3A4.",
        "Tercer trimestre asociado a adaptación neonatal y mayor riesgo de hemorragia posparto; evitar suspensión brusca (p. 635; FDA label).",
        "FDA label setid f371258d-91b3-4b6a-ac99-434a1964c3af (pub. 2024-04-30)",
    ),
    _drug(
        "DRG-VORTIOXETINA",
        "Vortioxetina",
        "Vortioxetine",
        "Vortioxetina",
        ["Vortioxetina", "Vortioxetine", "Hidrobromuro de vortioxetina"],
        None,
        "Antidepresivo multimodal (inhibidor SERT + modulador 5-HT1A/1B/1D/3/7)",
        "pp. 626, 636",
        "medium",
        ["Trastorno depresivo mayor en adultos"],
        (
            "Inhibidor potente del transportador SERT que se une además a múltiples receptores serotoninérgicos: "
            "agonista parcial en 5-HT1A y 5-HT1B y antagonista de receptores 5-HT1D, 5-HT3 y 5-HT7 (pp. 626, 636)."
        ),
        None,
        None,
        None,
        "Metabolismo hepático extenso por múltiples isoenzimas CYP (principalmente CYP2D6 hacia metabolito inactivo) y glucuronidación [FDA label setid 09077ad6-85b1-4ec6-832a-19f4b8a89521, pub. 2026-12-22].",
        "Excreción urinaria (59%) y fecal (26%) como metabolitos inactivos (mínimo inalterado en orina) [FDA label setid 09077ad6-85b1-4ec6-832a-19f4b8a89521, pub. 2026-12-22].",
        (
            "Trastorno depresivo mayor en adultos VO (sin relación con comidas): inicio 10 mg VO cada 24 h, aumentar a "
            "20 mg/día según tolerancia (considerar 5 mg/día si no tolera dosis mayores; máx. 10 mg/día en metabolizadores "
            "lentos conocidos de CYP2D6; reducir de 15–20 mg/día a 10 mg/día durante 1 semana antes de suspender si es posible) "
            "[FDA label: VORTIOXETINE oral, setid 09077ad6-85b1-4ec6-832a-19f4b8a89521, pub. 2026-12-22]."
        ),
        "FDA label",
        "Sin diferencias farmacocinéticas clínicamente significativas en insuficiencia renal o ERCT según etiqueta FDA.",
        "Sin cambio de aclaramiento relevante en insuficiencia hepática leve-grave; máximo 10 mg/día en metabolizadores lentos CYP2D6.",
        "Exposición tardía en embarazo asociada a síndrome de adaptación neonatal, PPHN y riesgo de hemorragia posparto (FDA label setid 09077ad6-85b1-4ec6-832a-19f4b8a89521).",
        "FDA label setid 09077ad6-85b1-4ec6-832a-19f4b8a89521 (pub. 2026-12-22)",
    ),
    _drug(
        "DRG-ISOCARBOXAZIDA",
        "Isocarboxazida",
        "Isocarboxazid",
        "Isocarboxazida",
        ["Isocarboxazida", "Isocarboxazid"],
        "FAM-IMAO",
        "Inhibidor irreversible no selectivo de la monoaminooxidasa (MAO-A/MAO-B)",
        "pp. 626-627, 630, 632-633, 635",
        "low",
        ["Trastornos depresivos mayores resistentes a otros antidepresivos"],
        (
            "Inhibidor irreversible hidrazínico no selectivo de MAO-A y MAO-B aprobado para depresión; bloquea la "
            "degradación presináptica de monoaminas y la protección hepática/intestinal contra tiramina dietética (pp. 626-627, 635)."
        ),
        None,
        None,
        None,
        "Metabolismo por acetilación (concentraciones elevadas en acetiladores lentos); la inhibición irreversible exige hasta 2 semanas para regenerar MAO (p. 630).",
        "Excreción del fármaco original en ~24 h con efecto enzimático persistente hasta ~2 semanas (p. 630).",
        (
            "Depresión en adultos VO (dividida en 2 a 4 tomas diarias; dieta estricta sin tiramina y sin simpaticomiméticos "
            "ni serotoninérgicos): inicio 10 mg VO cada 12 h, incrementar 10 mg cada 2 a 4 días hasta 40 mg/día al final de la "
            "semana 1, luego incrementos de hasta 20 mg/semana según tolerancia hasta máx. 60 mg/día (precaución >40 mg/día) "
            "[FDA label: MARPLAN (isocarboxazid), setid 95fde749-44ad-4668-86c4-0ff17bca0074, pub. 2026-04-21]."
        ),
        "FDA label",
        "CONTRAINDICADA en insuficiencia renal grave según etiqueta FDA [setid 95fde749-44ad-4668-86c4-0ff17bca0074].",
        "CONTRAINDICADA en antecedentes de enfermedad hepática o pruebas hepáticas anormales; riesgo de hepatotoxicidad grave crónica (p. 632; FDA label).",
        "Evitar en embarazo/lactancia; contraindicada también en feocromocitoma, enfermedad cerebrovascular, HTA o cardiopatía (FDA label).",
        "FDA label setid 95fde749-44ad-4668-86c4-0ff17bca0074 (pub. 2026-04-21)",
    ),
    _drug(
        "DRG-ESKETAMINA",
        "Esketamina",
        "Esketamine",
        "Escetamina",
        ["Esketamina", "Esketamine", "Escetamina", "(S)-Ketamina"],
        None,
        "Antagonista no competitivo de receptores NMDA (uso intranasal bajo REMS)",
        "pp. 624, 627, 629-630, 632-633, 636",
        "high",
        ["Depresión mayor resistente al tratamiento (monoterapia o junto a antidepresivo oral)", "Síntomas depresivos en TDM con ideación o conducta suicida aguda"],
        (
            "Enantiómero S de ketamina que antagoniza de forma no competitiva los receptores NMDA en interneuronas "
            "gabaérgicas, desinhibiendo neuronas glutamatérgicas y activando receptores AMPA y señalización BDNF/TrkB "
            "con efecto antidepresivo rápido y tasa de separación lenta del sitio alostérico NMDA (pp. 627, 630, fig. 18-2)."
        ),
        "~50% intranasal para dosis de 56 y 84 mg (46% deglutida; 19% de la deglutida alcanza circulación sistémica, p. 630)",
        "7 a 12 h (metabolito activo noresketamina 8 h, Cuadro 18-3 p. 629; p. 630)",
        None,
        "Metabolismo hepático principalmente por CYP2B6 y CYP3A4 (contribución menor de CYP2C9 y CYP2C19) hacia noresketamina (pp. 629-630, 633).",
        "Eliminación metabólica hepática (noresketamina disminuye 19% en ancianos/IH leve; variabilidad interindividual hasta 66%, p. 630).",
        (
            "Uso intranasal exclusivo bajo supervisión médica directa y programa REMS (control de presión arterial antes y "
            "a los ~40 min; observación >=2 h; sin conducir hasta el día siguiente): Depresión resistente al tratamiento "
            "(DRT) inducción semanas 1–4: 56 mg u 84 mg intranasal 2 veces/semana · mantenimiento semanas 5–8: 56 mg u 84 mg "
            "1 vez/semana · semana >=9: 56 mg u 84 mg cada 2 semanas o 1 vez/semana | TDM con ideación/conducta suicida aguda "
            "(junto a antidepresivo oral): 84 mg intranasal 2 veces/semana durante 4 semanas (reducible a 56 mg según tolerancia) "
            "(Goodman p. 630 cita dosis intranasales de 56 y 84 mg sin esquema) "
            "[FDA label: Spravato (esketamine hydrochloride nasal spray), setid d81a6a79-a74a-44b7-822c-0dfa3036eaed, pub. 2026-09-22]."
        ),
        "FDA label",
        "Sin experiencia clínica en diálisis renal (FDA label setid d81a6a79-a74a-44b7-822c-0dfa3036eaed); <1% excretada inalterada en orina.",
        "Ancianos y pacientes con daño hepático leve presentan depuración más lenta (+67% en Cmax, p. 630); sin experiencia en Child-Pugh C (FDA label).",
        "No recomendada durante el embarazo ni lactancia; riesgo de hipertensión transitoria, sedación, alteración cognitiva y abuso bajo REMS (pp. 630, 632, 636; FDA label).",
        "FDA label setid d81a6a79-a74a-44b7-822c-0dfa3036eaed (pub. 2026-09-22)",
    ),

    # =========================================================================
    # C) 4 BLOQUEADOS EXPLÍCITAMENTE (sin dosis numérica adulta en Goodman 14e
    #    ni etiquetas activas en openFDA/DailyMed -> guardia_adult_dosing = None)
    # =========================================================================
    _drug(
        "DRG-MIANSERINA",
        "Mianserina",
        "Mianserin",
        "Mianserina",
        ["Mianserina", "Mianserin"],
        "FAM-ANTAGONISTAS-5HT2",
        "Antidepresivo atípico antagonista 5-HT2 / H1 / α2 (no comercializado en EE.UU.)",
        "pp. 626, 634, 636",
        "low",
        ["Depresión con insomnio", "Trastornos por ansiedad"],
        (
            "Análogo tetracíclico antagonista de receptores 5-HT2A, 5-HT2C y 5-HT3 con bloqueo potente de receptores H1 "
            "de histamina y afinidad por receptores adrenérgicos α2; ejerce marcado efecto sedante útil en depresión con insomnio (p. 626, 636)."
        ),
        None,
        None,
        None,
        "Metabolismo hepático extenso (Goodman Cap. 18 no detalla perfil CYP ni parámetros PK numéricos para mianserina).",
        "Eliminación hepática (Goodman Cap. 18/APP-01 no detallan fracción renal para mianserina).",
        None,
        None,
        "Sin ajuste renal cuantificado en Goodman Cap. 18/APP-01; precaución en disfunción renal grave.",
        "Sin ajuste hepático cuantificado en Goodman Cap. 18/APP-01; precaución en disfunción hepática.",
        "Evitar si existen alternativas con mayor evidencia perinatal; marcada sedación (p. 626). Bloqueado en dosis adulta por ausencia de esquema numérico en Goodman 14e y sin registro openFDA/DailyMed.",
    ),
    _drug(
        "DRG-REBOXETINA",
        "Reboxetina",
        "Reboxetine",
        "Reboxetina",
        ["Reboxetina", "Reboxetine"],
        None,
        "Inhibidor selectivo de la recaptación de norepinefrina (NET)",
        "pp. 625, 629, 631",
        "low",
        ["Trastorno depresivo mayor (aprobada fuera de EE.UU.)"],
        (
            "Inhibidor selectivo de NET frente a SERT (cociente NET/SERT 8.3, Cuadro 18-2 p. 625) con muy baja afinidad "
            "sobre receptores muscarínicos (6700 nM), H1 (312 nM) y α1-adrenérgicos (11 900 nM) (Cuadro 18-4 p. 631)."
        ),
        None,
        "12 h (Cuadro 18-3 p. 629; Cp típica 25 a 203 ng/mL)",
        None,
        "Metabolismo hepático mediado por CYP3A4 (Cuadro 18-3 p. 629).",
        "Eliminación metabólica dependiente de CYP3A4 (Cuadro 18-3 p. 629).",
        None,
        None,
        "Sin ajuste renal cuantificado en Goodman Cap. 18/APP-01; precaución en insuficiencia renal grave.",
        "Metabolismo dependiente de CYP3A4 (p. 629): vigilar inhibidores CYP3A4 y disfunción hepática.",
        "Sin datos perinatales en Goodman Cap. 18; bloqueado en dosis adulta por ausencia de posología numérica en Goodman 14e y 0 etiquetas openFDA/DailyMed.",
    ),
    _drug(
        "DRG-MOCLOBEMIDA",
        "Moclobemida",
        "Moclobemide",
        "Moclobemida",
        ["Moclobemida", "Moclobemide"],
        "FAM-IMAO",
        "Inhibidor reversible competitivo selectivo de MAO-A (RIMA; no aprobado en EE.UU.)",
        "pp. 627, 632-633",
        "low",
        ["Trastorno depresivo mayor (fuera de EE.UU.)"],
        (
            "Inhibidor competitivo reversible selectivo de MAO-A: la tiramina dietética compite con el fármaco por el sitio "
            "de unión enzimática, metabolizándose conforme aumenta su concentración y reduciendo sustancialmente el riesgo "
            "de crisis hipertensiva grave frente a los IMAO irreversibles clásicos (pp. 627, 632)."
        ),
        None,
        None,
        None,
        "Goodman Cap. 18 no especifica parámetros PK numéricos para moclobemida; inhibición reversible de MAO-A con recuperación rápida tras suspender (p. 627).",
        "Goodman Cap. 18/APP-01 no detallan vía de eliminación cuantitativa para moclobemida.",
        None,
        None,
        "Sin ajuste renal cuantificado en Goodman Cap. 18/APP-01.",
        "Sin ajuste hepático cuantificado en Goodman Cap. 18/APP-01; precaución en insuficiencia hepática.",
        "No aprobada en EE.UU. (p. 627); mantener prohibición de coadministración con antidepresivos serotoninérgicos por riesgo de síndrome serotoninérgico. Bloqueado en dosis adulta (sin esquema numérico en Goodman 14e y 0 etiquetas openFDA/DailyMed).",
    ),
    _drug(
        "DRG-BREXANOLONA",
        "Brexanolona",
        "Brexanolone",
        "Brexanolona",
        ["Brexanolona", "Brexanolone", "Alopregnanolona"],
        None,
        "Antidepresivo neuroesteroide modulador alostérico positivo de GABAA (goteo IV bajo REMS)",
        "pp. 624, 627-630, 632-634, 636",
        "low",
        ["Depresión puerperal (posparto) en adultos bajo REMS"],
        (
            "Neuroesteroide endógeno (alopregnanolona) que actúa como modulador alostérico positivo en un sitio periférico "
            "del receptor GABAA intensificando la corriente inhibitoria de Cl− (pp. 627-628, 630)."
        ),
        None,
        "9 h (Cuadro 18-3 p. 629; p. 630)",
        None,
        "Metabolismo extrahepático/hepático por aldo-ceto reducción (AKR), glucuronidación (UGT) y sulfatación (SULT) sin interacciones PK conocidas (pp. 629-630, 634).",
        "La disposición de brexanolona no se modifica por la función renal, pero su solubilizante betadex éter sulfobutílico sódico se acumula en riñón/hígado en nefropatía terminal (pp. 630, 633).",
        None,
        None,
        "EVITAR EN NEFROPATÍA EN ETAPA TERMINAL (TFG <5 mL/min o ERCT): acumulación del solubilizante betadex éter sulfobutílico sódico en riñones e hígado (pp. 630, 633, 636).",
        "Vigilar acumulación de betadex éter sulfobutílico sódico si coexiste nefropatía grave (p. 633); sin interacciones PK por CYP descritas (p. 634).",
        "Único fármaco aprobado específicamente por FDA para depresión puerperal en goteo IV continuo de 2,5 días bajo REMS por sedación y pérdida súbita de consciencia (pp. 628, 632, 636). Dosis bloqueada explícitamente en NULL: Cuadro 18-3 omite /kg y p. 630 solo cita rango linealidad PK (30–270 mcg/kg/h), sin etiqueta activa en openFDA/DailyMed.",
    ),
]
