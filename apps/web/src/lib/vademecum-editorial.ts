export const CHAPTER_ID_REGEX = /^(?:CH-\d+|APP-\d+)$/;
export const CHAPTER_SLUG_REGEX = /^(?:ch-\d+|app-\d+)$/;

export function isValidChapterId(value: unknown): value is string {
  return typeof value === 'string' && CHAPTER_ID_REGEX.test(value.trim());
}

export function parseChapterSlugToId(slug: string): string | null {
  const normalized = slug.trim().toLowerCase();
  if (!normalized || normalized.length > 32 || !CHAPTER_SLUG_REGEX.test(normalized)) {
    return null;
  }
  return normalized.toUpperCase();
}

export function buildChapterHubSlug(chapterId: string): string {
  return chapterId.trim().toLowerCase();
}

export function buildChapterHubHref(chapterId: string): string {
  return `/vademecum/capitulos/${buildChapterHubSlug(chapterId)}`;
}

const ROMAN_APPENDIX_BY_NUMBER: Record<number, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
};

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export interface FormattedChapterLabels {
  shortLabel: string;
  topicTitle: string;
  fullTitle: string;
}

/**
 * Normalizes source chapter titles from Goodman & Gilman 14e without
 * duplicating prefixes ("Capítulo 42: CAPÍTULO 42: ...") or collapsing meaning.
 */
export function formatChapterLabels(
  chapterId: string,
  rawTitle: string,
  options?: { chapterNumber?: number | null; isAppendix?: boolean },
): FormattedChapterLabels {
  const cleanId = chapterId.trim().toUpperCase();
  const cleanRaw = normalizeWhitespace(rawTitle);

  const isAppendix = options?.isAppendix ?? cleanId.startsWith('APP-');
  const idMatch = cleanId.match(/^(?:CH|APP)-(\d+)$/);
  const numericFromId = idMatch ? Number.parseInt(idMatch[1], 10) : null;
  const resolvedNumber = typeof options?.chapterNumber === 'number' && Number.isFinite(options.chapterNumber)
    ? options.chapterNumber
    : numericFromId;

  const shortLabel = isAppendix
    ? `Apéndice ${resolvedNumber && ROMAN_APPENDIX_BY_NUMBER[resolvedNumber] ? ROMAN_APPENDIX_BY_NUMBER[resolvedNumber] : (resolvedNumber ?? cleanId)}`
    : resolvedNumber
      ? `Capítulo ${resolvedNumber}`
      : cleanId;

  const strippedTopic = cleanRaw
    .replace(/^(?:CAP[IÍ]TULO|AP[EÉ]NDICE)\s+[A-Z0-9]+\s*[:–—-]\s*/i, '')
    .trim();

  const topicTitle = strippedTopic || cleanRaw || shortLabel;
  const fullTitle = topicTitle.toLocaleLowerCase('es-AR') === shortLabel.toLocaleLowerCase('es-AR')
    ? shortLabel
    : `${shortLabel}: ${topicTitle}`;

  return {
    shortLabel,
    topicTitle,
    fullTitle,
  };
}

/**
 * ENEM-structured editorial introductions:
 * - Clear thesis in the opening sentence.
 * - Cause-and-consequence development with natural Spanish/Portuguese connectors.
 * - Concrete closing proposal.
 * - Zero marketing counts, zero pending-content exposure, zero ranking claims.
 */
export function buildVademecumIndexIntro(): string {
  return [
    'Consultar interacciones medicamentosas verificadas permite anticipar riesgos clínicos antes de combinar un tratamiento.',
    'Dado que dos fármacos, una familia terapéutica o sustancias cotidianas como el alcohol y el jugo de toronja pueden modificar su absorción o potenciar efectos adversos, cada ficha reúne la evidencia de Goodman & Gilman junto con la revisión abierta de médicos con matrícula verificada, dejando visibles tanto los acuerdos como los matices.',
    'Por eso, explorá por principio activo, por capítulo clínico o mediante el buscador para revisar cada combinación y consultar con un médico antes de ajustar tu esquema.',
  ].join(' ');
}

export function buildIngredientHubIntro(input: {
  name: string;
  isTrigger: boolean;
  validatorsCount: number;
  chaptersCount: number;
}): string[] {
  const cleanName = normalizeWhitespace(input.name);
  const thesis = input.isTrigger
    ? `Comprender cómo interactúa ${cleanName} con distintos tratamientos resulta fundamental para prevenir efectos adversos evitables en la vida cotidiana.`
    : `Revisar las interacciones publicadas de ${cleanName} aporta criterio clínico antes de iniciar, sostener o combinar una indicación terapéutica.`;

  const connectorParts: string[] = [];
  if (input.chaptersCount > 0) {
    connectorParts.push(
      input.chaptersCount === 1
        ? 'la bibliografía farmacológica documentada en su capítulo clínico de referencia'
        : 'la bibliografía farmacológica distribuida en sus capítulos clínicos de referencia',
    );
  } else {
    connectorParts.push('la bibliografía farmacológica de referencia');
  }

  if (input.validatorsCount > 0) {
    connectorParts.push(
      input.validatorsCount === 1
        ? 'la revisión trazable de un médico con matrícula verificada'
        : 'la revisión trazable de médicos con matrícula verificada',
    );
  }

  const development = `Como la respuesta clínica cambia según dosis, horarios y antecedentes individuales, este espacio ordena únicamente combinaciones ya publicadas y validadas, vinculando ${connectorParts.join(' con ')} de modo que cada riesgo y cada conducta puedan verificarse con claridad.`;

  const proposal = input.validatorsCount > 0
    ? `Por eso, abrí la ficha de cada par para consultar su consecuencia clínica, accedé al perfil verificado de quienes revisaron el contenido y solicitá una consulta médica online antes de modificar un tratamiento.`
    : `Por eso, abrí la ficha de cada par para revisar su consecuencia clínica y la conducta sugerida, y consultá con un médico online ante cualquier duda sobre tu medicación.`;

  return [thesis, development, proposal];
}

export function buildChaptersIndexIntro(): string[] {
  return [
    'Ordenar las interacciones medicamentosas por capítulo clínico transforma el vademécum en una guía consultable por área terapéutica y mecanismo de acción.',
    'Dado que muchos riesgos farmacológicos comparten vías metabólicas o sistemas fisiológicos dentro de una misma especialidad, agrupar únicamente las fichas ya aprobadas y publicadas evita dispersar la lectura y facilita conectar cada tema con los médicos que lo revisan.',
    'En consecuencia, elegí un capítulo publicado para recorrer sus pares de fármacos, identificar los principios activos involucrados y consultar el perfil verificado de cada médico validador.',
  ];
}

export function buildChapterHubIntro(input: {
  shortLabel: string;
  topicTitle: string;
  validatorsCount: number;
  ingredientsCount: number;
}): string[] {
  const cleanShort = normalizeWhitespace(input.shortLabel);
  const cleanTopic = normalizeWhitespace(input.topicTitle);

  const thesis = `El ${cleanShort} (${cleanTopic}) concentra interacciones medicamentosas publicadas que exigen evaluación atenta durante la prescripción y el seguimiento ambulatorio.`;

  const detailClauses: string[] = [];
  if (input.ingredientsCount > 0) {
    detailClauses.push('los principios activos que intervienen en cada combinación');
  }
  if (input.validatorsCount > 0) {
    detailClauses.push(
      input.validatorsCount === 1
        ? 'el médico verificado que validó las fichas de esta sección'
        : 'los médicos verificados que validaron las fichas de esta sección',
    );
  }

  const development = detailClauses.length > 0
    ? `Debido a que estas combinaciones comparten fundamentos farmacocinéticos o farmacodinámicos, este capítulo reúne solo interacciones aprobadas y conecta ${detailClauses.join(' con ')}, de modo que el lector contraste evidencia bibliográfica y criterio médico sin ambigüedades.`
    : 'Debido a que estas combinaciones comparten fundamentos farmacocinéticos o farmacodinámicos, este capítulo reúne exclusivamente interacciones aprobadas y publicadas, ordenadas por severidad clínica para facilitar una lectura segura.';

  const proposal = input.validatorsCount > 0
    ? 'Por eso, revisá cada par de fármacos en el listado, consultá los perfiles verificados de sus validadores y solicitá una videoconsulta si necesitás evaluar tu tratamiento actual.'
    : 'Por eso, revisá cada par de fármacos en el listado para conocer su consecuencia clínica y solicitá una videoconsulta antes de suspender o modificar una medicación.';

  return [thesis, development, proposal];
}

export function buildDoctorValidationsLibraryIntro(input: {
  doctorName?: string;
  isPortuguese: boolean;
  isFounderCurator: boolean;
  chaptersCount: number;
}): string[] {
  const hasChapters = input.chaptersCount > 0;
  const multiChapter = input.chaptersCount > 1;

  if (input.isFounderCurator) {
    if (input.isPortuguese) {
      return [
        'A curadoria editorial transparente permite acompanhar a origem e a rastreabilidade de cada interação clínica publicada.',
        hasChapters
          ? `Como o Vademécum AutaMedica separa claramente a curadoria institucional da validação clínica por registro profissional, esta biblioteca organiza as contribuições por ${multiChapter ? 'capítulo farmacológico e páginas' : 'capítulo farmacológico'} para manter a consulta ordenada e verificável.`
          : 'Como o Vademécum AutaMedica separa claramente a curadoria institucional da validação clínica por registro profissional, esta biblioteca reúne apenas interações publicadas e rastreáveis.',
        'Assim, abra cada par de fármacos para conferir a fonte bibliográfica, o consenso vigente e os pareceres de médicos verificados.',
      ];
    }

    return [
      'La curaduría editorial transparente permite verificar el origen y la trazabilidad de cada interacción clínica publicada.',
      hasChapters
        ? `Dado que el Vademécum AutaMedica separa con claridad la curaduría institucional de la validación médica por matrícula, esta biblioteca organiza las contribuciones por ${multiChapter ? 'capítulo clínico y páginas' : 'capítulo clínico'} para sostener una lectura ordenada sin listas interminables.`
        : 'Dado que el Vademécum AutaMedica separa con claridad la curaduría institucional de la validación médica por matrícula, esta biblioteca reúne únicamente interacciones publicadas y trazables.',
      'Por eso, abrí cada par de fármacos para consultar la fuente bibliográfica, el consenso vigente y el criterio de los médicos verificados.',
    ];
  }

  if (input.isPortuguese) {
    return [
      'A revisão aberta entre pares fortalece a segurança farmacológica ao vincular cada critério clínico a um profissional com registro verificado.',
      hasChapters
        ? `Como o volume de revisões cresce ao longo do vademécum, esta biblioteca agrupa as validações publicadas por ${multiChapter ? 'capítulo clínico com navegação paginada' : 'capítulo clínico'}, de modo que o leitor examine veredictos, ressalvas e datas de atualização com clareza.`
        : 'Como cada ficha publicada conecta a evidência bibliográfica ao registro profissional verificado do médico revisor, esta seção apresenta veredictos, ressalvas e datas de atualização com clareza.',
      'Portanto, acesse cada par de fármacos para revisar o fundamento terapêutico e converse com um médico antes de alterar qualquer medicação.',
    ];
  }

  return [
    'La revisión abierta entre pares fortalece la seguridad farmacológica al vincular cada criterio clínico con un profesional de matrícula verificada.',
    hasChapters
      ? `Dado que la biblioteca clínica crece a medida que se revisan nuevas fichas, estas validaciones publicadas se agrupan por ${multiChapter ? 'capítulo clínico con paginación ordenada' : 'capítulo clínico'}, de modo que el lector contraste veredictos, matices y fecha de actualización sin perder contexto.`
      : 'Dado que cada ficha publicada conecta la evidencia bibliográfica con la matrícula verificada del médico revisor, esta sección presenta veredictos, matices y fecha de actualización con claridad.',
    'En consecuencia, abrí cada par de fármacos para examinar su fundamento terapéutico y consultá con un médico ante cualquier duda sobre tu tratamiento.',
  ];
}
