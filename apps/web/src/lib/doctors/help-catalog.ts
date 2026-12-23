import type { Locale } from "@/i18n/index";

export type DoctorHelpJurisdiction = "AR" | "BR";

export type DoctorHelpCategory =
  | "all"
  | "patients"
  | "prescriptions"
  | "certificates"
  | "vademecum"
  | "calls"
  | "agenda"
  | "billing"
  | "verification";

export type DoctorHelpArticleCategory = Exclude<DoctorHelpCategory, "all">;

export type DoctorPortalSection =
  | "dashboard"
  | "patients"
  | "appointments"
  | "consultations"
  | "prescriptions"
  | "medical-orders"
  | "vademecum"
  | "community"
  | "accounting"
  | "subscription"
  | "profile"
  | "faq";

export interface DoctorHelpErrorCodeEntry {
  code: string;
  es: string;
  pt: string;
}

export interface DoctorHelpArticle {
  id: string;
  category: DoctorHelpArticleCategory;
  module: DoctorPortalSection;
  jurisdictions: readonly DoctorHelpJurisdiction[];
  lastReviewedAt: string;
  owner: string;
  productVersion: string;
  question: Record<Locale, string>;
  summary: Record<Locale, string>;
  steps: Record<Locale, string[]>;
  jurisdictionNotes?: Partial<Record<DoctorHelpJurisdiction, Record<Locale, string>>>;
  tags: Record<Locale, string[]>;
  errorCodes: readonly DoctorHelpErrorCodeEntry[];
  relatedHref: string;
  relatedLabel: Record<Locale, string>;
}

export interface DoctorHelpCatalogMeta {
  version: string;
  lastReviewedAt: string;
  owner: string;
}

export const DOCTOR_HELP_CATALOG_META: DoctorHelpCatalogMeta = {
  version: "2026.12",
  lastReviewedAt: "2026-12-23",
  owner: "Equipo Producto & Clínica AutaMedica",
};

const REVIEWED_DATE = DOCTOR_HELP_CATALOG_META.lastReviewedAt;
const OWNER = DOCTOR_HELP_CATALOG_META.owner;
const VERSION = DOCTOR_HELP_CATALOG_META.version;

export const DOCTOR_HELP_ARTICLES: readonly DoctorHelpArticle[] = [
  {
    id: "atender-externo",
    category: "patients",
    module: "patients",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo hago si quiero atender a un paciente de mi consultorio privado? (Paciente Externo)",
      pt: "Como faço para atender um paciente do meu consultório particular? (Paciente Externo)",
    },
    summary: {
      es: "Podés registrar un paciente sin cuenta directamente al crear una receta, confirmando el país de atención declarado por el paciente y sus datos de identificación obligatorios.",
      pt: "Você pode cadastrar um paciente sem conta diretamente ao criar uma receita, confirmando o país de atendimento declarado pelo paciente e seus dados obrigatórios de identificação.",
    },
    steps: {
      es: [
        "Abrí el módulo Recetas / Certificados en el menú lateral y presioná Nueva Receta.",
        "Elegí la pestaña Nuevo paciente / Paciente sin cuenta dentro del selector.",
        "Completá nombre completo, documento según país (DNI/CUIL en AR o CPF válido de 11 dígitos en BR), fecha de nacimiento, sexo, contacto y confirmación explícita del país de atención.",
        "En Brasil, al registrar paciente eventual y consentimiento LGPD se habilita la apertura directa del receituário digital oficial (Memed).",
      ],
      pt: [
        "Abra o módulo Receitas / Atestados no menu lateral e clique em Nova Receita.",
        "Escolha a aba Novo paciente / Paciente sem conta dentro do seletor.",
        "Preencha nome completo, documento conforme o país (CPF válido de 11 dígitos no BR ou DNI/CUIL na AR), data de nascimento, sexo, contato e confirmação explícita do país de atendimento.",
        "No Brasil, após cadastrar o paciente eventual com consentimento LGPD, o sistema libera a abertura do receituário digital oficial (Memed).",
      ],
    },
    jurisdictionNotes: {
      AR: {
        es: "En Argentina se requiere DNI o CUIL y domicilio completo para emitir recetas válidas bajo Ley 27.553.",
        pt: "Na Argentina são exigidos DNI ou CUIL e endereço completo para emissão conforme a Lei 27.553.",
      },
      BR: {
        es: "En Brasil se exige CPF válido (11 dígitos) y registro del consentimiento informado bajo LGPD.",
        pt: "No Brasil exige-se CPF válido (11 dígitos) e registro de consentimento informado conforme a LGPD.",
      },
    },
    tags: {
      es: ["paciente externo", "sin cuenta", "nuevo paciente", "registro", "manual", "formulario", "eventual"],
      pt: ["paciente externo", "sem conta", "novo paciente", "cadastro", "manual", "formulário", "eventual"],
    },
    errorCodes: [
      {
        code: "external_patient_care_country_confirmation_required",
        es: "Debés marcar la confirmación del país de atención declarado por el paciente.",
        pt: "Marque a confirmação do país de atendimento declarado pelo paciente.",
      },
      {
        code: "external_patient_cpf_required",
        es: "Para atención en Brasil es obligatorio informar un CPF válido de 11 dígitos.",
        pt: "Para atendimento no Brasil é obrigatório informar um CPF válido de 11 dígitos.",
      },
      {
        code: "external_patient_registered_account_required",
        es: "Ese documento ya tiene cuenta en AutaMedica: seleccionalo desde el padrón de pacientes.",
        pt: "Esse documento já pertence a uma conta na AutaMedica: selecione o paciente na lista cadastrada.",
      },
    ],
    relatedHref: "/doctors/prescriptions",
    relatedLabel: { es: "Ir a Recetas", pt: "Ir para Receitas" },
  },
  {
    id: "paciente-otros-medicos",
    category: "patients",
    module: "patients",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Este paciente externo después estará disponible para los otros médicos?",
      pt: "Esse paciente externo ficará visível para outros médicos?",
    },
    summary: {
      es: "No. Los expedientes clínicos privados y tus notas SOAP permanecen segmentados y restringidos a tu vínculo asistencial, respetando la normativa de datos de Argentina y Brasil.",
      pt: "Não. Pacientes externos e suas evoluções clínicas ficam vinculados exclusivamente ao seu perfil profissional, respeitando LGPD / Lei 13.787 (Brasil) e Ley 25.326 / Ley 26.529 (Argentina).",
    },
    steps: {
      es: [
        "El paciente cargado desde tu consultorio queda vinculado solo a tu lista clínica.",
        "Sus evoluciones, notas SOAP y registros privados no se listan ni se exponen a otros médicos.",
        "Si el paciente crea su propia cuenta en el futuro, tus anotaciones privadas continúan protegidas.",
      ],
      pt: [
        "O paciente cadastrado a partir do seu consultório fica vinculado apenas à sua base clínica.",
        "Suas evoluções, notas SOAP e registros privados não aparecem nas buscas nem listas de outros médicos.",
        "Mesmo que o paciente crie uma conta própria futuramente, suas anotações privadas seguem protegidas.",
      ],
    },
    jurisdictionNotes: {
      AR: {
        es: "Ley 25.326 de Protección de Datos Personales y Ley 26.529 de Derechos del Paciente e Historia Clínica.",
        pt: "Ley 25.326 de Proteção de Dados Pessoais e Ley 26.529 de Direitos do Paciente (Argentina).",
      },
      BR: {
        es: "Lei 13.709/2018 (LGPD) y Lei 13.787/2018 sobre digitalización y guarda de prontuário.",
        pt: "Lei 13.709/2018 (LGPD) e Lei 13.787/2018 sobre digitalização e guarda do prontuário.",
      },
    },
    tags: {
      es: ["privacidad", "padron", "historial clinico", "portabilidad", "secreto", "ley 25.326", "lgpd"],
      pt: ["privacidade", "prontuário", "histórico clínico", "sigilo", "lgpd", "lei 13.709", "lei 13.787"],
    },
    errorCodes: [
      {
        code: "forbidden_patient_access",
        es: "No tenés vínculo asistencial activo con ese paciente.",
        pt: "Você não possui vínculo assistencial ativo com esse paciente.",
      },
    ],
    relatedHref: "/doctors/patients",
    relatedLabel: { es: "Ir a Pacientes", pt: "Ir para Pacientes" },
  },
  {
    id: "paciente-decidir-otro",
    category: "patients",
    module: "patients",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Puede el paciente que yo traje a la plataforma decidir atenderse con otro médico?",
      pt: "O paciente que eu trouxe para a plataforma pode se consultar com outro médico?",
    },
    summary: {
      es: "Sí. El paciente conserva libertad de elección de profesional, pero tus diagnósticos, evoluciones y notas SOAP privadas nunca se comparten automáticamente con terceros.",
      pt: "Sim, o paciente tem autonomia para escolher outros profissionais. Ainda assim, suas notas SOAP, evoluções e registros privados de atendimento continuam inacessíveis para outros médicos.",
    },
    steps: {
      es: [
        "La autonomía del paciente está protegida por la Ley 26.529 (AR) y la LGPD / Lei 13.787 (BR).",
        "Si agenda con otro profesional, tus registros privados de consultorio siguen confidenciales.",
      ],
      pt: [
        "A autonomia do paciente é garantida pela LGPD / Lei 13.787 (BR) e Ley 26.529 (AR).",
        "Mesmo que agende consulta com outro profissional, suas anotações privadas seguem confidenciais.",
      ],
    },
    tags: {
      es: ["libre eleccion", "competencia", "pacientes", "portabilidad", "ley 26.529", "lgpd"],
      pt: ["paciente", "autonomia", "portabilidade", "privacidade", "outro médico"],
    },
    errorCodes: [],
    relatedHref: "/doctors/patients",
    relatedLabel: { es: "Ver Pacientes", pt: "Ver Pacientes" },
  },
  {
    id: "emitir-receta",
    category: "prescriptions",
    module: "prescriptions",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo emito una receta digital oficial paso a paso y qué datos se requieren?",
      pt: "Como emito uma receita digital oficial passo a passo e quais dados são exigidos?",
    },
    summary: {
      es: "El flujo de emisión se adapta automáticamente a la jurisdicción clínica habilitada: Farmalink / CUIR con firma digital en Argentina, o receituário digital Memed con firma ICP-Brasil en Brasil.",
      pt: "O fluxo de emissão segue automaticamente sua jurisdição clínica habilitada: receituário digital Memed com assinatura ICP-Brasil no Brasil, ou Farmalink / CUIR na Argentina.",
    },
    steps: {
      es: [
        "Ingresá en Recetas / Certificados y seleccioná un paciente del padrón o cargá un paciente eventual.",
        "Buscá el fármaco en el vademécum vigente del país (por principio activo o marca local) y verificá presentación y condición de expendio.",
        "Completá dosis, frecuencia, duración y diagnóstico (obligatorios en medicamentos controlados o con validación reforzada).",
        "Confirmá la emisión según tu jurisdicción: firma digital homologada en Argentina o receituário Memed ICP-Brasil en Brasil.",
      ],
      pt: [
        "Acesse Receitas / Atestados e selecione um paciente cadastrado ou cadastre um paciente eventual.",
        "No fluxo Brasil (CRM validado), abra o receituário digital Memed integrado e assine com certificado ICP-Brasil.",
        "No fluxo de catálogo estruturado (AR/BR), busque por princípio ativo ou marca local, confira apresentação e condição de venda (incluindo controlados) e preencha dose, frequência, duração e diagnóstico.",
        "Somente receitas com assinatura/emissão confirmada são disponibilizadas ao paciente; rascunhos não possuem validade legal.",
      ],
    },
    jurisdictionNotes: {
      AR: {
        es: "Argentina: requiere matrícula validada en SSS/REFEPS, firma y sello cargados en Perfil, y homologación activa de Farmalink / firma digital para emisión oficial.",
        pt: "Argentina: exige matrícula validada em SSS/REFEPS, assinatura/carimbo no Perfil e circuito oficial Farmalink / assinatura digital.",
      },
      BR: {
        es: "Brasil: la emisión oficial se realiza exclusivamente por el receituário digital Memed con firma ICP-Brasil y CRM verificado.",
        pt: "Brasil: a emissão oficial ocorre pelo receituário digital Memed com assinatura ICP-Brasil e CRM verificado.",
      },
    },
    tags: {
      es: ["receta digital", "prescripción", "firmar", "vademecum", "farmalink", "memed", "cie-10", "cuir"],
      pt: ["receita digital", "prescrição", "assinatura", "vademécum", "medicamento", "emitir", "memed", "icp-brasil"],
    },
    errorCodes: [
      {
        code: "prescription_country_mismatch",
        es: "Médico, paciente y receta deben pertenecer al mismo país de atención.",
        pt: "Médico, paciente e receita devem pertencer ao mesmo país de atendimento.",
      },
      {
        code: "br_requires_memed_provider",
        es: "En Brasil las recetas deben emitirse desde el receituário digital Memed con firma ICP-Brasil.",
        pt: "No Brasil, as receitas devem ser emitidas pelo receituário digital Memed com assinatura ICP-Brasil.",
      },
      {
        code: "ar_production_homologation_required",
        es: "La emisión oficial AR requiere homologación activa; el borrador queda guardado sin emitirse.",
        pt: "A emissão oficial na Argentina requer homologação ativa; o rascunho permanece salvo sem emissão.",
      },
      {
        code: "missing_doctor_signature",
        es: "Cargá tu firma y sello en Perfil Médico antes de intentar emitir.",
        pt: "Envie sua assinatura e carimbo no Perfil Médico antes de tentar emitir.",
      },
    ],
    relatedHref: "/doctors/prescriptions",
    relatedLabel: { es: "Ir a Recetas / Certificados", pt: "Ir para Receitas / Atestados" },
  },
  {
    id: "certificados-medicos",
    category: "certificates",
    module: "prescriptions",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo emito, firmo y anulo certificados médicos o atestados con validez verificable?",
      pt: "Como emito, assino e anulo atestados médicos com validade verificável?",
    },
    summary: {
      es: "Los certificados médicos se gestionan desde la pestaña Certificados en Recetas / Certificados. Solo tienen validez oficial tras la firma digital verificada (FirmAR en AR o Memed en BR).",
      pt: "Os atestados médicos são gerenciados na aba Atestados dentro de Receitas / Atestados. Apenas documentos com assinatura digital verificada (Memed no BR ou FirmAR na AR) têm validade oficial.",
    },
    steps: {
      es: [
        "En Recetas / Certificados, cambiá a la pestaña Certificados y seleccioná el paciente.",
        "Elegí el tipo de certificado (reposo laboral, escolar, aptitud física o constancia), completá días/horas y diagnóstico si corresponde.",
        "Iniciá la firma digital (FirmAR PAdES en Argentina o Memed en Brasil). Hasta que AutaMedica confirme la firma criptográfica, el documento permanece en borrador.",
        "Si necesitás corregir un certificado ya emitido, usá Anular indicando motivo obligatorio; nunca entregues un borrador como documento oficial.",
      ],
      pt: [
        "Em Receitas / Atestados, selecione a aba Atestados e escolha o paciente.",
        "Defina o tipo de atestado (repouso, comparecimento, aptidão), informe dias/horas e CID apenas com autorização expressa do paciente.",
        "Conclua a assinatura digital (Memed ICP-Brasil no Brasil ou FirmAR na Argentina). Enquanto não houver confirmação criptográfica, o documento permanece como rascunho.",
        "Para corrigir um documento emitido, utilize Anular com motivo obrigatório; nunca entregue um rascunho como atestado oficial.",
      ],
    },
    jurisdictionNotes: {
      AR: {
        es: "Argentina: el retorno desde FirmAR no equivale a firma confirmada hasta que AutaMedica verifica el recibo PAdES y publica el código QR verificable.",
        pt: "Argentina: o retorno do FirmAR só confirma emissão após a verificação criptográfica do PDF PAdES pela AutaMedica.",
      },
      BR: {
        es: "Brasil: atestados con firma ICP-Brasil vía Memed, incluyendo código de desbloqueo y enlace verificable para el paciente.",
        pt: "Brasil: atestados emitidos via Memed com assinatura ICP-Brasil, código de acesso e link verificável para o paciente.",
      },
    },
    tags: {
      es: ["certificado", "certificados", "firmar", "reposo", "aptitud", "constancia", "anular", "qr", "pades"],
      pt: ["atestado", "atestados", "certificado", "cid", "repouso", "memed", "anular", "qr", "icp-brasil"],
    },
    errorCodes: [
      {
        code: "certificate_country_lookup_failed",
        es: "No se pudo verificar el país de habilitación de certificados; revisá tu matrícula en Perfil.",
        pt: "Não foi possível confirmar o país de habilitação de atestados; revise seu registro no Perfil.",
      },
      {
        code: "digital_signature_required",
        es: "Se requiere un certificado digital activo para firmar el documento.",
        pt: "É necessário certificado digital ativo para assinar o documento.",
      },
    ],
    relatedHref: "/doctors/prescriptions?mode=certificates",
    relatedLabel: { es: "Abrir Certificados", pt: "Abrir Atestados" },
  },
  {
    id: "vademecum-catalogo",
    category: "vademecum",
    module: "vademecum",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo funciona el Vademécum por país, la búsqueda de medicamentos y la validación entre pares?",
      pt: "Como funciona o Vademécum por país, a busca de medicamentos e a validação entre pares?",
    },
    summary: {
      es: "El buscador de prescripción usa el catálogo vigente del país de emisión (AR o BR) con marcas locales, presentaciones y condición de venta. Además, el módulo Vademécum permite a médicos verificados validar interacciones publicadas de Goodman & Gilman 14e.",
      pt: "O buscador da prescrição usa o catálogo vigente do país de emissão (BR ou AR) com marcas locais, apresentações e condição de venda. Além disso, o módulo Vademécum permite que médicos verificados validem interações publicadas de Goodman & Gilman 14e.",
    },
    steps: {
      es: [
        "En recetas, buscá por principio activo, sinónimo o marca local del país (sin importar acentos): el resultado muestra país del catálogo, presentación comercial y condición de expendio antes de seleccionar.",
        "Los medicamentos controlados o con receta archivada aparecen señalizados; si un fármaco no figura en el catálogo, solo se ingresa como excepción explícita de texto libre.",
        "Cambiar el idioma de la interfaz (ES/PT) traduce los textos pero nunca cambia silenciosamente el país del catálogo de prescripción.",
        "En la sección Vademécum del menú lateral, médicos con matrícula verificada pueden revisar interacciones publicadas (curaduría de Eduardo Marques sobre Goodman & Gilman 14e) y registrar consenso o matices.",
      ],
      pt: [
        "Na prescrição, busque por princípio ativo, sinônimo ou marca local do país (com ou sem acentos): cada resultado exibe o país do catálogo, apresentação comercial e condição de venda antes da seleção.",
        "Medicamentos controlados (Listas B1/C1, antimicrobianos RDC 471/2021 ou Lista IV na AR) são sinalizados; texto livre só entra como exceção explícita e auditada.",
        "Trocar o idioma da interface (PT/ES) traduz as telas, mas nunca altera silenciosamente a jurisdição nem o catálogo do país de emissão.",
        "Na seção Vademécum do menu lateral, médicos com registro verificado podem revisar interações publicadas (curadoria de Eduardo Marques sobre Goodman & Gilman 14e) e registrar consenso ou ressalvas.",
      ],
    },
    jurisdictionNotes: {
      AR: {
        es: "Catálogo AR: nombres comerciales locales (ANMAT / VNM), presentaciones AR y control de psicotrópicos Lista IV y antibióticos Ley 27.680.",
        pt: "Catálogo AR: marcas locais (ANMAT / VNM), apresentações argentinas e sinalização de psicotrópicos Lista IV e antibióticos.",
      },
      BR: {
        es: "Catálogo BR: denominación común brasileña (DCB / ANVISA), marcas locales de Brasil y reglas Portaria 344/98 y RDC 471/2021.",
        pt: "Catálogo BR: Denominação Comum Brasileira (DCB / ANVISA), marcas locais brasileiras e sinalização Portaria 344/98 (B1/C1) e RDC 471/2021.",
      },
    },
    tags: {
      es: ["vademecum", "interacciones", "medicamentos", "catalogo", "controlados", "marcas", "texto libre", "goodman"],
      pt: ["vademécum", "vademecum", "interações", "medicamentos", "catálogo", "controlados", "marcas", "texto livre", "anvisa"],
    },
    errorCodes: [
      {
        code: "doctor_verification_required",
        es: "Solo médicos con matrícula verificada y activa (SISA o CFM) pueden validar interacciones.",
        pt: "Apenas médicos com registro ativo e verificado (CRM/CFM ou SISA) podem validar interações.",
      },
      {
        code: "vademecum_validation_unavailable",
        es: "La cola de validación está temporalmente no disponible; reintentá en unos minutos.",
        pt: "A fila de validação está temporariamente indisponível; tente novamente em alguns minutos.",
      },
      {
        code: "validation_locked_pending_peer_review",
        es: "Tu validación fue revertida o está en revisión por pares y no puede editarse directamente.",
        pt: "Sua validação foi revertida ou está em revisão por pares e não pode ser reaberta diretamente.",
      },
    ],
    relatedHref: "/doctors/vademecum",
    relatedLabel: { es: "Abrir Vademécum clínico", pt: "Abrir Vademécum clínico" },
  },
  {
    id: "verificacion-matricula",
    category: "verification",
    module: "profile",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo funciona la verificación de matrícula / CRM y cómo se separa del idioma de la interfaz?",
      pt: "Como funciona a verificação de registro profissional (CRM / matrícula) e como ela se separa do idioma?",
    },
    summary: {
      es: "Tu habilitación profesional depende del país y registro verificado (MN/MP + REFEPS en AR; CRM + UF + CFM en BR). El idioma (ES/PT) es una preferencia independiente de interfaz.",
      pt: "Sua habilitação profissional depende do país e do registro verificado (CRM + UF + CFM no BR; MN/MP + REFEPS na AR). O idioma (PT/ES) é uma preferência independente da interface.",
    },
    steps: {
      es: [
        "Completá tus datos de país de atención, tipo y número de matrícula, especialidad, domicilio profesional, firma y sello en Perfil.",
        "En Argentina la verificación contrasta contra SSS / REFEPS; en Brasil se valida CRM/UF con evidencia CFM.",
        "Mientras la verificación está pendiente podés preparar borradores, pero emitir recetas oficiales, certificados o validar vademécum requiere matrícula aprobada.",
        "Podés cambiar el idioma ES/PT desde la barra superior en cualquier momento: la preferencia se guarda sin modificar tu jurisdicción clínica ni el catálogo de emisión.",
      ],
      pt: [
        "Complete país de atendimento, número e UF do CRM (ou matrícula AR), especialidade, endereço profissional, assinatura e carimbo no Perfil.",
        "No Brasil a validação verifica CRM/UF junto ao CFM; na Argentina ocorre contra SSS / REFEPS.",
        "Enquanto a verificação está pendente, você pode salvar rascunhos, mas emitir receitas oficiais, atestados ou validar o vademécum exige registro aprovado.",
        "Você pode alternar o idioma PT/ES no cabeçalho a qualquer momento: a preferência fica salva sem alterar sua jurisdição clínica nem o catálogo do país de emissão.",
      ],
    },
    jurisdictionNotes: {
      AR: {
        es: "Argentina: matrícula MN o MP, código REFEPS vigente, domicilio profesional, firma y sello.",
        pt: "Argentina: matrícula MN ou MP, registro REFEPS vigente, endereço profissional, assinatura e carimbo.",
      },
      BR: {
        es: "Brasil: CRM + UF validado por CFM y habilitación de Memed para prescripción digital ICP-Brasil.",
        pt: "Brasil: CRM + UF validado pelo CFM e habilitação da Memed para prescrição digital ICP-Brasil.",
      },
    },
    tags: {
      es: ["verificacion", "matricula", "crm", "cfm", "refeps", "sisa", "idioma", "jurisdiccion", "perfil"],
      pt: ["verificação", "registro", "crm", "cfm", "matrícula", "idioma", "jurisdição", "perfil"],
    },
    errorCodes: [
      {
        code: "prescriber_validation_required",
        es: "Tu matrícula todavía no está habilitada para emitir documentos oficiales; revisá tu Perfil.",
        pt: "Seu registro profissional ainda não está habilitado para emitir documentos oficiais; revise seu Perfil.",
      },
      {
        code: "missing_license_number",
        es: "Cargá tu número de matrícula o CRM en Perfil Médico.",
        pt: "Informe seu número de CRM ou matrícula no Perfil Médico.",
      },
    ],
    relatedHref: "/doctors/perfil",
    relatedLabel: { es: "Revisar Perfil y Matrícula", pt: "Revisar Perfil e Registro" },
  },
  {
    id: "que-son-borradores",
    category: "prescriptions",
    module: "prescriptions",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Qué son los borradores (Drafts) de recetas y para qué sirven?",
      pt: "O que são os rascunhos (Drafts) de receitas e para que servem?",
    },
    summary: {
      es: "Un borrador guarda tu prescripción en preparación antes de firmarla o emitirla. Nunca tiene validez en farmacia hasta completar la firma y emisión oficial.",
      pt: "Rascunhos permitem salvar prescrições em preparo antes da assinatura final, para revisar depois sem emitir documento oficial. Não entregue um rascunho ao paciente como receita válida.",
    },
    steps: {
      es: [
        "El borrador queda visible solo en tu panel médico y puede editarse o eliminarse libremente.",
        "No se envía al paciente ni se registra en farmacias hasta completar la firma oficial.",
        "Al confirmar la evaluación clínica, abrí el borrador y completá la emisión oficial.",
      ],
      pt: [
        "O rascunho fica salvo apenas no seu painel médico e pode ser editado ou excluído livremente.",
        "Ele não é enviado ao paciente nem validado em farmácias até a assinatura oficial.",
        "Após concluir a avaliação clínica, abra o rascunho e finalize a emissão oficial.",
      ],
    },
    tags: {
      es: ["borradores", "drafts", "guardar", "firmar mas tarde", "edicion"],
      pt: ["rascunho", "draft", "receita", "salvar", "editar"],
    },
    errorCodes: [],
    relatedHref: "/doctors/prescriptions",
    relatedLabel: { es: "Gestionar borradores en Recetas", pt: "Gerenciar rascunhos em Receitas" },
  },
  {
    id: "donde-llega-paciente",
    category: "prescriptions",
    module: "prescriptions",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Dónde y cómo le llega la receta emitida al paciente?",
      pt: "Onde e como o paciente recebe a receita emitida?",
    },
    summary: {
      es: "Una vez firmada y emitida, la receta queda disponible en el portal del paciente con enlace verificable por QR y puede compartirse por WhatsApp o correo electrónico.",
      pt: "Após emitida e assinada, a receita fica disponível no portal do paciente com link verificável por QR e pode ser compartilhada pelo contato cadastrado (WhatsApp ou e-mail).",
    },
    steps: {
      es: [
        "Al confirmar la firma oficial se genera el PDF firmado con código QR verificable.",
        "El paciente accede desde su portal o desde el enlace protegido compartido por WhatsApp o email.",
        "Para pacientes eventuales sin cuenta, el enlace directo funciona sin requerir registro previo.",
      ],
      pt: [
        "Após a assinatura oficial, o documento assinado é gerado com código QR e link de verificação.",
        "O paciente acessa pelo portal do paciente ou pelo link compartilhado via WhatsApp ou e-mail.",
        "Para pacientes eventuais sem conta, o link direto funciona sem exigir cadastro prévio.",
      ],
    },
    tags: {
      es: ["envio", "notificación", "whatsapp", "email", "pdf", "qr"],
      pt: ["receita", "envio", "whatsapp", "email", "portal do paciente", "pdf", "qr"],
    },
    errorCodes: [],
    relatedHref: "/doctors/prescriptions",
    relatedLabel: { es: "Ver emisiones", pt: "Ver emissões" },
  },
  {
    id: "llamada-telemedicina",
    category: "calls",
    module: "consultations",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo hago una llamada de videoconsulta? (Uso de la sala virtual y controles)",
      pt: "Como faço uma videochamada de teleconsulta? (Uso da sala virtual e controles)",
    },
    summary: {
      es: "Podés iniciar teleconsultas desde Turnos de Hoy en tu Inicio/Agenda o mediante una consulta instantánea con tu paciente, con ficha clínica lateral integrada.",
      pt: "Você pode iniciar teleconsultas pela sua Agenda ou em Consultas de Hoje no Início, utilizando a sala virtual com prontuário integrado sem perder contato visual com o paciente.",
    },
    steps: {
      es: [
        "Verificá permisos de cámara y micrófono en el navegador antes de ingresar a la sala.",
        "Desde Inicio o Agenda, presioná Entrar a consulta cuando el turno esté habilitado, o generá el enlace de invitado para el paciente.",
        "Usá el panel clínico lateral para registrar SOAP, revisar historial, solicitar estudios o preparar recetas sin cortar el video.",
      ],
      pt: [
        "Verifique as permissões de câmera e microfone no navegador antes de entrar na sala.",
        "No Início ou na Agenda, clique em Entrar na consulta no horário agendado ou compartilhe o link de acesso com o paciente.",
        "Utilize o painel clínico lateral para registrar o SOAP, consultar histórico, pedir exames ou preparar receitas sem encerrar o vídeo.",
      ],
    },
    tags: {
      es: ["llamada", "video", "sala", "entrar a consulta", "adhoc", "instantanea", "controles"],
      pt: ["videochamada", "teleconsulta", "telemedicina", "câmera", "microfone", "sala"],
    },
    errorCodes: [],
    relatedHref: "/doctors/consultations",
    relatedLabel: { es: "Ir a Historiales / Consultas", pt: "Ir para Prontuários / Consultas" },
  },
  {
    id: "plataforma-da-pacientes",
    category: "agenda",
    module: "appointments",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿La plataforma me da pacientes o tengo que traer a los míos? (Modelo Híbrido)",
      pt: "A plataforma envia pacientes ou preciso trazer os meus? (Modelo Híbrido)",
    },
    summary: {
      es: "AutaMedica combina tu consultorio privado con la demanda de la cartilla pública y guardia cuando activás disponibilidad y perfil verificado.",
      pt: "A AutaMedica funciona em modelo híbrido: você pode atender seus pacientes particulares e também receber solicitações de pacientes da plataforma conforme sua disponibilidade e perfil verificado.",
    },
    steps: {
      es: [
        "Atendé a tus pacientes particulares desde Pacientes y Recetas con tu flujo clínico unificado.",
        "Configurá tus horarios públicos en Agenda para aparecer disponible en la cartilla.",
        "Si activás guardia online, recibís solicitudes prioritarias mientras mantengas presencia activa.",
      ],
      pt: [
        "Atenda seus pacientes particulares em Pacientes e Receitas no mesmo fluxo clínico.",
        "Configure seus horários de atendimento na Agenda para aparecer disponível no diretório público.",
        "Ao ativar o plantão online, você recebe solicitações prioritárias enquanto mantém presença ativa.",
      ],
    },
    tags: {
      es: ["pacientes nuevos", "cartilla", "marketplace", "agenda", "honorarios"],
      pt: ["pacientes", "modelo híbrido", "demanda", "agenda", "marketplace"],
    },
    errorCodes: [],
    relatedHref: "/doctors/agenda",
    relatedLabel: { es: "Configurar Agenda", pt: "Configurar Agenda" },
  },
  {
    id: "recomendar-medico",
    category: "verification",
    module: "profile",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo hago para que AutaMedica me recomiende en la cartilla pública?",
      pt: "Como faço para a AutaMedica recomendar meu perfil no diretório público?",
    },
    summary: {
      es: "La visibilidad en la cartilla pública prioriza matrícula verificada, perfil público completo, puntualidad en turnos, evoluciones completas y participación clínica.",
      pt: "A visibilidade no diretório público prioriza registro profissional verificado, perfil completo com foto e especialidade, pontualidade nas consultas e evoluções completas.",
    },
    steps: {
      es: [
        "Completá tu matrícula/CRM verificada y activá tu perfil público en Perfil.",
        "Cargá foto profesional, especialidad y disponibilidad actualizada en Agenda.",
        "Mantené alta puntualidad en videoconsultas, completá tus notas SOAP y validá interacciones en el Vademécum.",
      ],
      pt: [
        "Tenha seu CRM/matrícula verificado e ative seu perfil público em Perfil.",
        "Mantenha foto profissional, especialidade e agenda atualizadas.",
        "Preserve pontualidade nas teleconsultas, complete o registro SOAP e participe das validações do Vademécum.",
      ],
    },
    tags: {
      es: ["ranking", "algoritmo", "recomendacion", "reputacion", "sla", "asistencia", "perfil publico"],
      pt: ["perfil público", "diretório", "verificação", "registro", "crm", "matrícula", "ranking"],
    },
    errorCodes: [],
    relatedHref: "/doctors/perfil",
    relatedLabel: { es: "Completar Perfil", pt: "Completar Perfil" },
  },
  {
    id: "solicitar-examenes",
    category: "agenda",
    module: "medical-orders",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Puedo solicitar exámenes y estudios complementarios? ¿Cómo lo hago?",
      pt: "Posso solicitar exames e estudos complementares? Como faço?",
    },
    summary: {
      es: "Sí. Desde el módulo Exámenes podés crear pedidos de laboratorio, imágenes, cardiología u otros estudios vinculados al paciente y hacer seguimiento de su emisión.",
      pt: "Sim. No módulo Exames você pode criar e acompanhar solicitações de exames laboratoriais, de imagem, cardiologia e outros estudos vinculados ao paciente.",
    },
    steps: {
      es: [
        "Ingresá en Exámenes en el menú lateral y seleccioná al paciente.",
        "Presioná Nueva solicitud, elegí categoría (Laboratorio, Imágenes, Cardiología u Otros) y sumá las prácticas.",
        "Agregá el diagnóstico presuntivo y confirmá la emisión (requiere matrícula verificada para emisión oficial).",
      ],
      pt: [
        "Acesse Exames no menu lateral e selecione o paciente.",
        "Clique em Nova solicitação, escolha a categoria (Laboratório, Imagem, Cardiologia ou Outros) e adicione os exames.",
        "Informe o diagnóstico presuntivo e finalize a emissão (a emissão oficial exige registro profissional verificado).",
      ],
    },
    tags: {
      es: ["estudios", "examenes", "laboratorio", "radiografia", "imagenes", "orden medica", "solicitud"],
      pt: ["exames", "estudos", "pedidos médicos", "laboratório", "imagem", "solicitar"],
    },
    errorCodes: [],
    relatedHref: "/doctors/medical-orders",
    relatedLabel: { es: "Ir a Exámenes", pt: "Ir para Exames" },
  },
  {
    id: "que-escribir-soap",
    category: "calls",
    module: "consultations",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Qué debo escribir en el SOAP? ¿Cómo funciona la asistencia para la redacción de notas?",
      pt: "O que devo registrar no SOAP? Como funciona o apoio à redação de notas?",
    },
    summary: {
      es: "El registro clínico usa el formato estándar SOAP (Subjetivo, Objetivo, Análisis, Plan) con asistencia opcional de estructuración que siempre revisás antes de guardar.",
      pt: "O prontuário utiliza o padrão SOAP (Subjetivo, Objetivo, Avaliação e Plano), com apoio opcional para estruturar anotações rápidas, sempre sujeito à revisão final do médico.",
    },
    steps: {
      es: [
        "Subjetivo (S): motivo de consulta, síntomas referidos y antecedentes relevantes.",
        "Objetivo (O): hallazgos observables, signos vitales o resultados de estudios aportados.",
        "Análisis (A): impresión diagnóstica y criterio clínico.",
        "Plan (P): tratamiento indicado, estudios solicitados, pautas de alarma y seguimiento.",
      ],
      pt: [
        "Subjetivo (S): queixa principal, sintomas referidos e antecedentes relevantes.",
        "Objetivo (O): achados observáveis, sinais vitais ou exames apresentados.",
        "Avaliação (A): hipótese diagnóstica e raciocínio clínico.",
        "Plano (P): conduta terapêutica, exames solicitados, sinais de alarme e retorno.",
      ],
    },
    tags: {
      es: ["soap", "reporte clinico", "evolucion clinica", "notas", "autocompletado", "formateo"],
      pt: ["soap", "prontuário", "evolução", "notas clínicas", "subjetivo", "objetivo", "plano"],
    },
    errorCodes: [],
    relatedHref: "/doctors/consultations",
    relatedLabel: { es: "Ir a Historiales", pt: "Ir para Prontuários" },
  },
  {
    id: "agenda-eventos",
    category: "agenda",
    module: "appointments",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿La plataforma agenda automáticamente los eventos? ¿Qué son los eventos?",
      pt: "A plataforma agenda eventos automaticamente? O que são os eventos?",
    },
    summary: {
      es: "Los eventos y bloqueos horarios te permiten reservar franjas no disponibles (guardias, congresos, descansos) y actualizar tu disponibilidad pública al instante.",
      pt: "Sua agenda organiza consultas e bloqueios de horário em um só lugar: ao bloquear um período, esses horários deixam imediatamente de ficar disponíveis para novos agendamentos.",
    },
    steps: {
      es: [
        "Ingresá en Agenda en la barra lateral izquierda.",
        "Configurá tus franjas disponibles o registrá un bloqueo horario para compromisos externos.",
        "Los horarios bloqueados se quitan automáticamente de la disponibilidad visible para pacientes.",
      ],
      pt: [
        "Acesse Agenda no menu lateral esquerdo.",
        "Configure seus horários de atendimento ou crie bloqueios para plantões e compromissos externos.",
        "Os horários bloqueados saem automaticamente da disponibilidade pública para evitar conflitos.",
      ],
    },
    tags: {
      es: ["eventos", "bloqueos", "agenda", "calendario", "citas", "guardias"],
      pt: ["agenda", "eventos", "horários", "disponibilidade", "bloqueio", "plantão"],
    },
    errorCodes: [],
    relatedHref: "/doctors/agenda",
    relatedLabel: { es: "Abrir Agenda", pt: "Abrir Agenda" },
  },
  {
    id: "vincular-mercadopago",
    category: "billing",
    module: "accounting",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo cobro mis consultas particulares y cómo gestiono mis liquidaciones?",
      pt: "Como recebo minhas consultas particulares e acompanho meus repasses?",
    },
    summary: {
      es: "Desde Contabilidad / Financeiro consultás tus honorarios devengados, liquidaciones y medios de cobro habilitados según tu país (Argentina: ARS / MercadoPago; Brasil: BRL / repasses).",
      pt: "No módulo Financeiro você acompanha honorários, repasses e status de pagamento na moeda do seu país (Brasil: BRL; Argentina: ARS / MercadoPago).",
    },
    steps: {
      es: [
        "Abrí Contabilidad / Financeiro desde el menú lateral.",
        "Revisá el resumen de honorarios acumulados, pendientes y pagados en tu moneda local.",
        "En Argentina podés gestionar además el perfil fiscal (Monotributo / Responsable Inscripto); en Brasil la vista muestra únicamente honorarios y repasses en BRL.",
      ],
      pt: [
        "Abra Financeiro no menu lateral.",
        "Consulte seus honorários acumulados, pendentes e pagos em BRL (Brasil) ou ARS (Argentina).",
        "Para médicos do Brasil, a tela exibe exclusivamente honorários e repasses em BRL, sem formulários fiscais argentinos.",
      ],
    },
    jurisdictionNotes: {
      AR: {
        es: "Argentina: liquidaciones en ARS, vinculación con MercadoPago y herramientas fiscales locales (Monotributo / Responsable Inscripto).",
        pt: "Argentina: liquidações em ARS, integração MercadoPago e ferramentas fiscais locais.",
      },
      BR: {
        es: "Brasil: honorarios y repasses en BRL con trazabilidad de consultas y guardia.",
        pt: "Brasil: honorários e repasses em BRL com rastreabilidade das consultas e plantões.",
      },
    },
    tags: {
      es: ["mercadopago", "cobros", "honorarios", "billetera", "vincular", "cuenta", "pagos", "liquidaciones"],
      pt: ["pagamentos", "mercadopago", "honorários", "cobrança", "financeiro", "repasses", "pix"],
    },
    errorCodes: [],
    relatedHref: "/doctors/accounting",
    relatedLabel: { es: "Ir a Contabilidad", pt: "Ir para Financeiro" },
  },
  {
    id: "comisiones-plataforma",
    category: "billing",
    module: "accounting",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿AutaMedica me cobra comisiones sobre mis consultas particulares?",
      pt: "A AutaMedica cobra comissões sobre minhas consultas particulares?",
    },
    summary: {
      es: "Las condiciones económicas, comisiones y costos de procesamiento dependen de tu plan, país y medio de pago, y figuran detalladas en cada liquidación.",
      pt: "As condições econômicas, eventuais comissões e taxas de processamento dependem da configuração vigente do plano, país e meio de pagamento, visíveis no módulo Financeiro.",
    },
    steps: {
      es: [
        "Consultá el detalle de cada operación en Contabilidad.",
        "Revisá los alcances de tu plan vigente en Suscripción.",
      ],
      pt: [
        "Consulte o detalhamento de cada atendimento em Financeiro.",
        "Verifique as condições do seu plano atual em Assinatura.",
      ],
    },
    tags: {
      es: ["comisiones", "cobros", "honorarios", "costo", "procesamiento", "facturación"],
      pt: ["comissões", "taxas", "consultas particulares", "financeiro", "honorários"],
    },
    errorCodes: [],
    relatedHref: "/doctors/accounting",
    relatedLabel: { es: "Ver Contabilidad", pt: "Ver Financeiro" },
  },
  {
    id: "suscripciones-planes",
    category: "billing",
    module: "subscription",
    jurisdictions: ["AR", "BR"],
    lastReviewedAt: REVIEWED_DATE,
    owner: OWNER,
    productVersion: VERSION,
    question: {
      es: "¿Cómo funcionan las suscripciones de planes (Pro y Premium)?",
      pt: "Como funcionam as assinaturas de planos (Pro e Premium)?",
    },
    summary: {
      es: "El uso esencial del portal médico es gratuito; los planes Pro y Premium añaden herramientas operativas avanzadas sin permanencia obligatoria.",
      pt: "O uso essencial do portal médico é gratuito; os planos Pro e Premium adicionam recursos operacionais avançados e podem ser gerenciados diretamente em Assinatura, sem fidelidade obrigatória.",
    },
    steps: {
      es: [
        "Ingresá en Suscripción desde el menú lateral para revisar tu plan actual y moneda.",
        "Podés hacer upgrade, cambiar de plan o cancelar en cualquier momento sin penalidades.",
      ],
      pt: [
        "Acesse Assinatura no menu lateral para consultar seu plano atual e valores na moeda local.",
        "Você pode fazer upgrade, trocar ou cancelar seu plano a qualquer momento sem multa.",
      ],
    },
    tags: {
      es: ["suscripción", "planes", "pago", "debito", "pro", "premium", "badges"],
      pt: ["assinatura", "planos", "pro", "premium", "mensalidade", "upgrade", "cancelar"],
    },
    errorCodes: [],
    relatedHref: "/doctors/subscription",
    relatedLabel: { es: "Gestionar Suscripción", pt: "Gerenciar Assinatura" },
  },
];

export const DOCTOR_HELP_ARTICLE_BY_ID: Record<string, DoctorHelpArticle> =
  Object.fromEntries(DOCTOR_HELP_ARTICLES.map((article) => [article.id, article]));

export const DOCTOR_SECTION_HELP_MAP: Record<
  DoctorPortalSection,
  {
    defaultArticleId: string;
    category: DoctorHelpCategory;
    articleIds: readonly string[];
    faqHref: string;
  }
> = {
  dashboard: {
    defaultArticleId: "llamada-telemedicina",
    category: "all",
    articleIds: ["llamada-telemedicina", "verificacion-matricula", "emitir-receta"],
    faqHref: "/doctors/faq?item=llamada-telemedicina",
  },
  patients: {
    defaultArticleId: "atender-externo",
    category: "patients",
    articleIds: ["atender-externo", "paciente-otros-medicos", "paciente-decidir-otro"],
    faqHref: "/doctors/faq?category=patients&item=atender-externo",
  },
  appointments: {
    defaultArticleId: "agenda-eventos",
    category: "agenda",
    articleIds: ["agenda-eventos", "plataforma-da-pacientes", "llamada-telemedicina"],
    faqHref: "/doctors/faq?category=agenda&item=agenda-eventos",
  },
  consultations: {
    defaultArticleId: "que-escribir-soap",
    category: "calls",
    articleIds: ["que-escribir-soap", "llamada-telemedicina", "emitir-receta"],
    faqHref: "/doctors/faq?category=calls&item=que-escribir-soap",
  },
  prescriptions: {
    defaultArticleId: "emitir-receta",
    category: "prescriptions",
    articleIds: [
      "emitir-receta",
      "certificados-medicos",
      "vademecum-catalogo",
      "que-son-borradores",
      "donde-llega-paciente",
    ],
    faqHref: "/doctors/faq?category=prescriptions&item=emitir-receta",
  },
  "medical-orders": {
    defaultArticleId: "solicitar-examenes",
    category: "agenda",
    articleIds: ["solicitar-examenes", "verificacion-matricula"],
    faqHref: "/doctors/faq?category=agenda&item=solicitar-examenes",
  },
  vademecum: {
    defaultArticleId: "vademecum-catalogo",
    category: "vademecum",
    articleIds: ["vademecum-catalogo", "emitir-receta", "verificacion-matricula"],
    faqHref: "/doctors/faq?category=vademecum&item=vademecum-catalogo",
  },
  community: {
    defaultArticleId: "recomendar-medico",
    category: "verification",
    articleIds: ["recomendar-medico", "verificacion-matricula"],
    faqHref: "/doctors/faq?category=verification&item=recomendar-medico",
  },
  accounting: {
    defaultArticleId: "vincular-mercadopago",
    category: "billing",
    articleIds: ["vincular-mercadopago", "comisiones-plataforma", "suscripciones-planes"],
    faqHref: "/doctors/faq?category=billing&item=vincular-mercadopago",
  },
  subscription: {
    defaultArticleId: "suscripciones-planes",
    category: "billing",
    articleIds: ["suscripciones-planes", "comisiones-plataforma", "vincular-mercadopago"],
    faqHref: "/doctors/faq?category=billing&item=suscripciones-planes",
  },
  profile: {
    defaultArticleId: "verificacion-matricula",
    category: "verification",
    articleIds: ["verificacion-matricula", "recomendar-medico"],
    faqHref: "/doctors/faq?category=verification&item=verificacion-matricula",
  },
  faq: {
    defaultArticleId: "atender-externo",
    category: "all",
    articleIds: DOCTOR_HELP_ARTICLES.map((article) => article.id),
    faqHref: "/doctors/faq",
  },
};

export function getFaqHrefForSection(section: DoctorPortalSection): string {
  return DOCTOR_SECTION_HELP_MAP[section]?.faqHref ?? "/doctors/faq";
}

export function normalizeHelpSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function searchDoctorHelpArticles(options: {
  query?: string;
  category?: DoctorHelpCategory;
  jurisdiction?: "ALL" | DoctorHelpJurisdiction;
}): DoctorHelpArticle[] {
  const needle = normalizeHelpSearchText(options.query ?? "");
  const category = options.category ?? "all";
  const jurisdiction = options.jurisdiction ?? "ALL";

  return DOCTOR_HELP_ARTICLES.filter((article) => {
    const matchesCategory = category === "all" || article.category === category;
    if (!matchesCategory) return false;

    const matchesJurisdiction =
      jurisdiction === "ALL" || article.jurisdictions.includes(jurisdiction);
    if (!matchesJurisdiction) return false;

    if (!needle) return true;

    const haystack = normalizeHelpSearchText(
      [
        article.id,
        article.question.es,
        article.question.pt,
        article.summary.es,
        article.summary.pt,
        ...article.steps.es,
        ...article.steps.pt,
        ...article.tags.es,
        ...article.tags.pt,
        ...article.errorCodes.flatMap((entry) => [entry.code, entry.es, entry.pt]),
      ].join(" "),
    );

    return haystack.includes(needle);
  });
}

export function getContextualHelpArticles(
  section: DoctorPortalSection,
  jurisdiction?: DoctorHelpJurisdiction | null,
): DoctorHelpArticle[] {
  const config = DOCTOR_SECTION_HELP_MAP[section] ?? DOCTOR_SECTION_HELP_MAP.dashboard;
  const resolved = config.articleIds
    .map((id) => DOCTOR_HELP_ARTICLE_BY_ID[id])
    .filter((article): article is DoctorHelpArticle => Boolean(article));

  if (!jurisdiction) return resolved;
  return resolved.filter((article) => article.jurisdictions.includes(jurisdiction));
}

export function formatHelpReviewDate(isoDate: string, locale: Locale): string {
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(locale === "pt" ? "pt-BR" : "es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
