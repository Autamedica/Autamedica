import {
  PUBLIC_VADEMECUM_API_BASE_PATH,
  PUBLIC_VADEMECUM_API_VERSION,
  PUBLIC_VADEMECUM_CORPUS_SNAPSHOT,
  PUBLIC_VADEMECUM_LICENSE,
  SITE_ORIGIN,
  buildDoctorProfileHref,
  buildInteractionHref,
  buildPublicPhysicianEntityId,
  buildVademecumHreflangAlternates,
  escapeXml,
  formatValidatorLicenses,
  getFounderCuratorRoleLabel,
  isFounderCuratorPresentation,
  sanitizePublicAvatarUrl,
  type PublicInteractionSeverity,
  type PublicSitemapInteractionEntry,
  type PublicVademecumCoverage,
  type PublicVademecumDetail,
  type PublicVademecumValidatorDirectoryEntry,
} from '@/lib/vademecum-public';

export type PtVademecumHubKey = 'index' | 'methodology' | 'data';

export type PtVademecumCategoryKey =
  | 'alcool-e-medicamentos'
  | 'anticoagulantes-e-coracao'
  | 'estatinas-e-colesterol'
  | 'dor-e-anti-inflamatorios'
  | 'antibioticos-e-antivirais';

export interface PtVademecumCategoryMeta {
  key: PtVademecumCategoryKey;
  label: string;
  description: string;
}

export interface CuratedPtVademecumInteraction {
  interactionId: string;
  esSlug: string;
  ptSlug: string;
  drugANamePt: string;
  targetNamePt: string;
  targetType: 'drug' | 'family';
  isTrigger: boolean;
  severityTier: PublicInteractionSeverity;
  interactionType: 'pharmacokinetic' | 'pharmacodynamic' | 'mixed';
  category: PtVademecumCategoryKey;
  questionTitlePt: string;
  shortAnswerPt: string;
  clinicalConsequencePt: string;
  actionNowPt: string;
  monitoringRequiredPt: string;
  patientRiskModifiersPt: readonly string[];
  mechanismPt: string;
  onsetWindowPt: string;
  aucrOrMagnitudePt: string | null;
  evidenceLevelPt: string;
  sourceChapterId: string;
  sourceChapterTitlePt: string;
  sourcePagesPt: string;
  bibliographicRefPt: string;
  searchTerms: readonly string[];
}

export const VADEMECUM_HUB_PATHS: Record<PtVademecumHubKey, { esPath: string; ptPath: string }> = {
  index: {
    esPath: '/vademecum',
    ptPath: '/br/vademecum',
  },
  methodology: {
    esPath: '/vademecum/metodologia',
    ptPath: '/br/vademecum/metodologia',
  },
  data: {
    esPath: '/vademecum/datos',
    ptPath: '/br/vademecum/dados',
  },
};

export const PT_VADEMECUM_CATEGORIES: readonly PtVademecumCategoryMeta[] = [
  {
    key: 'alcool-e-medicamentos',
    label: 'Álcool e medicamentos',
    description: 'Interações clínicas entre etanol e analgésicos, antidiabéticos, betabloqueadores e opioides.',
  },
  {
    key: 'anticoagulantes-e-coracao',
    label: 'Anticoagulantes e coração',
    description: 'Associações críticas com varfarina, clopidogrel, sacubitril-valsartana, nitratos e vasodilatadores.',
  },
  {
    key: 'estatinas-e-colesterol',
    label: 'Estatinas e colesterol',
    description: 'Combinações de sinvastatina que elevam o risco de miopatia e rabdomiólise.',
  },
  {
    key: 'dor-e-anti-inflamatorios',
    label: 'Dor e anti-inflamatórios',
    description: 'Riscos renais, gastrointestinais e respiratórios envolvendo ibuprofeno, AAS, opioides e colchicina.',
  },
  {
    key: 'antibioticos-e-antivirais',
    label: 'Antibióticos e antivirais',
    description: 'Inibidores e indutores enzimáticos de alto impacto com ritonavir, voriconazol, ciprofloxacino e claritromicina.',
  },
] as const;

export const PT_VADEMECUM_CHANGELOG = [
  {
    version: '1.1.0',
    date: '2026-12-28',
    title: 'Lançamento do Vademécum Clínico em Português (Brasil) com tradução curada e hreflang',
    summary: 'A edição brasileira reúne o índice, a metodologia, a página de dados e 33 fichas clínicas com tradução curada. Cada página tem um link para a versão correspondente em espanhol.',
    published_interactions: 489,
    loaded_interactions: 636,
  },
  {
    version: '1.0.0',
    date: '2026-12-28',
    title: 'API pública somente leitura v1, OpenAPI 3.1 e conjunto de dados para download',
    summary: 'Habilitação da API pública somente leitura (/api/v1/vademecum/*) exclusiva para registros approved_published, especificação OpenAPI 3.1 estável, download completo em JSON/CSV e página de dados citáveis.',
    published_interactions: 489,
    loaded_interactions: 636,
  },
  {
    version: '0.9.0',
    date: '2026-12-27',
    title: 'Corte de denominador verificado e redesign das superfícies públicas',
    summary: 'Corte de referência documentado sobre 489 interações publicadas e 524 carregadas (35 pendentes), com 299 princípios ativos publicados sobre 336 carregados.',
    published_interactions: 489,
    loaded_interactions: 524,
  },
  {
    version: '0.8.0',
    date: '2026-12-20',
    title: 'Diretório público de médicos validadores verificados',
    summary: 'Exposição voluntária de médicos validadores verificados com registro ativo AR/BR na página de metodologia e nas fichas públicas, mantendo estritamente anônimos os votos de profissionais com perfil privado.',
    published_interactions: 489,
    loaded_interactions: 524,
  },
] as const;

export const CURATED_PT_VADEMECUM_INTERACTIONS: readonly CuratedPtVademecumInteraction[] = [
  {
    interactionId: 'INT-APP02-016',
    esSlug: 'ritonavir-y-sildenafil',
    ptSlug: 'ritonavir-e-sildenafila',
    drugANamePt: 'Ritonavir',
    targetNamePt: 'Sildenafila',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'antibioticos-e-antivirais',
    questionTitlePt: 'Posso tomar ritonavir com sildenafila?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: trata-se de uma interação contraindicada. A associação é contraindicada na hipertensão arterial pulmonar e exige restrição rigorosa de dose na disfunção erétil sob supervisão médica.',
    clinicalConsequencePt: 'Elevação de 9,9 vezes na exposição sistêmica à sildenafila, com risco de hipotensão arterial grave, síncope, alterações visuais e priapismo.',
    actionNowPt: 'CONTRAINDICADO na hipertensão arterial pulmonar; na disfunção erétil, somente sob avaliação médica com dose mínima muito espaçada (máximo de 25 mg a cada 48 horas).',
    monitoringRequiredPt: 'Pressão arterial, frequência cardíaca e sintomas visuais ou de hipotensão.',
    patientRiskModifiersPt: ['Uso concomitante de nitratos (risco de hipotensão letal)', 'Depleção de volume ou desidratação'],
    mechanismPt: 'O ritonavir inibe intensamente a enzima CYP3A, elevando a área sob a curva (AUC) da sildenafila por um fator de 9,9 (dose de ritonavir estudada: 300–500 mg a cada 12 horas).',
    onsetWindowPt: 'Horas após a administração',
    aucrOrMagnitudePt: 'AUCR 9,9 (inibição de CYP3A; ritonavir 300–500 mg a cada 12 h)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'APP-02',
    sourceChapterTitlePt: 'Apêndice II: Interações farmacológicas',
    sourcePagesPt: 'p. 2978',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Apêndice II (Ragueneau-Majlessi, Yu, Isoherranen), p. 2978, Quadro AII-1, ref. 16.',
    searchTerms: ['ritonavir', 'sildenafila', 'sildenafil', 'paxlovid', 'cyp3a4', 'disfuncao eretil', 'hipertensao pulmonar'],
  },
  {
    interactionId: 'INT-APP02-022',
    esSlug: 'ritonavir-y-vardenafil',
    ptSlug: 'ritonavir-e-vardenafila',
    drugANamePt: 'Ritonavir',
    targetNamePt: 'Vardenafila',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'antibioticos-e-antivirais',
    questionTitlePt: 'Posso tomar ritonavir com vardenafila?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: trata-se de uma interação contraindicada. A exposição à vardenafila aumenta cerca de 49 vezes, com risco grave de queda de pressão e arritmias.',
    clinicalConsequencePt: 'Elevação maciça de 49,1 vezes na AUC da vardenafila, associada a hipotensão profunda, síncope e prolongamento do intervalo QTc.',
    actionNowPt: 'CONTRAINDICADO ou estritamente restrito conforme o esquema antirretroviral (doses mínimas amplamente espaçadas); evitar por completo em combinação com nitratos.',
    monitoringRequiredPt: 'Pressão arterial, ocorrência de síncope e eletrocardiograma (intervalo QTc).',
    patientRiskModifiersPt: ['Uso de nitratos orgânicos', 'Uso de alfabloqueadores', 'Prolongamento prévio do intervalo QTc'],
    mechanismPt: 'O ritonavir promove inibição potente da CYP3A, multiplicando a exposição sistêmica (AUC) da vardenafila por um fator de 49,1 (dose estudada de ritonavir: 300–600 mg a cada 12 horas).',
    onsetWindowPt: 'Horas após a administração',
    aucrOrMagnitudePt: 'AUCR 49,1 (inibição de CYP3A; ritonavir 300–600 mg a cada 12 h)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'APP-02',
    sourceChapterTitlePt: 'Apêndice II: Interações farmacológicas',
    sourcePagesPt: 'p. 2978',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Apêndice II (Ragueneau-Majlessi, Yu, Isoherranen), p. 2978, Quadro AII-1, ref. 22.',
    searchTerms: ['ritonavir', 'vardenafila', 'vardenafil', 'cyp3a4', 'qt', 'hipotensao'],
  },
  {
    interactionId: 'INT-APP02-025',
    esSlug: 'ciprofloxacina-y-tizanidina',
    ptSlug: 'ciprofloxacino-e-tizanidina',
    drugANamePt: 'Ciprofloxacino',
    targetNamePt: 'Tizanidina',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'antibioticos-e-antivirais',
    questionTitlePt: 'Posso tomar ciprofloxacino com tizanidina?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: há contraindicação absoluta. O ciprofloxacino aumenta em quase 10 vezes os níveis de tizanidina, causando hipotensão severa e sedação profunda.',
    clinicalConsequencePt: 'Aumento de aproximadamente 10 vezes na exposição à tizanidina, desencadeando hipotensão severa, bradicardia, sedação profunda e depressão psicomotora.',
    actionNowPt: 'CONTRAINDICAÇÃO ABSOLUTA do uso conjunto de ciprofloxacino e tizanidina. O médico deve substituir o antibiótico ou suspender a tizanidina.',
    monitoringRequiredPt: 'Pressão arterial, frequência cardíaca e nível de consciência em caso de exposição acidental.',
    patientRiskModifiersPt: ['Uso concomitante de anti-hipertensivos', 'Idade avançada'],
    mechanismPt: 'O ciprofloxacino inibe fortemente a enzima hepática CYP1A2, elevando a exposição sistêmica (AUC) da tizanidina por um fator de 9,7 (dose estudada de ciprofloxacino: 500 mg a cada 12 horas).',
    onsetWindowPt: 'Horas após o início conjunto',
    aucrOrMagnitudePt: 'AUCR 9,7 (inibição de CYP1A2; ciprofloxacino 500 mg a cada 12 h)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'APP-02',
    sourceChapterTitlePt: 'Apêndice II: Interações farmacológicas',
    sourcePagesPt: 'p. 2979',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Apêndice II (Ragueneau-Majlessi, Yu, Isoherranen), p. 2979, Quadro AII-2, ref. 25.',
    searchTerms: ['ciprofloxacino', 'ciprofloxacina', 'tizanidina', 'relaxante muscular', 'antibiotico', 'cyp1a2'],
  },
  {
    interactionId: 'INT-APP02-027',
    esSlug: 'clopidogrel-y-repaglinida',
    ptSlug: 'clopidogrel-e-repaglinida',
    drugANamePt: 'Clopidogrel',
    targetNamePt: 'Repaglinida',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso tomar clopidogrel com repaglinida?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: trata-se de uma interação contraindicada pelo risco elevado de hipoglicemia grave.',
    clinicalConsequencePt: 'O metabólito acil-beta-glicuronídeo do clopidogrel inibe fortemente a CYP2C8, elevando em 5,1 vezes a AUC da repaglinida e aumentando de forma importante o risco de hipoglicemia severa.',
    actionNowPt: 'Evitar a combinação de clopidogrel com repaglinida; se não houver alternativa terapêutica, o médico deve reduzir drasticamente a dose de repaglinida e intensificar a monitorização glicêmica.',
    monitoringRequiredPt: 'Glicemia capilar frequente e vigilância rigorosa de sinais de hipoglicemia.',
    patientRiskModifiersPt: ['Dose de ataque de clopidogrel (300–600 mg)', 'Doença renal crônica'],
    mechanismPt: 'O metabólito acil-beta-glicuronídeo do clopidogrel inibe de forma potente a CYP2C8, elevando a exposição sistêmica (AUC) da repaglinida por um fator de 5,1 (dose única estudada de clopidogrel: 300 mg).',
    onsetWindowPt: 'Horas após a coadministração',
    aucrOrMagnitudePt: 'AUCR 5,1 (inibição de CYP2C8 via acil-beta-glicuronídeo; clopidogrel 300 mg dose única)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'APP-02',
    sourceChapterTitlePt: 'Apêndice II: Interações farmacológicas',
    sourcePagesPt: 'p. 2979',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Apêndice II (Ragueneau-Majlessi, Yu, Isoherranen), p. 2979, Quadro AII-2, ref. 27.',
    searchTerms: ['clopidogrel', 'repaglinida', 'diabetes', 'hipoglicemia', 'cyp2c8'],
  },
  {
    interactionId: 'INT-APP02-038',
    esSlug: 'ritonavir-y-midazolam',
    ptSlug: 'ritonavir-e-midazolam',
    drugANamePt: 'Ritonavir',
    targetNamePt: 'Midazolam',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'antibioticos-e-antivirais',
    questionTitlePt: 'Posso tomar ritonavir com midazolam?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: o uso de midazolam oral com ritonavir é contraindicado pelo risco extremo de sedação prolongada e parada respiratória.',
    clinicalConsequencePt: 'Elevação extrema de 26,4 vezes na AUC do midazolam, com risco de sedação profunda prolongada e parada respiratória.',
    actionNowPt: 'CONTRAINDICADO o uso de midazolam por via oral junto com ritonavir (incluindo esquemas combinados como nirmatrelvir/ritonavir).',
    monitoringRequiredPt: 'Permeabilidade das vias aéreas, oximetria de pulso e disponibilidade de flumazenil em caso de exposição prévia acidental.',
    patientRiskModifiersPt: ['Todos os pacientes estão em risco; gravidade máxima em DPOC e idosos'],
    mechanismPt: 'O ritonavir inibe de forma intensa a CYP3A, elevando a exposição sistêmica (AUC) do midazolam por um fator de 26,4 (dose estudada de ritonavir: 100 mg a cada 8 horas).',
    onsetWindowPt: 'Horas após a administração',
    aucrOrMagnitudePt: 'AUCR 26,4 (inibição de CYP3A; ritonavir 100 mg a cada 8 h)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'APP-02',
    sourceChapterTitlePt: 'Apêndice II: Interações farmacológicas',
    sourcePagesPt: 'p. 2979',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Apêndice II (Ragueneau-Majlessi, Yu, Isoherranen), p. 2979, Quadro AII-2, ref. 39.',
    searchTerms: ['ritonavir', 'midazolam', 'benzodiazepinico', 'sedacao', 'paxlovid', 'cyp3a4'],
  },
  {
    interactionId: 'INT-APP02-040',
    esSlug: 'voriconazol-y-midazolam',
    ptSlug: 'voriconazol-e-midazolam',
    drugANamePt: 'Voriconazol',
    targetNamePt: 'Midazolam',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'antibioticos-e-antivirais',
    questionTitlePt: 'Posso tomar voriconazol com midazolam?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: trata-se de uma interação contraindicada. O voriconazol eleva quase 10 vezes os níveis de midazolam, com risco de sedação excessiva e depressão respiratória.',
    clinicalConsequencePt: 'Aumento de 9,6 vezes na exposição ao midazolam, levando a sedação profunda prolongada e risco de depressão respiratória.',
    actionNowPt: 'Evitar midazolam por via oral; se o uso intravenoso for estritamente indispensável em ambiente hospitalar, reduzir drasticamente a dose com suporte ventilatório disponível.',
    monitoringRequiredPt: 'Saturação de oxigênio (SpO2), frequência respiratória e nível de consciência.',
    patientRiskModifiersPt: ['Insuficiência hepática', 'Idade avançada'],
    mechanismPt: 'O voriconazol inibe potentemente a enzima CYP3A, aumentando a exposição sistêmica (AUC) do midazolam por um fator de 9,6 (dose estudada de voriconazol: 200 mg a cada 12 horas).',
    onsetWindowPt: 'Horas após a administração',
    aucrOrMagnitudePt: 'AUCR 9,6 (inibição de CYP3A; voriconazol 200 mg a cada 12 h)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'APP-02',
    sourceChapterTitlePt: 'Apêndice II: Interações farmacológicas',
    sourcePagesPt: 'p. 2979',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Apêndice II (Ragueneau-Majlessi, Yu, Isoherranen), p. 2979, Quadro AII-2, ref. 41.',
    searchTerms: ['voriconazol', 'midazolam', 'antifungico', 'sedacao', 'cyp3a4'],
  },
  {
    interactionId: 'INT-APP02-046',
    esSlug: 'ritonavir-y-voriconazol',
    ptSlug: 'ritonavir-e-voriconazol',
    drugANamePt: 'Ritonavir',
    targetNamePt: 'Voriconazol',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'antibioticos-e-antivirais',
    questionTitlePt: 'Posso tomar ritonavir com voriconazol?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: a coadministração é contraindicada em doses altas de ritonavir por causar queda acentuada dos níveis de voriconazol e falha do tratamento antifúngico.',
    clinicalConsequencePt: 'A administração crônica de ritonavir na dose de 400 mg a cada 12 horas induz a CYP2C19, reduzindo em 84% a AUC do voriconazol (AUCR 0,16) e provocando falha antifúngica grave.',
    actionNowPt: 'CONTRAINDICADO coadministrar voriconazol com doses altas de ritonavir (400 mg a cada 12 h); mesmo doses baixas de ritonavir reduzem de modo significativo a exposição ao voriconazol.',
    monitoringRequiredPt: 'Dosagem sérica de vale do voriconazol ou seleção de outro antifúngico pelo médico assistente.',
    patientRiskModifiersPt: ['Aspergilose invasiva ou outra infecção fúngica grave'],
    mechanismPt: 'O ritonavir induz a enzima hepática CYP2C19, reduzindo a exposição sistêmica (AUC) do voriconazol por um fator de 0,16 (dose estudada de ritonavir: 400 mg a cada 12 horas).',
    onsetWindowPt: 'Dias a semanas de uso contínuo',
    aucrOrMagnitudePt: 'AUCR 0,16 (indução de CYP2C19; ritonavir 400 mg a cada 12 h)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'APP-02',
    sourceChapterTitlePt: 'Apêndice II: Interações farmacológicas',
    sourcePagesPt: 'p. 2980',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Apêndice II (Ragueneau-Majlessi, Yu, Isoherranen), p. 2980, Quadro AII-2, ref. 47.',
    searchTerms: ['ritonavir', 'voriconazol', 'antifungico', 'cyp2c19', 'falha terapeutica'],
  },
  {
    interactionId: 'INT-CH30-001',
    esSlug: 'sacubitril-valsartan-y-inhibidores-de-la-enzima-convertidora-de-angiotensina-ieca-acei',
    ptSlug: 'sacubitril-valsartana-e-ieca',
    drugANamePt: 'Sacubitril + valsartana',
    targetNamePt: 'Inibidores da enzima conversora de angiotensina (IECA)',
    targetType: 'family',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacodynamic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso combinar sacubitril-valsartana com um IECA (como enalapril ou captopril)?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: há contraindicação absoluta pelo risco grave de angioedema de vias aéreas potencialmente fatal.',
    clinicalConsequencePt: 'Risco elevado de angioedema grave e potencialmente fatal das vias aéreas devido ao acúmulo sinérgico de bradicinina pelo bloqueio simultâneo da neprilisina e da ECA.',
    actionNowPt: 'CONTRAINDICAÇÃO ABSOLUTA: nunca usar juntos e respeitar rigorosamente o período de intervalo (washout) exigido antes de trocar entre um IECA e sacubitril + valsartana.',
    monitoringRequiredPt: 'Sinais precoces de edema labial, lingual ou faríngeo, rouquidão e comprometimento das vias aéreas.',
    patientRiskModifiersPt: ['População negra (maior predisposição documentada)', 'Histórico prévio de angioedema'],
    mechanismPt: 'Tanto a enzima conversora de angiotensina (ECA) quanto a neprilisina degradam a bradicinina; sua inibição conjunta eleva a bradicinina a concentrações críticas.',
    onsetWindowPt: 'Horas após a exposição combinada',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-30',
    sourceChapterTitlePt: 'Capítulo 30: Renina e angiotensina',
    sourcePagesPt: 'pp. 1114, 1117',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 30 (Krishna Sriram, Paul A. Insel), pp. 1114, 1117.',
    searchTerms: ['sacubitril', 'valsartana', 'ieca', 'enalapril', 'captopril', 'ramipril', 'angioedema', 'insuficiencia cardiaca'],
  },
  {
    interactionId: 'INT-CH30-002',
    esSlug: 'sacubitril-valsartan-y-antagonistas-de-los-receptores-at1-de-angiotensina-ii-ara2-arb',
    ptSlug: 'sacubitril-valsartana-e-bra-ara2',
    drugANamePt: 'Sacubitril + valsartana',
    targetNamePt: 'Bloqueadores do receptor AT1 da angiotensina II (BRA / ARA2)',
    targetType: 'family',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacodynamic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso combinar sacubitril-valsartana com um BRA (como losartana ou valsartana)?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: trata-se de uma duplicidade terapêutica contraindicada, pois sacubitril + valsartana já contém um BRA em sua fórmula.',
    clinicalConsequencePt: 'Duplicação terapêutica do componente BRA (sacubitril + valsartana já contém valsartana), elevando o risco de hipotensão arterial, hipercalemia e piora da função renal.',
    actionNowPt: 'CONTRAINDICADO associar a outro bloqueador do receptor de angiotensina II (BRA); suspender o BRA anterior ao iniciar sacubitril + valsartana conforme orientação cardiológica.',
    monitoringRequiredPt: 'Pressão arterial, creatinina sérica e potássio sérico.',
    patientRiskModifiersPt: ['Insuficiência cardíaca descompensada', 'Doença renal crônica'],
    mechanismPt: 'Antagonismo redundante e excessivo do receptor AT1 da angiotensina II.',
    onsetWindowPt: 'Horas após a associação',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-30',
    sourceChapterTitlePt: 'Capítulo 30: Renina e angiotensina',
    sourcePagesPt: 'pp. 1114, 1117',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 30 (Krishna Sriram, Paul A. Insel), pp. 1114, 1117.',
    searchTerms: ['sacubitril', 'valsartana', 'losartana', 'bra', 'ara2', 'insuficiencia cardiaca', 'hipertensao'],
  },
  {
    interactionId: 'INT-CH36-005',
    esSlug: 'warfarina-y-alteplasa',
    ptSlug: 'varfarina-e-alteplase',
    drugANamePt: 'Varfarina',
    targetNamePt: 'Alteplase',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacodynamic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso receber alteplase se faço uso de varfarina?',
    shortAnswerPt: 'Não se recomenda combinar quando o RNI (INR) está elevado: há contraindicação crítica à trombólise sistêmica com RNI > 1,7 pelo alto risco de hemorragia intracraniana.',
    clinicalConsequencePt: 'Contraindicação crítica para trombólise sistêmica devido ao risco muito elevado de hemorragia intracraniana e sangramento sistêmico maciço.',
    actionNowPt: 'Verificar o RNI (INR) com urgência antes de indicar fibrinólise em pronto-socorro; se RNI > 1,7, NÃO administrar alteplase/tenecteplase e avaliar terapias mecânicas (trombectomia no AVC ou angioplastia primária no IAMCSST).',
    monitoringRequiredPt: 'RNI (INR) de urgência, exame de neuroimagem e monitorização neurológica rigorosa.',
    patientRiskModifiersPt: ['AVC isquêmico agudo', 'Hipertensão arterial não controlada (> 180/110 mmHg)'],
    mechanismPt: 'Sinergia hemorrágica grave entre a depleção dos fatores II, VII, IX e X induzida pela varfarina e a fibrinólise sistêmica mediada pela plasmina.',
    onsetWindowPt: 'Imediato',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-36',
    sourceChapterTitlePt: 'Capítulo 36: Coagulação sanguínea e fármacos anticoagulantes, fibrinolíticos e antiplaquetários',
    sourcePagesPt: 'p. 1338 (Quadro 36-3)',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 36 (Jeffrey I. Weitz), p. 1338 (Quadro 36-3).',
    searchTerms: ['varfarina', 'warfarina', 'alteplase', 'trombolise', 'avc', 'inr', 'rni'],
  },
  {
    interactionId: 'INT-T181-A5-007',
    esSlug: 'claritromicina-y-simvastatina',
    ptSlug: 'claritromicina-e-sinvastatina',
    drugANamePt: 'Claritromicina',
    targetNamePt: 'Sinvastatina',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'estatinas-e-colesterol',
    questionTitlePt: 'Posso tomar claritromicina com sinvastatina?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: a associação é contraindicada pelo alto risco de lesão muscular grave (rabdomiólise) e insuficiência renal aguda.',
    clinicalConsequencePt: 'Elevação extrema das concentrações plasmáticas de sinvastatina, associada a risco elevado de miopatia grave, rabdomiólise e lesão renal aguda.',
    actionNowPt: 'SUSPENDER temporariamente a sinvastatina durante o ciclo de claritromicina ou substituir a claritromicina por azitromicina, sempre com orientação médica.',
    monitoringRequiredPt: 'Dores musculares (mialgias), fraqueza muscular e dosagem de creatina quinase (CK) sérica caso tenha havido exposição inadvertida.',
    patientRiskModifiersPt: ['Idosos', 'Doses elevadas de estatina', 'Hipotireoidismo', 'Disfunção renal'],
    mechanismPt: 'Inibição potente da CYP3A4 e dos transportadores hepáticos OATP1B pela claritromicina, bloqueando o metabolismo de primeira passagem da sinvastatina.',
    onsetWindowPt: '24 a 72 horas após início conjunto',
    aucrOrMagnitudePt: 'Aumento maciço da AUC da sinvastatina; associação contraindicada (Cap. 37; Cap. 60, p. 2211)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-60',
    sourceChapterTitlePt: 'Capítulo 60: Inibidores da síntese de proteínas',
    sourcePagesPt: 'p. 2211',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 60, p. 2211; Cap. 37.',
    searchTerms: ['claritromicina', 'sinvastatina', 'simvastatina', 'estatina', 'antibiotico', 'rabdomiolise', 'cyp3a4'],
  },
  {
    interactionId: 'INT-CH27-ETANOL-METOPROLOL',
    esSlug: 'etanol-y-metoprolol',
    ptSlug: 'etanol-e-metoprolol',
    drugANamePt: 'Álcool etílico (etanol)',
    targetNamePt: 'Metoprolol',
    targetType: 'drug',
    isTrigger: true,
    severityTier: 'moderate_monitor',
    interactionType: 'mixed',
    category: 'alcool-e-medicamentos',
    questionTitlePt: 'Posso consumir álcool se tomo metoprolol?',
    shortAnswerPt: 'Exige cautela e orientação médica individualizada: o álcool pode intensificar a queda de pressão ao levantar, a tontura, a sonolência e a lentificação dos batimentos cardíacos.',
    clinicalConsequencePt: 'Potencialização de hipotensão ortostática, bradicardia sintomática, tontura e sedação do sistema nervoso central ao combinar etanol com metoprolol.',
    actionNowPt: 'Evitar ou limitar o consumo de bebidas alcoólicas durante o tratamento com metoprolol, especialmente ao iniciar o medicamento ou após ajustes de dose.',
    monitoringRequiredPt: 'Pressão arterial (deitado e em pé), frequência cardíaca e sintomas de tontura ao levantar ou sonolência excessiva.',
    patientRiskModifiersPt: ['Idosos', 'Consumo agudo ou crônico de álcool', 'Depleção de volume ou uso conjunto de outros anti-hipertensivos e diuréticos', 'Doença hepática crônica'],
    mechanismPt: 'Efeito vasodilatador e hipotensor aditivo do etanol somado ao bloqueio beta-1 adrenérgico e à atenuação da taquicardia compensatória pelo metoprolol, além de possível alteração na depuração hepática.',
    onsetWindowPt: 'Horas após a ingestão',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-27',
    sourceChapterTitlePt: 'Capítulo 27: Etanol',
    sourcePagesPt: 'pp. 961-983; Cap. 14, p. 508',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 27 (Etanol), pp. 961-983; Cap. 14 e Cap. 33 (Metoprolol).',
    searchTerms: ['alcool', 'etanol', 'bebida alcoolica', 'metoprolol', 'betabloqueador', 'pressao alta'],
  },
  {
    interactionId: 'INT-CH42-018',
    esSlug: 'paracetamol-y-etanol',
    ptSlug: 'paracetamol-e-alcool',
    drugANamePt: 'Paracetamol',
    targetNamePt: 'Álcool etílico (etanol)',
    targetType: 'drug',
    isTrigger: true,
    severityTier: 'major_action_required',
    interactionType: 'pharmacokinetic',
    category: 'alcool-e-medicamentos',
    questionTitlePt: 'Posso tomar paracetamol se bebi álcool?',
    shortAnswerPt: 'Atenção importante: o consumo habitual de álcool aumenta de forma crítica o risco de lesão hepática aguda pelo paracetamol, exigindo redução rigorosa da dose máxima ou alternativa médica.',
    clinicalConsequencePt: 'Aumento crítico do risco de necrose hepática aguda mediada por NAPQI, mesmo em doses próximas à faixa terapêutica habitual em pessoas com consumo crônico de álcool.',
    actionNowPt: 'No consumo habitual de 3 ou mais doses de álcool por dia, limitar o paracetamol estritamente a no máximo 2 g/dia, avaliar enzimas hepáticas e evitar o medicamento se houver hepatopatia alcoólica ativa.',
    monitoringRequiredPt: 'AST (TGO), ALT (TGP), bilirrubinas, RNI (INR) e soma total de paracetamol ingerido no dia (incluindo medicamentos isentos de prescrição e antigripais).',
    patientRiskModifiersPt: ['Consumo habitual ≥ 3 doses de álcool/dia', 'Desnutrição ou jejum prolongado (redução de glutationa)', 'Doença hepática alcoólica prévia'],
    mechanismPt: 'O etanol crônico induz a enzima CYP2E1, aumentando a conversão do paracetamol no metabólito tóxico NAPQI, enquanto reduz simultaneamente as reservas hepáticas de glutationa (GSH).',
    onsetWindowPt: 'Horas após a exposição',
    aucrOrMagnitudePt: 'Limite diário seguro reduzido de 4 g/dia para ≤ 2 g/dia no consumo crônico de álcool.',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-42',
    sourceChapterTitlePt: 'Capítulo 42: Farmacoterapia da inflamação, febre, dor e gota',
    sourcePagesPt: 'pp. 1564-1565',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 42 (Grosser, Ricciotti, FitzGerald), pp. 1564-1565.',
    searchTerms: ['paracetamol', 'alcool', 'etanol', 'figado', 'hepatotoxicidade', 'dor', 'febre'],
  },
  {
    interactionId: 'INT-T181-A1-003',
    esSlug: 'metformina-y-etanol',
    ptSlug: 'metformina-e-alcool',
    drugANamePt: 'Metformina',
    targetNamePt: 'Álcool etílico (etanol)',
    targetType: 'drug',
    isTrigger: true,
    severityTier: 'major_action_required',
    interactionType: 'pharmacodynamic',
    category: 'alcool-e-medicamentos',
    questionTitlePt: 'Posso beber álcool tomando metformina?',
    shortAnswerPt: 'Atenção importante: o consumo excessivo ou crônico de álcool com metformina aumenta o risco de acidose lática grave, uma complicação médica de alta gravidade.',
    clinicalConsequencePt: 'Risco grave de acidose lática potencialmente fatal, pois a metformina potencializa o efeito do etanol sobre o metabolismo do lactato e o equilíbrio redox hepático.',
    actionNowPt: 'A metformina é contraindicada no abuso crônico de álcool; evitar completamente a ingestão alcoólica excessiva ou aguda durante o tratamento.',
    monitoringRequiredPt: 'Lactato sérico, pH arterial, bicarbonato e glicemia diante de suspeita de intoxicação alcoólica ou sintomas compatíveis.',
    patientRiskModifiersPt: ['Alcoolismo crônico', 'Doença hepática', 'Jejum prolongado'],
    mechanismPt: 'Inibição aditiva da gliconeogênese e da depuração hepática de lactato, associada a disfunção redox mitocondrial.',
    onsetWindowPt: 'Horas após ingestão aguda ou uso crônico',
    aucrOrMagnitudePt: 'Contraindicação clínica no abuso crônico de álcool',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-51',
    sourceChapterTitlePt: 'Capítulo 51: Pâncreas endócrino e farmacoterapia do diabetes mellitus e da hipoglicemia',
    sourcePagesPt: 'p. 1938',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 51 (Alvin C. Powers, David D’Alessio), p. 1938.',
    searchTerms: ['metformina', 'alcool', 'etanol', 'diabetes', 'acidose latica', 'glicemia'],
  },
  {
    interactionId: 'INT-T181-A4-032',
    esSlug: 'morfina-y-etanol',
    ptSlug: 'morfina-e-alcool',
    drugANamePt: 'Morfina',
    targetNamePt: 'Álcool etílico (etanol)',
    targetType: 'drug',
    isTrigger: true,
    severityTier: 'contraindicated',
    interactionType: 'pharmacodynamic',
    category: 'alcool-e-medicamentos',
    questionTitlePt: 'Posso consumir álcool durante o tratamento com morfina?',
    shortAnswerPt: 'Não se recomenda combinar: o uso de álcool com morfina é contraindicado pelo risco grave e potencialmente fatal de depressão respiratória, aspiração e coma.',
    clinicalConsequencePt: 'Potencialização grave e potencialmente mortal da depressão do sistema nervoso central, hipoventilação alveolar, aspiração broncopulmonar e coma.',
    actionNowPt: 'CONTRAINDICADO consumir álcool com analgésicos opioides; em caso de intoxicação mista, garantir proteção de vias aéreas e titular naloxona (que reverte apenas o componente opioide).',
    monitoringRequiredPt: 'Ventilação, saturação de oxigênio, nível de consciência e reflexos protetores das vias aéreas.',
    patientRiskModifiersPt: ['Intoxicação alcoólica aguda', 'Doença hepática alcoólica'],
    mechanismPt: 'Depressão aditiva sobre o tronco encefálico combinando modulação GABAA/NMDA pelo etanol com agonismo opioide mu.',
    onsetWindowPt: 'Imediato',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-23',
    sourceChapterTitlePt: 'Capítulo 23: Analgésicos opioides',
    sourcePagesPt: 'p. 840; Cap. 27, pp. 967-973',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 23 (Analgésicos opioides), p. 840; Cap. 27, pp. 967-973.',
    searchTerms: ['morfina', 'alcool', 'etanol', 'opioide', 'depressao respiratoria'],
  },
  {
    interactionId: 'INT-T181-A4-030',
    esSlug: 'morfina-y-benzodiacepinas',
    ptSlug: 'morfina-e-benzodiazepinicos',
    drugANamePt: 'Morfina',
    targetNamePt: 'Benzodiazepínicos',
    targetType: 'family',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacodynamic',
    category: 'dor-e-anti-inflamatorios',
    questionTitlePt: 'Posso combinar morfina com benzodiazepínicos (como diazepam ou clonazepam)?',
    shortAnswerPt: 'Não se recomenda combinar no uso ambulatorial: trata-se de uma associação contraindicada pelo risco elevado de depressão respiratória grave, coma e parada respiratória.',
    clinicalConsequencePt: 'Sinergia profunda na depressão respiratória e na sedação do sistema nervoso central, com risco elevado de hipoventilação grave, coma e parada respiratória fatal.',
    actionNowPt: 'EVITAR a combinação ambulatorial salvo ausência absoluta de alternativa; quando indispensável em UTI ou dor refratária grave, utilizar a menor dose pelo menor tempo com monitorização respiratória contínua e naloxona disponível.',
    monitoringRequiredPt: 'Frequência respiratória, oximetria de pulso (SpO2), capnografia quando disponível e grau de sedação.',
    patientRiskModifiersPt: ['DPOC ou apneia do sono', 'Idosos', 'Início ou aumento de dose de qualquer dos dois medicamentos', 'Insuficiência renal (acúmulo do metabólito ativo M6G)'],
    mechanismPt: 'Inibição convergente dos quimiorreceptores bulbares ao CO2 e dos centros respiratórios por agonismo opioide mu associado à potencialização alostérica do receptor GABAA.',
    onsetWindowPt: 'Imediato',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-23',
    sourceChapterTitlePt: 'Capítulo 23: Analgésicos opioides',
    sourcePagesPt: 'pp. 823-825, 840; Cap. 22, pp. 784, 788',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 23 (Analgésicos opioides), pp. 823-825, 840; Cap. 22, pp. 784, 788.',
    searchTerms: ['morfina', 'benzodiazepinicos', 'clonazepam', 'diazepam', 'alprazolam', 'opioide', 'depressao respiratoria'],
  },
  {
    interactionId: 'INT-WIN-007',
    esSlug: 'nitroglicerina-y-sildenafil',
    ptSlug: 'nitroglicerina-e-sildenafila',
    drugANamePt: 'Nitroglicerina',
    targetNamePt: 'Sildenafila',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacodynamic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso usar nitroglicerina com sildenafila?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: há contraindicação absoluta pelo risco de queda extrema e potencialmente fatal da pressão arterial.',
    clinicalConsequencePt: 'Sinergia na via NO-GMPc com risco de hipotensão arterial extrema potencialmente perigosa e comprometimento da perfusão coronariana.',
    actionNowPt: 'CONTRAINDICADO combinar nitratos com inibidores da PDE5; respeitar intervalo mínimo de 24 horas após sildenafila (e intervalo ainda maior para tadalafila).',
    monitoringRequiredPt: 'Pressão arterial e investigação obrigatória de uso de inibidores da PDE5 nas últimas 24 a 48 horas antes de administrar nitratos.',
    patientRiskModifiersPt: ['Angina instável', 'Hipovolemia'],
    mechanismPt: 'A nitroglicerina fornece óxido nítrico (NO), estimulando a síntese de GMPc, enquanto a sildenafila bloqueia a degradação do GMPc pela enzima PDE5.',
    onsetWindowPt: 'Imediato',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-31',
    sourceChapterTitlePt: 'Capítulo 31: Tratamento da cardiopatia isquêmica',
    sourcePagesPt: 'p. 1135',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 31, p. 1135.',
    searchTerms: ['nitroglicerina', 'sildenafila', 'sildenafil', 'nitrato', 'angina', 'hipotensao'],
  },
  {
    interactionId: 'INT-T181-A2-054',
    esSlug: 'tadalafilo-y-nitroglicerina',
    ptSlug: 'tadalafila-e-nitroglicerina',
    drugANamePt: 'Tadalafila',
    targetNamePt: 'Nitroglicerina',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacodynamic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso usar tadalafila com nitroglicerina ou outros nitratos?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: há contraindicação absoluta. Pela meia-vida longa da tadalafila, o risco de hipotensão grave se estende por mais de 36 a 48 horas.',
    clinicalConsequencePt: 'Hipotensão arterial profunda, refratária e potencialmente mortal, síncope e isquemia miocárdica, com janela de risco prolongada acima de 36 a 48 horas devido à meia-vida de 17,5 horas da tadalafila.',
    actionNowPt: 'CONTRAINDICAÇÃO ABSOLUTA: proibir nitratos orgânicos em pacientes em uso de tadalafila; diante de emergência coronariana, respeitar ampla janela de eliminação e oferecer suporte hemodinâmico adequado.',
    monitoringRequiredPt: 'Pressão arterial contínua e eletrocardiograma em caso de exposição acidental.',
    patientRiskModifiersPt: ['Cardiopatia isquêmica aguda', 'Uso crônico para hipertensão arterial pulmonar', 'Insuficiência renal ou hepática (meia-vida ainda mais prolongada)'],
    mechanismPt: 'Sinergismo intenso na via NO–sGC–GMPc: os nitratos doam óxido nítrico aumentando a produção de GMPc, enquanto a tadalafila impede sua degradação pela PDE5.',
    onsetWindowPt: 'Imediato',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-49',
    sourceChapterTitlePt: 'Capítulo 49: Andrógenos e sistema reprodutor masculino',
    sourcePagesPt: 'p. 1869; Cap. 35, pp. 1300, 1310',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 49 e Cap. 35 (Peter J. Snyder; Dustin R. Fraidenburg et al.), pp. 1300, 1310, 1869.',
    searchTerms: ['tadalafila', 'tadalafilo', 'nitroglicerina', 'nitrato', 'isossorbida', 'pde5', 'hipotensao'],
  },
  {
    interactionId: 'INT-CH42-005',
    esSlug: 'acido-acetilsalicilico-y-ibuprofeno',
    ptSlug: 'acido-acetilsalicilico-e-ibuprofeno',
    drugANamePt: 'Ácido acetilsalicílico (AAS)',
    targetNamePt: 'Ibuprofeno',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacodynamic',
    category: 'dor-e-anti-inflamatorios',
    questionTitlePt: 'Posso tomar ácido acetilsalicílico (AAS) com ibuprofeno?',
    shortAnswerPt: 'Atenção importante: o ibuprofeno pode anular o efeito protetor cardiovascular do AAS em dose baixa e ainda somar risco de gastrite e sangramento digestivo.',
    clinicalConsequencePt: 'Perda do efeito cardioprotetor antiplaquetário do ácido acetilsalicílico em dose baixa (aumentando risco trombótico cardiovascular) e elevação aditiva do risco de úlcera e hemorragia gastrointestinal.',
    actionNowPt: 'NÃO administrar ibuprofeno antes ou junto com AAS cardioprotetor. Se houver necessidade pontual de analgesia, tomar o AAS ao menos 2 horas antes ou aguardar mais de 8 horas após o ibuprofeno, ou discutir com o médico alternativas como paracetamol.',
    monitoringRequiredPt: 'Adesão aos horários de administração, risco trombótico cardiovascular e sinais de sangramento gastrointestinal.',
    patientRiskModifiersPt: ['Prevenção secundária de infarto, AVC ou stent coronariano', 'Uso repetido ou contínuo de ibuprofeno', 'Histórico de úlcera ou sangramento gástrico'],
    mechanismPt: 'O ibuprofeno ocupa reversivelmente o canal hidrofóbico da enzima COX-1 plaquetária, impedindo estericamente que o AAS acetile de forma irreversível o resíduo Ser529.',
    onsetWindowPt: 'Horas após a administração conjunta',
    aucrOrMagnitudePt: 'Anulação clinicamente significativa da inibição plaquetária dependente de TXB2.',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-42',
    sourceChapterTitlePt: 'Capítulo 42: Farmacoterapia da inflamação, febre, dor e gota',
    sourcePagesPt: 'pp. 1556, 1560, 1563, 1570',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 42 (Grosser, Ricciotti, FitzGerald), pp. 1556, 1560, 1563, 1570.',
    searchTerms: ['aas', 'acido acetilsalicilico', 'aspirina', 'ibuprofeno', 'anti-inflamatorio', 'coracao', 'plaquetas'],
  },
  {
    interactionId: 'INT-CH42-007',
    esSlug: 'acido-acetilsalicilico-y-warfarina',
    ptSlug: 'acido-acetilsalicilico-e-varfarina',
    drugANamePt: 'Ácido acetilsalicílico (AAS)',
    targetNamePt: 'Varfarina',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'mixed',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso tomar ácido acetilsalicílico (AAS) com varfarina?',
    shortAnswerPt: 'Atenção importante: combinar AAS com varfarina aumenta substancialmente o risco de hemorragia gastrointestinal e intracraniana, só devendo ocorrer sob indicação cardiológica estrita.',
    clinicalConsequencePt: 'Aumento substancial de hemorragia gastrointestinal e intracraniana pela disfunção plaquetária irreversível somada à anticoagulação, além de possível elevação adicional do RNI com doses altas de salicilatos.',
    actionNowPt: 'Evitar AAS analgésico ou anti-inflamatório em quem usa varfarina; quando o AAS em dose baixa for estritamente indicado por cardiologia, associar proteção gástrica (IBP) e monitorar o RNI de perto.',
    monitoringRequiredPt: 'RNI (INR) frequente e vigilância de sinais de sangramento (epistaxe, fezes escurecidas, hematomas ou sangue na urina).',
    patientRiskModifiersPt: ['Doses analgésicas ou altas de salicilato', 'Idade avançada', 'Antecedente de sangramento digestivo ou hipertensão não controlada'],
    mechanismPt: 'Acetilação irreversível da COX-1 plaquetária e lesão da mucosa gástrica somadas ao deslocamento da varfarina ligada a proteínas plasmáticas e redução de protrombina em doses elevadas.',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-42',
    sourceChapterTitlePt: 'Capítulo 42: Farmacoterapia da inflamação, febre, dor e gota',
    sourcePagesPt: 'pp. 1556, 1560, 1563',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 42 (Grosser, Ricciotti, FitzGerald), pp. 1556, 1560, 1563.',
    searchTerms: ['aas', 'acido acetilsalicilico', 'aspirina', 'varfarina', 'warfarina', 'anticoagulante', 'sangramento'],
  },
  {
    interactionId: 'INT-CH42-001',
    esSlug: 'warfarina-y-antiinflamatorios-no-esteroideos-nsaid-aines',
    ptSlug: 'varfarina-e-anti-inflamatorios-aines',
    drugANamePt: 'Varfarina',
    targetNamePt: 'Anti-inflamatórios não esteroidais (AINEs)',
    targetType: 'family',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'mixed',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso combinar varfarina com anti-inflamatórios (AINEs)?',
    shortAnswerPt: 'Atenção importante: anti-inflamatórios sistêmicos devem ser evitados em pacientes anticoagulados com varfarina pelo alto risco de hemorragia digestiva e elevação do RNI.',
    clinicalConsequencePt: 'Aumento acentuado do risco de hemorragia digestiva alta e sangramento sistêmico grave, frequentemente acompanhado de potencialização do efeito anticoagulante (elevação do RNI).',
    actionNowPt: 'EVITAR AINEs sistêmicos em pacientes em uso de varfarina; quando houver necessidade analgésica, discutir com o médico o uso de paracetamol na menor dose eficaz (com controle de RNI em uso contínuo).',
    monitoringRequiredPt: 'RNI (INR) basal e após 48 a 72 horas do início ou suspensão de qualquer medicamento concomitante, além de sinais clínicos de sangramento.',
    patientRiskModifiersPt: ['Idade acima de 65 anos', 'RNI instável ou supraterapêutico', 'Antecedente de úlcera ou hemorragia gastrointestinal', 'Uso conjunto de AAS ou corticoides'],
    mechanismPt: 'Efeito farmacodinâmico aditivo (erosão da mucosa gástrica e inibição plaquetária por AINEs não seletivos) somado a deslocamento proteico e inibição competitiva da CYP2C9 por diversos AINEs.',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: 'Elevação variável do risco hemorrágico e do RNI conforme o AINE e o perfil metabólico CYP2C9.',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-42',
    sourceChapterTitlePt: 'Capítulo 42: Farmacoterapia da inflamação, febre, dor e gota',
    sourcePagesPt: 'pp. 1556, 1560',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 42 (Grosser, Ricciotti, FitzGerald), pp. 1556, 1560.',
    searchTerms: ['varfarina', 'warfarina', 'aines', 'anti-inflamatorio', 'ibuprofeno', 'diclofenaco', 'naproxeno', 'hemorragia'],
  },
  {
    interactionId: 'INT-CH36-036',
    esSlug: 'warfarina-y-amiodarona',
    ptSlug: 'varfarina-e-amiodarona',
    drugANamePt: 'Varfarina',
    targetNamePt: 'Amiodarona',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacokinetic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso tomar varfarina com amiodarona?',
    shortAnswerPt: 'Atenção importante: a amiodarona inibe o metabolismo da varfarina por semanas e eleva de forma acentuada o RNI, exigindo ajuste preventivo de dose e monitorização estreita.',
    clinicalConsequencePt: 'Elevação acentuada do RNI (INR) e alto risco de hemorragia grave pela inibição potente e muito prolongada da CYP2C9 exercida pela amiodarona.',
    actionNowPt: 'Reduzir empiricamente a dose de varfarina sob orientação médica ou evitar a associação quando possível; controlar o RNI a cada 48 a 72 horas após iniciar ou suspender a amiodarona.',
    monitoringRequiredPt: 'RNI (INR) seriado por semanas (pela longa meia-vida da amiodarona) e sinais clínicos de sangramento.',
    patientRiskModifiersPt: ['RNI basal > 3', 'Idade avançada', 'Polimorfismos genéticos CYP2C9*2/*3 ou VKORC1'],
    mechanismPt: 'A amiodarona inibe a metabolização hepática mediada por CYP2C9 da S-varfarina, o enantiômero mais potente da varfarina.',
    onsetWindowPt: 'Dias a semanas (efeito persistente pela meia-vida longa)',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-36',
    sourceChapterTitlePt: 'Capítulo 36: Coagulação sanguínea e fármacos anticoagulantes, fibrinolíticos e antiplaquetários',
    sourcePagesPt: 'p. 1332',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 36 (Jeffrey I. Weitz), p. 1332.',
    searchTerms: ['varfarina', 'warfarina', 'amiodarona', 'arritmia', 'fibrilacao atrial', 'inr', 'rni'],
  },
  {
    interactionId: 'INT-CH36-001',
    esSlug: 'warfarina-y-clopidogrel',
    ptSlug: 'varfarina-e-clopidogrel',
    drugANamePt: 'Varfarina',
    targetNamePt: 'Clopidogrel',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'mixed',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso tomar varfarina com clopidogrel?',
    shortAnswerPt: 'Atenção importante: a associação combina dois antitrombóticos potentes e eleva consideravelmente o risco de hemorragia grave, exigindo indicação cardiológica estrita e monitorização.',
    clinicalConsequencePt: 'Risco elevado de sangramento grave devido ao duplo bloqueio antitrombótico; além disso, doses altas de clopidogrel podem inibir a CYP2C9 e aumentar a exposição à varfarina.',
    actionNowPt: 'Confirmar indicação cardiológica rigorosa de terapia antitrombótica dupla ou tripla, limitar a duração ao mínimo necessário, associar gastroproteção compatível e acompanhar o RNI com frequência.',
    monitoringRequiredPt: 'RNI (INR), hemoglobina e sinais de sangramento gastrointestinal ou intracraniano.',
    patientRiskModifiersPt: ['Idade avançada', 'Stent coronariano associado a fibrilação atrial', 'Histórico de úlcera gastrointestinal'],
    mechanismPt: 'Sinergia hemostática (inibição plaquetária via P2Y12 somada à redução dos fatores II, VII, IX e X) associada à inibição de CYP2C9 em doses altas de clopidogrel.',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-36',
    sourceChapterTitlePt: 'Capítulo 36: Coagulação sanguínea e fármacos anticoagulantes, fibrinolíticos e antiplaquetários',
    sourcePagesPt: 'pp. 1332, 1341',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 36 (Jeffrey I. Weitz), pp. 1332, 1341.',
    searchTerms: ['varfarina', 'warfarina', 'clopidogrel', 'anticoagulante', 'antiplaquetario', 'stent', 'sangramento'],
  },
  {
    interactionId: 'INT-CH36-039',
    esSlug: 'warfarina-y-fluconazol',
    ptSlug: 'varfarina-e-fluconazol',
    drugANamePt: 'Varfarina',
    targetNamePt: 'Fluconazol',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacokinetic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso tomar varfarina com fluconazol?',
    shortAnswerPt: 'Atenção importante: o fluconazol inibe fortemente o metabolismo da varfarina e pode disparar o RNI em poucos dias, exigindo conduta médica ativa e exame de controle.',
    clinicalConsequencePt: 'Elevação acentuada do RNI (INR) e alto risco de hemorragia grave pela inibição potente das enzimas CYP2C9 e CYP2C19 pelo fluconazol.',
    actionNowPt: 'Evitar a associação ou reduzir empiricamente a dose de varfarina sob orientação médica, monitorando o RNI a cada 48 a 72 horas após iniciar ou encerrar o fluconazol.',
    monitoringRequiredPt: 'RNI (INR) seriado e sinais clínicos de sangramento.',
    patientRiskModifiersPt: ['RNI basal > 3', 'Idade avançada', 'Polimorfismos CYP2C9*2/*3 ou VKORC1'],
    mechanismPt: 'O fluconazol inibe a metabolização hepática da S-varfarina mediada pela enzima CYP2C9.',
    onsetWindowPt: 'Dias após o início',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-36',
    sourceChapterTitlePt: 'Capítulo 36: Coagulação sanguínea e fármacos anticoagulantes, fibrinolíticos e antiplaquetários',
    sourcePagesPt: 'p. 1332',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 36 (Jeffrey I. Weitz), p. 1332.',
    searchTerms: ['varfarina', 'warfarina', 'fluconazol', 'antifungico', 'candidiase', 'inr', 'rni'],
  },
  {
    interactionId: 'INT-CH36-038',
    esSlug: 'warfarina-y-metronidazol',
    ptSlug: 'varfarina-e-metronidazol',
    drugANamePt: 'Varfarina',
    targetNamePt: 'Metronidazol',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacokinetic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso tomar varfarina com metronidazol?',
    shortAnswerPt: 'Atenção importante: o metronidazol potencializa fortemente o efeito da varfarina e eleva o RNI, aumentando o risco de hemorragia se a dose não for ajustada pelo médico.',
    clinicalConsequencePt: 'Elevação marcada do RNI (INR) e alto risco de hemorragia grave pela inibição potente da CYP2C9 responsável pelo metabolismo da S-varfarina.',
    actionNowPt: 'Evitar a associação quando houver antibiótico alternativo ou reduzir empiricamente a varfarina sob supervisão médica, controlando o RNI a cada 48 a 72 horas.',
    monitoringRequiredPt: 'RNI (INR) seriado durante e após o ciclo de metronidazol, além de sinais de sangramento.',
    patientRiskModifiersPt: ['RNI basal > 3', 'Idade avançada', 'Polimorfismos CYP2C9*2/*3 ou VKORC1'],
    mechanismPt: 'O metronidazol inibe a metabolização hepática da S-varfarina pela enzima CYP2C9.',
    onsetWindowPt: 'Dias após o início',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-36',
    sourceChapterTitlePt: 'Capítulo 36: Coagulação sanguínea e fármacos anticoagulantes, fibrinolíticos e antiplaquetários',
    sourcePagesPt: 'p. 1332',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 36 (Jeffrey I. Weitz), p. 1332.',
    searchTerms: ['varfarina', 'warfarina', 'metronidazol', 'antibiotico', 'inr', 'rni', 'sangramento'],
  },
  {
    interactionId: 'INT-CH36-016',
    esSlug: 'clopidogrel-y-omeprazol',
    ptSlug: 'clopidogrel-e-omeprazol',
    drugANamePt: 'Clopidogrel',
    targetNamePt: 'Omeprazol',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacokinetic',
    category: 'anticoagulantes-e-coracao',
    questionTitlePt: 'Posso tomar clopidogrel com omeprazol?',
    shortAnswerPt: 'Atenção importante: o omeprazol reduz a ativação do clopidogrel no fígado e pode diminuir a proteção antiplaquetária, aumentando o risco de eventos isquêmicos ou trombose de stent.',
    clinicalConsequencePt: 'A inibição da CYP2C19 pelo omeprazol reduz a conversão do clopidogrel em seu metabólito ativo, atenuando a inibição plaquetária e elevando o risco isquêmico e de trombose de stent.',
    actionNowPt: 'Evitar omeprazol em pacientes em uso de clopidogrel; reavaliar a real necessidade de gastroproteção com o médico e definir a alternativa mais adequada (lembrando que pantoprazol e lansoprazol também apresentam graus variáveis de inibição conforme o Cap. 36).',
    monitoringRequiredPt: 'Vigilância de sintomas isquêmicos recorrentes e adesão rigorosa ao esquema antiplaquetário.',
    patientRiskModifiersPt: ['Pós-angioplastia ou stent coronariano recente', 'Alelos genéticos de perda de função da CYP2C19'],
    mechanismPt: 'Competição inibitória sobre a CYP2C19 hepática bloqueia a bioativação do pró-fármaco clopidogrel (do qual apenas cerca de 15% é convertido na forma ativa).',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-36',
    sourceChapterTitlePt: 'Capítulo 36: Coagulação sanguínea e fármacos anticoagulantes, fibrinolíticos e antiplaquetários',
    sourcePagesPt: 'pp. 1341, 1351',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 36 (Jeffrey I. Weitz), pp. 1341, 1351.',
    searchTerms: ['clopidogrel', 'omeprazol', 'protetor gastrico', 'ibp', 'stent', 'cyp2c19'],
  },
  {
    interactionId: 'INT-CH42-043',
    esSlug: 'ibuprofeno-y-inhibidores-de-la-enzima-convertidora-de-angiotensina-ieca-acei',
    ptSlug: 'ibuprofeno-e-ieca',
    drugANamePt: 'Ibuprofeno',
    targetNamePt: 'Inibidores da enzima conversora de angiotensina (IECA)',
    targetType: 'family',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacodynamic',
    category: 'dor-e-anti-inflamatorios',
    questionTitlePt: 'Posso tomar ibuprofeno se uso um IECA (como enalapril ou captopril)?',
    shortAnswerPt: 'Atenção importante: o ibuprofeno pode reduzir o controle da pressão arterial pelo IECA e aumentar o risco de lesão renal aguda e elevação do potássio, especialmente se houver diurético associado.',
    clinicalConsequencePt: 'Atenuação do efeito anti-hipertensivo dos IECAs e risco sinérgico de lesão renal aguda pré-renal e hipercalemia potencialmente grave.',
    actionNowPt: 'Evitar uso prolongado ou doses elevadas de ibuprofeno; preferir paracetamol quando a analgesia não inflamatória for suficiente. Se indispensável, manter hidratação, restringir ao menor número de dias e evitar a tríade com diurético.',
    monitoringRequiredPt: 'Pressão arterial, creatinina sérica, taxa de filtração glomerular estimada (TFGe), potássio sérico e diurese em 3 a 7 dias.',
    patientRiskModifiersPt: ['Doença renal crônica prévia', 'Desidratação ou hipovolemia', 'Uso simultâneo de diuréticos (efeito triple whammy)', 'Idade avançada', 'Insuficiência cardíaca ou cirrose'],
    mechanismPt: 'O bloqueio das prostaglandinas vasodilatadoras aferentes (PGE2/PGI2) pelo ibuprofeno soma-se à vasodilatação eferente causada pelo IECA, reduzindo a pressão de filtração glomerular e favorecendo hipoaldosteronismo hiporreninêmico.',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: 'Magnitude clínica dependente do estado de hidratação e da função renal basal.',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-42',
    sourceChapterTitlePt: 'Capítulo 42: Farmacoterapia da inflamação, febre, dor e gota',
    sourcePagesPt: 'pp. 1552, 1556, 1567',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 42 (Grosser, Ricciotti, FitzGerald), pp. 1552, 1556, 1567.',
    searchTerms: ['ibuprofeno', 'ieca', 'enalapril', 'captopril', 'ramipril', 'pressao alta', 'rim', 'anti-inflamatorio'],
  },
  {
    interactionId: 'INT-CH42-044',
    esSlug: 'ibuprofeno-y-antagonistas-de-los-receptores-at1-de-angiotensina-ii-ara2-arb',
    ptSlug: 'ibuprofeno-e-bra-ara2',
    drugANamePt: 'Ibuprofeno',
    targetNamePt: 'Bloqueadores do receptor AT1 da angiotensina II (BRA / ARA2)',
    targetType: 'family',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacodynamic',
    category: 'dor-e-anti-inflamatorios',
    questionTitlePt: 'Posso tomar ibuprofeno se uso um BRA (como losartana ou valsartana)?',
    shortAnswerPt: 'Atenção importante: o ibuprofeno pode prejudicar o efeito anti-hipertensivo da losartana e de outros BRAs e aumentar o risco de queda da função renal e hipercalemia.',
    clinicalConsequencePt: 'Redução da eficácia anti-hipertensiva dos BRAs e risco aumentado de queda abrupta da taxa de filtração glomerular (lesão renal aguda) e hipercalemia.',
    actionNowPt: 'Substituir por paracetamol quando clinicamente apropriado; caso um AINE por curto prazo seja indicado pelo médico, assegurar boa hidratação e evitar a associação tripla com diurético.',
    monitoringRequiredPt: 'Creatinina sérica, potássio sérico, pressão arterial e balanço hídrico.',
    patientRiskModifiersPt: ['Depleção de volume', 'Doença renal crônica preexistente', 'Uso concomitante de diuréticos', 'Idade acima de 65 anos'],
    mechanismPt: 'A inibição dos prostanoides renais vasodilatadores associada ao antagonismo dos receptores AT1 na arteríola eferente reduz a filtração glomerular e a excreção renal de potássio.',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-42',
    sourceChapterTitlePt: 'Capítulo 42: Farmacoterapia da inflamação, febre, dor e gota',
    sourcePagesPt: 'pp. 1552, 1556, 1567',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 42 (Grosser, Ricciotti, FitzGerald), pp. 1552, 1556, 1567.',
    searchTerms: ['ibuprofeno', 'losartana', 'valsartana', 'bra', 'ara2', 'pressao alta', 'rim', 'anti-inflamatorio'],
  },
  {
    interactionId: 'INT-T181-A2-001',
    esSlug: 'simvastatina-y-gemfibrozilo',
    ptSlug: 'sinvastatina-e-genfibrozila',
    drugANamePt: 'Sinvastatina',
    targetNamePt: 'Genfibrozila',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'estatinas-e-colesterol',
    questionTitlePt: 'Posso tomar sinvastatina com genfibrozila?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: a associação é contraindicada pelo risco muito elevado de lesão muscular grave e rabdomiólise potencialmente fatal.',
    clinicalConsequencePt: 'Aumento expressivo das concentrações plasmáticas da forma ácida ativa da sinvastatina, com risco muito elevado de miopatia grave e rabdomiólise potencialmente fatal.',
    actionNowPt: 'CONTRAINDICADO: suspender a genfibrozila ou substituí-la por fenofibrato caso o médico considere indispensável associar um fibrato à terapia hipolipemiante.',
    monitoringRequiredPt: 'Dor ou fraqueza muscular, creatina quinase (CK) sérica, função renal e escurecimento da urina.',
    patientRiskModifiersPt: ['Idade acima de 80 anos', 'Insuficiência renal', 'Hipotireoidismo não tratado', 'Doses elevadas de estatina'],
    mechanismPt: 'A genfibrozila e seu glicuronídeo inibem a captação hepática mediada pelo transportador OATP1B1 e a glicuronidação das formas hidroxiácidas da estatina, quase duplicando sua exposição plasmática.',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: 'Quase duplicação das concentrações plasmáticas dos hidroxiácidos da estatina (Cap. 37, p. 1372)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-37',
    sourceChapterTitlePt: 'Capítulo 37: Tratamento farmacológico das dislipidemias',
    sourcePagesPt: 'pp. 1371–1372, 1378–1379',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 37 (Natalia Ruiz-Negrón; Donald K. Blumenthal), pp. 1371–1372, 1378–1379.',
    searchTerms: ['sinvastatina', 'simvastatina', 'genfibrozila', 'fibrato', 'colesterol', 'triglicerideos', 'rabdomiolise'],
  },
  {
    interactionId: 'INT-T181-A2-009',
    esSlug: 'simvastatina-y-amiodarona',
    ptSlug: 'sinvastatina-e-amiodarona',
    drugANamePt: 'Sinvastatina',
    targetNamePt: 'Amiodarona',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacokinetic',
    category: 'estatinas-e-colesterol',
    questionTitlePt: 'Posso tomar sinvastatina com amiodarona?',
    shortAnswerPt: 'Atenção importante: exige limite rigoroso de dose da sinvastatina (máximo de 20 mg/dia) ou troca por outra estatina para evitar miopatia e rabdomiólise.',
    clinicalConsequencePt: 'Risco aumentado de miopatia e rabdomiólise de forma dependente da dose de sinvastatina.',
    actionNowPt: 'NÃO ultrapassar 20 mg/dia de sinvastatina em pacientes tratados com amiodarona, ou substituir por uma estatina que não dependa primariamente da CYP3A4 sob critério médico.',
    monitoringRequiredPt: 'Vigilância de dores musculares (mialgias) e dosagem de CK quando houver sintomas ou ajuste de dose.',
    patientRiskModifiersPt: ['Dose de sinvastatina > 20 mg/dia', 'Idade acima de 80 anos'],
    mechanismPt: 'Inibição da CYP3A4 e da glicoproteína P (P-gp) pela amiodarona e seu metabólito desetilamiodarona, com acúmulo tecidual prolongado por semanas a meses.',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-37',
    sourceChapterTitlePt: 'Capítulo 37: Tratamento farmacológico das dislipidemias',
    sourcePagesPt: 'p. 1372',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 37 (Natalia Ruiz-Negrón; Donald K. Blumenthal), p. 1372.',
    searchTerms: ['sinvastatina', 'simvastatina', 'amiodarona', 'colesterol', 'arritmia', 'miopatia'],
  },
  {
    interactionId: 'INT-T181-A2-010',
    esSlug: 'simvastatina-y-amlodipino',
    ptSlug: 'sinvastatina-e-anlodipino',
    drugANamePt: 'Sinvastatina',
    targetNamePt: 'Anlodipino',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacokinetic',
    category: 'estatinas-e-colesterol',
    questionTitlePt: 'Posso tomar sinvastatina com anlodipino?',
    shortAnswerPt: 'Atenção importante: é possível associar apenas respeitando o limite máximo de 20 mg/dia de sinvastatina para reduzir o risco de dores musculares e miopatia.',
    clinicalConsequencePt: 'Elevação moderada dos níveis de sinvastatina, associada a maior incidência de miopatia em doses de 40 a 80 mg/dia.',
    actionNowPt: 'Limitar a dose diária de sinvastatina a no MÁXIMO 20 mg/dia quando combinada com anlodipino, ou avaliar com o médico outra estatina se for necessária maior redução do LDL.',
    monitoringRequiredPt: 'Sintomas musculares (dor, sensibilidade ou fraqueza) após o início ou aumento de dose.',
    patientRiskModifiersPt: ['Sinvastatina em doses de 40–80 mg/dia', 'Idosos'],
    mechanismPt: 'Competição e inibição moderada da enzima CYP3A4 exercida pelo anlodipino.',
    onsetWindowPt: 'Dias a semanas',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-37',
    sourceChapterTitlePt: 'Capítulo 37: Tratamento farmacológico das dislipidemias',
    sourcePagesPt: 'p. 1372',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 37 (Natalia Ruiz-Negrón; Donald K. Blumenthal), p. 1372.',
    searchTerms: ['sinvastatina', 'simvastatina', 'anlodipino', 'amlodipino', 'pressao alta', 'colesterol', 'miopatia'],
  },
  {
    interactionId: 'INT-T181-A5-009',
    esSlug: 'claritromicina-y-colchicina',
    ptSlug: 'claritromicina-e-colchicina',
    drugANamePt: 'Claritromicina',
    targetNamePt: 'Colchicina',
    targetType: 'drug',
    isTrigger: false,
    severityTier: 'contraindicated',
    interactionType: 'pharmacokinetic',
    category: 'dor-e-anti-inflamatorios',
    questionTitlePt: 'Posso tomar claritromicina com colchicina?',
    shortAnswerPt: 'Não se recomenda combinar esses medicamentos: a associação pode causar intoxicação grave e potencialmente fatal por colchicina, sendo absolutamente contraindicada na disfunção renal ou hepática.',
    clinicalConsequencePt: 'Toxicidade potencialmente letal por colchicina (pancitopenia, falência de múltiplos órgãos, diarreia hemorrágica, neuropatia e miopatia), com óbitos documentados na literatura.',
    actionNowPt: 'EVITAR a combinação; contraindicação absoluta se houver insuficiência renal ou hepática. Quando um macrolídeo for necessário, o médico deve preferir azitromicina.',
    monitoringRequiredPt: 'Diarreia intensa, náuseas, hemograma completo, função renal e dosagem de creatina quinase (CK).',
    patientRiskModifiersPt: ['Insuficiência renal ou hepática', 'Idade avançada'],
    mechanismPt: 'Inibição dupla da CYP3A4 e da glicoproteína P (P-gp) pela claritromicina, bloqueando a eliminação renal e biliar da colchicina.',
    onsetWindowPt: '1 a 5 dias',
    aucrOrMagnitudePt: 'Elevação grave da exposição à colchicina com toxicidade fatal documentada (Cap. 60, p. 2211)',
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-60',
    sourceChapterTitlePt: 'Capítulo 60: Inibidores da síntese de proteínas',
    sourcePagesPt: 'p. 2211',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 60, p. 2211; Cap. 42.',
    searchTerms: ['claritromicina', 'colchicina', 'gota', 'antibiotico', 'cyp3a4', 'toxicidade'],
  },
  {
    interactionId: 'INT-CH57-013',
    esSlug: 'ciprofloxacina-y-cationes-divalentes-trivalentes-y-antiacidos-orales-ca-fe-al-mg',
    ptSlug: 'ciprofloxacino-e-antiacidos-calcio-ferro',
    drugANamePt: 'Ciprofloxacino',
    targetNamePt: 'Cátions divalentes/trivalentes e antiácidos orais (Ca, Fe, Al, Mg)',
    targetType: 'family',
    isTrigger: false,
    severityTier: 'major_action_required',
    interactionType: 'pharmacokinetic',
    category: 'antibioticos-e-antivirais',
    questionTitlePt: 'Posso tomar ciprofloxacino junto com antiácidos, cálcio ou ferro?',
    shortAnswerPt: 'Atenção importante: antiácidos, cálcio, ferro, alumínio ou magnésio tomados no mesmo horário bloqueiam a absorção do ciprofloxacino e podem causar falha do antibiótico.',
    clinicalConsequencePt: 'Redução acentuada da biodisponibilidade oral do ciprofloxacino, com risco concreto de falha no tratamento da infecção.',
    actionNowPt: 'SEPARAR por pelo menos 2 horas a tomada oral do ciprofloxacino em relação a suplementos de cálcio, ferro, magnésio ou antiácidos contendo alumínio/magnésio.',
    monitoringRequiredPt: 'Conferir a separação dos horários na rotina de medicação e acompanhar a resposta clínica à infecção.',
    patientRiskModifiersPt: ['Uso simultâneo de antiácidos com Al/Mg, suplementos de cálcio ou sulfato ferroso oral'],
    mechanismPt: 'As fluoroquinolonas formam complexos quelatos insolúveis com cátions divalentes e trivalentes na luz gastrointestinal, impedindo a absorção do antibiótico.',
    onsetWindowPt: 'Imediato na absorção oral',
    aucrOrMagnitudePt: null,
    evidenceLevelPt: 'Evidência clínica',
    sourceChapterId: 'CH-57',
    sourceChapterTitlePt: 'Capítulo 57: Fármacos que alteram o DNA, sulfonamidas, quinolonas e nitroimidazóis',
    sourcePagesPt: 'p. 2138',
    bibliographicRefPt: 'Goodman & Gilman: As bases farmacológicas da terapêutica, 14ª ed., Cap. 57 (Conan MacDougall), p. 2138.',
    searchTerms: ['ciprofloxacino', 'ciprofloxacina', 'antiacido', 'calcio', 'ferro', 'magnesio', 'aluminio', 'antibiotico'],
  },
];

const CURATED_BY_PT_SLUG = new Map<string, CuratedPtVademecumInteraction>();
const CURATED_BY_ES_SLUG = new Map<string, CuratedPtVademecumInteraction>();
const CURATED_BY_ID = new Map<string, CuratedPtVademecumInteraction>();

for (const entry of CURATED_PT_VADEMECUM_INTERACTIONS) {
  CURATED_BY_PT_SLUG.set(entry.ptSlug.toLowerCase(), entry);
  CURATED_BY_ES_SLUG.set(entry.esSlug.toLowerCase(), entry);
  CURATED_BY_ID.set(entry.interactionId.toLowerCase(), entry);
}

function normalizeSearchPt(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildPtInteractionHref(ptSlug: string): string {
  return `/br/vademecum/interacoes/${encodeURIComponent(ptSlug)}`;
}

export function buildVademecumHubHreflangAlternates(
  hub: PtVademecumHubKey,
): Array<{ lang: string; href: string }> {
  const { esPath, ptPath } = VADEMECUM_HUB_PATHS[hub];
  return buildVademecumHreflangAlternates(`${SITE_ORIGIN}${esPath}`, `${SITE_ORIGIN}${ptPath}`);
}

export function getCuratedPtInteractionByPtSlug(
  ptSlug: string,
): CuratedPtVademecumInteraction | null {
  const key = ptSlug.trim().toLowerCase();
  if (!key) return null;
  return CURATED_BY_PT_SLUG.get(key) ?? null;
}

export function getCuratedPtInteractionByEsSlug(
  esSlug: string,
  interactionId?: string,
): CuratedPtVademecumInteraction | null {
  const key = esSlug.trim().toLowerCase();
  if (!key) return null;
  const entry = CURATED_BY_ES_SLUG.get(key);
  if (!entry || (interactionId !== undefined && entry.interactionId !== interactionId)) return null;
  return entry;
}

export function getCuratedPtInteractionBySlugOrId(
  rawKey: string,
): CuratedPtVademecumInteraction | null {
  const key = rawKey.trim().toLowerCase();
  if (!key) return null;
  return CURATED_BY_PT_SLUG.get(key)
    ?? CURATED_BY_ES_SLUG.get(key)
    ?? CURATED_BY_ID.get(key)
    ?? null;
}

export function hasCuratedPtInteraction(esSlug: string): boolean {
  return getCuratedPtInteractionByEsSlug(esSlug) !== null;
}

/**
 * Emits reciprocal es-AR / pt-BR / x-default hreflang alternates ONLY when
 * the ES interaction slug has an approved, curated PT-BR translation.
 */
export function buildVademecumInteractionHreflangAlternates(
  esSlug: string,
): Array<{ lang: string; href: string }> {
  const curated = getCuratedPtInteractionByEsSlug(esSlug);
  if (!curated) return [];
  const esUrl = `${SITE_ORIGIN}${buildInteractionHref(curated.esSlug)}`;
  const ptUrl = `${SITE_ORIGIN}${buildPtInteractionHref(curated.ptSlug)}`;
  return buildVademecumHreflangAlternates(esUrl, ptUrl);
}

export function listCuratedPtInteractions(filters: {
  search?: string | null;
  severity?: string | null;
  targetType?: string | null;
  category?: string | null;
} = {}): CuratedPtVademecumInteraction[] {
  const normSearch = normalizeSearchPt(filters.search ?? '');
  const severity = filters.severity?.trim() || null;
  const targetType = filters.targetType?.trim() || null;
  const category = filters.category?.trim() || null;

  return CURATED_PT_VADEMECUM_INTERACTIONS.filter((entry) => {
    if (severity && entry.severityTier !== severity) return false;
    if (targetType && entry.targetType !== targetType) return false;
    if (category && entry.category !== category) return false;
    if (!normSearch) return true;

    const haystack = normalizeSearchPt([
      entry.drugANamePt,
      entry.targetNamePt,
      entry.questionTitlePt,
      entry.clinicalConsequencePt,
      entry.ptSlug,
      entry.esSlug,
      ...entry.searchTerms,
    ].join(' '));
    return haystack.includes(normSearch);
  });
}

export function getCuratedRelatedPtInteractions(
  current: CuratedPtVademecumInteraction,
  dbRelatedEsSlugs: readonly string[] = [],
  limit = 6,
): CuratedPtVademecumInteraction[] {
  const picked: CuratedPtVademecumInteraction[] = [];
  const seen = new Set<string>([current.ptSlug]);

  for (const esSlug of dbRelatedEsSlugs) {
    const match = getCuratedPtInteractionByEsSlug(esSlug);
    if (match && !seen.has(match.ptSlug)) {
      seen.add(match.ptSlug);
      picked.push(match);
      if (picked.length >= limit) return picked;
    }
  }

  for (const candidate of CURATED_PT_VADEMECUM_INTERACTIONS) {
    if (seen.has(candidate.ptSlug)) continue;
    const sharesDrug = candidate.drugANamePt === current.drugANamePt
      || candidate.targetNamePt === current.drugANamePt
      || candidate.drugANamePt === current.targetNamePt
      || candidate.targetNamePt === current.targetNamePt;
    if (sharesDrug) {
      seen.add(candidate.ptSlug);
      picked.push(candidate);
      if (picked.length >= limit) return picked;
    }
  }

  for (const candidate of CURATED_PT_VADEMECUM_INTERACTIONS) {
    if (seen.has(candidate.ptSlug)) continue;
    if (candidate.category === current.category) {
      seen.add(candidate.ptSlug);
      picked.push(candidate);
      if (picked.length >= limit) return picked;
    }
  }

  return picked;
}

export function formatSeverityMetaPt(tier: string): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  borderClass: string;
} {
  if (tier === 'contraindicated') {
    return {
      label: 'Interação contraindicada',
      shortLabel: 'Contraindicada',
      badgeClass: 'border-[var(--au-icon-danger,#e5002b)] bg-[var(--au-icon-danger,#e5002b)] text-white',
      borderClass: 'border-[var(--au-danger-border)] bg-[var(--au-danger-surface)]',
    };
  }
  if (tier === 'major_action_required') {
    return {
      label: 'Maior · requer conduta',
      shortLabel: 'Maior',
      badgeClass: 'border-[var(--au-icon-danger,#e5002b)] bg-[var(--au-danger-surface)] text-[var(--au-danger-text)]',
      borderClass: 'border-[var(--au-danger-border)] bg-[var(--au-danger-surface)]',
    };
  }
  if (tier === 'moderate_monitor') {
    return {
      label: 'Moderada · monitorar',
      shortLabel: 'Moderada',
      badgeClass: 'border-[var(--au-sky-border)] bg-[var(--au-sky-subtle)] text-[var(--au-accent-text)]',
      borderClass: 'border-[var(--au-sky-border)] bg-[var(--au-sky-subtle)]',
    };
  }
  return {
    label: 'Menor · acompanhamento',
    shortLabel: 'Menor',
    badgeClass: 'border-[var(--au-border-strong)] bg-[var(--au-disabled-surface)] text-[var(--au-text-secondary)]',
    borderClass: 'border-[var(--au-border-strong)] bg-[var(--au-surface)]',
  };
}

export function formatTargetKindLabelPt(entry: {
  targetType: 'drug' | 'family';
  isTrigger: boolean;
}): string {
  if (entry.isTrigger) return 'Alimento / Substância ↔ Medicamento';
  if (entry.targetType === 'family') return 'Medicamento ↔ Classe terapêutica';
  return 'Medicamento ↔ Medicamento';
}

export function formatInteractionTypePt(type: string): string {
  if (type === 'pharmacokinetic') return 'farmacocinética';
  if (type === 'pharmacodynamic') return 'farmacodinâmica';
  return 'mista';
}

export function formatVerdictLabelPt(verdict: string): string {
  if (verdict === 'correct') return 'Correta';
  if (verdict === 'correct_with_nuance') return 'Correta com ressalva';
  if (verdict === 'incorrect') return 'Incorreta';
  return 'Revisada';
}

export function formatValidatorLocationPt(validator: {
  care_country: string;
  uf_brazil?: string | null;
  enrollment_jurisdiction?: string | null;
}): string {
  if (validator.care_country === 'BR') {
    const uf = typeof validator.uf_brazil === 'string' ? validator.uf_brazil.trim().toUpperCase() : '';
    return uf ? `${uf}, Brasil` : 'Brasil';
  }
  const jur = typeof validator.enrollment_jurisdiction === 'string'
    ? validator.enrollment_jurisdiction.trim()
    : '';
  return jur ? `${jur}, Argentina` : 'Argentina';
}

export function formatIsoDatePt(iso: string | null | undefined): string {
  if (!iso) return 'Sem atividade registrada ainda';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Sem atividade registrada ainda';
  return parsed.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function buildPtValidatorReviewedByEntry(validator: {
  doctor_id: string;
  public_profile_slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  full_name: string;
  avatar_url?: string | null;
  specialty: string | null;
  care_country: 'AR' | 'BR';
  uf_brazil?: string | null;
  licenses?: Array<{ license_type?: string | null; license_number?: string | null }> | null;
}): Record<string, unknown> {
  const isFounderCurator = isFounderCuratorPresentation(validator);
  const formattedLicenses = isFounderCurator ? [] : formatValidatorLicenses(validator);
  const safeAvatar = sanitizePublicAvatarUrl(validator.avatar_url);
  const jobTitle = isFounderCurator
    ? getFounderCuratorRoleLabel(true)
    : validator.specialty;
  const profileUrl = `${SITE_ORIGIN}${buildDoctorProfileHref({
    id: validator.doctor_id,
    care_country: validator.care_country,
    public_profile_slug: validator.public_profile_slug,
    first_name: validator.first_name,
    last_name: validator.last_name,
    full_name: validator.full_name,
  })}`;
  return {
    '@type': 'Physician',
    '@id': buildPublicPhysicianEntityId(profileUrl),
    name: validator.full_name,
    url: profileUrl,
    ...(safeAvatar ? { image: safeAvatar } : {}),
    ...(jobTitle ? { jobTitle } : {}),
    ...(formattedLicenses.length > 0
      ? {
          identifier: formattedLicenses.map((license) => ({
            '@type': 'PropertyValue',
            name: license.split(' ')[0],
            value: license,
          })),
        }
      : {}),
  };
}

export function buildPtInteractionStructuredData(
  curated: CuratedPtVademecumInteraction,
  detail: PublicVademecumDetail,
  canonicalUrl: string,
): Record<string, unknown> {
  const reviewedBy = detail.featured_validators
    .slice(0, detail.consensus.featured_validators_limit)
    .map((validator) => buildPtValidatorReviewedByEntry(validator));

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'MedicalWebPage',
        name: curated.questionTitlePt,
        url: canonicalUrl,
        description: `${curated.shortAnswerPt} ${curated.clinicalConsequencePt}`.slice(0, 300),
        inLanguage: 'pt-BR',
        dateModified: detail.consensus.last_validated_at ?? detail.interaction.updated_at,
        citation: curated.bibliographicRefPt,
        ...(reviewedBy.length > 0 ? { reviewedBy } : {}),
        about: {
          '@type': 'DrugStrength',
          name: curated.drugANamePt,
        },
        publisher: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
      },
      {
        '@type': 'FAQPage',
        inLanguage: 'pt-BR',
        mainEntity: [
          {
            '@type': 'Question',
            name: curated.questionTitlePt,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `${curated.shortAnswerPt} Consequência clínica: ${curated.clinicalConsequencePt}`,
            },
          },
          {
            '@type': 'Question',
            name: 'O que fazer e quais controles são recomendados?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: `${curated.actionNowPt} Monitorização recomendada: ${curated.monitoringRequiredPt}`,
            },
          },
        ],
      },
    ],
  };
}

export function buildPtMethodologyStructuredData(
  coverage: PublicVademecumCoverage | null,
  publicValidators: PublicVademecumValidatorDirectoryEntry[],
  canonicalUrl: string,
): Record<string, unknown> {
  const reviewedBy = publicValidators
    .filter((validator) => Boolean(validator.full_name?.trim()))
    .map((validator) => buildPtValidatorReviewedByEntry(validator));

  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalWebPage',
    name: 'Metodologia do Vademécum Clínico AutaMedica',
    url: canonicalUrl,
    inLanguage: 'pt-BR',
    dateModified: coverage?.last_activity_at ?? '2026-12-28T00:00:00Z',
    description: 'Como as interações medicamentosas são curadas, traduzidas com revisão editorial para português do Brasil e validadas de forma aberta entre médicos verificados.',
    ...(reviewedBy.length > 0 ? { reviewedBy } : {}),
    publisher: {
      '@type': 'Organization',
      name: 'AutaMedica',
      url: SITE_ORIGIN,
    },
  };
}

export function buildPtCitableDataStructuredData(
  coverage: PublicVademecumCoverage | null,
  canonicalUrl: string,
): Record<string, unknown> {
  const publishedCount = coverage?.total_published_interactions
    ?? PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.published_interactions_baseline;
  const loadedCount = PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.loaded_interactions_total;
  const dateModified = coverage?.last_activity_at ?? `${PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.snapshot_date}T00:00:00Z`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Dataset',
        name: 'Vademécum Clínico de Interações Medicamentosas — Conjunto de Dados Público AutaMedica',
        alternateName: 'AutaMedica Public Drug Interactions Dataset',
        description: `Conjunto de dados em espanhol com ${publishedCount} interações medicamentosas publicadas. A versão de referência de ${PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.snapshot_date} inclui ${loadedCount} interações carregadas no total.`,
        url: canonicalUrl,
        version: PUBLIC_VADEMECUM_API_VERSION,
        inLanguage: 'es-AR',
        datePublished: '2026-12-14',
        dateModified,
        isAccessibleForFree: true,
        license: PUBLIC_VADEMECUM_LICENSE.url,
        citation: PUBLIC_VADEMECUM_CORPUS_SNAPSHOT.primary_reference,
        keywords: [
          'interações medicamentosas',
          'vademécum clínico',
          'farmacologia',
          'conjunto de dados médicos',
          'Goodman & Gilman',
          'OpenAPI',
        ],
        variableMeasured: [
          'severity_tier',
          'interaction_type',
          'clinical_consequence',
          'action_now',
          'peer_validation_consensus',
        ],
        creator: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
        publisher: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
        distribution: [
          {
            '@type': 'DataDownload',
            encodingFormat: 'application/json',
            contentUrl: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/dataset?format=json`,
          },
          {
            '@type': 'DataDownload',
            encodingFormat: 'text/csv',
            contentUrl: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/dataset?format=csv`,
          },
        ],
      },
      {
        '@type': 'WebAPI',
        name: 'AutaMedica Public Drug Interactions API v1',
        description: 'API REST pública somente leitura para consulta de interações medicamentosas aprovadas e publicadas.',
        url: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/interactions`,
        documentation: `${SITE_ORIGIN}${PUBLIC_VADEMECUM_API_BASE_PATH}/openapi.json`,
        provider: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
      },
      {
        '@type': 'MedicalWebPage',
        name: 'Dados citáveis e API pública de interações medicamentosas | AutaMedica',
        url: canonicalUrl,
        inLanguage: 'pt-BR',
        dateModified,
        publisher: {
          '@type': 'Organization',
          name: 'AutaMedica',
          url: SITE_ORIGIN,
        },
      },
    ],
  };
}

export interface SitemapHreflangAlternate {
  lang: string;
  href: string;
}

export interface SitemapUrlEntry {
  urlPath: string;
  priority: string;
  changefreq: string;
  lastmod?: string;
  alternates?: SitemapHreflangAlternate[];
}

export function buildVademecumDynamicSitemapEntries(
  interactions: readonly PublicSitemapInteractionEntry[],
): SitemapUrlEntry[] {
  const entries: SitemapUrlEntry[] = [];

  for (const entry of interactions) {
    const curated = getCuratedPtInteractionByEsSlug(entry.slug);
    const alternates = curated
      ? buildVademecumInteractionHreflangAlternates(curated.esSlug)
      : [];

    entries.push({
      urlPath: buildInteractionHref(entry.slug),
      priority: '0.80',
      changefreq: 'weekly',
      lastmod: entry.lastmod,
      ...(alternates.length > 0 ? { alternates } : {}),
    });

    if (curated && alternates.length > 0) {
      entries.push({
        urlPath: buildPtInteractionHref(curated.ptSlug),
        priority: '0.80',
        changefreq: 'weekly',
        lastmod: entry.lastmod,
        alternates,
      });
    }
  }

  return entries;
}

export function buildSitemapXmlDocument(
  base: URL,
  entries: readonly SitemapUrlEntry[],
  fallbackLastmod: string,
): string {
  const baseUrl = base.toString().replace(/\/$/, '');
  const seen = new Set<string>();

  const urls = entries.flatMap(({ urlPath, priority, changefreq, lastmod: routeLastmodOverride, alternates }) => {
    const loc = urlPath === '/' ? `${baseUrl}/` : `${baseUrl}${urlPath}`;
    if (seen.has(loc)) return [];
    seen.add(loc);
    const routeLastmod = (() => {
      if (!routeLastmodOverride) return fallbackLastmod;
      const parsed = new Date(routeLastmodOverride);
      return Number.isNaN(parsed.getTime()) ? fallbackLastmod : parsed.toISOString();
    })();
    const xhtmlLinks = (alternates ?? []).map(
      ({ lang, href }) => `    <xhtml:link rel="alternate" hreflang="${escapeXml(lang)}" href="${escapeXml(href)}" />`,
    );
    return [[
      '  <url>',
      `    <loc>${escapeXml(loc)}</loc>`,
      `    <lastmod>${escapeXml(routeLastmod)}</lastmod>`,
      `    <changefreq>${changefreq}</changefreq>`,
      `    <priority>${priority}</priority>`,
      ...xhtmlLinks,
      '  </url>',
    ].join('\n')];
  }).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    urls,
    '</urlset>',
  ].join('\n');
}
