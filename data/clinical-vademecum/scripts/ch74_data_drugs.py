"""
Verified pharmacological families (6 new: FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES,
FAM-INHIBIDORES-RHO-CINASA, FAM-CORTICOESTEROIDES-OFTALMICOS,
FAM-INHIBIDORES-LFA1-OCULARES, FAM-ANTAGONISTAS-VEGF-OCULARES,
FAM-TERAPIA-FOTODINAMICA-OCULAR; plus reuse of existing families from CH-11,
CH-14, CH-29, CH-42, CH-43, CH-44, CH-57, CH-61) and 35 new primary active
ingredients extracted from Goodman & Gilman 14e, Chapter 74: Farmacología ocular
(pp. PDF 2718-2759, Upneet K. Bains; Zeba A. Syed; Jeffrey D. Henderer;
Christopher J. Rapuano).

Strict non-fabrication & source-precedence rules:
- Zero pre-existing CH-74 records existed (CH-74 transitions pending -> completed_validated).
- Existing drugs from other primary chapters referenced in CH-74 (DRG-TIMOLOL,
  DRG-BETAXOLOL, DRG-CARTEOLOL, DRG-BRIMONIDINA, DRG-APRACLONIDINA,
  DRG-FENILEFRINA [CH-14]; DRG-ACETAZOLAMIDA, DRG-METAZOLAMIDA, DRG-MANITOL,
  DRG-GLICERINA [CH-29]; DRG-ATROPINA [CH-11]; DRG-DEXAMETASONA,
  DRG-PREDNISOLONA, DRG-PREDNISONA, DRG-METILPREDNISOLONA, DRG-TRIAMCINOLONA,
  DRG-BETAMETASONA [CH-50]; DRG-FLURBIPROFENO, DRG-KETOROLACO, DRG-DICLOFENACO
  [CH-42]; DRG-OLOPATADINA, DRG-KETOTIFENO, DRG-EMEDASTINA, DRG-BEPOTASTINA,
  DRG-AZELASTINA, DRG-ALCAFTADINA, DRG-EPINASTINA [CH-43]; DRG-CROMOGLICATO-SODICO,
  DRG-NEDOCROMIL [CH-44]; DRG-CICLOSPORINA [CH-39]; DRG-AZITROMICINA,
  DRG-CIPROFLOXACINA, DRG-MOXIFLOXACINA, DRG-OFLOXACINA, DRG-LEVOFLOXACINA,
  DRG-GATIFLOXACINA, DRG-GENTAMICINA, DRG-TOBRAMICINA, DRG-SULFACETAMIDA,
  DRG-POLIMIXINA-B, DRG-ERITROMICINA, DRG-ACICLOVIR, DRG-VALACICLOVIR, etc.)
  are reused untouched without duplication.
- Cross-chapter drugs deferred to their primary chapters: Pilocarpina, Carbacol,
  Acetilcolina, Escopolamina (CH-11); Ecotiofato (CH-12); Toxina botulínica A
  (CH-13); Clorpromazina, Tioridazina (CH-19); Topiramato, Vigabatrina (CH-20);
  Anfotericina B, Miconazol (CH-61); Trifluridina, Ganciclovir, Valganciclovir,
  Famciclovir, Foscarnet, Cidofovir (CH-62); Rifabutina (CH-65); Cloroquina,
  Hidroxicloroquina, Pirimetamina, Miltefosina, Atovacuona (CH-66/CH-67);
  5-Fluorouracilo, Mitomicina, Cisplatino, Carmustina, Citarabina (CH-70);
  Bevacizumab, Interferón α2b (CH-72); Tamoxifeno (CH-73); Isotretinoína (CH-75).
- Goodman & Gilman 14e is the primary clinical source for monographs, PK,
  warnings, and adult dosing when a numeric dose + unit is stated (9 new drugs).
- Where Goodman 14e states only concentration (%) or BSA without a numeric adult
  regimen, official openFDA monotherapy labels fill ONLY `guardia_adult_dosing`
  with exact `set_id` and effective date (20 new drugs).
- Agents without numeric adult dosing in Goodman 14e and without active
  monotherapy labels in openFDA/DailyMed remain explicitly blocked in NULL
  (`guardia_adult_dosing = None`, `dosing_source = None`; 6 drugs: Ripasudil,
  Lodoxamida, Ocriplasmina, Hidroxianfetamina, Antazolina, Propamidina).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH74 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 74 (Upneet K. Bains; Zeba A. Syed; Jeffrey D. Henderer; Christopher J. Rapuano)"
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
    bib = f"{REF_CH74}, {pages}."
    if bib_extra:
        bib = f"{REF_CH74}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-74",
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
        "id": "FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES",
        "name_es": "Análogos de las prostaglandinas F2α para uso oftálmico",
        "parent_family_id": None,
        "source_chapter_id": "CH-74",
        "source_pages": "2722, 2728, 2736-2737, 2739",
        "category": "Antiglaucomatoso tópico - Análogo de PGF2α",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Profármacos éster o amida hidrolizados por esterasas corneales a agonistas del "
            "receptor FP (vía Gq/11-PLC-IP3-Ca2+) en músculo ciliar y red trabecular; aumentan "
            "el flujo de salida uveoescleral del humor acuoso (y trabecular vía NO en "
            "latanoprosteno bunod) mediante remodelación de la matriz extracelular por "
            "metaloproteinasas (pp. 2722, 2728, 2737)."
        ),
        "class_guardia_alerts": [
            "Primera línea en glaucoma de ángulo abierto e hipertensión ocular por posología cada 24 h y baja incidencia de efectos sistémicos (pp. 2736-2737).",
            "No administrar más de una vez al día ni combinar dos análogos PGF2α: reduce paradójicamente el efecto hipotensor sobre la PIO.",
            "Causa hiperpigmentación permanente del iris, crecimiento de pestañas, hiperemia conjuntival y atrofia de grasa orbitaria (Cuadro 74-8, p. 2736).",
        ],
        "cross_reactivity_notes": (
            "Hipersensibilidad a benzalconio puede requerir formulación monodosis sin conservadores "
            "(p. ej., tafluprost, p. 2728, 2736)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH74}, pp. 2722, 2728, 2736-2737, 2739.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-RHO-CINASA",
        "name_es": "Inhibidores de la Rho cinasa (ROCK) para uso oftálmico",
        "parent_family_id": None,
        "source_chapter_id": "CH-74",
        "source_pages": "2738-2740, 2753",
        "category": "Antiglaucomatoso tópico - Inhibidor de Rho cinasa",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhiben la proteína cinasa de serina-treonina Rho (ROCK) en la red trabecular y "
            "el conducto de Schlemm, disminuyendo la densidad de fibras de tensión de actina y "
            "aumentando el flujo de salida trabecular del humor acuoso; también favorecen la "
            "adhesión y proliferación endotelial corneal (pp. 2738-2739, 2753)."
        ),
        "class_guardia_alerts": [
            "Hiperemia conjuntival frecuente, hemorragia subconjuntival, blefaritis, epífora y córnea verticillata pardo-dorada (pp. 2739-2740).",
            "Rara vez producen edema epitelial corneal reticular (Cuadro 74-10, pp. 2739-2740).",
        ],
        "cross_reactivity_notes": (
            "No se documenta reactividad cruzada con otras clases antiglaucomatosas; perfil "
            "local de hiperemia compartido entre netarsudil y ripasudil (Cuadro 74-10, p. 2739)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH74}, pp. 2738-2740, 2753.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-CORTICOESTEROIDES-OFTALMICOS",
        "name_es": "Glucocorticoides tópicos e intravítreos de uso oftálmico",
        "parent_family_id": "FAM-CORTICOESTEROIDES",
        "source_chapter_id": "CH-74",
        "source_pages": "2724, 2728, 2730, 2732, 2742-2744",
        "category": "Antiinflamatorio oftálmico - Glucocorticoide ocular",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Agonistas de receptores intracelulares de glucocorticoides en tejidos oculares que "
            "suprimen la respuesta inflamatoria, la infiltración leucocitaria y fibroblástica "
            "en segmento anterior y posterior (pp. 2741-2744; cap. 50)."
        ),
        "class_guardia_alerts": [
            "CONTRAINDICADOS en queratitis epitelial herpética activa por HSV y empeoran queratitis micótica o por Acanthamoeba (pp. 2732, 2744).",
            "Riesgo de glaucoma secundario de ángulo abierto (hasta 90% si hay antecedente familiar de glaucoma) y cataratas subcapsulares posteriores (p. 2744).",
            "En úlcera corneal bacteriana, reservar solo tras varios días de antibiótico efectivo comprobado por cultivo y bajo vigilancia estrecha (p. 2730).",
        ],
        "cross_reactivity_notes": (
            "Esteroides de metabolismo local rápido como etabonato de loteprednol reducen pero no "
            "eliminan el riesgo de hipertensión ocular inducida por esteroides (pp. 2728, 2744)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH74}, pp. 2724, 2728, 2730, 2732, 2742-2744.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-LFA1-OCULARES",
        "name_es": "Antagonistas de la integrina LFA-1/ICAM-1 para ojo seco",
        "parent_family_id": None,
        "source_chapter_id": "CH-74",
        "source_pages": "2745, 2752-2753",
        "category": "Inmunomodulador oftálmico - Antagonista de LFA-1",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Inhiben la unión de la integrina LFA-1 (antígeno 1 asociado con la función "
            "linfocítica) a la molécula de adhesión intercelular 1 (ICAM-1), produciendo "
            "regulación a la baja de la inflamación de la superficie ocular mediada por "
            "linfocitos T (Cuadro 74-13, p. 2745)."
        ),
        "class_guardia_alerts": [
            "Formulación en goteros monodosis sin conservadores; retirar lentes de contacto antes de instilar y esperar 15 min antes de reinsertar (p. 2745).",
        ],
        "cross_reactivity_notes": (
            "Sin reactividad cruzada conocida con inhibidores de calcineurina (ciclosporina); "
            "ambos se emplean para queratoconjuntivitis seca inflamatoria (pp. 2745, 2753)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH74}, pp. 2745, 2752-2753.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTAGONISTAS-VEGF-OCULARES",
        "name_es": "Antagonistas del factor de crecimiento del endotelio vascular (VEGF) intravítreos",
        "parent_family_id": None,
        "source_chapter_id": "CH-74",
        "source_pages": "2725-2726, 2750-2752",
        "category": "Antiangiogénico intravítreo - Inhibidor de VEGF",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhiben la unión del VEGF-A (o su isoforma VEGF165 en pegaptanib) a los receptores "
            "endoteliales vasculares en la coroides y la retina, reduciendo la angiogénesis "
            "patológica, la permeabilidad vascular y el edema macular (pp. 2725, 2750-2752)."
        ),
        "class_guardia_alerts": [
            "CONTRAINDICADOS ante infección o inflamación ocular/periocular activa (p. 2752).",
            "Vigilar elevación aguda de la PIO y endoftalmitis posinyección intravítrea; riesgo documentado de eventos tromboembólicos/ACV y uveítis grave (mayor con brolucizumab) (pp. 2751-2752).",
        ],
        "cross_reactivity_notes": (
            "Anticuerpos/fragmentos monoclonales y proteínas de fusión recombinantes con riesgo "
            "raro de hipersensibilidad o anafilaxia e inflamación intraocular (pp. 2751-2752)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH74}, pp. 2725-2726, 2750-2752.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-TERAPIA-FOTODINAMICA-OCULAR",
        "name_es": "Fotosensibilizadores para terapia fotodinámica ocular",
        "parent_family_id": None,
        "source_chapter_id": "CH-74",
        "source_pages": "2750-2751",
        "category": "Oftalmología retiniana - Terapia fotodinámica",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Fármacos fotosensibilizadores administrados por vía intravenosa que, al activarse "
            "en la circulación coroidea por un láser frío no térmico en presencia de O2, generan "
            "radicales libres, daño endotelial selectivo, activación plaquetaria y oclusión "
            "trombótica de membranas neovasculares coroideas (Cuadro 74-15, p. 2751)."
        ),
        "class_guardia_alerts": [
            "Fotosensibilización cutánea y ocular intensa durante 5 días: evitar luz solar directa o luces interiores brillantes (p. 2751).",
        ],
        "cross_reactivity_notes": (
            "Derivado porfirínico; precaución en porfiria y ante hipersensibilidad a porfirinas."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH74}, pp. 2750-2751.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # -------------------------------------------------------------------------
    # 1. ANÁLOGOS DE LAS PROSTAGLANDINAS OCULARES (Cuadro 74-8, pp. 2736-2737)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-LATANOPROST",
        inn_es="Latanoprost",
        inn_en="Latanoprost",
        dcb_pt="latanoprosta",
        synonyms=["Xalatan", "Iyuzeh", "Latanoprosta"],
        family_id="FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES",
        category="Antiglaucomatoso tópico - Análogo de prostaglandina F2α",
        pages="2728, 2736-2737, 2739",
        priority="high",
        indications=[
            "Glaucoma de ángulo abierto (tratamiento médico de primera línea)",
            "Hipertensión ocular",
        ],
        moa=(
            "Profármaco éster de PGF2α hidrolizado por esterasas corneales a ácido libre activo; "
            "se une al receptor FP (vía Gq/11-PLC-IP3-Ca2+) en células musculares ciliares y "
            "red trabecular, promoviendo liberación de metaloproteinasas de matriz y aumento "
            "del flujo de salida uveoescleral del humor acuoso (pp. 2728, 2737)."
        ),
        bioavail="Absorción transcorneal como profármaco éster hidrolizado localmente por esterasas; absorción sistémica mínima por drenaje nasolagrimal (pp. 2726-2728).",
        half_life="No especificada en Goodman 14e CH-74 (eliminación sistémica rápida tras hidrólisis corneal).",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis por esterasas corneales a ácido de latanoprost activo; la fracción absorbida sistémicamente se metaboliza en hígado (p. 2728).",
        elimination="Depuración lagrimal y drenaje nasolagrimal; metabolitos sistémicos excretados tras biotransformación (p. 2728).",
        adult_dosing=(
            "1 gota de solución oftálmica al 0.005% en el ojo afectado una vez al día por la noche "
            "(no exceder 1 vez/día; FDA label set_id 113abcc6-6e5c-4a57-ad6a-d69508ee990e, 2024-11-29)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74 debido a exposición sistémica muy baja por vía tópica.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74 para aplicación oftálmica tópica.",
        preg_lact="Datos limitados en embarazo y lactancia; valorar relación riesgo-beneficio y aplicar oclusión nasolagrimal para minimizar absorción sistémica (pp. 2726-2727).",
        bib_extra="openFDA label latanoprost (set_id: 113abcc6-6e5c-4a57-ad6a-d69508ee990e, 2024-11-29) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-TRAVOPROST",
        inn_es="Travoprost",
        inn_en="Travoprost",
        dcb_pt="travoprosta",
        synonyms=["Travatan", "Travoprosta"],
        family_id="FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES",
        category="Antiglaucomatoso tópico - Análogo de prostaglandina F2α",
        pages="2736-2737",
        priority="high",
        indications=[
            "Glaucoma de ángulo abierto",
            "Hipertensión ocular",
        ],
        moa=(
            "Profármaco éster sintético análogo de PGF2α hidrolizado a agonista selectivo del "
            "receptor FP que aumenta el flujo de salida uveoescleral del humor acuoso; por lo "
            "general menos irritante para el epitelio corneal que latanoprost (Cuadro 74-8, pp. 2736-2737)."
        ),
        bioavail="Absorción transcorneal tópica (solución al 0.004%); mínima exposición sistémica por drenaje nasolagrimal (pp. 2726-2728, 2736).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis por esterasas corneales a ácido libre activo; baja exposición sistémica (pp. 2728, 2737).",
        elimination="Lagrimeo y drenaje nasolagrimal con biotransformación sistémica de la fracción absorbida (p. 2728).",
        adult_dosing=(
            "1 gota de solución oftálmica al 0.004% en el ojo afectado una vez al día por la noche "
            "(no exceder 1 vez/día; FDA label set_id 00dc284f-fd96-423b-bb8f-b90ee13439bf, 2026-01-15)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Evitar en lo posible en embarazo salvo necesidad clínica clara; reducir absorción sistémica con oclusión nasolagrimal (pp. 2726-2727).",
        bib_extra="openFDA label travoprost (set_id: 00dc284f-fd96-423b-bb8f-b90ee13439bf, 2026-01-15) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-BIMATOPROST",
        inn_es="Bimatoprost",
        inn_en="Bimatoprost",
        dcb_pt="bimatoprosta",
        synonyms=["Lumigan", "Durysta", "Bimatoprosta"],
        family_id="FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES",
        category="Antiglaucomatoso tópico e intracameral - Análogo de prostaglandina F2α",
        pages="2736-2737",
        priority="high",
        indications=[
            "Glaucoma de ángulo abierto",
            "Hipertensión ocular",
        ],
        moa=(
            "Análogo sintético de PGF2α (prostamida) que activa receptores FP y aumenta el flujo "
            "de salida uveoescleral y trabecular del humor acuoso; disponible en solución tópica "
            "(0.01% y 0.03%) e implante oftálmico intracameral de 10 µg (Cuadro 74-8, pp. 2736-2737)."
        ),
        bioavail="Absorción transcorneal tópica o liberación intraocular sostenida mediante implante de 10 µg (Cuadro 74-8, p. 2736).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Metabolismo intraocular y hepático mínimo tras absorción nasolagrimal (pp. 2728, 2737).",
        elimination="Depuración ocular local y eliminación sistémica de la fracción absorbida (p. 2728).",
        adult_dosing=(
            "Implante oftálmico intracameral de 10 µg; solución oftálmica al 0.01% o 0.03% "
            "administrada cada 24 h (Cuadro 74-8, p. 2736)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Precaución en embarazo y lactancia; aplicar oclusión nasolagrimal tras gotas tópicas para limitar absorción sistémica (pp. 2726-2727).",
    ),
    _drug(
        did="DRG-TAFLUPROST",
        inn_es="Tafluprost",
        inn_en="Tafluprost",
        dcb_pt="tafluprosta",
        synonyms=["Zioptan", "Tafluprosta", "Tafuprost"],
        family_id="FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES",
        category="Antiglaucomatoso tópico sin conservadores - Análogo de prostaglandina F2α",
        pages="2736-2737",
        priority="medium",
        indications=[
            "Glaucoma de ángulo abierto (especialmente en intolerancia al cloruro de benzalconio)",
            "Hipertensión ocular",
        ],
        moa=(
            "Profármaco fluorado análogo de PGF2α hidrolizado a agonista del receptor FP que "
            "aumenta el flujo de salida uveoescleral del humor acuoso; formulado en solución "
            "al 0.0015% en goteros monodosis sin conservadores (Cuadro 74-8, pp. 2736-2737)."
        ),
        bioavail="Absorción transcorneal en formulación sin conservadores (solución al 0.0015%); baja exposición sistémica (p. 2736).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis por esterasas corneales a ácido de tafluprost activo (pp. 2728, 2737).",
        elimination="Depuración lagrimal y drenaje nasolagrimal con metabolismo sistémico rápido (p. 2728).",
        adult_dosing=(
            "1 gota de solución oftálmica al 0.0015% (monodosis sin conservadores) en el saco "
            "conjuntival del ojo afectado una vez al día por la noche (no exceder 1 vez/día; "
            "FDA label set_id 5d766054-d13f-462c-bf8a-6462e56ca097, 2026-12-10)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Evitar en embarazo salvo necesidad clínica demostrada; usar oclusión nasolagrimal para reducir exposición sistémica (pp. 2726-2727).",
        bib_extra="openFDA label tafluprost (set_id: 5d766054-d13f-462c-bf8a-6462e56ca097, 2026-12-10) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-LATANOPROSTENO-BUNOD",
        inn_es="Latanoprosteno bunod",
        inn_en="Latanoprostene bunod",
        dcb_pt="latanoprosteno bunode",
        synonyms=["Vyzulta"],
        family_id="FAM-ANALOGOS-PROSTAGLANDINAS-OCULARES",
        category="Antiglaucomatoso tópico - Análogo de PGF2α donador de óxido nítrico",
        pages="2736-2737",
        priority="medium",
        indications=[
            "Glaucoma de ángulo abierto",
            "Hipertensión ocular",
        ],
        moa=(
            "Análogo de prostaglandina F2α acoplado a una fracción donadora de óxido nítrico "
            "(NO): combina el aumento del flujo uveoescleral propio del ácido de latanoprost "
            "con la relajación del citoesqueleto trabecular mediada por NO que incrementa "
            "el drenaje convencional por la red trabecular (Cuadro 74-8, pp. 2736-2737)."
        ),
        bioavail="Absorción transcorneal (solución al 0.024%) con hidrólisis local a ácido de latanoprost y mononitrato de butanodiol (pp. 2728, 2736-2737).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis por esterasas oculares a ácido de latanoprost y fracción donadora de óxido nítrico (pp. 2728, 2737).",
        elimination="Depuración lagrimal/nasolagrimal y metabolismo sistémico rápido (p. 2728).",
        adult_dosing=(
            "1 gota de solución oftálmica al 0.024% en el saco conjuntival del ojo afectado "
            "una vez al día por la noche (no exceder 1 vez/día; FDA label set_id "
            "1beedfbd-5e2b-4ab1-ab8e-8320e69af1ea, 2025-05-02)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Precaución en embarazo y lactancia; oclusión nasolagrimal tras instilación para limitar exposición sistémica (pp. 2726-2727).",
        bib_extra="openFDA label latanoprostene bunod (set_id: 1beedfbd-5e2b-4ab1-ab8e-8320e69af1ea, 2025-05-02) solo para dosis adulta NULL en Goodman",
    ),
    # -------------------------------------------------------------------------
    # 2. INHIBIDORES TÓPICOS DE LA ANHIDRASA CARBÓNICA (Cuadro 74-9, pp. 2738-2740)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-DORZOLAMIDA",
        inn_es="Dorzolamida",
        inn_en="Dorzolamide",
        dcb_pt="dorzolamida",
        synonyms=["Trusopt", "Dorzolamida clorhidrato"],
        family_id="FAM-INHIBIDORES-ANHIDRASA-CARBONICA",
        category="Antiglaucomatoso tópico - Inhibidor de la anhidrasa carbónica",
        pages="2720, 2736, 2738-2740",
        priority="high",
        indications=[
            "Glaucoma de ángulo abierto (monoterapia o combinación con timolol 0.5%)",
            "Hipertensión ocular",
        ],
        moa=(
            "Sulfonamida inhibidora tópica de la isoenzima II de la anhidrasa carbónica en el "
            "epitelio del cuerpo ciliar; disminuye la formación de iones bicarbonato y el "
            "transporte de sodio y agua, reduciendo la producción de humor acuoso y la PIO "
            "(Cuadro 74-1 y Cuadro 74-9, pp. 2720, 2738)."
        ),
        bioavail="Penetración transcorneal tópica (solución al 2%); absorción sistémica a través de mucosa nasolagrimal con unión a anhidrasa carbónica eritrocitaria (pp. 2726-2727, 2738).",
        half_life="No especificada en Goodman 14e CH-74 (retención eritrocitaria prolongada tras absorción sistémica).",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="N-desetilación hepática parcial de la fracción absorbida sistémicamente (pp. 2728, 2738).",
        elimination="Excreción renal de fármaco inalterado y metabolito N-desetilado tras absorción nasolagrimal.",
        adult_dosing=(
            "1 gota de solución oftálmica al 2% en el ojo afectado 3 veces al día en monoterapia "
            "(separar al menos 5 min de otros colirios; FDA label set_id "
            "0246463c-6c24-4611-8e22-2d5254ace66a, 2026-01-09)."
        ),
        dosing_source="FDA label",
        renal_adj="Evitar o extremar precaución en insuficiencia renal grave (CLcr <30 mL/min) por acumulación sistémica de la fracción absorbida.",
        hepatic_adj="Precaución en insuficiencia hepática; datos clínicos limitados.",
        preg_lact="Precaución en embarazo y lactancia; preferir oclusión nasolagrimal para reducir absorción sistémica (pp. 2726-2727).",
        bib_extra="openFDA label dorzolamide (set_id: 0246463c-6c24-4611-8e22-2d5254ace66a, 2026-01-09) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-BRINZOLAMIDA",
        inn_es="Brinzolamida",
        inn_en="Brinzolamide",
        dcb_pt="brinzolamida",
        synonyms=["Azopt"],
        family_id="FAM-INHIBIDORES-ANHIDRASA-CARBONICA",
        category="Antiglaucomatoso tópico - Inhibidor de la anhidrasa carbónica",
        pages="2720, 2735, 2738-2740",
        priority="high",
        indications=[
            "Glaucoma de ángulo abierto (monoterapia o combinación con brimonidina 0.2%)",
            "Hipertensión ocular",
        ],
        moa=(
            "Sulfonamida inhibidora tópica selectiva de la anhidrasa carbónica II del epitelio "
            "ciliar; disminuye la generación de bicarbonato y la secreción de humor acuoso, con "
            "menor sensación urente, prurito y sabor metálico que dorzolamida (Cuadro 74-9, pp. 2738-2739)."
        ),
        bioavail="Suspensión oftálmica al 1% (pH más cercano al fisiológico que dorzolamida); absorción sistémica parcial vía nasolagrimal con unión eritrocitaria (pp. 2726-2727, 2738).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Metabolismo hepático por CYP3A4 (principal) y otras isoenzimas de la fracción absorbida sistémicamente.",
        elimination="Excreción renal predominante tras absorción sistémica.",
        adult_dosing=(
            "1 gota de suspensión oftálmica al 1% (agitar bien antes de usar) en el ojo afectado "
            "3 veces al día (separar al menos 10 min de otros colirios; FDA label Azopt set_id "
            "0afb6589-51ba-432c-aed1-20a12d5d3455, 2023-11-24)."
        ),
        dosing_source="FDA label",
        renal_adj="No recomendada en insuficiencia renal grave (CLcr <30 mL/min) por riesgo de acumulación sistémica de sulfonamida inhibidora de anhidrasa carbónica.",
        hepatic_adj="Usar con precaución en insuficiencia hepática.",
        preg_lact="Valorar riesgo-beneficio en embarazo y lactancia; oclusión nasolagrimal para reducir exposición sistémica (pp. 2726-2727).",
        bib_extra="openFDA label Azopt/brinzolamide (set_id: 0afb6589-51ba-432c-aed1-20a12d5d3455, 2023-11-24) solo para dosis adulta NULL en Goodman",
    ),
    # -------------------------------------------------------------------------
    # 3. INHIBIDORES DE LA RHO CINASA (Cuadro 74-10, pp. 2738-2740, 2753)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-NETARSUDIL",
        inn_es="Netarsudil",
        inn_en="Netarsudil",
        dcb_pt="netarsudil",
        synonyms=["Rhopressa", "Netarsudil mesilato"],
        family_id="FAM-INHIBIDORES-RHO-CINASA",
        category="Antiglaucomatoso tópico - Inhibidor de la Rho cinasa",
        pages="2736, 2738-2740, 2753",
        priority="medium",
        indications=[
            "Glaucoma de ángulo abierto e hipertensión ocular (solo o con latanoprost 0.005%)",
            "Repoblación de células endoteliales corneales tras desnudamiento de la membrana de Descemet en distrofia de Fuchs",
        ],
        moa=(
            "Inhibidor de la proteína cinasa Rho (ROCK) que disminuye la densidad de fibras de "
            "tensión de actina en la red trabecular y el conducto de Schlemm, aumentando el "
            "flujo de salida trabecular del humor acuoso; favorece además adhesión y expansión "
            "endotelial corneal (Cuadro 74-10, pp. 2738-2739, 2753)."
        ),
        bioavail="Aplicación tópica (solución al 0.02%); hidrólisis por esterasas oculares a metabolito activo con mínima exposición sistémica (pp. 2728, 2739).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis por esterasas corneales a metabolito activo (pp. 2728, 2739).",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=(
            "1 gota de solución oftálmica al 0.02% en el ojo afectado una vez al día por la noche "
            "(no administrar 2 veces/día; separar al menos 5 min de otros colirios; FDA label "
            "Rhopressa set_id 7d4f0e3a-5b86-4c43-982a-813b22ae7e22, 2026-01-20)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Datos insuficientes en embarazo y lactancia; valorar relación riesgo-beneficio y aplicar oclusión nasolagrimal (pp. 2726-2727).",
        bib_extra="openFDA label Rhopressa/netarsudil (set_id: 7d4f0e3a-5b86-4c43-982a-813b22ae7e22, 2026-01-20) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-RIPASUDIL",
        inn_es="Ripasudil",
        inn_en="Ripasudil",
        dcb_pt="ripasudil",
        synonyms=["Glanatec", "K-115"],
        family_id="FAM-INHIBIDORES-RHO-CINASA",
        category="Antiglaucomatoso tópico - Inhibidor de la Rho cinasa (no disponible en EE. UU.)",
        pages="2738-2740, 2753",
        priority="low",
        indications=[
            "Glaucoma de ángulo abierto e hipertensión ocular (no comercializado en EE. UU.)",
            "Repoblación de células endoteliales corneales tras desnudamiento de la membrana de Descemet",
        ],
        moa=(
            "Inhibidor de la Rho cinasa (ROCK) al 0.4% que reduce la resistencia al flujo de "
            "salida del humor acuoso a través de la red trabecular y favorece la proliferación "
            "endotelial corneal (Cuadro 74-10, pp. 2738-2740, 2753)."
        ),
        bioavail="Aplicación oftálmica tópica al 0.4% (no disponible en EE. UU., p. 2739).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="No detallada en Goodman 14e CH-74.",
        elimination="Depuración ocular local y drenaje nasolagrimal (p. 2728).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74 (fármaco bloqueado en NULL sin ficha FDA/DailyMed activa).",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Sin datos clínicos en Goodman 14e CH-74; fármaco no disponible en EE. UU. (p. 2739).",
    ),
    # -------------------------------------------------------------------------
    # 4. BETABLOQUEANTE OFTÁLMICO Y DESCONGESTIVOS α-ADRENÉRGICOS (Cuadro 74-7)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-LEVOBUNOLOL",
        inn_es="Levobunolol",
        inn_en="Levobunolol",
        dcb_pt="levobunolol",
        synonyms=["Betagan", "Levobunolol clorhidrato"],
        family_id="FAM-BETABLOQUEANTES",
        category="Antiglaucomatoso tópico - Antagonista β-adrenérgico no selectivo (β1/β2)",
        pages="2726-2727, 2736-2739",
        priority="high",
        indications=[
            "Glaucoma de ángulo abierto",
            "Hipertensión ocular",
        ],
        moa=(
            "Antagonista no selectivo de los receptores adrenérgicos β1 y β2 en el epitelio del "
            "cuerpo ciliar (75%-90% subtipo β2); bloquea la vía cAMP-PKA y disminuye la "
            "producción de humor acuoso. Su absorción por la mucosa nasal evita el primer paso "
            "hepático y reproduce los efectos sistémicos de los betabloqueantes (pp. 2726-2727, 2736-2739)."
        ),
        bioavail="Absorción transcorneal (solución al 0.5%) y absorción sistémica significativa a través de la mucosa nasal sin metabolismo hepático de primer paso (pp. 2726-2727, 2736, 2739).",
        half_life="No especificada en Goodman 14e CH-74 (acción ocular prolongada que permite administración cada 12-24 h).",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Conversión metabólica a dihidrolevobunolol (metabolito activo) y biotransformación hepática tras absorción nasolagrimal.",
        elimination="Excreción renal de fármaco y metabolitos tras absorción sistémica.",
        adult_dosing=(
            "1 a 2 gotas de solución oftálmica al 0.5% en el ojo afectado 1 vez al día "
            "(hasta 1 gota 2 veces al día en glaucoma más grave o no controlado; FDA label "
            "set_id 5ab1efbe-530b-4787-b40a-c7dbf18161e1, 2024-07-24)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste específico en dosis oftálmicas; vigilar bradicardia e hipotensión en insuficiencia renal grave por metabolito activo.",
        hepatic_adj="Vigilar efectos sistémicos de bloqueo β en hepatopatía grave; aplicar oclusión nasolagrimal de 2 min.",
        preg_lact="Precaución en embarazo y lactancia por absorción sistémica nasolagrimal (bradicardia fetal/neonatal e hipoglucemia); preferir oclusión nasolagrimal (pp. 2726-2727, 2739).",
        bib_extra="openFDA label levobunolol (set_id: 5ab1efbe-530b-4787-b40a-c7dbf18161e1, 2024-07-24) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-NAFAZOLINA",
        inn_es="Nafazolina",
        inn_en="Naphazoline",
        dcb_pt="nafazolina",
        synonyms=["Naphcon", "Nafazolina clorhidrato"],
        family_id="FAM-AGONISTAS-ALFA1",
        category="Descongestivo oftálmico - Agonista adrenérgico α (imidazólico)",
        pages="2722, 2726-2727, 2735, 2744, 2752",
        priority="medium",
        indications=[
            "Descongestión conjuntival sintomática (ojo rojo no infeccioso)",
            "Conjuntivitis alérgica (solo o en combinación con antihistamínicos H1)",
        ],
        moa=(
            "Simpaticomimético agonista adrenérgico α tópico (solución al 0.1%) que induce "
            "vasoconstricción conjuntival; puede causar midriasis leve y precipitar glaucoma "
            "de ángulo cerrado en ojos susceptibles, además de absorción sistémica nasolagrimal "
            "(Cuadro 74-7, pp. 2722, 2735)."
        ),
        bioavail="Absorción conjuntival y sistémica por drenaje nasolagrimal sin primer paso hepático (pp. 2726-2727, 2735).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Metabolismo sistémico limitado; puede cruzar la barrera hematoencefálica en lactantes causando depresión del SNC y coma (Cuadro 74-7, p. 2735).",
        elimination="Depuración lagrimal y eliminación sistémica tras absorción nasolagrimal (p. 2728).",
        adult_dosing=(
            "1 a 2 gotas de solución oftálmica en el ojo afectado hasta 4 veces al día "
            "(FDA OTC ophthalmic label set_id 624387a8-ef71-f994-e063-6294a90a8f2a, 2026-12-10)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74; evitar uso crónico.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Usar solo si es estrictamente necesario en embarazo/lactancia; contraindicado en glaucoma de ángulo cerrado y evitar en lactantes por riesgo de depresión del SNC, coma e hipotermia (p. 2735).",
        bib_extra="openFDA ophthalmic monotherapy label naphazoline (set_id: 624387a8-ef71-f994-e063-6294a90a8f2a, 2026-12-10) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-TETRAHIDROZOLINA",
        inn_es="Tetrahidrozolina",
        inn_en="Tetrahydrozoline",
        dcb_pt="tetrizolina",
        synonyms=["Tetrizolina", "Visine", "Tetrahidrozolina clorhidrato"],
        family_id="FAM-AGONISTAS-ALFA1",
        category="Descongestivo oftálmico - Agonista adrenérgico α (imidazólico)",
        pages="2722, 2726-2727, 2735-2736, 2752",
        priority="medium",
        indications=[
            "Descongestión conjuntival sintomática transitoria",
        ],
        moa=(
            "Simpaticomimético imidazólico agonista α-adrenérgico tópico (solución al 0.05%) "
            "que produce vasoconstricción conjuntival; contraindicado en glaucoma de ángulo "
            "cerrado y con riesgo cardiovascular y de depresión del SNC por absorción sistémica "
            "o ingestión accidental en niños (Cuadro 74-7, pp. 2735-2736)."
        ),
        bioavail="Absorción conjuntival y sistémica por vía nasolagrimal (pp. 2726-2727, 2735-2736).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="No detallada en Goodman 14e CH-74; absorción sistémica capaz de inducir efectos cardiovasculares y del SNC en niños <6 años (pp. 2735-2736).",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=(
            "1 a 2 gotas de solución oftálmica al 0.05% en el ojo afectado hasta 4 veces al día "
            "(FDA OTC ophthalmic label set_id 44e95d70-f633-1e4e-e063-6294a90a9f21, 2026-12-21)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Usar con precaución en embarazo y lactancia; seguridad no establecida en recién nacidos ni niños <6 años (Cuadro 74-7, p. 2736).",
        bib_extra="openFDA ophthalmic monotherapy label tetrahydrozoline (set_id: 44e95d70-f633-1e4e-e063-6294a90a9f21, 2026-12-21) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-HIDROXIANFETAMINA",
        inn_es="Hidroxianfetamina",
        inn_en="Hydroxyamphetamine",
        dcb_pt="hidroxianfetamina",
        synonyms=["Hidroxianfetamina bromhidrato", "Paredrine"],
        family_id="FAM-SIMPATICOMIMETICOS-SNC-MIXTOS",
        category="Midriático diagnóstico - Simpaticomimético indirecto oftálmico",
        pages="2723, 2735, 2740",
        priority="low",
        indications=[
            "Diagnóstico diferencial del síndrome de Horner preganglionar vs posganglionar (solución al 1%)",
            "Midriasis diagnóstica en combinación con tropicamida (0.25%)",
        ],
        moa=(
            "Simpaticomimético de acción indirecta que libera noradrenalina desde las terminaciones "
            "simpáticas posganglionares intactas del músculo dilatador del iris: produce midriasis "
            "en síndrome de Horner preganglionar pero carece de respuesta en lesión posganglionar "
            "(Cuadro 74-2, p. 2723; p. 2740)."
        ),
        bioavail="Absorción transcorneal tópica (solución diagnóstica al 1%, pp. 2723, 2740).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="No detallada en Goodman 14e CH-74.",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste especificado en Goodman 14e CH-74 (monoterapia bloqueada en NULL: sin dosis numérica en Goodman ni ficha de monoterapia en openFDA; solo existe combinación fija con tropicamida en DailyMed).",
        hepatic_adj="Sin ajuste especificado en Goodman 14e CH-74.",
        preg_lact="Evitar en embarazo y lactancia salvo indicación diagnóstica indispensable.",
    ),
    # -------------------------------------------------------------------------
    # 5. ANTAGONISTAS MUSCARÍNICOS CICLOPLÉJICOS / MIDRIÁTICOS OFTÁLMICOS (Cuadro 74-7)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-HOMATROPINA",
        inn_es="Homatropina",
        inn_en="Homatropine",
        dcb_pt="homatropina",
        synonyms=["Homatropina bromhidrato", "Isopto Homatropine"],
        family_id="FAM-ANTIMUSCARINICOS",
        category="Midriático y ciclopléjico oftálmico - Antagonista muscarínico",
        pages="2722, 2724, 2735-2736, 2740",
        priority="medium",
        indications=[
            "Cicloplejía y midriasis en uveítis anterior e iritis (previene sinequias posteriores y alivia espasmo ciliar)",
            "Examen oftalmológico midriático",
        ],
        moa=(
            "Antagonista competitivo de receptores colinérgicos muscarínicos M3 en el esfínter "
            "del iris y el músculo ciliar: induce midriasis máxima en 40-60 min (recuperación "
            "1-3 días) y cicloplejía en 30-60 min (recuperación 1-3 días; puede ser incompleta), "
            "de duración intermedia menor que escopolamina y atropina (Cuadro 74-7 y nota a, pp. 2735-2736)."
        ),
        bioavail="Absorción transcorneal tópica (solución al 1%, 2% o 5%); absorción sistémica posible por drenaje nasolagrimal (pp. 2726-2727, 2735-2736).",
        half_life="No especificada en Goodman 14e CH-74 (efecto ocular de 1 a 3 días, p. 2736).",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis hepática parcial de la fracción absorbida sistémicamente.",
        elimination="Depuración ocular local y excreción renal tras absorción nasolagrimal.",
        adult_dosing=(
            "1 gota de solución oftálmica al 1% (midriasis/cicloplejía) o solución al 2% a 5% "
            "(midriasis máxima al 5%; recuperación en 1 a 3 días; Cuadro 74-7 y nota a, pp. 2735-2736)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal especificado para uso oftálmico; vigilar toxicidad anticolinérgica sistémica en ancianos.",
        hepatic_adj="Sin ajuste hepático especificado para uso oftálmico.",
        preg_lact="Usar con precaución en embarazo y lactancia; comprimir saco lagrimal tras instilación para evitar absorción sistémica anticolinérgica (pp. 2726-2727).",
    ),
    _drug(
        did="DRG-CICLOPENTOLATO",
        inn_es="Ciclopentolato",
        inn_en="Cyclopentolate",
        dcb_pt="ciclopentolato",
        synonyms=["Cyclogyl", "Ciclopentolato clorhidrato"],
        family_id="FAM-ANTIMUSCARINICOS",
        category="Midriático y ciclopléjico oftálmico - Antagonista muscarínico",
        pages="2722, 2724, 2735-2736, 2740",
        priority="high",
        indications=[
            "Cicloplejía y midriasis para refracción y examen de fondo de ojo (solo o con fenilefrina)",
            "Uveítis anterior (prevención de sinequias posteriores y alivio del espasmo del músculo ciliar)",
        ],
        moa=(
            "Antagonista muscarínico M3 tópico de acción intermedia que paraliza el esfínter "
            "pupilar y el músculo ciliar: alcanza midriasis máxima en 30-60 min (recuperación "
            "~1 día) y cicloplejía máxima en 25-75 min (recuperación 6 h a 1 día) (Cuadro 74-7 y nota a, pp. 2735-2736, 2740)."
        ),
        bioavail="Absorción transcorneal tópica (soluciones al 0.5%, 1% y 2%); absorción nasolagrimal capaz de causar toxicidad anticolinérgica del SNC (pp. 2726-2727, 2735-2736).",
        half_life="No especificada en Goodman 14e CH-74 (recuperación ocular en 6 h a 1 día, p. 2736).",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis éster plasmática y hepática de la fracción absorbida sistémicamente.",
        elimination="Depuración lagrimal y drenaje nasolagrimal con eliminación urinaria de metabolitos.",
        adult_dosing=(
            "1 gota de solución oftálmica al 0.5% o 1% (también disponible al 2%; midriasis máxima "
            "en 30-60 min, cicloplejía máxima en 25-75 min, recuperación en 6 h a 1 día; "
            "Cuadro 74-7 y nota a, pp. 2735-2736)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal especificado; vigilar delirio anticolinérgico en ancianos o niños pequeños.",
        hepatic_adj="Sin ajuste hepático especificado.",
        preg_lact="Precaución en embarazo y lactancia; comprimir el saco nasolagrimal 2-3 min tras la instilación para limitar la absorción sistémica (pp. 2726-2727).",
    ),
    _drug(
        did="DRG-TROPICAMIDA",
        inn_es="Tropicamida",
        inn_en="Tropicamide",
        dcb_pt="tropicamida",
        synonyms=["Mydriacyl"],
        family_id="FAM-ANTIMUSCARINICOS",
        category="Midriático y ciclopléjico diagnóstico de acción corta - Antagonista muscarínico",
        pages="2722, 2724, 2735-2736, 2740-2741",
        priority="high",
        indications=[
            "Midriasis y cicloplejía diagnóstica de consultorio (sola o con fenilefrina 2.5% o hidroxianfetamina)",
            "Uveítis anterior leve",
        ],
        moa=(
            "Antagonista colinérgico muscarínico M3 de acción corta preferido para exámenes en "
            "consultorio: induce midriasis máxima en 20-40 min y cicloplejía máxima en 30 min "
            "(óptima al 1%), con recuperación completa en ~6 h (Cuadro 74-7 y nota a, pp. 2735-2736)."
        ),
        bioavail="Absorción transcorneal tópica (solución al 0.5% y 1%); mínima absorción sistémica con oclusión nasolagrimal (pp. 2726-2727, 2735-2736).",
        half_life="No especificada en Goodman 14e CH-74 (recuperación ocular en ~6 h, p. 2736).",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Biotransformación hepática de la pequeña fracción absorbida vía nasolagrimal.",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=(
            "1 gota de solución oftálmica al 0.5% o 1% (cicloplejía máxima al 1%; midriasis máxima "
            "en 20-40 min, recuperación en 6 h; Cuadro 74-7 y nota a, pp. 2735-2736)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal especificado para uso diagnóstico oftálmico.",
        hepatic_adj="Sin ajuste hepático especificado para uso diagnóstico oftálmico.",
        preg_lact="Precaución en embarazo y lactancia; oclusión nasolagrimal tras instilación para minimizar absorción sistémica (pp. 2726-2727).",
    ),
    # -------------------------------------------------------------------------
    # 6. GLUCOCORTICOIDES OFTÁLMICOS (Cuadros 74-11 y 74-12, pp. 2728, 2742-2744)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-DIFLUPREDNATO",
        inn_es="Difluprednato",
        inn_en="Difluprednate",
        dcb_pt="difluprednato",
        synonyms=["Durezol"],
        family_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        category="Antiinflamatorio oftálmico - Glucocorticoide tópico potente",
        pages="2742, 2744",
        priority="high",
        indications=[
            "Dolor e inflamación ocular posoperatoria",
            "Uveítis anterior endógena",
        ],
        moa=(
            "Glucocorticoide sintético difluorado de alta potencia formulado en emulsión oftálmica "
            "al 0.05%; suprime citocinas proinflamatorias y edema en el segmento anterior "
            "(Cuadro 74-11, pp. 2742, 2744)."
        ),
        bioavail="Emulsión oftálmica al 0.05% con alta penetración corneal y conversión rápida por esterasas oculares a metabolito activo.",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Desesterificación ocular rápida a difluoroprednisolona butirato (DFB) activo.",
        elimination="Depuración ocular local y eliminación sistémica mínima.",
        adult_dosing=(
            "1 gota de emulsión oftálmica al 0.05% en el saco conjuntival 4 veces al día por "
            "2 semanas (iniciando 24 h poscirugía), luego 2 veces al día por 1 semana y descenso "
            "gradual según respuesta (FDA label set_id 054ca798-454a-41cc-9d08-97bb8bef5620, 2025-02-08)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Usar solo si el beneficio supera el riesgo fetal; monitorizar PIO por alto potencial hipertensivo ocular y cataratogénico (p. 2744).",
        bib_extra="openFDA label difluprednate (set_id: 054ca798-454a-41cc-9d08-97bb8bef5620, 2025-02-08) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-FLUOROMETOLONA",
        inn_es="Fluorometolona",
        inn_en="Fluorometholone",
        dcb_pt="fluorometolona",
        synonyms=["FML", "Flarex", "FML Forte", "Fluorometolona acetato"],
        family_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        category="Antiinflamatorio oftálmico - Glucocorticoide tópico",
        pages="2742, 2744",
        priority="high",
        indications=[
            "Conjuntivitis alérgica y conjuntivitis papilar gigante",
            "Queratoconjuntivitis primaveral, queratitis, quemaduras oculares, uveítis e inflamación posoperatoria",
        ],
        moa=(
            "Glucocorticoide sintético tópico (suspensión al 0.1% y 0.25%, pomada al 0.1%) que "
            "inhibe la inflamación de la conjuntiva, la córnea y el segmento anterior con menor "
            "tendencia relativa a elevar la PIO que dexametasona, aunque mantiene riesgo "
            "esteroideo (Cuadro 74-11, pp. 2742, 2744)."
        ),
        bioavail="Absorción corneal tópica (suspensión 0.1%-0.25% o pomada 0.1%); baja exposición sistémica (p. 2742).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Metabolismo ocular y hepático rápido de la fracción absorbida.",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=(
            "1 gota de suspensión oftálmica al 0.1% (o 0.25%; agitar bien) en el saco conjuntival "
            "2 a 4 veces al día (puede aumentarse a 1 gota cada 4 h en las primeras 24-48 h; "
            "FDA label set_id af59c420-789d-4c05-b3fc-c3f855bcac24, 2023-12-01)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Evitar uso prolongado en embarazo salvo necesidad clínica; controlar PIO en tratamientos >10 días (p. 2744).",
        bib_extra="openFDA label fluorometholone (set_id: af59c420-789d-4c05-b3fc-c3f855bcac24, 2023-12-01) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-LOTEPREDNOL",
        inn_es="Etabonato de loteprednol",
        inn_en="Loteprednol etabonate",
        dcb_pt="etabonato de loteprednol",
        synonyms=["Loteprednol", "Lotemax", "Alrex"],
        family_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        category="Antiinflamatorio oftálmico - Glucocorticoide éster de inactivación ocular",
        pages="2728, 2730, 2742, 2744",
        priority="high",
        indications=[
            "Conjuntivitis alérgica, conjuntivitis papilar gigante, ciclitis, iritis y queratitis",
            "Dolor e inflamación ocular posoperatoria (solo o en combinación con tobramicina)",
        ],
        moa=(
            "Análogo éster de la prednisolona diseñado para inactivación metabólica rápida por "
            "esterasas dentro del ojo, lo que limita sus efectos sistémicos y reduce —sin "
            "eliminarlo— el riesgo de hipertensión ocular inducida por esteroides (pp. 2728, 2742, 2744)."
        ),
        bioavail="Absorción corneal tópica (suspensión 0.2%-0.5%, gel 0.38%-0.5%, pomada 0.5%) con exposición sistémica mínima por inactivación local (pp. 2728, 2742).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Inactivación metabólica rápida por esterasas intraoculares a metabolitos carboxílicos inactivos (p. 2728).",
        elimination="Depuración ocular local y eliminación mínima tras biotransformación (p. 2728).",
        adult_dosing=(
            "1 a 2 gotas de suspensión oftálmica al 0.5% (agitar vigorosamente) en el saco "
            "conjuntival 4 veces al día (hasta 1 gota cada hora la primera semana si es necesario; "
            "FDA label set_id 08a091a8-748f-acc4-e063-6394a90af4bc, 2023-10-26)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Valorar relación riesgo-beneficio en embarazo y lactancia; monitorizar PIO si se utiliza más de 10 días (p. 2744).",
        bib_extra="openFDA label loteprednol etabonate (set_id: 08a091a8-748f-acc4-e063-6394a90af4bc, 2023-10-26) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-FLUOCINOLONA",
        inn_es="Acetónido de fluocinolona",
        inn_en="Fluocinolone acetonide",
        dcb_pt="acetonida de fluocinolona",
        synonyms=["Fluocinolona", "Iluvien", "Retisert", "Yutiq"],
        family_id="FAM-CORTICOESTEROIDES-OFTALMICOS",
        category="Antiinflamatorio intravítreo - Implante de glucocorticoide ocular",
        pages="2743-2744",
        priority="medium",
        indications=[
            "Edema macular diabético en pacientes tratados previamente con corticoides sin elevación clínicamente significativa de la PIO (implante intravítreo de 0.18 mg)",
            "Uveítis crónica no infecciosa del segmento posterior (implante intravítreo de 0.59 mg)",
        ],
        moa=(
            "Glucocorticoide potente administrado en implante intravítreo de liberación sostenida "
            "para control prolongado de la inflamación del segmento posterior y el edema macular "
            "(Cuadro 74-12, pp. 2743-2744)."
        ),
        bioavail="Liberación intravítrea local sostenida directa al segmento posterior, evitando barreras hematooculares (Cuadros 74-3 y 74-12, pp. 2726, 2743).",
        half_life="No especificada en Goodman 14e CH-74 (liberación sostenida durante meses/años según implante).",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Exposición sistémica insignificante; metabolismo hepático de trazas que alcanzan circulación general.",
        elimination="Depuración intraocular lenta del implante de liberación sostenida.",
        adult_dosing=(
            "Implante oftálmico intravítreo de 0.18 mg (edema macular diabético sin elevación "
            "clínicamente significativa previa de PIO por corticoides) o implante intravítreo de "
            "0.59 mg (uveítis crónica no infecciosa del segmento posterior; Cuadro 74-12, p. 2743)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal requerido por vía intravítrea.",
        hepatic_adj="Sin ajuste hepático requerido por vía intravítrea.",
        preg_lact="Evitar en embarazo salvo necesidad clínica clara; alto riesgo ocular de cataratas subcapsulares posteriores, hipertensión ocular/glaucoma e infección intraocular (p. 2744).",
    ),
    # -------------------------------------------------------------------------
    # 7. AINEs OFTÁLMICOS EXCLUSIVOS (p. 2744)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-BROMFENACO",
        inn_es="Bromfenaco",
        inn_en="Bromfenac",
        dcb_pt="bromfenaco",
        synonyms=["Prolensa", "BromSite", "Bromfenaco sódico"],
        family_id="FAM-NSAID-ACETICOS",
        category="Antiinflamatorio oftálmico - AINE tópico derivado del ácido acético",
        pages="2744",
        priority="medium",
        indications=[
            "Dolor e inflamación posoperatoria tras cirugía de cataratas",
        ],
        moa=(
            "Antiinflamatorio no esteroideo (inhibidor de ciclooxigenasas COX-1/COX-2) de uso "
            "oftálmico tópico que suprime la síntesis ocular de prostaglandinas inflamatorias "
            "posquirúrgicas (p. 2744; cap. 42)."
        ),
        bioavail="Absorción corneal tópica con exposición sistémica muy baja (p. 2744).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Metabolismo hepático (CYP2C9) y conjugación de la fracción mínima absorbida.",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=(
            "1 gota de solución oftálmica en el ojo afectado 1 vez al día (o 2 veces/día en "
            "formulación al 0.075%) comenzando 1 día antes de la cirugía de cataratas, el día "
            "quirúrgico y durante los primeros 14 días posoperatorios (FDA label set_id "
            "08a0591e-6cb3-30ce-e063-6394a90a33fb, 2023-10-26)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado para uso oftálmico de corta duración.",
        hepatic_adj="Sin ajuste hepático especificado para uso oftálmico de corta duración.",
        preg_lact="Evitar en el tercer trimestre del embarazo por precaución de clase AINE (cierre prematuro del conducto arterioso); vigilar córnea en ojo seco grave o enfermedad autoinmune por riesgo de melting/perforación corneal (p. 2744).",
        bib_extra="openFDA label bromfenac (set_id: 08a0591e-6cb3-30ce-e063-6394a90a33fb, 2023-10-26) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-NEPAFENACO",
        inn_es="Nepafenaco",
        inn_en="Nepafenac",
        dcb_pt="nepafenaco",
        synonyms=["Ilevro", "Nevanac"],
        family_id="FAM-NSAID-ACETICOS",
        category="Antiinflamatorio oftálmico - Profármaco AINE tópico",
        pages="2744",
        priority="medium",
        indications=[
            "Dolor e inflamación posoperatoria tras cirugía de cataratas",
        ],
        moa=(
            "Profármaco AINE oftálmico tópico que penetra rápidamente la córnea y es hidrolizado "
            "por hidrolasas intraoculares a amfenaco, potente inhibidor de COX-1/COX-2 que "
            "reduce el dolor y la inflamación posquirúrgica (p. 2744; cap. 42)."
        ),
        bioavail="Rápida penetración transcorneal en suspensión oftálmica (0.1% o 0.3%) con conversión intraocular a amfenaco.",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis intraocular a amfenaco activo; metabolismo hepático de la fracción sistémica mínima.",
        elimination="Depuración ocular local y eliminación urinaria de metabolitos tras absorción sistémica.",
        adult_dosing=(
            "1 gota de suspensión oftálmica al 0.3% 1 vez al día (más 1 gota adicional 30-120 min "
            "antes de la cirugía) —o 1 gota al 0.1% 3 veces al día— desde 1 día antes de la cirugía "
            "de cataratas hasta 14 días posoperatorios (FDA label Ilevro set_id "
            "10f411d3-a81e-074a-e063-6294a90ab547, 2026-04-01)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal especificado para uso oftálmico posquirúrgico.",
        hepatic_adj="Sin ajuste hepático especificado para uso oftálmico posquirúrgico.",
        preg_lact="Evitar en el tercer trimestre del embarazo por precaución de clase AINE; vigilar queratólisis/perforación estéril corneal en ancianos con ojo seco o autoinmunidad (p. 2744).",
        bib_extra="openFDA label Ilevro/nepafenac (set_id: 10f411d3-a81e-074a-e063-6294a90ab547, 2026-04-01) solo para dosis adulta NULL en Goodman",
    ),
    # -------------------------------------------------------------------------
    # 8. ANTIALÉRGICOS OFTÁLMICOS AUSENTES DE CH-43/CH-44 (p. 2744)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-LODOXAMIDA",
        inn_es="Lodoxamida",
        inn_en="Lodoxamide",
        dcb_pt="lodoxamida",
        synonyms=["Lodoxamida trometamina", "Alomide"],
        family_id="FAM-CROMONAS",
        category="Antialérgico oftálmico - Estabilizador de mastocitos",
        pages="2744",
        priority="low",
        indications=[
            "Conjuntivitis primaveral (queratoconjuntivitis vernal)",
            "Queratitis y estados inflamatorios alérgicos oculares",
        ],
        moa=(
            "Estabilizador de mastocitos formulado como lodoxamida trometamina para uso "
            "oftálmico que inhibe la desgranulación de mastocitos y la liberación de histamina "
            "y mediadores inflamatorios en la superficie ocular (p. 2744)."
        ),
        bioavail="Aplicación oftálmica tópica con absorción sistémica mínima (p. 2744).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="No detallada en Goodman 14e CH-74.",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74 (bloqueada explícitamente en NULL: sin pauta numérica en Goodman, HTTP 404 en openFDA y 0 registros en DailyMed).",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Sin datos clínicos en Goodman 14e CH-74.",
    ),
    _drug(
        did="DRG-ANTAZOLINA",
        inn_es="Antazolina",
        inn_en="Antazoline",
        dcb_pt="antazolina",
        synonyms=["Antazolina fosfato"],
        family_id="FAM-ANTAGONISTAS-H1-PRIMERA-GEN",
        category="Antialérgico oftálmico - Antagonista H1 (no disponible en EE. UU.)",
        pages="2744",
        priority="low",
        indications=[
            "Conjuntivitis alérgica (formulada en combinación con nafazolina; no disponible en EE. UU.)",
        ],
        moa=(
            "Antagonista de los receptores H1 de histamina de primera generación utilizado por "
            "vía oftálmica tópica en combinación con el vasoconstrictor nafazolina para alivio "
            "de la conjuntivitis alérgica (p. 2744; cap. 43)."
        ),
        bioavail="Aplicación oftálmica tópica (no disponible en EE. UU., p. 2744).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="No detallada en Goodman 14e CH-74.",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74 (bloqueada explícitamente en NULL: no disponible en EE. UU., sin dosis numérica en Goodman ni ficha oftálmica en openFDA/DailyMed).",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Sin datos clínicos en Goodman 14e CH-74.",
    ),
    # -------------------------------------------------------------------------
    # 9. INMUNOMODULADOR DE OJO SECO Y CÓRNEA NEUROTRÓFICA (pp. 2745, 2752-2753)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-LIFITEGRAST",
        inn_es="Lifitegrast",
        inn_en="Lifitegrast",
        dcb_pt="lifitegraste",
        synonyms=["Xiidra"],
        family_id="FAM-INHIBIDORES-LFA1-OCULARES",
        category="Inmunomodulador oftálmico - Inhibidor de la integrina LFA-1",
        pages="2745, 2752-2753",
        priority="medium",
        indications=[
            "Enfermedad de ojo seco crónico (signos y síntomas de queratoconjuntivitis seca inflamatoria)",
        ],
        moa=(
            "Antagonista de molécula pequeña que bloquea la unión de la integrina LFA-1 a "
            "ICAM-1, regulando a la baja la activación y migración de linfocitos T en la "
            "superficie ocular y la glándula lagrimal (Cuadro 74-13, p. 2745)."
        ),
        bioavail="Solución oftálmica al 5% en goteros monodosis sin conservadores; exposición sistémica muy baja (p. 2745).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Metabolismo sistémico mínimo debido a exposición plasmática casi indetectable.",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=(
            "1 gota de solución oftálmica al 5% (monodosis sin conservadores) en cada ojo "
            "2 veces al día (aproximadamente cada 12 horas; retirar lentes de contacto y reinsertar "
            "tras 15 min; FDA label Xiidra set_id 1a914080-a3c0-44be-b601-0ae3160e77eb, 2024-11-21)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal requerido debido a absorción sistémica insignificante.",
        hepatic_adj="Sin ajuste hepático requerido debido a absorción sistémica insignificante.",
        preg_lact="Exposición sistémica ocular mínima; valorar beneficio clínico en embarazo y lactancia.",
        bib_extra="openFDA label Xiidra/lifitegrast (set_id: 1a914080-a3c0-44be-b601-0ae3160e77eb, 2024-11-21) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-CENEGERMIN",
        inn_es="Cenegermin",
        inn_en="Cenegermin",
        dcb_pt="cenegermina",
        synonyms=["Oxervate", "Cenegermin-bkbj", "rhNGF"],
        family_id=None,
        category="Biológico oftálmico - Factor de crecimiento nervioso humano recombinante (rhNGF)",
        pages="2753",
        priority="low",
        indications=[
            "Queratopatía neurotrófica (defectos epiteliales corneales que no cicatrizan)",
        ],
        moa=(
            "Factor de crecimiento nervioso humano recombinante (rhNGF) tópico que restablece "
            "el soporte trófico corneal y estimula la proliferación, migración y adhesión del "
            "epitelio corneal en la queratopatía neurotrófica (p. 2753)."
        ),
        bioavail="Colirio oftálmico local de acción en superficie corneal; absorción sistémica insignificante (p. 2753).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Degradación peptídica local por proteasas tisulares y lagrimales (p. 2728).",
        elimination="Depuración lagrimal local.",
        adult_dosing=(
            "1 gota de solución oftálmica (20 mcg/mL) en el ojo afectado 6 veces al día a "
            "intervalos de 2 horas durante 8 semanas (separar al menos 15 min de otros colirios; "
            "FDA label Oxervate set_id 89e4bfec-d710-40ed-8885-5d13ba46b1cd, 2026-10-11)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal requerido (acción proteica local sin exposición sistémica relevante).",
        hepatic_adj="Sin ajuste hepático requerido.",
        preg_lact="Datos insuficientes en embarazo y lactancia; valorar necesidad clínica por exposición sistémica mínima.",
        bib_extra="openFDA label Oxervate/cenegermin-bkbj (set_id: 89e4bfec-d710-40ed-8885-5d13ba46b1cd, 2026-10-11) solo para dosis adulta NULL en Goodman",
    ),
    # -------------------------------------------------------------------------
    # 10. ANTIINFECCIOSOS EXCLUSIVAMENTE OFTÁLMICOS (Cuadros 74-4, 74-6, pp. 2729-2733)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-BESIFLOXACINA",
        inn_es="Besifloxacina",
        inn_en="Besifloxacin",
        dcb_pt="besifloxacino",
        synonyms=["Besivance", "Besifloxacino"],
        family_id="FAM-FLUOROQUINOLONAS",
        category="Antibacteriano oftálmico - Fluoroquinolona exclusivamente tópica",
        pages="2729-2730",
        priority="high",
        indications=[
            "Conjuntivitis bacteriana",
            "Queratitis bacteriana",
        ],
        moa=(
            "Fluoroquinolona de uso exclusivamente oftálmico (suspensión al 0.6%) que inhibe la "
            "DNA girasa y la topoisomerasa IV bacterianas con actividad bactericida frente a "
            "patógenos oculares grampositivos y gramnegativos (Cuadro 74-4, p. 2729; cap. 57)."
        ),
        bioavail="Suspensión oftálmica al 0.6% de retención prolongada en superficie ocular; exposición sistémica muy baja (p. 2729).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Metabolismo sistémico mínimo por exposición plasmática insignificante.",
        elimination="Depuración lagrimal y drenaje nasolagrimal (p. 2728).",
        adult_dosing=(
            "1 gota de suspensión oftálmica al 0.6% (invertir frasco cerrado y agitar una vez "
            "antes de usar) en el ojo afectado 3 veces al día, separadas entre 4 y 12 horas, "
            "durante 7 días (FDA label Besivance set_id 80bf4981-4f86-4d25-83a5-7d5dfe0b22e0, 2026-07-23)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal requerido para uso oftálmico tópico.",
        hepatic_adj="Sin ajuste hepático requerido para uso oftálmico tópico.",
        preg_lact="Exposición sistémica ocular mínima; valorar beneficio frente a riesgo en embarazo y lactancia.",
        bib_extra="openFDA label Besivance/besifloxacin (set_id: 80bf4981-4f86-4d25-83a5-7d5dfe0b22e0, 2026-07-23) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-NATAMICINA",
        inn_es="Natamicina",
        inn_en="Natamycin",
        dcb_pt="natamicina",
        synonyms=["Natacyn", "Pimaricina"],
        family_id="FAM-ANTIFUNGICOS-POLIENOS-ALILAMINAS",
        category="Antimicótico oftálmico - Polieno tópico",
        pages="2732-2733",
        priority="high",
        indications=[
            "Queratitis micótica (único antimicótico oftálmico comercial aprobado por FDA)",
            "Blefaritis y conjuntivitis por hongos filamentosos y levaduras",
        ],
        moa=(
            "Antimicótico polieno tetraénico que se une al ergosterol de la membrana celular "
            "fúngica alterando su permeabilidad; único preparado comercial etiquetado para uso "
            "oftálmico (suspensión tópica al 5%; pp. 2732-2733; cap. 61)."
        ),
        bioavail="Escasa penetración intraocular; actúa primariamente en epitelio y estroma corneal superficial, requiriendo con frecuencia complemento sistémico en infecciones profundas (pp. 2732-2733).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="No detallada en Goodman 14e CH-74 (absorción sistémica negligible).",
        elimination="Depuración lagrimal local.",
        adult_dosing=(
            "1 gota de suspensión oftálmica al 5% (agitar bien) en el saco conjuntival cada 1 a "
            "2 horas inicialmente en queratitis fúngica, reduciendo a 1 gota 6 a 8 veces al día "
            "tras 3-4 días durante 14 a 21 días (FDA label Natacyn set_id "
            "20ede08c-0d39-dc65-e063-6394a90aa3e0, 2025-10-30)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal requerido (acción tópica sin absorción sistémica significativa).",
        hepatic_adj="Sin ajuste hepático requerido.",
        preg_lact="Absorción sistémica mínima; usar si la gravedad de la queratitis micótica lo justifica.",
        bib_extra="openFDA label Natacyn/natamycin (set_id: 20ede08c-0d39-dc65-e063-6394a90aa3e0, 2025-10-30) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-PROPAMIDINA",
        inn_es="Propamidina",
        inn_en="Propamidine",
        dcb_pt="propamidina",
        synonyms=["Isetionato de propamidina", "Brolene"],
        family_id=None,
        category="Antiprotozoario oftálmico - Diamidina aromática (no disponible en EE. UU.)",
        pages="2733-2734",
        priority="low",
        indications=[
            "Queratitis por Acanthamoeba (en combinación con polihexametileno biguanida o clorhexidina; no disponible comercialmente en EE. UU.)",
        ],
        moa=(
            "Diamidina aromática (isetionato de propamidina en solución acuosa o pomada tópica) "
            "activa frente a trofozoítos de Acanthamoeba en queratitis resistente asociada a "
            "lentes de contacto; el tratamiento suele requerir varios meses (pp. 2733-2734)."
        ),
        bioavail="Aplicación oftálmica tópica (no disponible comercialmente en EE. UU., p. 2733).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="No detallada en Goodman 14e CH-74.",
        elimination="Depuración lagrimal local.",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste especificado en Goodman 14e CH-74 (bloqueada explícitamente en NULL: no comercializada en EE. UU., sin dosis numérica en Goodman, HTTP 404 en openFDA y 0 registros en DailyMed).",
        hepatic_adj="Sin ajuste especificado en Goodman 14e CH-74.",
        preg_lact="Sin datos clínicos en Goodman 14e CH-74.",
    ),
    # -------------------------------------------------------------------------
    # 11. ANTAGONISTAS DE VEGF, TERAPIA FOTODINÁMICA Y VITREÓLISIS (Cuadro 74-15)
    # -------------------------------------------------------------------------
    _drug(
        did="DRG-VERTEPORFINA",
        inn_es="Verteporfina",
        inn_en="Verteporfin",
        dcb_pt="verteporfina",
        synonyms=["Visudyne"],
        family_id="FAM-TERAPIA-FOTODINAMICA-OCULAR",
        category="Oftalmología retiniana - Fotosensibilizador para terapia fotodinámica",
        pages="2751",
        priority="medium",
        indications=[
            "Degeneración macular asociada a la edad (AMD) exudativa con neovascularización coroidea predominantemente clásica",
            "Neovascularización coroidea clásica por miopía patológica o síndrome de histoplasmosis ocular",
        ],
        moa=(
            "Derivado porfirínico administrado por perfusión IV que se acumula en la "
            "neovascularización coroidea y se activa mediante láser frío no térmico en presencia "
            "de O2, generando radicales libres que producen daño endotelial, activación plaquetaria, "
            "trombosis y oclusión vascular selectiva (Cuadro 74-15, p. 2751)."
        ),
        bioavail="Administración intravenosa (100% sistémica; solución reconstituida 2 mg/mL, Cuadro 74-15, p. 2751).",
        half_life="5 a 6 h (p. 2751).",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Hidrólisis hepática y plasmática limitada a metabolito diácido; eliminación predominante inalterada en bilis/heces (p. 2751).",
        elimination="Se elimina sobre todo en las heces (excreción biliar, p. 2751).",
        adult_dosing=(
            "6 mg/m² de superficie corporal en perfusión intravenosa (reconstituida a 2 mg/mL y "
            "diluida en dextrosa al 5%), seguida de activación con láser frío no térmico "
            "(FDA label Visudyne set_id 2f0a34ce-3c57-4ac8-b28e-512be807272f, 2023-02-24)."
        ),
        dosing_source="FDA label",
        renal_adj="Sin ajuste renal específico (eliminación predominante fecal/biliar, p. 2751).",
        hepatic_adj="Precaución en insuficiencia hepática moderada a grave u obstrucción biliar por eliminación predominantemente fecal y fotosensibilización prolongada (p. 2751).",
        preg_lact="Evitar en embarazo salvo necesidad crítica; fotoprotección estricta de piel y ojos durante 5 días tras la infusión (p. 2751).",
        bib_extra="openFDA label Visudyne/verteporfin (set_id: 2f0a34ce-3c57-4ac8-b28e-512be807272f, 2023-02-24) solo para dosis adulta NULL en Goodman",
    ),
    _drug(
        did="DRG-PEGAPTANIB",
        inn_es="Pegaptanib",
        inn_en="Pegaptanib",
        dcb_pt="pegaptanibe",
        synonyms=["Macugen", "Pegaptanib sódico"],
        family_id="FAM-ANTAGONISTAS-VEGF-OCULARES",
        category="Antiangiogénico intravítreo - Aptámero antagonista selectivo de VEGF165",
        pages="2751",
        priority="low",
        indications=[
            "Degeneración macular asociada a la edad (AMD) neovascular (húmeda)",
        ],
        moa=(
            "Antagonista selectivo (aptámero pegilado) que inhibe la unión de la isoforma "
            "VEGF165 a los receptores del VEGF, reduciendo la angiogénesis, la permeabilidad "
            "vascular y la inflamación coroidea (Cuadro 74-15, p. 2751)."
        ),
        bioavail="Inyección intravítrea directa (evita barreras hematooculares; absorción sistémica lenta desde el vítreo, pp. 2726, 2751).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="No especificada en Goodman 14e CH-74.",
        metabolism="Metabolismo por endonucleasas y exonucleasas tras depuración vítrea.",
        elimination="Depuración ocular lenta hacia circulación sistémica y excreción urinaria.",
        adult_dosing=(
            "0.3 mg (0.3 mg/0.09 mL) mediante inyección intravítrea en el ojo a tratar una vez "
            "cada 6 semanas (Cuadro 74-15 y texto, p. 2751)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal especificado en Goodman 14e CH-74 para dosis intravítrea de 0.3 mg.",
        hepatic_adj="Sin ajuste hepático especificado en Goodman 14e CH-74.",
        preg_lact="Evitar en embarazo salvo necesidad clínica; vigilar PIO, endoftalmitis y reacciones raras de anafilaxia o anafilactoides tras la inyección (p. 2751).",
    ),
    _drug(
        did="DRG-AFLIBERCEPT",
        inn_es="Aflibercept",
        inn_en="Aflibercept",
        dcb_pt="aflibercepte",
        synonyms=["Eylea", "Enzeevu", "Yesafili"],
        family_id="FAM-ANTAGONISTAS-VEGF-OCULARES",
        category="Antiangiogénico intravítreo - Receptor señuelo recombinante de VEGF-A",
        pages="2725, 2751-2752",
        priority="high",
        indications=[
            "Degeneración macular asociada a la edad (AMD) neovascular (húmeda)",
            "Edema macular diabético (EMD) y retinopatía diabética en pacientes con EMD",
            "Edema macular tras oclusión de la vena retiniana",
        ],
        moa=(
            "Proteína de fusión recombinante compuesta por dominios de los receptores humanos "
            "VEGF 1 y 2 acoplados a Fc de IgG1 que actúa como receptor señuelo soluble para "
            "VEGF-A, bloqueando la neovascularización coroidea y la exudación macular "
            "(Cuadro 74-15, pp. 2751-2752)."
        ),
        bioavail="Inyección intravítrea directa (2 mg/0.05 mL); absorción sistémica baja y lenta desde el humor vítreo (pp. 2726, 2751-2752).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="Se une con alta afinidad a VEGF-A circulante e intraocular (p. 2751).",
        metabolism="Catabolismo proteico y eliminación mediada por unión al ligando VEGF.",
        elimination="Depuración vítrea lenta y degradación proteolítica sistémica.",
        adult_dosing=(
            "2 mg (2 mg/0.05 mL) mediante inyección intravítrea una vez al mes durante 3 a 5 "
            "meses, seguido de 2 mg una vez cada 8 semanas (Cuadro 74-15 y texto, pp. 2751-2752)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal requerido para administración intravítrea.",
        hepatic_adj="Sin ajuste hepático requerido para administración intravítrea.",
        preg_lact="Evitar en embarazo por riesgo teórico antiangiogénico embrionario; contraindicado si existe infección o inflamación ocular activa (p. 2752).",
    ),
    _drug(
        did="DRG-RANIBIZUMAB",
        inn_es="Ranibizumab",
        inn_en="Ranibizumab",
        dcb_pt="ranibizumabe",
        synonyms=["Lucentis", "Cimerli", "Byooviz"],
        family_id="FAM-ANTAGONISTAS-VEGF-OCULARES",
        category="Antiangiogénico intravítreo - Fragmento Fab monoclonal anti-VEGF-A",
        pages="2725, 2751-2752",
        priority="high",
        indications=[
            "Degeneración macular asociada a la edad (AMD) neovascular (húmeda)",
            "Edema macular diabético (EMD) y retinopatía diabética en pacientes con EMD",
        ],
        moa=(
            "Variante del anticuerpo monoclonal bevacizumab compuesta por un fragmento Fab con "
            "maduración de afinidad frente a VEGF-A que inhibe la proliferación neovascular "
            "coroidea y la hiperpermeabilidad retiniana (Cuadro 74-15, pp. 2751-2752)."
        ),
        bioavail="Inyección intravítrea directa (0.3 mg/0.05 mL; también 0.5 mg en etiquetas AMD); eliminación sistémica rápida del fragmento Fab sin dominio Fc (pp. 2726, 2751-2752).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="Unión de alta afinidad a VEGF-A (pp. 2751-2752).",
        metabolism="Degradación proteolítica tras depuración desde la cavidad vítrea.",
        elimination="Depuración vítrea y catabolismo proteico.",
        adult_dosing=(
            "0.3 mg (0.3 mg/0.05 mL) mediante inyección intravítrea una vez al mes como "
            "tratamiento de mantenimiento (Cuadro 74-15 y texto, pp. 2751-2752)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal requerido para administración intravítrea.",
        hepatic_adj="Sin ajuste hepático requerido para administración intravítrea.",
        preg_lact="Evitar en embarazo salvo necesidad crítica; se ha asociado a riesgo de accidentes vasculares cerebrales y eventos tromboembólicos arteriales (p. 2752).",
    ),
    _drug(
        did="DRG-BROLUCIZUMAB",
        inn_es="Brolucizumab",
        inn_en="Brolucizumab",
        dcb_pt="brolucizumabe",
        synonyms=["Beovu", "Brolucizumab-dbll"],
        family_id="FAM-ANTAGONISTAS-VEGF-OCULARES",
        category="Antiangiogénico intravítreo - Fragmento scFv monoclonal anti-VEGF-A",
        pages="2751-2752",
        priority="medium",
        indications=[
            "Degeneración macular asociada a la edad (AMD) neovascular (húmeda)",
            "Edema macular diabético (EMD) y retinopatía diabética con EMD",
        ],
        moa=(
            "Fragmento de anticuerpo de cadena única (scFv) de bajo peso molecular dirigido "
            "contra VEGF-A que permite mayor concentración molar y menor frecuencia de "
            "dosificación con eficacia no inferior a aflibercept, pero con mayor incidencia "
            "de uveítis e inflamación intraocular grave (Cuadro 74-15, pp. 2751-2752)."
        ),
        bioavail="Inyección intravítrea directa (6 mg/0.05 mL); menor tamaño molecular que favorece penetración retiniana y mayor duración (pp. 2751-2752).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="Unión de alta afinidad a VEGF-A.",
        metabolism="Catabolismo proteico tras depuración intravítrea.",
        elimination="Depuración ocular lenta y degradación proteolítica.",
        adult_dosing=(
            "6 mg (6 mg/0.05 mL) mediante inyección intravítrea (Cuadro 74-15 y texto, pp. 2751-2752)."
        ),
        dosing_source="Goodman 14e",
        renal_adj="Sin ajuste renal requerido para administración intravítrea.",
        hepatic_adj="Sin ajuste hepático requerido para administración intravítrea.",
        preg_lact="Evitar en embarazo; vigilar estrechamente inflamación intraocular/uveítis y vasculitis retiniana grave (pp. 2751-2752).",
    ),
    _drug(
        did="DRG-OCRIPLASMINA",
        inn_es="Ocriplasmina",
        inn_en="Ocriplasmin",
        dcb_pt="ocriplasmina",
        synonyms=["Jetrea", "Microplasmina recombinante"],
        family_id=None,
        category="Vitreolítico intravítreo - Enzima proteolítica recombinante",
        pages="2725, 2752",
        priority="low",
        indications=[
            "Tracción vitreomacular sintomática (vitreólisis enzimática)",
        ],
        moa=(
            "Enzima proteolítica recombinante (forma truncada de la plasmina) que disuelve "
            "componentes proteicos de la interfase vitreorretiniana para aliviar la tracción "
            "vitreomacular; riesgo específico de subluxación del cristalino por dehiscencia "
            "zonular (pp. 2725, 2752)."
        ),
        bioavail="Inyección intravítrea directa en cavidad vítrea (p. 2752).",
        half_life="No especificada en Goodman 14e CH-74.",
        protein_binding="Inactivación local por inhibidores endógenos de proteasas.",
        metabolism="Autólisis rápida e inactivación por α2-antiplasmina.",
        elimination="Degradación proteolítica local.",
        adult_dosing=None,
        dosing_source=None,
        renal_adj="Sin ajuste especificado en Goodman 14e CH-74 (bloqueada explícitamente en NULL: sin dosis numérica en Goodman, HTTP 404 en openFDA y 0 registros en DailyMed).",
        hepatic_adj="Sin ajuste especificado en Goodman 14e CH-74.",
        preg_lact="Sin datos clínicos en Goodman 14e CH-74; vigilar subluxación del cristalino por dehiscencia zonular (p. 2752).",
    ),
]
