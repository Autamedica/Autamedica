"""
Verified pharmacological families (12 new; reuses existing FAM-VITAMINA-D,
FAM-SULFONAMIDAS, FAM-FLUOROQUINOLONAS, FAM-TETRACICLINAS,
FAM-INMUNOSUPRESORES-CNI-MTOR, FAM-INHIBIDORES-PDE4) and 57 new active
ingredients extracted from Goodman & Gilman 14e, Chapter 75: Farmacología
dermatológica (pp. 2760-2821, Matthew J. Sewell; Dean S. Morrell).

Strict non-fabrication & source-precedence rules:
- Existing records from all other chapters are NEVER modified (updated = 0).
- Existing drugs referenced in CH-75 (DRG-METOTREXATO [CH-70],
  DRG-CICLOFOSFAMIDA [CH-70], DRG-BETAMETASONA/DRG-HIDROCORTISONA/
  DRG-TRIAMCINOLONA/DRG-PREDNISONA/DRG-METILPREDNISOLONA [CH-50],
  DRG-FLUTICASONA/DRG-MOMETASONA/DRG-DUPILUMAB/DRG-ROFLUMILAST [CH-44],
  DRG-CICLOSPORINA/DRG-TACROLIMUS/DRG-AZATIOPRINA/DRG-EVEROLIMUS/
  DRG-SIROLIMUS [CH-39], DRG-ACIDO-SALICILICO [CH-42], DRG-IVERMECTINA [CH-68],
  DRG-MUPIROCINA/DRG-RETAPAMULINA/DRG-DOXICICLINA/DRG-MINOCICLINA/
  DRG-TETRACICLINA/DRG-CLINDAMICINA/DRG-ERITROMICINA [CH-60],
  DRG-BACITRACINA [CH-58], DRG-NEOMICINA/DRG-GENTAMICINA/DRG-POLIMIXINA-B
  [CH-59], DRG-SULFACETAMIDA/DRG-SULFADIAZINA/DRG-COTRIMOXAZOL/
  DRG-METRONIDAZOL [CH-57], DRG-TERBINAFINA/DRG-ITRACONAZOL/DRG-FLUCONAZOL/
  DRG-KETOCONAZOL/DRG-NISTATINA [CH-61], DRG-ACICLOVIR/DRG-VALACICLOVIR
  [CH-62], DRG-FINASTERIDA [CH-49], DRG-ESPIRONOLACTONA/DRG-UREA [CH-29],
  DRG-ACIDO-TRANEXAMICO [CH-36], DRG-BRIMONIDINA/DRG-OXIMETAZOLINA/
  DRG-PROPRANOLOL/DRG-TIMOLOL [CH-14], DRG-DOXEPINA [CH-18],
  DRG-DIFENHIDRAMINA/DRG-HIDROXIZINA [CH-43], DRG-CIMETIDINA [CH-53],
  DRG-ETANOL [CH-27]) are reused without duplication.
- Cross-chapter molecules explicitly belonging to other pending chapters are
  deferred cleanly without duplication: CH-39 (Etanercept, Adalimumab,
  Infliximab, Certolizumab pegol, Golimumab, Ustekinumab, Brodalumab,
  Ixekizumab, Secukinumab, Guselkumab, Risankizumab, Tildrakizumab,
  Abrocitinib, Baricitinib, Upadacitinib, Ruxolitinib, Tofacitinib,
  Micofenolato mofetilo, Talidomida), CH-32 (Minoxidilo), CH-49 (Dutasterida),
  CH-74 (Bimatoprost, Verteporfina), CH-65 (Dapsona), CH-66 (Cloroquina,
  Hidroxicloroquina, Quinacrina), CH-12 (Malatión), CH-61 (antimicóticos
  tópicos), CH-62 (antivirales tópicos), CH-70/71/72 (5-FU, Mecloretamina,
  Carmustina, Vinblastina, Bleomicina, Doxorrubicina, Vismodegib, Sonidegib,
  Cemiplimab, Pembrolizumab, Vorinostat, Romidepsina, Alemtuzumab,
  Mogamulizumab, Denileucina diftitox, BRAF/MEK/PD-1/CTLA-4/Talimogén).
- Goodman & Gilman 14e is the sole primary source for monographs, PK,
  warnings, and numeric adult dosing (10 new drugs).
- Official openFDA Rx labels fill ONLY NULL adult dosing with exact set_id
  and publication date (14 new drugs), never overwriting Goodman 14e.
- Qualitative topical agents and withdrawn/discontinued/non-US agents lacking
  a numeric mass/volume adult regimen in Goodman 14e and openFDA/DailyMed
  remain explicitly blocked with guardia_adult_dosing = None and
  dosing_source = None (33 new drugs; dose gate intact).
- Zero cross-chapter stubs are created here.
"""

from __future__ import annotations

REF_CH75 = (
    "Goodman & Gilman: Las bases farmacológicas de la terapéutica, 14ª ed., "
    "Cap. 75 (Matthew J. Sewell; Dean S. Morrell)"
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
    bib = f"{REF_CH75}, {pages}."
    if bib_extra:
        bib = f"{REF_CH75}, {pages}; {bib_extra}."
    return {
        "id": did,
        "inn_es": inn_es,
        "inn_en": inn_en,
        "dcb_pt": dcb_pt,
        "synonyms": synonyms,
        "family_id": family_id,
        "pk_classifier_families": pk_classifier_families or [],
        "category": category,
        "primary_chapter_id": "CH-75",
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
        "id": "FAM-RETINOIDES-SISTEMICOS",
        "name_es": "Retinoides sistémicos (agonistas RAR/RXR orales)",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2770-2773, 2810",
        "category": "Dermatología sistémica - Retinoides orales",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Derivados naturales y sintéticos de la vitamina A que activan receptores nucleares "
            "RAR (α, β, γ) y/o RXR (α, β, γ), formando heterodímeros que se unen a elementos de "
            "respuesta al ácido retinoico (RARE) para modular proliferación, diferenciación "
            "epidérmica, secreción sebácea y apoptosis (pp. 2770-2771)."
        ),
        "class_guardia_alerts": [
            "TERATÓGENOS POTENTES SIN DOSIS SEGURA: contraindicación absoluta en embarazo, deseo gestacional o lactancia; exigir pruebas de embarazo negativas y anticoncepción estricta (1 mes tras isotretinoína; 3 años tras acitretina/etretinato) (pp. 2770-2773, 2810).",
            "NO DAR junto con tetraciclinas por riesgo de seudotumor cerebral (hipertensión intracraneal benigna) (p. 2772).",
            "Vigilar hipertrigliceridemia/hiperlipidemia, transaminasas, leucopenia, hipotiroidismo (bexaroteno), síntomas mucocutáneos y alteraciones óseas con uso prolongado (pp. 2771-2773).",
        ],
        "cross_reactivity_notes": (
            "Toxicidad mucocutánea, metabólica (lípidos/hepática), hipertensión intracraneal con "
            "tetraciclinas y teratogenicidad son efectos de clase; acitretina se esterifica con "
            "etanol a etretinato (t1/2 80-160 días) (pp. 2770-2773)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2770-2773, 2810.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-RETINOIDES-TOPICOS",
        "name_es": "Retinoides tópicos dermatológicos (RAR/RXR)",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2769-2772, 2810",
        "category": "Dermatología tópica - Retinoides cutáneos",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Activan receptores nucleares RAR (α, β, γ) y/o RXR en queratinocitos y dermis; "
            "normalizan la queratinización folicular, reducen Cutibacterium acnes e inflamación, "
            "e inhiben la proteína activadora 1 (AP-1) y metaloproteinasas en fotoenvejecimiento; "
            "los agonistas RXR (alitretinoína, bexaroteno) inducen apoptosis en lesiones malignas "
            "cutáneas (pp. 2769-2772)."
        ),
        "class_guardia_alerts": [
            "Evitar su uso durante el embarazo pese a baja absorción sistémica; alitretinoína y bexaroteno en gel pueden causar daño fetal (Cuadro 75-4 pp. 2769-2770, 2772).",
            "Causan eritema, descamación, xerosis y fotosensibilidad con riesgo de quemaduras solares graves; iniciar en noches alternas con emolientes y fotoprotección (pp. 2772, 2810).",
            "Tretinoína convencional es fotolábil e inactivada por peróxido de benzoílo (separar horarios o usar adapaleno/microesferas); evitar DEET con alitretinoína/bexaroteno (pp. 2772, 2810).",
        ],
        "cross_reactivity_notes": (
            "Irritación cutánea y fotosensibilidad son compartidas por toda la clase en grado "
            "variable (tazaroteno ++++ > bexaroteno +++ > tretinoína/alitretinoína ++ > "
            "adapaleno/trifaroteno +; Cuadro 75-4 pp. 2769-2770)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2769-2772, 2810.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "name_es": "Glucocorticoides tópicos dermatológicos (Clases 1 a 7)",
        "parent_family_id": "FAM-CORTICOESTEROIDES",
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2767-2768, 2809-2810",
        "category": "Dermatología tópica - Corticoesteroides cutáneos",
        "clinical_domain": "endocrine_metabolic",
        "mechanism_of_action": (
            "Agonistas del receptor nuclear de glucocorticoides en epidermis y dermis con acción "
            "antiinflamatoria, antipruriginosa, vasoconstrictora e inmunosupresora local; se "
            "clasifican en 7 clases decrecientes de potencia según ensayo de vasoconstricción "
            "(Cuadro 75-3 pp. 2767-2768; Cap. 50)."
        ),
        "class_guardia_alerts": [
            "RIESGO DE ABSORCIÓN SISTÉMICA Y SUPRESIÓN DEL EJE HPA: máximo con clases 1-2 superpotentes/potentes, uso >2-3 semanas, superficies extensas, oclusión, barrera dañada o pacientes pediátricos (mayor relación superficie/masa) (pp. 2765, 2767-2768, 2809-2810).",
            "NO usar compuestos fluorados ni potentes en cara, párpados, axilas, ingles ni genitales por riesgo de atrofia cutánea, estrías, telangiectasias, púrpura, dermatitis peribucal y rosácea esteroidea (pp. 2768, 2809-2810).",
            "Aplicar 1 a 2 veces al día; mayor frecuencia no incrementa la respuesta clínica (p. 2768).",
        ],
        "cross_reactivity_notes": (
            "Comparten toxicidad local (atrofia, estrías, foliculitis) y supresión sistémica del "
            "eje HPA dependiente de potencia, vehículo, oclusión y área corporal (pp. 2767-2768)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2767-2768, 2809-2810.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-FOTOQUIMIOTERAPIA-DERM",
        "name_es": "Fotosensibilizantes para fotoquimioterapia dermatológica (PUVA y PDT)",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2774-2777",
        "category": "Dermatología - Fotoquimioterapia (PUVA / Terapia fotodinámica)",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Agentes fotosensibilizantes exógenos activados por radiación UVA2 (320-340 nm, "
            "psoralenos como metoxsaleno con fotoadición al DNA y especies reactivas de oxígeno) "
            "o luz visible azul/roja (profármacos de protoporfirina IX en terapia fotodinámica) "
            "para inducir efectos antiproliferativos, inmunodepresores o citotoxicidad selectiva "
            "(Cuadro 75-6 pp. 2774-2777)."
        ),
        "class_guardia_alerts": [
            "EVITAR coadministración de fármacos fotosensibilizantes sistémicos (fenotiazinas, tiazidas, sulfonamidas, AINEs, sulfonilureas, tetraciclinas, benzodiacepinas) durante PUVA o PDT por riesgo de fototoxicidad grave (p. 2774).",
            "Protección ocular con lentes bloqueadores de UVA en PUVA (daño retiniano/cataratas) y fotoprotección cutánea estricta ≥48 h tras PDT (t1/2 de porfirinas ~30 h) (pp. 2775-2777).",
            "Riesgo dosis-dependiente de cáncer cutáneo no melanoma tras >200-250 sesiones de PUVA; no combinar PUVA con ciclosporina (pp. 2776, 2793).",
        ],
        "cross_reactivity_notes": (
            "Fototoxicidad aguda (eritema, edema, vesiculación) es inherente a todos los "
            "esquemas PUVA y PDT; las contraindicaciones en embarazo no descartan riesgo fetal "
            "(Cuadro 75-6 p. 2775)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2774-2777.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ANTIMICROBIANOS-DERM-TOPICOS",
        "name_es": "Antimicrobianos y comedolíticos tópicos dermatológicos (acné/rosácea)",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2781-2783, 2810-2811",
        "category": "Dermatología tópica - Antiacneicos y antimicrobianos no sistémicos",
        "clinical_domain": "infectious_disease",
        "mechanism_of_action": (
            "Agentes tópicos con actividad antibacteriana frente a Cutibacterium acnes, "
            "antiinflamatoria, comedolítica leve o inhibidora de tirosinasa utilizados en acné "
            "vulgar, rosácea papulopustulosa e hiperpigmentación posinflamatoria (pp. 2782, 2807, 2810)."
        ),
        "class_guardia_alerts": [
            "Asociar peróxido de benzoílo a antibióticos tópicos (clindamicina o eritromicina) en acné para prevenir resistencia bacteriana; nunca usar antibióticos tópicos en heridas quirúrgicas limpias (pp. 2782, 2810-2811).",
            "Peróxido de benzoílo inactiva tretinoína convencional y causa tinción naranja-café al aplicarse simultáneamente con dapsona tópica o sulfacetamida (pp. 2772, 2810-2811).",
        ],
        "cross_reactivity_notes": (
            "Irritación cutánea local y dermatitis por contacto irritativa/alérgica dependientes "
            "de concentración y vehículo (pp. 2782, 2810)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2781-2783, 2810-2811.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-ECTOPARASITICIDAS-DERM",
        "name_es": "Ectoparasiticidas tópicos (escabicidas y pediculicidas)",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2789, 2812-2813",
        "category": "Dermatología tópica - Antiparasitarios cutáneos",
        "clinical_domain": "infectious_disease",
        "mechanism_of_action": (
            "Agentes tópicos que inducen neurotoxicidad y parálisis del ácaro o piojo (permetrina "
            "en canales de Na+, lindano hiperestimulación neuronal, spinosad estimulación SNC), "
            "asfixia por bloqueo de espiráculos (alcohol bencílico) o inhibición de metaloproteinasas "
            "ovicidas/pediculicidas (abametapir) (pp. 2789, 2812-2813)."
        ),
        "class_guardia_alerts": [
            "LINDANO es estrictamente de segunda línea con advertencia en recuadro negro por neurotoxicidad/convulsiones: CONTRAINDICADO en prematuros y trastornos convulsivos; evitar en <50 kg o barrera cutánea alterada (dermatitis atópica, psoriasis) (pp. 2789, 2812).",
            "Respetar edades mínimas aprobadas (permetrina ≥2 meses; alcohol bencílico, abametapir y spinosad ≥6 meses) y evitar contacto ocular o ingestión (p. 2789).",
        ],
        "cross_reactivity_notes": (
            "Permetrina puede presentar reacción cruzada con plantas de la familia del girasol "
            "(Asteraceae) causando dermatitis alérgica por contacto (p. 2812)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2789, 2812-2813.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-CITOTOXICOS-TOPICOS-DERM",
        "name_es": "Citotóxicos y antimitóticos tópicos dermatológicos",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2790-2792, 2814",
        "category": "Dermatología tópica - Citodestructivos y antiqueratosis actínica",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Agentes tópicos que detienen la mitosis mediante inhibición de la polimerización de "
            "microtúbulos (podofilox/podofilina; tirbanibulina también inhibe Src cinasa) o "
            "inducen necrosis/apoptosis de queratinocitos displásicos (mebutato de ingenol) para "
            "verrugas anogenitales y queratosis actínica (Cuadro 75-10 pp. 2790, 2792, 2814)."
        ),
        "class_guardia_alerts": [
            "Respetar estrictamente el área máxima de superficie y duración del ciclo (podofilox ≤10 cm² y ≤0.5 mL/día; tirbanibulina 5 días consecutivos) para evitar absorción sistémica y ulceración grave (p. 2792; FDA labels).",
            "Podofilina/podofilox contraindicados en embarazo y mucosas bucales; preferir podofilox purificado sobre resina de podofilo (p. 2792).",
            "Evitar contacto periocular y peribucal; lavado inmediato de manos tras la aplicación (p. 2792; FDA Klisyri).",
        ],
        "cross_reactivity_notes": (
            "Reacciones inflamatorias locales intensas (eritema, dolor, ulceración, prurito) "
            "compartidas por los citodestructivos tópicos (pp. 2792, 2814)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2790-2792, 2814.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INMUNOMODULADORES-TOPICOS-DERM",
        "name_es": "Inmunomoduladores tópicos dermatológicos (TLR-7 y catequinas)",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2790, 2794, 2814-2815",
        "category": "Dermatología tópica - Inmunomoduladores locales",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Modificadores tópicos de la respuesta inmunitaria cutánea: imiquimod activa el "
            "receptor tipo toll 7 (TLR-7) induciendo IFN-α, TNF-α e IL-1/6/8/10/12; sinecatequinas "
            "ejercen actividad antioxidante, proapoptósica e inmunomoduladora local en verrugas "
            "anogenitales (pp. 2790, 2794, 2814)."
        ),
        "class_guardia_alerts": [
            "Las reacciones inflamatorias locales (eritema, ardor, erosión/ulceración, edema) ocurren en casi todos los pacientes y suelen correlacionarse con la respuesta clínica; limitar paquetes/ciclo en imiquimod (≤36 sobres/ciclo en queratosis actínica) (p. 2794).",
            "Imiquimod puede provocar síntomas sistémicos seudogripales por absorción o liberación de citocinas (p. 2814).",
        ],
        "cross_reactivity_notes": (
            "Sin reactividad cruzada química entre imiquimod (imidazoquinolina) y sinecatequinas "
            "(extracto de té verde); evitar aplicación concomitante por irritación aditiva (p. 2794)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2790, 2794, 2814-2815.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-BIOLOGICOS-DERM-IL17-IL13",
        "name_es": "Anticuerpos monoclonales dermatológicos dirigidos a IL-17A/F e IL-13",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2795-2800, 2802, 2815",
        "category": "Dermatología sistémica - Biológicos dirigidos (psoriasis / dermatitis atópica)",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Anticuerpos monoclonales subcutáneos que neutralizan citocinas clave de la inflamación "
            "cutánea: inhibición dual de IL-17A e IL-17F en psoriasis (bimekizumab) o bloqueo "
            "selectivo de IL-13 en dermatitis atópica Th2 (tralokinumab, lebrikizumab) (pp. 2796, "
            "2799, 2802)."
        ),
        "class_guardia_alerts": [
            "Inhibidores duales IL-17A/IL-17F (bimekizumab) conllevan mayor riesgo de candidiasis mucocutánea y posible agravamiento de enfermedad intestinal inflamatoria (EII) (pp. 2799-2800).",
            "Inhibidores de IL-13 (tralokinumab, lebrikizumab) pueden causar conjuntivitis, queratitis e infecciones respiratorias altas; completar vacunas apropiadas antes de iniciar y evitar vacunas vivas (p. 2802; FDA Ebglyss).",
        ],
        "cross_reactivity_notes": (
            "Riesgo de hipersensibilidad a anticuerpos monoclonales y reacciones en sitio de "
            "inyección; sin reactividad cruzada obligada entre ejes IL-17 e IL-13 (pp. 2799-2802)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2795-2800, 2802, 2815.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-INHIBIDORES-TYK2-DERM",
        "name_es": "Inhibidores selectivos de tirosina cinasa 2 (TYK2) dermatológicos",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2800-2802",
        "category": "Dermatología sistémica - Inmunomodulador oral dirigido (vía JAK-STAT/TYK2)",
        "clinical_domain": "immunology",
        "mechanism_of_action": (
            "Inhibición selectiva oral de TYK2 (miembro de la familia JAK) que bloquea la "
            "señalización dependiente de citocinas (IL-23, IL-12, IFN tipo I) implicadas en la "
            "patogenia de la psoriasis en placa (pp. 2800-2802)."
        ),
        "class_guardia_alerts": [
            "Descartar tuberculosis activa y latente antes de iniciar y completar vacunaciones; evitar vacunas vivas durante el tratamiento (p. 2801; FDA Sotyktu).",
            "Evitar combinación con otros inmunodepresores sistémicos potentes; no recomendado en insuficiencia hepática grave (Child-Pugh C) (p. 2801; FDA Sotyktu).",
        ],
        "cross_reactivity_notes": (
            "Comparte la familia de cinasas JAK-STAT con inhibidores JAK1/2/3, aunque con "
            "selectividad alostérica por TYK2; vigilar infecciones graves y perfil lipídico/CPK "
            "(pp. 2800-2802)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2800-2802.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-DESPIGMENTANTES-DERM",
        "name_es": "Agentes despigmentantes dermatológicos (inhibidores de tirosinasa y fenólicos)",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2806-2807",
        "category": "Dermatología tópica - Tratamiento de hiperpigmentación",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Inhiben la tirosinasa (enzima inicial de la melanogénesis) y/o degradan melanosomas "
            "y melanocitos mediante radicales reactivos de oxígeno para tratar hiperpigmentación "
            "epidérmica o despigmentación final en vitíligo extenso (pp. 2806-2807)."
        ),
        "class_guardia_alerts": [
            "La protección solar estricta es indispensable en todo régimen despigmentante (p. 2806).",
            "Hidroquinona puede causar dermatitis y ocronosis exógena; monobenzona causa despigmentación PERMANENTE e irreversible y NUNCA debe usarse para melasma ni hiperpigmentación posinflamatoria (p. 2807).",
        ],
        "cross_reactivity_notes": (
            "Derivados fenólicos/hidroquinona comparten potencial irritativo y sensibilizante "
            "cutáneo (p. 2807)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2806-2807.",
        "validation_status": "validated",
    },
    {
        "id": "FAM-TOPICOS-DERM-DIVERSOS",
        "name_es": "Agentes dermatológicos tópicos diversos (TRPV1, ODC, barrera y antipsoriásicos)",
        "parent_family_id": None,
        "source_chapter_id": "CH-75",
        "source_pages": "pp. 2806, 2808, 2816",
        "category": "Dermatología tópica - Misceláneos (dolor neuropático, hirsutismo, psoriasis, barrera)",
        "clinical_domain": "general",
        "mechanism_of_action": (
            "Agentes tópicos con mecanismos específicos: desensibilización de canales TRPV1 y "
            "depleción de sustancia P (capsaicina), inhibición de ornitina descarboxilasa "
            "folicular (eflornitina), barrera física contra urushiol (bentoquatam) y acción "
            "antiproliferativa local en psoriasis/alopecia areata (antralina) (pp. 2806, 2808)."
        ),
        "class_guardia_alerts": [
            "Capsaicina en parche de alta concentración (8%) debe ser administrada exclusivamente por profesionales de salud con guantes de nitrilo en área ventilada; nunca sobre piel lesionada (p. 2808; FDA Qutenza).",
            "Antralina provoca dermatitis irritativa intensa y manchas persistentes en piel, pelo, uñas y textiles (p. 2808).",
        ],
        "cross_reactivity_notes": (
            "Grupo heterogéneo sin reactividad cruzada inmunitaria compartida entre sus miembros "
            "(pp. 2806, 2808)."
        ),
        "evidence_level": "clinical",
        "bibliographic_ref": f"{REF_CH75}, pp. 2806, 2808, 2816.",
        "validation_status": "validated",
    },
]


INGREDIENTS: list[dict] = [
    # =========================================================================
    # 1. RETINOIDES SISTÉMICOS Y TÓPICOS (9 principios: 4 Goodman, 1 FDA, 4 NULL)
    # =========================================================================
    _drug(
        "DRG-ISOTRETINOINA",
        "Isotretinoína",
        "Isotretinoin",
        "Isotretinoína",
        ["Isotretinoína", "Ácido 13-cis-retinoico", "Isotretinoin", "Roacutan", "Accutane", "Lidoce"],
        "FAM-RETINOIDES-SISTEMICOS",
        "Retinoide sistémico de primera generación (ácido 13-cis-retinoico)",
        "pp. 2770-2773, 2810",
        "critical",
        [
            "Acné vulgar nodular grave y acné resistente a tratamiento convencional (induce remisiones prolongadas tras un ciclo)",
            "Usos dermatológicos fuera de etiqueta: rosácea refractaria, hidradenitis supurativa, ictiosis, enfermedad de Darier",
        ],
        (
            "Retinoide oral de primera generación (isómero 13-cis del ácido retinoico) sin afinidad "
            "directa alta por un solo subtipo de receptor nuclear RAR/RXR en el cuadro 75-5, que "
            "modula la expresión génica epidérmica y sebácea reduciendo marcadamente la producción "
            "de sebo, la queratinización folicular y la inflamación del acné nodular (pp. 2770-2773)."
        ),
        "Absorción oral mejorada con comida rica en grasa; la formulación eutéctica lipídica Lidoce® y su versión micronizada pueden tomarse sin alimentos (p. 2773)",
        "10 a 20 h (Cuadro 75-5 p. 2770)",
        "Alta unión a proteínas plasmáticas (albúmina)",
        "Metabolismo hepático y tisular (incluyendo CYP26A1 epidérmica que cataboliza derivados del ácido retinoico; pp. 2764, 2770-2773).",
        "Eliminación fecal y urinaria en forma de metabolitos oxidados y conjugados.",
        (
            "Acné nodular grave en adultos (Goodman 14e Cuadro 75-5 p. 2770): cápsulas estándar o "
            "de gelatina dura 0.5 a 2 mg/kg/día VO (administrar formulaciones no Lidoce con comida "
            "rica en grasa para mayor exposición sistémica); cápsulas de gelatina dura micronizada "
            "(Lidoce®) 0.4 a 1.6 mg/kg/día VO sin depender de alimentos (pp. 2770, 2773)."
        ),
        "Goodman 14e",
        "Contraindicación relativa en enfermedad renal significativa; vigilar toxicidad mucocutánea y metabólica si hay deterioro renal (p. 2772).",
        "Contraindicación relativa en hepatopatía significativa y alcoholismo; vigilar transaminasas y lípidos séricos (pp. 2772-2773).",
        (
            "CONTRAINDICACIÓN ABSOLUTA en embarazo, mujeres que planean embarazarse y lactancia "
            "(teratógeno potente sin dosis segura). Requiere 2 pruebas de embarazo negativas "
            "separadas antes de iniciar, pruebas mensuales, programa REMS (iPLEDGE en EE. UU.) y "
            "evitar embarazo hasta al menos 1 mes tras suspender (pp. 2770, 2772-2773, 2810)."
        ),
    ),
    _drug(
        "DRG-ACITRETINA",
        "Acitretina",
        "Acitretin",
        "Acitretina",
        ["Acitretina", "Acitretin", "Soriatane", "Neotigason"],
        "FAM-RETINOIDES-SISTEMICOS",
        "Retinoide sistémico aromático de segunda generación (agonista RAR)",
        "pp. 2770-2773, 2810",
        "critical",
        [
            "Manifestaciones cutáneas de la psoriasis grave (inicio de respuesta en 4 a 6 semanas; efecto máximo en 3 a 6 meses)",
            "Usos fuera de etiqueta: ictiosis, enfermedad de Darier, pitiriasis roja pilosa, liquen escleroso, quimioprevención de cáncer cutáneo",
        ],
        (
            "Retinoide aromático de segunda generación con afinidad selectiva por receptores "
            "nucleares RAR-α, RAR-β y RAR-γ; normaliza la proliferación y diferenciación "
            "epidérmica hiperproliferativa en las placas psoriásicas (pp. 2770-2773)."
        ),
        "Absorción oral variable; biodisponibilidad favorecida con alimentos",
        "~50 h; con ingesta concomitante de etanol se esterifica in vivo a etretinato con t1/2 de 80 a 160 días (Cuadro 75-5 p. 2770; p. 2773)",
        "Muy alta (>99%, principalmente albúmina)",
        "Isomerización y glucuronidación hepática; en presencia de etanol (incluso enjuagues bucales o jarabes) se reesterifica in vivo a etretinato altamente lipófilo (pp. 2770, 2773).",
        "Excreción biliar/fecal y urinaria de metabolitos; el etretinato formado se almacena en tejido adiposo durante meses a años (p. 2773).",
        (
            "Psoriasis cutánea en adultos (Goodman 14e Cuadro 75-5 p. 2770): 0.5 a 1 mg/kg/día VO; "
            "vigilar lípidos séricos, transaminasas y biometría hemática basal, mensual los primeros "
            "3 a 6 meses y luego cada 3 meses (pp. 2770, 2772-2773)."
        ),
        "Goodman 14e",
        "Contraindicación relativa en insuficiencia renal significativa; vigilar toxicidad sistémica (p. 2772).",
        "Contraindicación relativa en hepatopatía significativa y alcoholismo; vigilar transaminasas mensualmente al inicio y evitar etanol estrictamente (pp. 2772-2773).",
        (
            "CONTRAINDICACIÓN ABSOLUTA en embarazo, deseo gestacional y lactancia. Exige 2 pruebas "
            "de embarazo negativas antes de iniciar, pruebas mensuales y EVITAR EL EMBARAZO DURANTE "
            "3 AÑOS tras suspender acitretina por riesgo de conversión a etretinato con etanol "
            "(pp. 2770, 2772-2773, 2810)."
        ),
    ),
    _drug(
        "DRG-ETRETINATO",
        "Etretinato",
        "Etretinate",
        "Etretinato",
        ["Etretinato", "Etretinate", "Tigason"],
        "FAM-RETINOIDES-SISTEMICOS",
        "Retinoide sistémico aromático de segunda generación (no disponible en EE. UU.)",
        "pp. 2770-2773",
        "high",
        [
            "Psoriasis grave (retinoide aromático histórico sustituido por acitretina y no disponible en EE. UU., relevante además como metabolito activo formado por acitretina + etanol)",
        ],
        (
            "Retinoide aromático de segunda generación agonista de receptores nucleares RAR-α, "
            "RAR-β y RAR-γ que regula la diferenciación y proliferación de queratinocitos; "
            "extremadamente lipófilo con depósito prolongado en tejido adiposo (pp. 2770-2773)."
        ),
        "Absorción oral lipófila",
        "80 a 160 días (Cuadro 75-5 p. 2770; p. 2773)",
        "Muy alta (>99% a lipoproteínas plasmáticas)",
        "Hidrólisis hepática a acitretina y metabolitos posteriores; acumulación profunda en depósitos lipídicos corporales (pp. 2770, 2773).",
        "Eliminación sumamente lenta (meses a años) por vía biliar y urinaria tras liberación gradual desde tejido adiposo (p. 2773).",
        (
            "Referencia histórica/internacional en adultos (Goodman 14e Cuadro 75-5 p. 2770; NO "
            "disponible en EE. UU.): 0.25 a 1 mg/kg/día VO (t1/2 80 a 160 días; riesgo teratogénico "
            "prolongado ≥3 años tras suspensión)."
        ),
        "Goodman 14e",
        "Contraindicación relativa en insuficiencia renal significativa por acumulación y toxicidad de retinoides sistémicos (p. 2772).",
        "Contraindicación relativa en enfermedad hepática significativa y alcoholismo; riesgo de hepatotoxicidad e hiperlipidemia (p. 2772).",
        (
            "CONTRAINDICACIÓN ABSOLUTA en embarazo, deseo gestacional y lactancia; evitar embarazo "
            "al menos 3 años tras su exposición por t1/2 de 80 a 160 días (Cuadro 75-5 p. 2770)."
        ),
    ),
    _drug(
        "DRG-BEXAROTENO",
        "Bexaroteno",
        "Bexarotene",
        "Bexaroteno",
        ["Bexaroteno", "Bexarotene", "Targretin"],
        "FAM-RETINOIDES-SISTEMICOS",
        "Retinoide de tercera generación selectivo de RXR (oral y gel tópico 1%)",
        "pp. 2769-2773, 2810",
        "high",
        [
            "Linfoma cutáneo de linfocitos T (CTCL) resistente al tratamiento (formulación oral)",
            "CTCL en etapa temprana IA e IB (gel tópico al 1%, incrementado desde días alternos hasta 2 a 4 veces/día según tolerancia)",
        ],
        (
            "Retinoide de tercera generación (rexinoide) con unión selectiva a receptores nucleares "
            "RXR-α, RXR-β y RXR-γ; induce apoptosis de linfocitos T malignos cutáneos y suprime de "
            "forma reversible la expresión génica hipofisaria de TSH mediada por RXR (pp. 2770-2773)."
        ),
        "Absorción oral sistémica; absorción tópica con potencial daño fetal en gel al 1% (pp. 2770, 2772-2773)",
        "7 a 9 h (Cuadro 75-5 p. 2770)",
        "Alta (>99% a proteínas plasmáticas)",
        "Metabolismo hepático principalmente por CYP3A4 (sujeto a interacciones relevantes con inhibidores e inductores de CYP3A4; p. 2773).",
        "Eliminación principalmente hepatobiliar en forma de metabolitos oxidados y glucurónidos.",
        (
            "CTCL resistente al tratamiento en adultos (Goodman 14e Cuadro 75-5 p. 2770): "
            "300 mg/m2/día VO (vigilar lípidos, transaminasas, CBC y pruebas de función tiroidea "
            "basal y periódicamente). Gel tópico al 1% en CTCL IA/IB: iniciar en días alternos e "
            "incrementar gradualmente hasta 2 a 4 veces/día (pp. 2770, 2772-2773)."
        ),
        "Goodman 14e",
        "Contraindicación relativa en enfermedad renal significativa; vigilar toxicidad sistémica (p. 2772).",
        "Contraindicación relativa en hepatopatía significativa; monitorizar transaminasas, lípidos séricos (riesgo de pancreatitis) y TSH/T4 libre (pp. 2772-2773).",
        (
            "CONTRAINDICACIÓN ABSOLUTA en embarazo, deseo gestacional y lactancia tanto en vía oral "
            "como en gel tópico (puede causar daño fetal); requiere prueba de embarazo negativa en "
            "la semana previa y pruebas mensuales (pp. 2770, 2772-2773)."
        ),
    ),
    _drug(
        "DRG-TAZAROTENO",
        "Tazaroteno",
        "Tazarotene",
        "Tazaroteno",
        ["Tazaroteno", "Tazarotene", "Tazorac", "Arazlo", "Fabior"],
        "FAM-RETINOIDES-TOPICOS",
        "Retinoide tópico de tercera generación (RAR-α, β, γ)",
        "pp. 2769-2772, 2810",
        "medium",
        [
            "Psoriasis en placa localizada (monoterapia o combinado con corticoesteroides tópicos que mejoran eficacia y reducen irritación)",
            "Acné vulgar",
            "Fotoenvejecimiento (arrugas faciales finas y pigmentación moteada)",
        ],
        (
            "Profármaco retinoide tópico de tercera generación hidrolizado a ácido tazaroténico, "
            "que activa receptores nucleares RAR-α, RAR-β y RAR-γ; normaliza la diferenciación de "
            "queratinocitos, reduce la hiperproliferación psoriásica y corrige la queratinización "
            "folicular del acné (pp. 2769-2772)."
        ),
        "Absorción percutánea limitada; mayor en placas extensas o piel lesionada",
        "No especificada en CH-75 (hidrólisis rápida a ácido tazaroténico)",
        "No especificada en CH-75",
        "Esterasas cutáneas/plasmáticas a ácido tazaroténico; metabolismo oxidativo posterior (CYP26/hepático).",
        "Eliminación urinaria y fecal de metabolitos polares tras absorción sistémica mínima.",
        (
            "Psoriasis en placa en adultos (FDA label: TAZORAC Cream 0.05% y 0.1%, setid "
            "021744d1-a6d7-4ad6-99c2-7187c24e64c6, pub. 2026-11-04): iniciar con crema al 0.05% "
            "(0.5 mg/g) y subir a 0.1% (1 mg/g) si se tolera; aplicar película delgada de "
            "2 mg/cm2 una vez al día por la noche únicamente sobre lesiones psoriásicas (separar "
            "emolientes ≥1 h antes; evitar piel sana, ojos y mucosas). Acné y fotoenvejecimiento: "
            "aplicación nocturna diaria en capa fina (Goodman 14e pp. 2769, 2772)."
        ),
        "FDA label",
        "Sin ajuste renal específico reportado en uso tópico limitado; evitar superficies extensas.",
        "Sin ajuste hepático específico en uso tópico acotado.",
        (
            "NO usar durante el embarazo (riesgo teratogénico de retinoides y absorción potencial "
            "en áreas extensas; Cuadro 75-4 p. 2769; p. 2772; FDA TAZORAC); evitar en lactancia "
            "sobre mamas o áreas amplias."
        ),
        bib_extra="FDA label: TAZORAC (tazarotene cream), setid 021744d1-a6d7-4ad6-99c2-7187c24e64c6, 2026-11-04",
    ),
    _drug(
        "DRG-TRETINOINA",
        "Tretinoína (ácido todo-trans-retinoico tópico)",
        "Tretinoin",
        "Tretinoína",
        ["Tretinoína", "Ácido todo-trans-retinoico", "Tretinoin", "Retin-A", "Altreno"],
        "FAM-RETINOIDES-TOPICOS",
        "Retinoide tópico de primera generación (RAR-α, β, γ)",
        "pp. 2769-2772, 2807, 2810",
        "medium",
        [
            "Acné vulgar comedónico e inflamatorio (primera línea tópica)",
            "Fotoenvejecimiento (arrugas faciales finas y pigmentación moteada)",
            "Melasma en triple combinación con hidroquinona 4% y fluocinolona 0.01%",
        ],
        (
            "Derivado todo-trans del ácido retinoico que activa receptores nucleares RAR-α, RAR-β "
            "y RAR-γ; normaliza la queratinización folicular, suprime C. acnes e inhibe AP-1 y "
            "metaloproteinasas de matriz inducidas por UV (pp. 2769-2772)."
        ),
        "Absorción percutánea mínima; no altera concentraciones plasmáticas de vitamina A (p. 2772)",
        "No especificada en CH-75 (catabolismo epidérmico por CYP26A1, p. 2764)",
        "No especificada en CH-75",
        "Metabolismo cutáneo directo por CYP26A1 epidérmica (p. 2764); fotolábil y oxidable por peróxido de benzoílo en formulaciones convencionales (p. 2772).",
        "Eliminación local/metabolitos en bilis y orina en fracción mínima absorbida.",
        None,
        None,
        "Sin ajuste renal en aplicación tópica cutánea.",
        "Sin ajuste hepático en aplicación tópica cutánea.",
        (
            "No se recomienda el uso de retinoides tópicos durante el embarazo pese a baja "
            "absorción sistémica (pp. 2769-2770, 2772)."
        ),
    ),
    _drug(
        "DRG-ADAPALENO",
        "Adapaleno",
        "Adapalene",
        "Adapaleno",
        ["Adapaleno", "Adapalene", "Differin"],
        "FAM-RETINOIDES-TOPICOS",
        "Retinoide tópico de tercera generación selectivo RAR-β, γ",
        "pp. 2769-2772, 2810",
        "medium",
        [
            "Acné vulgar (primera línea tópica, estable a la luz solar y compatible con peróxido de benzoílo)",
        ],
        (
            "Retinoide tópico sintético de tercera generación lipófilo con unión selectiva a "
            "receptores RAR-β y RAR-γ; penetra rápidamente en aberturas foliculares, normaliza la "
            "diferenciación epitelial y reduce la inflamación con menor irritación (+) que "
            "tretinoína o tazaroteno (pp. 2769-2772)."
        ),
        "Absorción sistémica mínima a través de la piel intacta; alta lipofilia folicular (p. 2772)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Estable frente a fotodegradación solar y oxidación por peróxido de benzoílo (p. 2772); biotransformación hepática mínima de fracción absorbida.",
        "Excreción biliar de la fracción mínimamente absorbida.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        (
            "No se recomienda el uso de retinoides tópicos durante el embarazo pese a baja "
            "absorción sistémica (p. 2772)."
        ),
    ),
    _drug(
        "DRG-TRIFAROTENO",
        "Trifaroteno",
        "Trifarotene",
        "Trifaroteno",
        ["Trifaroteno", "Trifarotene", "Aklief"],
        "FAM-RETINOIDES-TOPICOS",
        "Retinoide tópico de cuarta generación selectivo RAR-γ",
        "pp. 2769-2772",
        "low",
        [
            "Acné vulgar en cara y tronco (crema al 0.005%)",
        ],
        (
            "Retinoide tópico de cuarta generación con selectividad optimizada por el receptor "
            "nuclear RAR-γ (isoforma predominante en la piel), modulando la queratinización e "
            "inflamación folicular con bajo perfil irritativo (+) (pp. 2769-2772)."
        ),
        "Absorción sistémica muy baja en crema al 0.005% (p. 2770)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático rápido de cualquier fracción absorbida sistémicamente.",
        "Eliminación fecal predominante.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        (
            "No se recomienda el uso de retinoides tópicos durante el embarazo; estudios en "
            "humanos no identificaron riesgo, pero dosis altas en animales (800x) causaron "
            "efectos fetales adversos (Cuadro 75-4 pie c p. 2770; p. 2772)."
        ),
    ),
    _drug(
        "DRG-ALITRETINOINA",
        "Alitretinoína (ácido 9-cis-retinoico tópico)",
        "Alitretinoin",
        "Alitretinoína",
        ["Alitretinoína", "Ácido 9-cis-retinoico", "Alitretinoin", "Panretin"],
        "FAM-RETINOIDES-TOPICOS",
        "Retinoide tópico de primera generación pan-agonista RAR/RXR",
        "pp. 2770-2772, 2810",
        "low",
        [
            "Lesiones cutáneas de sarcoma de Kaposi relacionado con sida (gel tópico al 0.1%)",
        ],
        (
            "Derivado 9-cis del ácido retinoico que se une a todos los subtipos de receptores "
            "nucleares RAR (α, β, γ) y RXR (α, β, γ), induciendo apoptosis de células malignas "
            "en lesiones cutáneas de sarcoma de Kaposi (pp. 2770-2772)."
        ),
        "Absorción sistémica generalmente baja, pero puede aumentar en lesiones extensas o ulceradas (Cuadro 75-4 pie d p. 2770)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo oxidativo hepático y epidérmico (vía CYP); aumenta la absorción percutánea de repelentes con DEET (p. 2772).",
        "Eliminación urinaria y biliar de metabolitos.",
        None,
        None,
        "Sin ajuste renal específico en uso tópico localizado.",
        "Sin ajuste hepático específico en uso tópico localizado.",
        (
            "EVITAR en embarazo: el gel al 0.1% podría causar daño fetal si ocurre absorción "
            "significativa en una mujer embarazada (Cuadro 75-4 pie d p. 2770; p. 2772)."
        ),
    ),

    # =========================================================================
    # 2. GLUCOCORTICOIDES TÓPICOS DERMATOLÓGICOS CUADRO 75-3 (13 principios:
    #    1 Goodman [Flurandrenolida], 2 FDA [Clobetasol, Halobetasol], 10 NULL)
    # =========================================================================
    _drug(
        "DRG-CLOBETASOL",
        "Clobetasol (propionato de clobetasol)",
        "Clobetasol propionate",
        "Propionato de clobetasol",
        ["Clobetasol", "Propionato de clobetasol", "Clobetasol propionate", "Temovate", "Dermovate"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 1 (superpotente) / clase 2 (0.025%)",
        "pp. 2767-2768, 2809-2810",
        "high",
        [
            "Dermatosis inflamatorias y pruriginosas graves resistentes a esteroides menos potentes (psoriasis en placa, liquen plano, eccema grave)",
            "Formulaciones al 0.05% (clase 1: crema, ungüento, gel, solución, espuma, aerosol, emulsión, loción) y 0.025% (clase 2: crema)",
        ],
        (
            "Glucocorticoide tópico fluorado superpotente (clase 1) que activa receptores "
            "intracelulares de glucocorticoides inhibiendo la transcripción de citocinas "
            "proinflamatorias, fosfolipasa A2 y proliferación epidérmica con intensa "
            "vasoconstricción cutánea (pp. 2767-2768; Cap. 50)."
        ),
        "Absorción percutánea suficiente para suprimir el eje HPA incluso sin oclusión si se exceden 50 g/semana o 2 semanas, o sobre piel inflamada/delgada (p. 2768; FDA label)",
        "No especificada en CH-75 (efecto tisular prolongado por reservorio en estrato córneo, p. 2764)",
        "Unión variable a transcortina y albúmina tras absorción sistémica",
        "Metabolismo hepático tras absorción percutánea (vía hepática de glucocorticoides; Cap. 50).",
        "Excreción renal y biliar de metabolitos conjugados.",
        (
            "Dermatosis inflamatorias graves en adultos (FDA label: Clobetasol Propionate Ointment "
            "0.05%, setid 032f1f4e-1f1c-409a-8fac-6449ee543caa, pub. 2026-08-07): aplicar capa "
            "delgada sobre el área afectada 2 veces al día con fricción suave; LIMITAR a máximo "
            "2 semanas consecutivas, NO superar 50 g por semana y NO usar vendajes oclusivos "
            "(Goodman 14e pp. 2767-2768)."
        ),
        "FDA label",
        "Sin ajuste renal directo; evitar superficies extensas en insuficiencia renal con edema o barrera alterada.",
        "Precaución en hepatopatía grave si existe absorción sistémica por uso extenso o prolongado.",
        (
            "Evitar uso extenso, prolongado o de alta potencia durante embarazo (riesgo de bajo peso "
            "al nacer y supresión suprarrenal por absorción sistémica); no aplicar en mamas durante "
            "lactancia (pp. 2767-2768)."
        ),
        bib_extra="FDA label: Clobetasol Propionate Ointment 0.05%, setid 032f1f4e-1f1c-409a-8fac-6449ee543caa, 2026-08-07",
    ),
    _drug(
        "DRG-HALOBETASOL",
        "Halobetasol (propionato de halobetasol)",
        "Halobetasol propionate",
        "Propionato de halobetasol",
        ["Halobetasol", "Propionato de halobetasol", "Halobetasol propionate", "Ultravate", "Bryhali"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 1 (0.05% superpotente) / clase 2 (0.01% loción)",
        "pp. 2767-2768, 2809-2810",
        "high",
        [
            "Psoriasis en placa y dermatosis inflamatorias graves corticosensibles de corta duración",
        ],
        (
            "Glucocorticoide tópico trihalogenado superpotente (clase 1 al 0.05%; clase 2 en "
            "loción al 0.01%) con potente acción antiinflamatoria, antipruriginosa y "
            "vasoconstrictora mediada por el receptor de glucocorticoides (Cuadro 75-3 pp. 2767-2768)."
        ),
        "Absorción percutánea elevada en áreas extensas, piel inflamada o con oclusión; riesgo de supresión del eje HPA (p. 2768; FDA label)",
        "No especificada en CH-75",
        "Unión a proteínas plasmáticas tras absorción sistémica",
        "Metabolismo hepático tras absorción percutánea.",
        "Eliminación biliar y renal de metabolitos.",
        (
            "Dermatosis inflamatorias graves en adultos (FDA label: Halobetasol Propionate "
            "Ointment 0.05%, setid 14766ad1-d61d-4838-92e1-849a929f4dbd, pub. 2024-05-29): aplicar "
            "capa delgada 1 o 2 veces al día; LIMITAR a máximo 2 semanas consecutivas, NO superar "
            "50 g/semana y NO usar vendajes oclusivos (Goodman 14e pp. 2767-2768)."
        ),
        "FDA label",
        "Sin ajuste renal específico en uso acotado ≤2 semanas y ≤50 g/semana.",
        "Precaución en hepatopatía avanzada ante riesgo de absorción sistémica.",
        (
            "Evitar uso extenso, oclusivo o prolongado durante embarazo y lactancia por riesgo "
            "de absorción sistémica de esteroide superpotente (pp. 2767-2768)."
        ),
        bib_extra="FDA label: Halobetasol Propionate Ointment 0.05%, setid 14766ad1-d61d-4838-92e1-849a929f4dbd, 2024-05-29",
    ),
    _drug(
        "DRG-FLURANDRENOLIDA",
        "Flurandrenolida (fludroxicortida)",
        "Flurandrenolide",
        "Fludroxicortida",
        ["Flurandrenolida", "Fludroxicortida", "Flurandrenolide", "Cordran"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 1 (cinta oclusiva 4 μg/cm2) / clases 4-5 (0.05%)",
        "pp. 2764, 2767-2768",
        "medium",
        [
            "Lesiones inflamatorias hiperqueratósicas o localizadas corticosensibles (cinta oclusiva impregnada 4 μg/cm2)",
            "Dermatosis inflamatorias moderadas (ungüento, crema o loción al 0.05%)",
        ],
        (
            "Glucocorticoide tópico fluorado que alcanza potencia superpotente clase 1 cuando se "
            "administra en cinta plástica oclusiva impregnada (hidratación del estrato córneo que "
            "aumenta la permeación) y potencia intermedia (clases 4-5) en ungüento/crema/loción "
            "(pp. 2764, 2767-2768)."
        ),
        "La oclusión física de la cinta impregnada eleva marcadamente la absorción percutánea y el riesgo de supresión del eje HPA y foliculitis/maceración (pp. 2764, 2768)",
        "No especificada en CH-75",
        "Unión a proteínas plasmáticas tras absorción sistémica",
        "Metabolismo hepático tras absorción percutánea.",
        "Excreción renal y fecal de metabolitos.",
        (
            "Lesiones dermatológicas corticosensibles localizadas en adultos (Goodman 14e Cuadro "
            "75-3 p. 2767): cinta impregnada oclusiva de 4 μg/cm2 (clase 1 superpotente) aplicada "
            "sobre la lesión; formulaciones no oclusivas al 0.05% (ungüento clase 4; crema/loción "
            "clase 5) 1 a 2 veces/día limitando duración a ≤2-3 semanas y evitando cara/pliegues "
            "(pp. 2767-2768, 2809)."
        ),
        "Goodman 14e",
        "Sin ajuste renal en uso localizado corto.",
        "Precaución en hepatopatía avanzada si se emplea cinta oclusiva sobre áreas amplias.",
        (
            "Evitar uso oclusivo prolongado o extenso en embarazo y lactancia por aumento de "
            "absorción sistémica (pp. 2764, 2768)."
        ),
    ),
    _drug(
        "DRG-FLUOCINONIDA",
        "Fluocinonida",
        "Fluocinonide",
        "Fluocinonida",
        ["Fluocinonida", "Fluocinonide", "Vanos", "Lidex"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 1 (0.1%) y clases 2-3 (0.05%)",
        "pp. 2767-2768",
        "medium",
        ["Dermatosis inflamatorias corticosensibles de intensidad moderada a grave (psoriasis, eccema)"],
        "Glucocorticoide tópico fluorado de potencia alta a superpotente (clase 1 al 0.1%, clase 2-3 al 0.05%) con actividad antiinflamatoria y vasoconstrictora local (Cuadro 75-3 p. 2767).",
        "Absorción percutánea incrementada por oclusión, piel lesionada o áreas extensas (p. 2768)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras absorción percutánea.",
        "Excreción renal y biliar de metabolitos.",
        None,
        None,
        "Sin ajuste renal en uso tópico localizado breve.",
        "Precaución en hepatopatía si hay uso extenso u oclusivo.",
        "Evitar uso extenso, oclusivo o en cara/pliegues durante embarazo y lactancia (p. 2768).",
    ),
    _drug(
        "DRG-DIFLORASONA",
        "Diflorasona (diacetato de diflorasona)",
        "Diflorasone diacetate",
        "Diacetato de diflorasona",
        ["Diflorasona", "Diacetato de diflorasona", "Diflorasone diacetate"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 1 (ungüento 0.05%) y clase 3 (crema 0.05%)",
        "pp. 2767-2768",
        "low",
        ["Dermatosis inflamatorias graves corticosensibles (ungüento 0.05% clase 1; crema 0.05% clase 3)"],
        "Glucocorticoide tópico fluorado de alta a muy alta potencia que suprime eritema, edema e infiltrado inflamatorio cutáneo (Cuadro 75-3 p. 2767).",
        "Absorción percutánea mayor en ungüento oclusivo (clase 1) que en crema (clase 3) (pp. 2764, 2767)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras absorción sistémica.",
        "Excreción renal y fecal de metabolitos.",
        None,
        None,
        "Sin ajuste renal en uso tópico acotado.",
        "Precaución en hepatopatía grave con uso extenso.",
        "Evitar uso extenso, prolongado u oclusivo durante embarazo y lactancia (p. 2768).",
    ),
    _drug(
        "DRG-AMCINONIDA",
        "Amcinonida",
        "Amcinonide",
        "Ancinonida",
        ["Amcinonida", "Ancinonida", "Amcinonide"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 2 (ungüento 0.1%) y clase 3 (crema 0.1%)",
        "pp. 2767-2768",
        "low",
        ["Dermatosis inflamatorias y pruriginosas corticosensibles de alta potencia"],
        "Glucocorticoide tópico fluorado de potencia alta (clases 2-3 al 0.1%) con efecto antiinflamatorio y vasoconstrictor epidérmico/dérmico (Cuadro 75-3 p. 2767).",
        "Absorción percutánea incrementada bajo oclusión o en piel lesionada (p. 2768)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras absorción sistémica.",
        "Excreción renal y biliar.",
        None,
        None,
        "Sin ajuste renal en uso localizado corto.",
        "Precaución en hepatopatía con aplicación extensa.",
        "Evitar uso extenso o prolongado durante embarazo y lactancia (p. 2768).",
    ),
    _drug(
        "DRG-DESOXIMETASONA",
        "Desoximetasona",
        "Desoximetasone",
        "Desoximetasona",
        ["Desoximetasona", "Desoximetasone", "Topicort"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 2 (0.25% / gel 0.05%) y clase 3 (0.05%)",
        "pp. 2767-2768",
        "low",
        ["Psoriasis en placa y dermatosis inflamatorias corticosensibles"],
        "Glucocorticoide tópico fluorado de potencia alta (clases 2-3) que suprime inflamación epidérmica y prurito (Cuadro 75-3 p. 2767).",
        "Absorción percutánea variable según vehículo (crema/ungüento/aerosol 0.25%, gel 0.05%) y oclusión (pp. 2767-2768)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras absorción percutánea.",
        "Excreción renal y biliar.",
        None,
        None,
        "Sin ajuste renal en uso localizado breve.",
        "Precaución en hepatopatía avanzada ante absorción sistémica.",
        "Evitar uso extenso o prolongado en embarazo y lactancia; no aplicar en cara ni pliegues (p. 2768).",
    ),
    _drug(
        "DRG-HALCINONIDA",
        "Halcinonida",
        "Halcinonide",
        "Halcinonida",
        ["Halcinonida", "Halcinonide", "Halog"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 2 (crema, ungüento, solución al 0.1%)",
        "pp. 2767-2768",
        "low",
        ["Dermatosis inflamatorias graves corticosensibles"],
        "Glucocorticoide tópico halogenado de potencia alta (clase 2 al 0.1%) con intensa supresión de eritema y edema cutáneo (Cuadro 75-3 p. 2767).",
        "Absorción percutánea con riesgo de supresión del eje HPA en uso extenso u oclusivo (p. 2768)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras absorción percutánea.",
        "Excreción renal y biliar.",
        None,
        None,
        "Sin ajuste renal en uso localizado breve.",
        "Precaución en hepatopatía con aplicación extensa.",
        "Evitar uso extenso o prolongado en embarazo y lactancia; evitar cara y pliegues (p. 2768).",
    ),
    _drug(
        "DRG-CLOCORTOLONA",
        "Clocortolona (pivalato de clocortolona)",
        "Clocortolone pivalate",
        "Pivalato de clocortolona",
        ["Clocortolona", "Pivalato de clocortolona", "Clocortolone pivalate", "Cloderm"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clase 4 (potencia intermedia, crema 0.1%)",
        "pp. 2767-2768",
        "low",
        ["Dermatosis inflamatorias y pruriginosas corticosensibles de potencia intermedia"],
        "Glucocorticoide tópico halogenado de potencia intermedia (clase 4, crema al 0.1%) (Cuadro 75-3 p. 2767).",
        "Absorción percutánea moderada, aumentada por oclusión o daño de barrera (p. 2768)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras absorción sistémica.",
        "Excreción renal y biliar.",
        None,
        None,
        "Sin ajuste renal en uso tópico limitado.",
        "Sin ajuste hepático en uso tópico limitado.",
        "Evitar uso extenso o prolongado durante embarazo y lactancia (p. 2768).",
    ),
    _drug(
        "DRG-FLUOCINOLONA",
        "Fluocinolona (acetónido de fluocinolona)",
        "Fluocinolone acetonide",
        "Acetonida de fluocinolona",
        ["Fluocinolona", "Acetónido de fluocinolona", "Fluocinolone acetonide", "Synalar", "Derma-Smoothe"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico clases 4 a 6 (0.025% y 0.01%)",
        "pp. 2767-2768, 2807",
        "medium",
        [
            "Dermatitis atópica, psoriasis de cuero cabelludo y dermatosis inflamatorias leves a moderadas (0.025% ungüento/crema; 0.01% aceite/champú/solución/crema)",
            "Melasma en triple combinación fija (hidroquinona 4% + fluocinolona 0.01% + tretinoína 0.05%)",
        ],
        "Glucocorticoide tópico fluorado de potencia intermedia a baja según vehículo y concentración (clases 4, 5 y 6; Cuadro 75-3 pp. 2767-2768).",
        "Absorción percutánea baja en formulaciones 0.01% y moderada en ungüento 0.025% u oclusión de cuero cabelludo (pp. 2764, 2768)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras absorción percutánea.",
        "Excreción renal y biliar.",
        None,
        None,
        "Sin ajuste renal en uso tópico acotado.",
        "Sin ajuste hepático en uso tópico acotado.",
        "Evitar uso extenso, oclusivo o prolongado durante embarazo y lactancia (p. 2768).",
    ),
    _drug(
        "DRG-DESONIDA",
        "Desonida",
        "Desonide",
        "Desonida",
        ["Desonida", "Desonide", "DesOwen", "Verdeso"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico no fluorado clases 5-6 (baja potencia, 0.05%)",
        "pp. 2768, 2809-2810",
        "medium",
        [
            "Dermatitis atópica y dermatosis inflamatorias leves a moderadas en áreas sensibles (cara, pliegues axilares/inguinales) por ser no fluorado",
        ],
        "Glucocorticoide tópico no fluorado de potencia baja a media-baja (clase 5 en gel/ungüento 0.05%; clase 6 en crema/loción/espuma 0.05%) con menor riesgo de atrofia y dermatitis peribucal que los fluorados (p. 2768).",
        "Absorción percutánea baja; riesgo de supresión HPA si se aplica en áreas extensas en niños pequeños (pp. 2765, 2768)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras absorción percutánea.",
        "Excreción renal y biliar.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Preferible a corticoides potentes si se requiere tratamiento tópico acotado en embarazo; evitar áreas extensas o mamas en lactancia (p. 2768).",
    ),
    _drug(
        "DRG-PREDNICARBATO",
        "Prednicarbato",
        "Prednicarbate",
        "Prednicarbato",
        ["Prednicarbato", "Prednicarbate", "Dermatop"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico no fluorado clase 5 (potencia media-baja, 0.1%)",
        "p. 2768",
        "low",
        ["Dermatosis inflamatorias corticosensibles (ungüento al 0.1%, clase 5 no fluorado)"],
        "Diéster no halogenado de prednisolona de potencia media-baja (clase 5, ungüento al 0.1%) con actividad antiinflamatoria tópica y menor potencial atrógeno que esteroides fluorados (Cuadro 75-3 p. 2768).",
        "Absorción percutánea baja en piel intacta",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Hidrólisis rápida en dermis a prednisolona-17-etilcarbonato y prednisolona inactiva sistémicamente.",
        "Excreción renal de metabolitos inactivos.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Evitar uso extenso o prolongado durante embarazo y lactancia (p. 2768).",
    ),
    _drug(
        "DRG-ALCLOMETASONA",
        "Alclometasona (dipropionato de alclometasona)",
        "Alclometasone dipropionate",
        "Dipropionato de alclometasona",
        ["Alclometasona", "Dipropionato de alclometasona", "Alclometasone dipropionate", "Aclovate"],
        "FAM-CORTICOESTEROIDES-TOPICOS-DERM",
        "Glucocorticoide tópico no fluorado clase 6 (baja potencia, 0.05%)",
        "p. 2768",
        "low",
        ["Dermatosis inflamatorias leves y áreas cutáneas sensibles (crema o ungüento al 0.05%, clase 6)"],
        "Glucocorticoide tópico no fluorado de baja potencia (clase 6 al 0.05%) apropiado para piel delgada o mantenimiento tras esteroides más potentes (Cuadro 75-3 p. 2768).",
        "Absorción percutánea baja (~3% en piel intacta)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático tras mínima absorción percutánea.",
        "Excreción renal y biliar.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Evitar áreas extensas o aplicación prolongada en embarazo y lactancia (p. 2768).",
    ),

    # =========================================================================
    # 3. ANÁLOGOS DE VITAMINA D Y FOTOQUIMIOTERAPIA (4 principios:
    #    2 Goodman [Calcipotriol, Metoxsaleno], 1 FDA [ALA], 1 NULL [MAL])
    # =========================================================================
    _drug(
        "DRG-CALCIPOTRIOL",
        "Calcipotriol (calcipotrieno)",
        "Calcipotriene",
        "Calcipotriol",
        ["Calcipotriol", "Calcipotrieno", "Calcipotriene", "Dovonex", "Daivonex"],
        "FAM-VITAMINA-D",
        "Análogo tópico de vitamina D antipsoriásico",
        "pp. 2773-2774, 2810",
        "high",
        [
            "Psoriasis en placa de cuerpo y cuero cabelludo (monoterapia o combinado con glucocorticoides tópicos)",
            "Usos fuera de etiqueta: morfea, vitíligo, ictiosis congénita y queratosis actínica (combinado con 5-fluorouracilo)",
        ],
        (
            "Análogo sintético de vitamina D que se une al receptor nuclear de vitamina D (VDR), "
            "heterodimeriza con RXR-α y se fija a elementos de respuesta a vitamina D en el DNA, "
            "modulando la diferenciación epidérmica e inhibiendo la proliferación queratinocítica "
            "y la inflamación psoriásica (p. 2774; Cap. 52)."
        ),
        "Absorción percutánea limitada en dosis recomendadas; dosis acumulativas >100 g/semana causan absorción sistémica con hipercalcemia e hipercalciuria (p. 2774)",
        "No especificada en CH-75 (hipercalcemia resuelve días después de suspender, p. 2774)",
        "No especificada en CH-75",
        "Inactivación hepática rápida de la fracción absorbida; químicamente inactivado en piel por compuestos tópicos ácidos (ácido salicílico o ácido láctico) (p. 2774).",
        "Excreción biliar de metabolitos inactivos.",
        (
            "Psoriasis en placa de cuerpo o cuero cabelludo en adultos (Goodman 14e p. 2774): "
            "aplicación tópica 2 veces al día (frecuentemente combinado con corticoesteroides "
            "tópicos para reducir irritación), SIN SUPERAR la dosis acumulativa máxima de "
            "100 g/semana para prevenir hipercalcemia e hipercalciuria."
        ),
        "Goodman 14e",
        "Precaución en enfermedad renal o hipercalcemia/hipercalciuria basal; respetar estrictamente el techo de 100 g/semana (p. 2774).",
        "Sin ajuste hepático específico en uso tópico dentro del límite semanal.",
        "Evitar uso extenso en embarazo y lactancia; no aplicar en mamas durante lactancia.",
    ),
    _drug(
        "DRG-METOXSALENO",
        "Metoxsaleno (8-metoxipsoraleno)",
        "Methoxsalen",
        "Metoxsaleno",
        ["Metoxsaleno", "8-metoxipsoraleno", "8-MOP", "Methoxsalen", "Oxsoralen", "Uvadex"],
        "FAM-FOTOQUIMIOTERAPIA-DERM",
        "Psoraleno fotosensibilizante para PUVA y fotoféresis extracorporal (ECP)",
        "pp. 2774-2777",
        "high",
        [
            "Psoriasis grave refractaria (PUVA oral o baño)",
            "Vitíligo localizado (loción 1% PUVA tópica) o extenso (PUVA oral)",
            "Linfoma cutáneo de linfocitos T (CTCL) mediante fotoféresis extracorporal (ECP)",
            "Usos fuera de etiqueta: dermatitis atópica, alopecia areata, liquen plano, urticaria pigmentosa, EICH",
        ],
        (
            "Furocumarina lipófila (8-metoxipsoraleno) que se intercala en el DNA; al activarse "
            "con radiación UVA2 (320-340 nm) induce fotoadición a pirimidinas (tipo I) y especies "
            "reactivas de oxígeno (tipo II), generando efectos antiproliferativos, inmunodepresores, "
            "antiinflamatorios y estimulación de melanocitos (pp. 2775-2777)."
        ),
        "Formulaciones solubilizadas en gel se absorben rápidamente; alimentos grasos reducen Cmax pero disminuyen náuseas; primer paso hepático saturable significativo (p. 2776)",
        "t1/2 sérica ~1 h, pero la piel permanece fotosensible durante 8 a 12 h (pico de fotosensibilidad 1 a 2 h post-ingestión; p. 2776)",
        "Alta unión a albúmina sérica",
        "Metabolismo hepático extenso de primer paso (saturable) con hidroxilación y glucuronidación (p. 2776).",
        "Excreción urinaria predominante de metabolitos en 24 h.",
        (
            "PUVA oral en adultos (Goodman 14e p. 2776): cápsulas de 10 mg (solubilizadas o "
            "micronizadas), 10 a 70 mg VO según peso (0.4 a 0.6 mg/kg) tomados 1.5 a 2 h antes "
            "de la exposición a UVA2 (320-340 nm); proteger ojos con lentes bloqueadores de UVA "
            "el día del tratamiento. PUVA tópica en vitíligo: loción al 1% o baño diluido. ECP "
            "en CTCL: inyección directa en plasma extracorporal 2 días consecutivos cada 2 a 4 "
            "semanas (pp. 2776-2777)."
        ),
        "Goodman 14e",
        "Precaución en insuficiencia renal por acumulación de metabolitos; evaluar PUVA tópica/baño si aplica.",
        "Precaución por metabolismo hepático saturable y riesgo de hepatotoxicidad aguda (Cuadro 75-6 pp. 2775-2776).",
        (
            "No puede descartarse el riesgo fetal en PUVA y existe evidencia de toxicidad fetal "
            "en ratas con ECP (Cuadro 75-6 p. 2775); evitar durante embarazo y lactancia."
        ),
    ),
    _drug(
        "DRG-ACIDO-AMINOLEVULINICO",
        "Ácido aminolevulínico (δ-ALA tópico para PDT)",
        "Aminolevulinic acid hydrochloride",
        "Ácido aminolevulínico",
        ["Ácido aminolevulínico", "δ-ALA", "Aminolevulinic acid", "Levulan Kerastick", "Ameluz"],
        "FAM-FOTOQUIMIOTERAPIA-DERM",
        "Profármaco fotosensibilizante tópico para terapia fotodinámica (PDT)",
        "pp. 2774-2777",
        "medium",
        [
            "Queratosis actínica precancerosa (terapia fotodinámica con luz azul 410-420 nm o luz roja 630-635 nm)",
            "Usos fuera de etiqueta: cáncer cutáneo superficial no melanoma, acné, fotorrejuvenecimiento, verrugas",
        ],
        (
            "Profármaco tópico que elude la retroalimentación negativa sobre la δ-ALA sintasa en "
            "la vía del hem, provocando acumulación selectiva de protoporfirina IX en epidermis, "
            "glándulas sebáceas y queratinocitos neoplásicos; la luz visible + O2 genera especies "
            "reactivas de oxígeno y apoptosis celular (fig. 75-2 pp. 2775, 2777)."
        ),
        "Aplicación tópica lesional con absorción sistémica despreciable en uso localizado",
        "t1/2 de porfirinas acumuladas en piel ~30 h (requiere fotoprotección estricta ≥48 h tras PDT; p. 2777)",
        "No aplica (acción intracelular cutánea local)",
        "Conversión intracelular epidérmica a protoporfirina IX y hem (fig. 75-2 p. 2777).",
        "Eliminación fisiológica vía catabolismo del hem.",
        (
            "Queratosis actínica en adultos — aplicación exclusivamente por profesional de salud "
            "(FDA label: LEVULAN KERASTICK 20%, setid e45cc371-9ebc-4904-12bc-65cb4e2817ad, pub. "
            "2024-09-12): reconstituir el aplicador con 354 mg de clorhidrato de ácido "
            "aminolevulínico en 1.5 mL de vehículo (solución 20%), aplicar directamente sobre "
            "lesiones objetivo e iluminar con luz azul (410-420 nm) tras 14 a 18 h en cara/cuero "
            "cabelludo o 3 h con oclusión en extremidades superiores; repetir a las 8 semanas si "
            "persisten lesiones y proteger estrictamente de la luz solar/intensa ≥48 h (Goodman 14e p. 2777)."
        ),
        "FDA label",
        "Sin ajuste renal en PDT tópica localizada.",
        "Sin ajuste hepático en PDT tópica localizada; contraindicado en porfiria cutánea.",
        "No puede descartarse el riesgo fetal (Cuadro 75-6 p. 2775); evitar en embarazo salvo beneficio claro.",
        bib_extra="FDA label: LEVULAN KERASTICK (aminolevulinic acid HCl 20%), setid e45cc371-9ebc-4904-12bc-65cb4e2817ad, 2024-09-12",
    ),
    _drug(
        "DRG-METILAMINOLEVULINATO",
        "Metilaminolevulinato",
        "Methyl aminolevulinate",
        "Cloridrato de aminolevulinato de metila",
        ["Metilaminolevulinato", "Methyl aminolevulinate", "Metvix", "Metvixia"],
        "FAM-FOTOQUIMIOTERAPIA-DERM",
        "Profármaco éster metílico fotosensibilizante para PDT (no comercializado en EE. UU.)",
        "pp. 2774-2777",
        "low",
        ["Queratosis actínica mediante terapia fotodinámica con luz roja/azul (aprobado en varios países fuera de EE. UU.)"],
        "Éster metílico del ácido aminolevulínico que penetra queratinocitos displásicos y se hidroliza a δ-ALA formando protoporfirina IX fotoactivable con generación de especies reactivas de oxígeno y apoptosis (Cuadro 75-6 pp. 2775, 2777).",
        "Aplicación tópica lesional; absorción sistémica mínima",
        "t1/2 de porfirinas cutáneas ~30 h (fotoprotección ≥48 h; p. 2777)",
        "No aplica",
        "Desesterificación cutánea a δ-ALA y conversión enzimática a protoporfirina IX (p. 2777).",
        "Catabolismo fisiológico del hem.",
        None,
        None,
        "Sin ajuste renal en uso tópico localizado.",
        "Contraindicado en porfirias; sin ajuste hepático específico en uso tópico localizado.",
        "No puede descartarse el riesgo en embarazo (Cuadro 75-6 p. 2775).",
    ),

    # =========================================================================
    # 4. ANTIMICROBIANOS TÓPICOS Y ACNÉ EXCLUSIVOS DE CH-75 (6 principios:
    #    1 Goodman [Mafenida], 1 FDA [Sareciclina], 4 NULL)
    # =========================================================================
    _drug(
        "DRG-MAFENIDA",
        "Mafenida (acetato de mafenida)",
        "Mafenide acetate",
        "Acetato de mafenida",
        ["Mafenida", "Acetato de mafenida", "Mafenide acetate", "Sulfamylon"],
        "FAM-SULFONAMIDAS",
        "Sulfonamida tópica para quemaduras con difusión a través de escaras",
        "pp. 2783, 2811",
        "high",
        [
            "Tratamiento tópico adjunto de infecciones en heridas por quemaduras graves (excelente penetración a través de escaras y tejido desvascularizado, cobertura contra P. aeruginosa, grampositivos y algunos anaerobios)",
        ],
        (
            "Sulfonamida tópica bacteriostática de amplio espectro (grampositivos, gramnegativos "
            "incluida Pseudomonas aeruginosa y anaerobios) con alta solubilidad que difunde a "
            "través de escaras avasculares; tanto mafenida como su metabolito p-carboxibencenosulfonamida "
            "inhiben la anhidrasa carbónica (p. 2783)."
        ),
        "Absorción sistémica sustancial a través de quemaduras extensas desepitelizadas (riesgo de acidosis metabólica; p. 2783)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Desaminación rápida a metabolito ácido p-carboxibencenosulfónico (también inhibidor de anhidrasa carbónica; p. 2783).",
        "Eliminación renal de mafenida y su metabolito inhibidor de anhidrasa carbónica (p. 2783).",
        (
            "Heridas por quemaduras en adultos (Goodman 14e p. 2783): crema tópica con 85 mg/g de "
            "acetato de mafenida o solución tópica al 5% reconstituida a partir de sobres con "
            "50 g de polvo; vigilar estado ácido-base/bicarbonato y función renal en superficies "
            "extensas (pp. 2783, 2811)."
        ),
        "Goodman 14e",
        (
            "ALTO RIESGO DE ACIDOSIS METABÓLICA HIPERCLORÉMICA en insuficiencia renal o aplicación "
            "sobre grandes superficies quemadas por acumulación de inhibidores de la anhidrasa "
            "carbónica; vigilar gases arteriales, bicarbonato y creatinina (p. 2783)."
        ),
        "Sin ajuste hepático directo; vigilar estado ácido-base en quemados críticos.",
        "Evitar uso sobre superficies extensas durante embarazo y lactancia; riesgo de hemólisis en déficit de G6PD (p. 2783).",
    ),
    _drug(
        "DRG-SARECICLINA",
        "Sareciclina",
        "Sarecycline",
        "Sareciclina",
        ["Sareciclina", "Sarecycline", "Seysara"],
        "FAM-TETRACICLINAS",
        "Tetraciclina oral de espectro estrecho para acné vulgar",
        "p. 2782",
        "medium",
        [
            "Acné vulgar inflamatorio moderado a grave (espectro antimicrobiano estrecho con menor alteración del microbioma GI/vulvovaginal y menor fotosensibilización que doxiciclina/tetraciclina)",
        ],
        (
            "Antibiótico oral de la familia de las tetraciclinas con espectro estrecho orientado a "
            "Cutibacterium acnes y potente efecto antiinflamatorio cutáneo; inhibe la síntesis "
            "proteica bacteriana en la subunidad 30S con menor impacto sobre flora gramnegativa "
            "intestinal y vaginal (p. 2782)."
        ),
        "Buena absorción GI; puede administrarse con o sin alimentos para minimizar molestias GI (p. 2782; FDA Seysara)",
        "No especificada en CH-75 (~21-22 h en etiqueta FDA)",
        "Moderada-alta a proteínas plasmáticas",
        "Metabolismo hepático mínimo (epimerización no enzimática y metabolismo menor).",
        "Excreción fecal y urinaria predominantemente como fármaco inalterado.",
        (
            "Acné vulgar inflamatorio en adultos y ≥9 años según peso corporal (FDA label: "
            "SEYSARA, setid b200957c-3004-4988-be97-9fd619a83649, pub. 2024-06-05): 60 mg VO "
            "cada 24 h (33 a 54 kg), 100 mg VO cada 24 h (55 a 84 kg) o 150 mg VO cada 24 h "
            "(85 a 136 kg), con o sin alimentos y con abundante líquido para prevenir irritación "
            "esofágica; reevaluar si no mejora a las 12 semanas (Goodman 14e p. 2782)."
        ),
        "FDA label",
        "Sin ajuste específico en insuficiencia renal leve a moderada; vigilar toxicidad de clase tetraciclina en IR grave.",
        "Precaución en hepatopatía grave.",
        (
            "CONTRAINDICADA durante el embarazo y en menores de 8 años (decoloración dental "
            "permanente e inhibición del crecimiento óseo por clase tetraciclina; p. 2782); no "
            "recomendada en lactancia."
        ),
        bib_extra="FDA label: SEYSARA (sarecycline tablets), setid b200957c-3004-4988-be97-9fd619a83649, 2024-06-05",
    ),
    _drug(
        "DRG-PEROXIDO-DE-BENZOILO",
        "Peróxido de benzoílo",
        "Benzoyl peroxide",
        "Peróxido de benzoíla",
        ["Peróxido de benzoílo", "Peróxido de benzoíla", "Benzoyl peroxide", "Epsolay"],
        "FAM-ANTIMICROBIANOS-DERM-TOPICOS",
        "Agente antibacteriano oxidante y comedolítico tópico para acné",
        "pp. 2772, 2782, 2810-2811",
        "medium",
        [
            "Acné vulgar leve a moderado (monoterapia o combinado con retinoides/antibióticos tópicos para prevenir resistencia de C. acnes)",
            "Rosácea papulopustulosa (formulación encapsulada)",
        ],
        (
            "Agente oxidante tópico que libera especies reactivas de oxígeno dentro de la unidad "
            "pilosebácea con potente efecto bactericida frente a Cutibacterium acnes (sin inducir "
            "resistencia bacteriana) y leve actividad comedolítica (pp. 2782, 2810)."
        ),
        "Absorción percutánea limitada; se convierte en ácido benzoico en la piel",
        "No especificada en CH-75",
        "No aplica",
        "Conversión cutánea a ácido benzoico sin metabolismo hepático significativo.",
        "Excreción urinaria rápida como ácido benzoico/hipurato.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Absorción sistémica muy baja; compatible en uso tópico localizado evaluando riesgo-beneficio.",
    ),
    _drug(
        "DRG-ACIDO-AZELAICO",
        "Ácido azelaico",
        "Azelaic acid",
        "Ácido azelaico",
        ["Ácido azelaico", "Azelaic acid", "Finacea", "Azelex"],
        "FAM-ANTIMICROBIANOS-DERM-TOPICOS",
        "Ácido dicarboxílico tópico antiacneico, antirrosácea y despigmentante",
        "pp. 2782, 2807, 2810",
        "medium",
        [
            "Acné vulgar (especialmente con hiperpigmentación posinflamatoria)",
            "Rosácea papulopustulosa",
            "Hiperpigmentación epidérmica (alternativa menos potente que hidroquinona)",
        ],
        (
            "Ácido dicarboxílico natural aislado de Malassezia furfur que inhibe la tirosinasa "
            "melanocítica y ejerce efectos comedolítico leve, antimicrobiano y antiinflamatorio "
            "cutáneos (pp. 2807, 2810)."
        ),
        "Absorción percutánea baja (~4% de la dosis tópica)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "β-oxidación mitocondrial parcial de la pequeña fracción absorbida.",
        "Excreción urinaria predominante sin cambios.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Baja absorción sistémica; frecuentemente preferido como alternativa tópica en embarazo cuando se evitan retinoides e hidroquinona.",
    ),
    _drug(
        "DRG-SULFADIAZINA-ARGENTICA",
        "Sulfadiazina argéntica",
        "Silver sulfadiazine",
        "Sulfadiazina de prata",
        ["Sulfadiazina argéntica", "Sulfadiazina de plata", "Sulfadiazina de prata", "Silver sulfadiazine", "Silvadene"],
        "FAM-SULFONAMIDAS",
        "Antimicrobiano tópico de plata y sulfonamida para quemaduras",
        "pp. 2783, 2811",
        "medium",
        [
            "Quemaduras cutáneas (nota crítica CH-75: ensayos recientes no demuestran eficacia profiláctica/terapéutica en quemaduras de espesor parcial ni úlceras venosas y puede retrasar la reepitelización)",
        ],
        (
            "Complejo de plata y sulfadiazina que se une al DNA bacteriano e inhibe su replicación, "
            "con actividad bactericida frente a grampositivos (incluido MRSA) y gramnegativos "
            "(incluida P. aeruginosa), aunque puede retrasar la reepitelización (pp. 2783, 2811)."
        ),
        "Absorción sistémica de sulfadiazina y plata posible en quemaduras extensas (riesgo raro de argiria y toxicidad por sulfonamidas; p. 2783)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Fracción de sulfadiazina absorbida sufre acetilación hepática; la plata puede depositarse tisularmente (argiria en uso extenso; p. 2783).",
        "Excreción renal de sulfadiazina absorbida.",
        None,
        None,
        "Precaución en insuficiencia renal si se aplica en quemaduras extensas por absorción sistémica de sulfadiazina.",
        "Precaución en hepatopatía grave si existe aplicación en áreas quemadas extensas.",
        "Evitar en embarazo a término, recién nacidos/prematuros y lactancia por riesgo de kernicterus asociado a sulfonamidas absorbidas.",
    ),
    _drug(
        "DRG-OZENOXACINA",
        "Ozenoxacina",
        "Ozenoxacin",
        "Ozenoxacino",
        ["Ozenoxacina", "Ozenoxacino", "Ozenoxacin", "Xepi"],
        "FAM-FLUOROQUINOLONAS",
        "Quinolona tópica bactericida (crema 1%) para impétigo",
        "pp. 2783, 2811",
        "low",
        ["Impétigo causado por S. aureus o S. pyogenes en pacientes ≥2 meses (crema 1% 2x/día por 5 días)"],
        (
            "Quinolona tópica no fluorada bactericida que inhibe la DNA girasa A y la "
            "topoisomerasa IV bacterianas, bloqueando la replicación del DNA de S. aureus y "
            "S. pyogenes (p. 2783)."
        ),
        "Absorción sistémica despreciable tras aplicación tópica en crema al 1%",
        "No especificada en CH-75",
        "No aplica (acción local cutánea)",
        "Metabolismo sistémico irrelevante por absorción percutánea mínima.",
        "Eliminación local sin exposición sistémica clínica.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Absorción sistémica mínima; datos clínicos limitados en embarazo y lactancia.",
    ),

    # =========================================================================
    # 5. ECTOPARASITICIDAS EXCLUSIVOS DE CH-75 (6 principios:
    #    2 FDA [Permetrina, Spinosad], 4 NULL)
    # =========================================================================
    _drug(
        "DRG-PERMETRINA",
        "Permetrina",
        "Permethrin",
        "Permetrina",
        ["Permetrina", "Permethrin", "Elimite", "Nix"],
        "FAM-ECTOPARASITICIDAS-DERM",
        "Piretroide sintético tópico (primera línea en escabiosis y pediculosis)",
        "pp. 2789, 2812",
        "high",
        [
            "Escabiosis (crema al 5% con receta médica; primera línea en adultos y lactantes ≥2 meses)",
            "Pediculosis de la cabeza (loción o crema al 1% de venta libre)",
        ],
        (
            "Piretroide sintético que altera los canales de transporte de Na+ en las membranas "
            "neuronales de ácaros y piojos, provocando despolarización sostenida, neurotoxicidad "
            "y parálisis mortal del ectoparásito (pp. 2789, 2812)."
        ),
        "Absorción percutánea muy baja (<2% de la dosis tópica)",
        "No especificada en CH-75 (hidrólisis rápida por esterasas plasmáticas)",
        "No especificada en CH-75",
        "Hidrólisis rápida por esterasas plasmáticas/hepáticas a metabolitos inactivos.",
        "Excreción urinaria de metabolitos inactivos.",
        (
            "Escabiosis en adultos (FDA label: Permethrin Cream 5%, setid "
            "0c92aca1-0daa-4b24-9348-f9d42fec478a, pub. 2026-03-04): masajear cuidadosamente "
            "30 g (dosis habitual para un adulto promedio) de crema al 5% desde el cuello/cabeza "
            "hasta las plantas de los pies y lavar mediante ducha/baño después de 8 a 14 h "
            "(generalmente una aplicación es curativa; repetir solo si se demuestran ácaros vivos "
            "a los 14 días). Pediculosis: loción/crema al 1% (Goodman 14e p. 2789)."
        ),
        "FDA label",
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        (
            "Baja absorción sistémica y seguridad favorable; aprobada desde los 2 meses de edad "
            "(p. 2789); opción tópica preferida frente a lindano en embarazo/lactancia."
        ),
        bib_extra="FDA label: Permethrin Cream 5%, setid 0c92aca1-0daa-4b24-9348-f9d42fec478a, 2026-03-04",
    ),
    _drug(
        "DRG-SPINOSAD",
        "Spinosad",
        "Spinosad",
        "Espinosade",
        ["Spinosad", "Espinosade", "Natroba"],
        "FAM-ECTOPARASITICIDAS-DERM",
        "Ectoparasiticida tópico en suspensión al 0.9% (pediculosis y escabiosis)",
        "pp. 2789, 2812-2813",
        "medium",
        [
            "Pediculosis de la cabeza en pacientes ≥6 meses (suspensión tópica al 0.9%)",
            "Escabiosis en adultos y niños (etiqueta FDA)",
        ],
        (
            "Mezcla natural de espinosinas A y D que provoca excitación neuronal sostenida del "
            "SNC del insecto y contracciones musculares involuntarias, conduciendo a parálisis "
            "y muerte del parásito (pp. 2789, 2812-2813)."
        ),
        "Absorción sistémica indetectable en piel intacta; contiene alcohol bencílico como excipiente (evitar en menores de 6 meses)",
        "No especificada en CH-75",
        "No aplica",
        "Sin metabolismo sistémico relevante tras uso tópico cutáneo.",
        "Eliminación local mediante lavado con agua tibia.",
        (
            "Pediculosis de la cabeza en adultos y ≥6 meses (FDA label: Spinosad Topical "
            "Suspension 0.9% [9 mg/g, frasco de 120 mL], setid 0d6e2507-3669-441e-b5ba-86087fd2955d, "
            "pub. 2024-01-29): agitar y aplicar cantidad suficiente (hasta 120 mL según largo del "
            "cabello) para cubrir cuero cabelludo y pelo secos, dejar 10 min y enjuagar con agua "
            "tibia; repetir a los 7 días solo si persisten piojos vivos. Escabiosis: cubrir cuerpo "
            "del cuello a plantas, secar 10 min y dejar ≥6 h antes del baño (Goodman 14e p. 2789)."
        ),
        "FDA label",
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Absorción sistémica indetectable; evitar en lactantes <6 meses por alcohol bencílico del vehículo (p. 2789).",
        bib_extra="FDA label: Spinosad Topical Suspension 0.9%, setid 0d6e2507-3669-441e-b5ba-86087fd2955d, 2024-01-29",
    ),
    _drug(
        "DRG-LINDANO",
        "Lindano",
        "Lindane",
        "Lindano",
        ["Lindano", "Lindane", "Gamma-hexaclorociclohexano"],
        "FAM-ECTOPARASITICIDAS-DERM",
        "Ectoparasiticida tópico de segunda línea con advertencia en recuadro negro por neurotoxicidad",
        "pp. 2789, 2812",
        "high",
        [
            "Tratamiento estrictamente de segunda línea de escabiosis y pediculosis solo cuando fallan o están contraindicados agentes más seguros (no comercializado activamente en EE. UU.)",
        ],
        (
            "Compuesto organoclorado (referido en texto de traducción CH-75 p. 2789 junto a "
            "organofosforados) que induce hiperestimulación neuronal y parálisis final de los "
            "parásitos, con potencial neurotóxico grave en SNC humano tras absorción percutánea "
            "(pp. 2789, 2812)."
        ),
        "Absorción percutánea significativa (hasta 10% en piel intacta y mucho mayor en piel inflamada, dermatitis atópica, psoriasis o uso prolongado; pp. 2789, 2812)",
        "Prolongada tras absorción por almacenamiento lipófilo",
        "Unión a lípidos plasmáticos y tejido adiposo/SNC",
        "Metabolismo hepático lento por descloración oxidativa.",
        "Excreción urinaria y fecal lenta de metabolitos clorados.",
        None,
        None,
        "Evitar en insuficiencia renal o pacientes debilitados con peso <50 kg por mayor neurotoxicidad (p. 2789).",
        "Evitar en hepatopatía significativa por aclaramiento lento del xenobiótico lipófilo.",
        (
            "CONTRAINDICADO en lactantes prematuros y pacientes con trastornos convulsivos; evitar "
            "en embarazo, lactancia (se excreta en leche materna), niños/adultos <50 kg y dermatosis "
            "con barrera alterada (advertencia en recuadro negro FDA; p. 2789)."
        ),
    ),
    _drug(
        "DRG-ALCOHOL-BENCILICO",
        "Alcohol bencílico (loción tópica 5%)",
        "Benzyl alcohol",
        "Álcool benzílico",
        ["Alcohol bencílico", "Álcool benzílico", "Benzyl alcohol", "Ulesfia"],
        "FAM-ECTOPARASITICIDAS-DERM",
        "Pediculicida tópico no neurotóxico (asfixiante físico, loción 5%)",
        "pp. 2789, 2812",
        "low",
        ["Pediculosis de la cabeza en pacientes ≥6 meses (loción al 5%)"],
        (
            "Inhibe el cierre de los espiráculos respiratorios de los piojos, permitiendo que el "
            "vehículo oleoso obstruya los espiráculos y provoque la asfixia del insecto con baja "
            "probabilidad de resistencia (pp. 2789, 2812)."
        ),
        "Absorción sistémica baja en mayores de 6 meses; contraindicado en neonatos por síndrome de jadeo (gasping syndrome) por alcohol bencílico",
        "No especificada en CH-75",
        "No aplica",
        "Oxidación hepática a ácido benzoico y conjugación con glicina a ácido hipúrico.",
        "Excreción urinaria como ácido hipúrico.",
        None,
        None,
        "Sin ajuste renal en uso tópico acotado.",
        "Sin ajuste hepático en uso tópico acotado.",
        "Aprobado solo a partir de los 6 meses de edad (p. 2789); evitar exposición en neonatos.",
    ),
    _drug(
        "DRG-ABAMETAPIR",
        "Abametapir",
        "Abametapir",
        "Abametapir",
        ["Abametapir", "Xeglyze"],
        "FAM-ECTOPARASITICIDAS-DERM",
        "Pediculicida y ovicida tópico de dosis única (loción 0.74%)",
        "pp. 2789, 2812",
        "low",
        ["Pediculosis de la cabeza en pacientes ≥6 meses (loción 0.74%, aplicación única de 10 min)"],
        (
            "Inhibe metaloproteinasas críticas para la supervivencia del piojo y el desarrollo "
            "embrionario del huevo, proporcionando actividad pediculicida y ovicida en una sola "
            "aplicación (pp. 2789, 2812)."
        ),
        "Absorción sistémica baja tras aplicación única de 10 min sobre pelo y cuero cabelludo secos (p. 2789)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático (CYP1A2) a metabolito carboxílico.",
        "Eliminación renal de metabolitos.",
        None,
        None,
        "Sin ajuste renal en aplicación única tópica.",
        "Sin ajuste hepático en aplicación única tópica.",
        "Aprobado a partir de los 6 meses de edad; evitar ingestión accidental (contiene alcohol bencílico; p. 2789).",
    ),
    _drug(
        "DRG-CROTAMITON",
        "Crotamitón",
        "Crotamiton",
        "Crotamitona",
        ["Crotamitón", "Crotamitona", "Crotamiton", "Eurax"],
        "FAM-ECTOPARASITICIDAS-DERM",
        "Escabicida tópico de segunda línea y antipruriginoso (crema/loción 10%)",
        "pp. 2789, 2813",
        "low",
        ["Escabiosis (menos efectivo que permetrina o ivermectina, con efecto antipruriginoso adicional)"],
        "Mecanismo escabicida desconocido; menor eficacia clínica que permetrina pero aporta alivio sintomático del prurito (pp. 2789, 2813).",
        "Absorción percutánea baja en piel intacta; evitar aplicación sobre piel excoriada o inflamada aguda",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático de la fracción absorbida.",
        "Excreción urinaria.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Datos limitados en embarazo y lactancia; preferir permetrina o azufre precipitado cuando esté indicado (pp. 2789, 2813).",
    ),

    # =========================================================================
    # 6. CITOTÓXICOS TÓPICOS, INMUNOMODULADORES Y DIRIGIDOS EXCLUSIVOS DE CH-75
    #    (12 principios: 2 Goodman [Bimekizumab, Tralokinumab],
    #     6 FDA [Lebrikizumab, Apremilast, Deucravacitinib, Podofilox, Imiquimod, Tirbanibulina],
    #     4 NULL [Pimecrolimús, Crisaborol, Sinecatequinas, Mebutato de ingenol])
    # =========================================================================
    _drug(
        "DRG-BIMEKIZUMAB",
        "Bimekizumab",
        "Bimekizumab",
        "Bimequizumabe",
        ["Bimekizumab", "Bimequizumabe", "Bimzelx"],
        "FAM-BIOLOGICOS-DERM-IL17-IL13",
        "Anticuerpo monoclonal IgG1 humanizado dual anti-IL-17A e IL-17F",
        "pp. 2796, 2799-2800",
        "high",
        [
            "Psoriasis en placa moderada a grave en adultos (bloqueo dual de IL-17A e IL-17F con eficacia superior a bloqueo aislado de IL-17A)",
        ],
        (
            "Anticuerpo monoclonal IgG1 humanizado que neutraliza selectivamente tanto IL-17A como "
            "IL-17F, bloqueando la hiperproliferación de queratinocitos, la disfunción de barrera "
            "y la cascada inflamatoria Th17 en psoriasis en placa (Cuadro 75-11 p. 2796; pp. 2799-2800)."
        ),
        "Administración subcutánea (biodisponibilidad SC típica de IgG1)",
        "17 a 22 días (Cuadro 75-11 p. 2796)",
        "No aplica (anticuerpo monoclonal IgG1)",
        "Catabolismo proteolítico en sistema reticuloendotelial a péptidos y aminoácidos.",
        "Eliminación no renal ni hepática (catabolismo de IgG).",
        (
            "Psoriasis en placa moderada a grave en adultos (Goodman 14e Cuadro 75-11 p. 2796; "
            "dosis aprobada en Unión Europea): 320 mg SC cada 4 semanas durante 16 semanas, "
            "seguido de 320 mg SC cada 8 semanas en mantenimiento."
        ),
        "Goodman 14e",
        "No requiere ajuste en insuficiencia renal (catabolismo proteico de IgG).",
        "No requiere ajuste en insuficiencia hepática; vigilar transaminasas según práctica clínica.",
        "Datos limitados en embarazo y lactancia; evaluar transferencia placentaria de IgG1 en 2.º-3.er trimestre y evitar vacunas vivas en lactantes expuestos.",
    ),
    _drug(
        "DRG-TRALOKINUMAB",
        "Tralokinumab",
        "Tralokinumab",
        "Traloquinumabe",
        ["Tralokinumab", "Traloquinumabe", "Adbry", "Adtralza"],
        "FAM-BIOLOGICOS-DERM-IL17-IL13",
        "Anticuerpo monoclonal IgG4 humano selectivo anti-IL-13",
        "p. 2802",
        "high",
        [
            "Dermatitis atópica moderada a grave en adultos no controlada adecuadamente con tratamientos tópicos de prescripción",
        ],
        (
            "Anticuerpo monoclonal IgG4 humano que se une selectivamente a IL-13 y bloquea su "
            "interacción con las subunidades α1 y α2 del receptor de IL-13, inhibiendo la "
            "inflamación cutánea Th2 y mejorando la barrera epidérmica (p. 2802)."
        ),
        "Administración subcutánea",
        "Prolongada (IgG4 humana; permite dosificación cada 2 a 4 semanas, p. 2802)",
        "No aplica (anticuerpo monoclonal IgG4)",
        "Catabolismo proteolítico endotelial/reticuloendotelial a aminoácidos.",
        "Catabolismo celular de inmunoglobulinas (no renal ni CYP).",
        (
            "Dermatitis atópica moderada a grave en adultos (Goodman 14e p. 2802): dosis inicial "
            "de carga de 600 mg SC en la semana 0, seguida de 300 mg SC cada 2 semanas; en "
            "pacientes con peso corporal <100 kg que logran piel limpia o casi limpia tras 16 "
            "semanas, puede reducirse a 300 mg SC cada 4 semanas."
        ),
        "Goodman 14e",
        "No requiere ajuste renal.",
        "No requiere ajuste hepático.",
        "Datos insuficientes en embarazo y lactancia; IgG4 humana cruza la placenta con el avance de la gestación.",
    ),
    _drug(
        "DRG-LEBRIKIZUMAB",
        "Lebrikizumab",
        "Lebrikizumab",
        "Lebriquizumabe",
        ["Lebrikizumab", "Lebriquizumabe", "Ebglyss"],
        "FAM-BIOLOGICOS-DERM-IL17-IL13",
        "Anticuerpo monoclonal IgG4 humano selectivo anti-IL-13",
        "p. 2802",
        "medium",
        [
            "Dermatitis atópica moderada a grave en adultos y adolescentes ≥12 años (≥40 kg) no controlada con terapia tópica",
        ],
        (
            "Anticuerpo monoclonal IgG4 humano de alta afinidad por IL-13 que impide la formación "
            "del heterodímero de señalización IL-13Rα1/IL-4Rα sin bloquear la unión al receptor "
            "señuelo IL-13Rα2 (p. 2802)."
        ),
        "Administración subcutánea",
        "Prolongada (permite mantenimiento cada 4 u 8 semanas; FDA Ebglyss)",
        "No aplica (anticuerpo monoclonal IgG4)",
        "Catabolismo proteolítico sistémico de inmunoglobulinas.",
        "Eliminación no renal ni mediada por CYP.",
        (
            "Dermatitis atópica moderada a grave en adultos (FDA label: EBGLYSS, setid "
            "7a774ea2-acde-4aaa-9a8f-ccba5a5b1d5f, pub. 2026-09-30): carga inicial de 500 mg SC "
            "(dos inyecciones de 250 mg) en las semanas 0 y 2, seguida de 250 mg SC cada 2 semanas "
            "hasta la semana 16 o hasta respuesta clínica adecuada; mantenimiento con 250 mg SC "
            "cada 4 semanas o cada 8 semanas (completar vacunaciones previas; Goodman 14e p. 2802)."
        ),
        "FDA label",
        "No requiere ajuste renal.",
        "No requiere ajuste hepático.",
        "Datos insuficientes en embarazo y lactancia; IgG4 cruza barrera placentaria en 2.º-3.er trimestre.",
        bib_extra="FDA label: EBGLYSS (lebrikizumab-lbkz), setid 7a774ea2-acde-4aaa-9a8f-ccba5a5b1d5f, 2026-09-30",
    ),
    _drug(
        "DRG-APREMILAST",
        "Apremilast",
        "Apremilast",
        "Apremilaste",
        ["Apremilast", "Apremilaste", "Otezla"],
        "FAM-INHIBIDORES-PDE4",
        "Inhibidor oral de la fosfodiesterasa 4 (PDE4) dermatológico",
        "p. 2800",
        "high",
        [
            "Psoriasis en placa moderada a grave y artritis psoriásica en adultos",
            "Úlceras bucales asociadas a enfermedad de Behçet en adultos",
            "Usos fuera de etiqueta: dermatitis atópica, alopecia areata, hidradenitis supurativa, liquen plano, lupus discoide",
        ],
        (
            "Inhibidor oral selectivo de PDE4 que impide la hidrólisis del cAMP intracelular en "
            "células inmunitarias cutáneas, elevando el cAMP y suprimiendo la expresión de "
            "citocinas proinflamatorias (TNF-α, IFN-γ, IL-17 e IL-23) (p. 2800)."
        ),
        "Absorción oral adecuada con o sin alimentos",
        "~6 a 9 h (permite 30 mg c/12 h o XR 75 mg c/24 h; FDA Otezla)",
        "~68% a proteínas plasmáticas",
        "Metabolismo hepático extenso mediado por CYP3A4 (principal), CYP1A2, CYP2A6 e hidrólisis no mediada por CYP; inductores potentes de CYP3A4 reducen marcadamente su AUC (FDA Otezla).",
        "Excreción urinaria (~58%) y fecal (~39%) principalmente como metabolitos.",
        (
            "Psoriasis en placa, artritis psoriásica o úlceras de Behçet en adultos (FDA label: "
            "OTEZLA, setid f6b1f516-4972-4d82-bced-113e47b41cc5, pub. 2026-09-02): tras titulación "
            "inicial de 5 días para reducir intolerancia GI, mantenimiento de 30 mg VO cada 12 h "
            "(o 75 mg XR VO cada 24 h); en insuficiencia renal grave (CrCl <30 mL/min) titular "
            "solo dosis matutinas y mantener 30 mg VO una vez al día (Goodman 14e p. 2800)."
        ),
        "FDA label",
        (
            "Insuficiencia renal grave (CrCl <30 mL/min): REDUCIR dosis de mantenimiento a 30 mg "
            "VO una vez al día y omitir tomas vespertinas durante la titulación (FDA Otezla)."
        ),
        "Sin ajuste necesario en insuficiencia hepática moderada a grave.",
        "Evitar durante embarazo (riesgo de pérdida fetal/bajo peso en animales) y lactancia.",
        bib_extra="FDA label: OTEZLA (apremilast), setid f6b1f516-4972-4d82-bced-113e47b41cc5, 2026-09-02",
    ),
    _drug(
        "DRG-DEUCRAVACITINIB",
        "Deucravacitinib",
        "Deucravacitinib",
        "Deucravacitinibe",
        ["Deucravacitinib", "Deucravacitinibe", "Sotyktu"],
        "FAM-INHIBIDORES-TYK2-DERM",
        "Inhibidor oral selectivo de TYK2 para psoriasis en placa",
        "pp. 2800-2802",
        "high",
        [
            "Psoriasis en placa moderada a grave en adultos candidatos a terapia sistémica o fototerapia",
        ],
        (
            "Inhibidor alostérico oral altamente selectivo de tirosina cinasa 2 (TYK2) dentro de la "
            "familia JAK-STAT; bloquea la transducción de señales de IL-23, IL-12 e interferones "
            "tipo I implicados en la psoriasis (pp. 2800-2802)."
        ),
        "Absorción oral elevada (~99%), con o sin alimentos (no triturar ni masticar; FDA Sotyktu)",
        "~10 h (FDA Sotyktu)",
        "~82% a 90%",
        "Metabolismo hepático a través de CYP1A2 (principal a metabolito activo BMT-153261), CES2 y UGT1A9.",
        "Excreción urinaria y fecal como fármaco inalterado y metabolitos.",
        (
            "Psoriasis en placa moderada a grave en adultos (FDA label: SOTYKTU, setid "
            "ff4d7258-5068-4cdf-9692-8cae04c3198e, pub. 2026-12-18): 6 mg VO una vez al día con o "
            "sin alimentos (no triturar, partir ni masticar; descartar tuberculosis activa/latente "
            "y completar vacunas antes de iniciar; Goodman 14e p. 2802)."
        ),
        "FDA label",
        "Sin ajuste requerido en insuficiencia renal leve, moderada o grave (incluyendo diálisis).",
        (
            "NO recomendado en insuficiencia hepática grave (Child-Pugh C); sin ajuste en "
            "Child-Pugh A o B (FDA Sotyktu)."
        ),
        "Datos insuficientes en embarazo y lactancia; evaluar riesgo-beneficio y evitar vacunas vivas.",
        bib_extra="FDA label: SOTYKTU (deucravacitinib 6 mg), setid ff4d7258-5068-4cdf-9692-8cae04c3198e, 2026-12-18",
    ),
    _drug(
        "DRG-PODOFILOX",
        "Podofilox (podofilotoxina)",
        "Podofilox",
        "Podofilotoxina",
        ["Podofilox", "Podofilotoxina", "Resina de podofilo", "Podofilina", "Condylox"],
        "FAM-CITOTOXICOS-TOPICOS-DERM",
        "Antimitótico tópico inhibidor de microtúbulos para verrugas anogenitales",
        "pp. 2788, 2790, 2792, 2814",
        "medium",
        [
            "Verrugas anogenitales externas causadas por VPH (podofilotoxina purificada 0.5% preferida sobre resina de podofilo al 25%)",
        ],
        (
            "Principio activo purificado de Podophyllum peltatum que se une a la tubulina e "
            "inhibe la polimerización de microtúbulos, deteniendo la mitosis en metafase e "
            "induciendo necrosis local del tejido verrugoso (Cuadro 75-10 pp. 2790, 2792, 2814)."
        ),
        "Absorción sistémica baja si se respeta el límite de superficie (<10 cm2) y volumen (≤0.5 mL/día); absorción excesiva produce toxicidad hematológica y neurológica grave",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático si ocurre absorción sistémica inadvertida.",
        "Excreción urinaria y biliar de metabolitos.",
        (
            "Verrugas anogenitales externas en adultos (FDA label: Podofilox Topical Solution 0.5%, "
            "setid 6af07697-5203-43e0-ba35-83683af851c3, pub. 2023-02-28): aplicar 2 veces al día "
            "(c/12 h) durante 3 días consecutivos seguidos de 4 días sin tratamiento, repetible "
            "hasta 4 ciclos semanales; LIMITAR estrictamente a <10 cm2 de tejido verrugoso y "
            "MÁXIMO 0.5 mL/día (Goodman 14e p. 2792)."
        ),
        "FDA label",
        "Sin ajuste renal en aplicación acotada ≤0.5 mL/día; evitar áreas ulceradas extensas.",
        "Sin ajuste hepático en aplicación acotada ≤0.5 mL/día.",
        (
            "CONTRAINDICADO durante el embarazo (antimitótico con riesgo teratogénico/muerte fetal "
            "por absorción percutánea; p. 2792); no usar en boca ni mucosas internas ni durante lactancia."
        ),
        bib_extra="FDA label: Podofilox Topical Solution 0.5%, setid 6af07697-5203-43e0-ba35-83683af851c3, 2023-02-28",
    ),
    _drug(
        "DRG-IMIQUIMOD",
        "Imiquimod",
        "Imiquimod",
        "Imiquimode",
        ["Imiquimod", "Imiquimode", "Aldara", "Zyclara"],
        "FAM-INMUNOMODULADORES-TOPICOS-DERM",
        "Inmunomodulador tópico agonista de TLR-7 (crema 2.5%, 3.75%, 5%)",
        "pp. 2788, 2790, 2794, 2814",
        "medium",
        [
            "Verrugas genitales y perianales externas (crema 5% 3 veces/semana hasta 16 semanas)",
            "Queratosis actínica en cara o cuero cabelludo (máx. 36 sobres por ciclo de 16 semanas)",
            "Carcinoma basocelular superficial (crema 5% 5 veces/semana por 6 semanas)",
        ],
        (
            "Agonista sintético del receptor tipo toll 7 (TLR-7) en células inmunitarias cutáneas "
            "que induce la síntesis local de IFN-α, TNF-α, IL-1, IL-6, IL-8, IL-10 e IL-12, "
            "promoviendo respuesta inmunitaria celular antiviral y antitumoral (pp. 2790, 2794, 2814)."
        ),
        "Absorción percutánea mínima (<1%), pero puede causar síntomas seudogripales por citocinas (p. 2814)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo mínimo de la escasa fracción absorbida.",
        "Eliminación urinaria y fecal mínima.",
        (
            "Crema al 5% en sobres monodosis de 250 mg de crema (= 12.5 mg de imiquimod) en adultos "
            "(FDA label: Imiquimod Cream 5%, setid 1505cf54-37da-4b2b-9812-6ffd6a01a7c7, pub. "
            "2025-09-30): queratosis actínica 1 sobre (250 mg / 12.5 mg) 2 veces/semana al "
            "acostarse por 16 semanas sobre ~25 cm2 (máx. 36 sobres/ciclo, Goodman p. 2794); "
            "verrugas genitales 3 veces/semana hasta 16 semanas; carcinoma basocelular superficial "
            "5 veces/semana por 6 semanas (Goodman 14e p. 2794)."
        ),
        "FDA label",
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Datos humanos limitados en embarazo y lactancia; evitar aplicación intravaginal/intraanal y usar solo si el beneficio supera el riesgo.",
        bib_extra="FDA label: Imiquimod Cream 5%, setid 1505cf54-37da-4b2b-9812-6ffd6a01a7c7, 2025-09-30",
    ),
    _drug(
        "DRG-TIRBANIBULINA",
        "Tirbanibulina",
        "Tirbanibulin",
        "Tirbanibulina",
        ["Tirbanibulina", "Tirbanibulin", "Klisyri"],
        "FAM-CITOTOXICOS-TOPICOS-DERM",
        "Inhibidor tópico dual de microtúbulos y Src cinasa para queratosis actínica",
        "pp. 2790, 2792, 2814",
        "medium",
        [
            "Queratosis actínica en cara o cuero cabelludo (ungüento 1% 1 vez/día por 5 días consecutivos)",
        ],
        (
            "Inhibidor tópico de primera clase que bloquea la polimerización de microtúbulos "
            "(tubulina) y la señalización de Src cinasa, induciendo detención mitótica y apoptosis "
            "de queratinocitos actínicos displásicos (Cuadro 75-10 pp. 2790, 2792, 2814)."
        ),
        "Absorción sistémica muy baja en aplicaciones sobre áreas ≤25-100 cm2 (FDA Klisyri)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático predominante por CYP3A4 en la fracción mínimamente absorbida.",
        "Eliminación biliar/fecal y urinaria menor.",
        (
            "Queratosis actínica en cara o cuero cabelludo en adultos (FDA label: KLISYRI ungüento "
            "1%, setid 589c8de8-b773-4d47-b60c-48471806cccc, pub. 2026-06-24): aplicar 1 sobre "
            "monodosis (2.5 mg de tirbanibulina en 250 mg de ungüento para hasta 25 cm2 [Goodman "
            "p. 2792], o 3.5 mg en 350 mg para hasta 100 cm2) una vez al día durante 5 días "
            "consecutivos; lavar manos de inmediato, evitar ojos/boca y no lavar el área por ~8 h."
        ),
        "FDA label",
        "Sin ajuste renal en ciclo tópico de 5 días.",
        "Sin ajuste hepático en ciclo tópico de 5 días.",
        "Evitar contacto periocular y oral; datos insuficientes en embarazo y lactancia (evitar por mecanismo antimitótico).",
        bib_extra="FDA label: KLISYRI (tirbanibulin ointment 1%), setid 589c8de8-b773-4d47-b60c-48471806cccc, 2026-06-24",
    ),
    _drug(
        "DRG-PIMECROLIMUS",
        "Pimecrolimús",
        "Pimecrolimus",
        "Pimecrolimo",
        ["Pimecrolimús", "Pimecrolimo", "Pimecrolimus", "Elidel"],
        "FAM-INMUNOSUPRESORES-CNI-MTOR",
        "Inhibidor tópico de la calcineurina ahorrador de esteroides (crema 1%)",
        "pp. 2790, 2793, 2815",
        "medium",
        [
            "Dermatitis atópica leve a moderada en pacientes ≥2 años (segunda línea intermitente y corto plazo; útil en cara, párpados y pliegues sin riesgo de atrofia cutánea)",
        ],
        (
            "Macrolactama tópica inhibidora de la calcineurina que bloquea la desfosforilación de "
            "NFAT y la activación de linfocitos T cutáneos sin provocar atrofia dérmica (Cuadro "
            "75-10 pp. 2790, 2793, 2815)."
        ),
        "Absorción sistémica baja a insignificante después de aplicación tópica en crema al 1% (p. 2793)",
        "No especificada en CH-75",
        "Alta unión proteica si se absorbe",
        "Metabolismo hepático por CYP3A4 de la mínima fracción absorbida.",
        "Excreción biliar/fecal.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "No aprobado en <2 años ni en pacientes inmunocomprometidos; evitar aplicación en piel con barrera gravemente rota (síndrome de Netherton) y valorar riesgo-beneficio en embarazo/lactancia (p. 2793).",
    ),
    _drug(
        "DRG-CRISABOROL",
        "Crisaborol",
        "Crisaborole",
        "Crisaborol",
        ["Crisaborol", "Crisaborole", "Eucrisa"],
        "FAM-INHIBIDORES-PDE4",
        "Inhibidor tópico de PDE4B (benzoxaborol con boro, ungüento 2%)",
        "p. 2800",
        "medium",
        [
            "Dermatitis atópica leve a moderada en adultos y niños ≥3 meses (ungüento 2% 2 veces/día)",
        ],
        (
            "Molécula pequeña benzoxaborol que contiene boro (251 Da, facilitando penetración "
            "cutánea) que simula el fosfato del cAMP e inhibe competitivamente la PDE4B, elevando "
            "el cAMP intracelular y reduciendo citocinas proinflamatorias cutáneas (p. 2800)."
        ),
        "Penetración epidérmica efectiva por bajo peso molecular (251 Da); rápida inactivación sistémica (p. 2800)",
        "No especificada en CH-75",
        "Alta unión a proteínas plasmáticas (~97%)",
        "Hidrólisis rápida a metabolitos inactivos tras absorción percutánea.",
        "Excreción renal de metabolitos inactivos.",
        None,
        None,
        "Sin ajuste renal en uso tópico.",
        "Sin ajuste hepático en uso tópico.",
        "Datos insuficientes en embarazo y lactancia; absorción sistémica baja.",
    ),
    _drug(
        "DRG-SINECATEQUINAS",
        "Sinecatequinas (extracto purificado de té verde 15%)",
        "Sinecatechins",
        "Sinecatequinas",
        ["Sinecatequinas", "Sinecatechins", "Veregen"],
        "FAM-INMUNOMODULADORES-TOPICOS-DERM",
        "Inmunomodulador tópico botánico para verrugas anogenitales (ungüento 15%)",
        "pp. 2788, 2794, 2814-2815",
        "low",
        [
            "Verrugas genitales externas y perianales en adultos inmunocompetentes ≥18 años (ungüento 15% 3 veces/día hasta 16 semanas)",
        ],
        (
            "Extracto parcialmente purificado de hojas de té verde (85% a 95% catequinas) cuyo "
            "mecanismo exacto se desconoce, combinando efectos antioxidante, antiviral, "
            "antiangiógeno, proapoptósico e inmunomodulador local (pp. 2794, 2814-2815)."
        ),
        "Absorción sistémica muy baja tras aplicación cutánea externa",
        "No especificada en CH-75",
        "No aplica",
        "Metabolismo hepático/conjugación menor de catequinas mínimamente absorbidas.",
        "Eliminación biliar y urinaria mínima.",
        None,
        None,
        "Sin ajuste renal en uso tópico externo.",
        "Sin ajuste hepático en uso tópico externo.",
        "No indicado en uso intravaginal/intraanal ni en inmunocomprometidos; datos limitados en embarazo y lactancia (p. 2794).",
    ),
    _drug(
        "DRG-MEBUTATO-DE-INGENOL",
        "Mebutato de ingenol",
        "Ingenol mebutate",
        "Mebutato de ingenol",
        ["Mebutato de ingenol", "Ingenol mebutate", "Picato"],
        "FAM-CITOTOXICOS-TOPICOS-DERM",
        "Citotóxico tópico para queratosis actínica (retirado/discontinuado del mercado)",
        "pp. 2792, 2814",
        "low",
        [
            "Queratosis actínica (referencia histórica CH-75: gel 1x/día por 2-3 días; retirado comercialmente por seguridad y sin etiqueta activa en openFDA/DailyMed)",
        ],
        (
            "Éster diterpénico extraído de Euphorbia peplus que induce edema mitocondrial rápido "
            "y necrosis/apoptosis de queratinocitos displásicos junto con respuesta inflamatoria "
            "mediada por neutrófilos (pp. 2792, 2814)."
        ),
        "Absorción sistémica mínima tras aplicación tópica en áreas acotadas",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Sin exposición sistémica cuantificable en uso cutáneo.",
        "Eliminación local.",
        None,
        None,
        "Producto retirado/discontinuado; sin ajuste renal aplicable.",
        "Producto retirado/discontinuado; sin ajuste hepático aplicable.",
        "Producto discontinuado; evitar uso clínico y optar por tirbanibulina, 5-FU, imiquimod o PDT.",
    ),

    # =========================================================================
    # 7. DESPIGMENTANTES, PELO Y TÓPICOS DIVERSOS EXCLUSIVOS DE CH-75
    #    (7 principios: 1 FDA [Capsaicina], 6 NULL)
    # =========================================================================
    _drug(
        "DRG-CAPSAICINA",
        "Capsaicina",
        "Capsaicin",
        "Capsaicina",
        ["Capsaicina", "Capsaicin", "Qutenza"],
        "FAM-TOPICOS-DERM-DIVERSOS",
        "Agonista/desensibilizante tópico de receptores TRPV1 (dolor neuropático y prurito)",
        "pp. 2804, 2808",
        "medium",
        [
            "Neuralgia posherpética (parche transdérmico de prescripción al 8% administrado por profesional)",
            "Dolores musculoesqueléticos menores y artritis (crema, loción, gel de venta libre)",
            "Usos fuera de etiqueta: neuropatía diabética dolorosa (parche 8% aprobado por FDA) y prurito pruritoceptivo/localizado",
        ],
        (
            "Alcaloide de Solanaceae que activa inicialmente y luego desensibiliza el canal "
            "catiónico no selectivo TRPV1 en neuronas sensitivas aferentes de fibras C, agotando "
            "localmente la sustancia P involucrada en la transmisión nociceptiva y pruriginosa "
            "(pp. 2804, 2808)."
        ),
        "Absorción sistémica baja y transitoria desde parche al 8% sobre piel intacta; no aplicar en piel lesionada",
        "t1/2 de eliminación plasmática ~1.6 h tras retiro del parche",
        "Alta unión a proteínas plasmáticas",
        "Metabolismo hepático rápido por enzimas CYP tras mínima absorción sistémica.",
        "Excreción renal predominante de metabolitos.",
        (
            "Neuralgia posherpética y neuropatía diabética dolorosa en adultos — aplicación "
            "EXCLUSIVA por profesional de salud con guantes de nitrilo en área ventilada "
            "(FDA label: QUTENZA sistema tópico 8% [179 mg de capsaicina por parche; 640 mcg/cm2], "
            "setid 3ffbbcb0-ad93-4f15-bb38-5da76a71c735, pub. 2026-07-07): aplicar hasta 4 "
            "sistemas tópicos sobre piel intacta por 60 min (neuralgia posherpética) o 30 min en "
            "pies (neuropatía diabética); no repetir antes de cada 3 meses (Goodman 14e p. 2808)."
        ),
        "FDA label",
        "Sin ajuste renal en aplicación tópica sobre piel intacta.",
        "Sin ajuste hepático en aplicación tópica; vigilar presión arterial durante aplicación del parche 8% por dolor/elevación tensional transitoria.",
        "Absorción sistémica mínima; no se prevé exposición fetal o en leche materna clínicamente significativa con uso intacto localizado.",
        bib_extra="FDA label: QUTENZA (capsaicin 8% topical system), setid 3ffbbcb0-ad93-4f15-bb38-5da76a71c735, 2026-07-07",
    ),
    _drug(
        "DRG-HIDROQUINONA",
        "Hidroquinona",
        "Hydroquinone",
        "Hidroquinona",
        ["Hidroquinona", "1,4-dihidroxibenceno", "Hydroquinone", "Tri-Luma"],
        "FAM-DESPIGMENTANTES-DERM",
        "Despigmentante tópico inhibidor de tirosinasa (1.5%-2% OTC; 3%-4% Rx)",
        "p. 2807",
        "medium",
        [
            "Hiperpigmentación epidérmica inducida por hormonas (melasma) o radiación solar (sola o en triple combinación con fluocinolona 0.01% y tretinoína 0.05%)",
        ],
        (
            "Inhibe la tirosinasa (enzima inicial de la biosíntesis de melanina) y promueve la "
            "degradación de melanosomas y melanocitos mediante especies reactivas de oxígeno; "
            "eficacia limitada en pigmentación dérmica (p. 2807)."
        ),
        "Absorción percutánea apreciable (~35% en piel humana según vehículo)",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Conjugación hepática (glucurónidos y sulfatos) de la fracción absorbida.",
        "Excreción urinaria como conjugados.",
        None,
        None,
        "Sin ajuste renal en uso facial acotado.",
        "Sin ajuste hepático en uso facial acotado.",
        "Evitar durante embarazo (absorción percutánea considerable; preferir ácido azelaico y fotoprotección) y lactancia.",
    ),
    _drug(
        "DRG-MEQUINOL",
        "Mequinol (4-hidroxianisol)",
        "Mequinol",
        "Mequinol",
        ["Mequinol", "4-hidroxianisol", "Solagé"],
        "FAM-DESPIGMENTANTES-DERM",
        "Inhibidor competitivo de tirosinasa (no disponible en el comercio)",
        "p. 2807",
        "low",
        ["Léntigos solares / aclaramiento cutáneo (aprobado al 2% con tretinoína 0.01%, pero ya no disponible en el comercio; p. 2807)"],
        "Inhibidor competitivo de la tirosinasa que disminuye la síntesis epidérmica de melanina (p. 2807).",
        "Absorción percutánea baja en aplicación puntual",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Conjugación hepática de la pequeña fracción absorbida.",
        "Excreción urinaria.",
        None,
        None,
        "No disponible comercialmente; sin ajuste renal aplicable.",
        "No disponible comercialmente; sin ajuste hepático aplicable.",
        "No disponible comercialmente; evitar en embarazo (combinado históricamente con tretinoína).",
    ),
    _drug(
        "DRG-MONOBENZONA",
        "Monobenzona (éter monobencílico de hidroquinona)",
        "Monobenzone",
        "Monobenzona",
        ["Monobenzona", "Éter monobencílico de hidroquinona", "Monobenzone", "Benoquin"],
        "FAM-DESPIGMENTANTES-DERM",
        "Agente despigmentante permanente para vitíligo extenso (no disponible en el comercio)",
        "p. 2807",
        "low",
        [
            "Despigmentación final irreversible en vitíligo extenso que compromete >50% de la superficie corporal total (rara vez usada y no disponible actualmente en el comercio; p. 2807)",
        ],
        (
            "Destrucción citotóxica selectiva y permanente de melanocitos epidérmicos; NUNCA debe "
            "emplearse en melasma ni hiperpigmentación posinflamatoria (p. 2807)."
        ),
        "Absorción cutánea local con efecto despigmentante incluso a distancia",
        "No especificada en CH-75",
        "No especificada en CH-75",
        "Metabolismo hepático de fracción absorbida.",
        "Excreción urinaria.",
        None,
        None,
        "No disponible comercialmente; sin ajuste renal aplicable.",
        "No disponible comercialmente; sin ajuste hepático aplicable.",
        "Evitar en embarazo y lactancia; produce despigmentación irreversible.",
    ),
    _drug(
        "DRG-EFLORNITINA",
        "Eflornitina (crema tópica dermatológica 13.9%)",
        "Eflornithine",
        "Eflornitina",
        ["Eflornitina", "Eflornithine", "Vaniqa"],
        "FAM-TOPICOS-DERM-DIVERSOS",
        "Inhibidor tópico de ornitina descarboxilasa para hirsutismo facial femenino",
        "pp. 2806, 2816",
        "low",
        [
            "Reducción del crecimiento de vello facial excesivo e indeseable en mujeres (crema 13.9% 2 veces/día junto con método de depilación)",
        ],
        (
            "Inhibidor irreversible de la ornitina descarboxilasa (ODC), enzima limitante en la "
            "síntesis de poliaminas en las células proliferativas de la matriz folicular en fase "
            "anágena, ralentizando el crecimiento del vello (pp. 2806, 2816)."
        ),
        "Absorción percutánea muy baja (<1%) tras aplicación facial de crema al 13.9%",
        "~8 h para fracción absorbida",
        "No se une de forma significativa a proteínas plasmáticas",
        "No se metaboliza significativamente en humanos.",
        "Excreción renal sin cambios de la pequeña fracción absorbida.",
        None,
        None,
        "Sin ajuste renal en uso tópico facial acotado.",
        "Sin ajuste hepático en uso tópico facial.",
        "Evitar en embarazo por papel de poliaminas en proliferación embrionaria; datos limitados en lactancia.",
    ),
    _drug(
        "DRG-BENTOQUATAM",
        "Bentoquatam (quaternium-18 bentonita)",
        "Bentoquatam",
        "Bentoquatam",
        ["Bentoquatam", "Quaternium-18 bentonita", "IvyBlock"],
        "FAM-TOPICOS-DERM-DIVERSOS",
        "Barrera tópica profiláctica contra dermatitis alérgica por urushiol (loción 5%)",
        "p. 2808",
        "low",
        [
            "Profilaxis de venta libre de dermatitis por contacto alérgica a resina urushiol (hiedra, roble o zumaque venenosos; aplicar ≥15 min antes y reaplicar cada 4 h)",
        ],
        (
            "Mezcla de sales de amonio cuaternario (quaternium-18) y arcilla bentonita que forma "
            "una barrera física cutánea impidiendo la unión del alérgeno urushiol a la epidermis "
            "(p. 2808)."
        ),
        "Sin absorción sistémica apreciable (barrera física superficial)",
        "No aplica (barrera tópica superficial)",
        "No aplica",
        "No se metaboliza sistémicamente.",
        "Eliminación por lavado con agua y jabón.",
        None,
        None,
        "Sin ajuste renal.",
        "Sin ajuste hepático.",
        "Barrera tópica sin absorción sistémica relevante; evitar en piel lesionada o ya inflamada.",
    ),
    _drug(
        "DRG-ANTRALINA",
        "Antralina (ditranol)",
        "Anthralin",
        "Ditranol",
        ["Antralina", "Ditranol", "Anthralin", "Dithranol", "Zithranol"],
        "FAM-TOPICOS-DERM-DIVERSOS",
        "Antiproliferativo tópico para psoriasis en placa y alopecia areata",
        "p. 2808",
        "low",
        [
            "Psoriasis en placa crónica localizada",
            "Alopecia areata (inmunomodulación/irritación controlada)",
        ],
        (
            "Versión sintética de la crisarobina (corteza de árbol araroba brasileño) con acción "
            "antiproliferativa y antiinflamatoria local cuyo mecanismo exacto permanece desconocido; "
            "uso limitado por irritación intensa y tinción persistente (p. 2808)."
        ),
        "Absorción percutánea mínima",
        "No especificada en CH-75",
        "No aplica",
        "Oxidación rápida en superficie cutánea (responsable de manchas pardas/violáceas).",
        "Eliminación local.",
        None,
        None,
        "Sin ajuste renal en uso tópico localizado.",
        "Sin ajuste hepático en uso tópico localizado.",
        "Datos limitados en embarazo y lactancia; evitar aplicación en piel inflamada aguda, cara o pliegues.",
    ),
]
