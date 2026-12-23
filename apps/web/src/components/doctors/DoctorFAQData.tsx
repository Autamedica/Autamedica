import React from "react";
import {
  Compass,
  Lock,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Activity,
  Bookmark,
  Brain,
  Calendar,
  Info,
  ChevronRight,
  Clock
} from "lucide-react";

import {
  DOCTOR_HELP_ARTICLES,
  type DoctorHelpArticleCategory,
} from "@/lib/doctors/help-catalog";

export interface FAQItem {
  id: string;
  category: DoctorHelpArticleCategory;
  question: string;
  answer: React.ReactNode;
  tags: string[];
}

export const faqItems: FAQItem[] = [
  {
    id: "atender-externo",
    category: "patients",
    question: "¿Cómo hago si quiero atender a un paciente de mi consultorio privado? (Paciente Externo)",
    tags: ["paciente externo", "sin cuenta", "nuevo paciente", "registro", "manual", "formulario"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          Para atender a un paciente que no está previamente registrado en la plataforma, podés cargarlo directamente en el sistema de manera rápida. Esto te permite registrar sus datos esenciales al instante y despachar sus recetas y órdenes sin obligarlo a crear una cuenta antes de la consulta.
        </p>

        <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-5 space-y-4">
          <h5 className="text-xs font-bold uppercase tracking-wider text-am-doctor-600 flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-am-doctor-500" strokeWidth={1.5} />
            UBICACIÓN EN LA INTERFAZ Y PASO A PASO
          </h5>
          <ol className="list-decimal list-inside text-xs text-am-surface-600 space-y-3 pl-1">
            <li>
              <span className="font-semibold text-am-surface-900">Menú lateral izquierdo:</span> Hacé clic en la opción <span className="font-semibold text-am-doctor-600">"Recetas"</span> (icono de Píldora) y presioná el botón <span className="font-semibold text-am-surface-900">"Nueva Receta"</span> ubicado en la esquina superior derecha.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Activación del formulario:</span> Dentro del buscador del modal que aparece, seleccioná la opción <span className="font-semibold text-am-doctor-600">"+ Atender Paciente Externo / Registrar Nuevo Paciente"</span>. Esto desplegará un formulario compacto.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Datos obligatorios para la receta:</span>
              <ul className="list-disc list-inside ml-5 mt-1.5 space-y-1.5 text-am-surface-500">
                <li><span className="font-medium text-am-surface-700">Nombre y Apellido completo:</span> Tal como figura en su credencial o documento.</li>
                <li><span className="font-medium text-am-surface-700">DNI o CUIL:</span> Ingresá el número de corrido, sin puntos ni espacios intermedios.</li>
                <li><span className="font-medium text-am-surface-700">Domicilio real completo:</span> Requisito legal obligatorio según la normativa de receta digital para que la farmacia apruebe su expendio.</li>
                <li><span className="font-medium text-am-surface-700">Contacto de envío:</span> Su celular (WhatsApp) o dirección de correo electrónico para notificarle la orden en el acto.</li>
              </ul>
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Emisión y despacho:</span> Completá el medicamento o la práctica requerida y presioná el botón inferior <span className="font-semibold text-am-doctor-600">"Firmar y Emitir"</span>.
            </li>
          </ol>
        </div>

        <div className="pt-2">
          <h6 className="text-[11px] font-bold uppercase tracking-widest text-am-surface-400 mb-3">Flujo del Paciente Externo</h6>
          <div className="flex flex-col sm:flex-row gap-3 items-center text-center">
            <div className="w-full sm:w-1/3 rounded-xl border border-am-surface-200 bg-white p-3 shadow-sm">
              <span className="flex h-5 w-5 mx-auto items-center justify-center rounded-full bg-am-surface-100 text-am-surface-600 text-xs font-bold mb-1">1</span>
              <p className="text-[11px] font-bold text-am-surface-800 uppercase">Carga de Datos</p>
              <p className="text-[10px] text-am-surface-500 mt-1">Completás DNI, domicilio y contacto</p>
            </div>
            <div className="hidden sm:block text-am-surface-300">
              <ChevronRight className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div className="w-full sm:w-1/3 rounded-xl border border-am-surface-200 bg-white p-3 shadow-sm">
              <span className="flex h-5 w-5 mx-auto items-center justify-center rounded-full bg-am-surface-100 text-am-surface-600 text-xs font-bold mb-1">2</span>
              <p className="text-[11px] font-bold text-am-surface-800 uppercase">Firma Digital</p>
              <p className="text-[10px] text-am-surface-500 mt-1">El sistema estampa tu firma validada</p>
            </div>
            <div className="hidden sm:block text-am-surface-300">
              <ChevronRight className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div className="w-full sm:w-1/3 rounded-xl border border-am-doctor-100 bg-am-doctor-50/30 p-3 shadow-sm">
              <span className="flex h-5 w-5 mx-auto items-center justify-center rounded-full bg-am-doctor-100 text-am-doctor-700 text-xs font-bold mb-1">3</span>
              <p className="text-[11px] font-bold text-am-doctor-700 uppercase">Envío Directo</p>
              <p className="text-[10px] text-am-doctor-600 mt-1">El paciente recibe la receta por WhatsApp/Email</p>
            </div>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "paciente-otros-medicos",
    category: "patients",
    question: "¿Este paciente externo después estará disponible para los otros médicos?",
    tags: ["privacidad", "padron", "historial clinico", "portabilidad", "secreto", "ley 25.326", "lei 13.709", "lgpd", "lei 13.787"],
    answer: (
      <div className="space-y-4 text-sm leading-relaxed text-am-surface-600">
        <p>
          <span className="font-semibold text-am-surface-900">No.</span> Los expedientes clínicos privados se mantienen separados del resto de la red profesional. Las referencias normativas de privacidad y documentación clínica varían por jurisdicción:
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-am-surface-800">Argentina</p>
            <p className="mt-2 text-xs leading-relaxed text-am-surface-600">
              Ley 25.326 de Protección de Datos Personales y Ley 26.529 de Derechos del Paciente, Historia Clínica y Consentimiento Informado.
            </p>
          </div>
          <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-am-surface-800">Brasil</p>
            <p className="mt-2 text-xs leading-relaxed text-am-surface-600">
              Lei 13.709/2018 (LGPD) e Lei 13.787/2018, sobre digitalização, guarda e manuseio do prontuário do paciente.
            </p>
          </div>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-4 space-y-2">
            <span className="font-bold text-am-surface-800 text-xs flex items-center gap-1">
              <Lock className="h-4 w-4 text-am-surface-500" strokeWidth={1.5} /> SEGMENTACIÓN DEL CONSULTORIO:
            </span>
            <p className="text-xs text-am-surface-600 leading-relaxed">
              El paciente que cargues queda vinculado exclusivamente a tu perfil clínico profesional. Su ficha, historial de recetas y datos de contacto no aparecerán en búsquedas ni en listados de ningún otro médico de la plataforma.
            </p>
          </div>
          
          <div className="rounded-xl border border-am-doctor-100 bg-am-doctor-50/40 p-4 space-y-2">
            <span className="font-bold text-am-doctor-700 text-xs flex items-center gap-1">
              <ShieldCheck className="h-4 w-4 text-am-doctor-600" strokeWidth={1.5} /> INDEPENDENCIA DE REGISTROS:
            </span>
            <p className="text-xs text-am-surface-600 leading-relaxed">
              Si tu paciente decide registrarse de forma autónoma en la plataforma para sacar turnos o ver recetas emitidas por otros profesionales, podrá hacerlo libremente. Sin embargo, <span className="font-bold text-am-surface-900">tus notas SOAP, evoluciones clínicas e historial de sesiones privadas contigo permanecen encriptados</span> y completamente inaccesibles para el resto de los médicos.
            </p>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "paciente-decidir-otro",
    category: "patients",
    question: "¿Puede el paciente que yo traje a la plataforma decidir atenderse con otro médico?",
    tags: ["libre eleccion", "competencia", "pacientes", "portabilidad", "ley 26.529", "lei 13.787", "lgpd"],
    answer: (
      <div className="space-y-4 text-sm leading-relaxed text-am-surface-600">
        <p>
          <span className="font-semibold text-am-surface-900">Sí.</span> El paciente puede elegir otro profesional y solicitar la atención disponible en la cartilla general. Las referencias normativas sobre derechos del paciente y documentación clínica se distinguen por jurisdicción:
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-am-surface-800">Argentina</p>
            <p className="mt-2 text-xs leading-relaxed text-am-surface-600">Ley 26.529 de Derechos del Paciente, Historia Clínica y Consentimiento Informado.</p>
          </div>
          <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-am-surface-800">Brasil</p>
            <p className="mt-2 text-xs leading-relaxed text-am-surface-600">Lei 13.787/2018 sobre prontuário do paciente, em conjunto com a LGPD (Lei 13.709/2018) para o tratamento de dados pessoais.</p>
          </div>
        </div>
        <div className="rounded-xl bg-am-surface-50 border border-am-surface-200 p-4 flex gap-3 items-start">
          <Info className="h-5 w-5 text-am-surface-400 shrink-0 mt-0.5" strokeWidth={1.5} />
          <div>
            <h6 className="text-xs font-bold text-am-surface-800 uppercase">Confidencialidad de evoluciones</h6>
            <p className="text-xs text-am-surface-500 mt-1 leading-relaxed">
              Incluso si el paciente decide programar un turno con otro colega, tus diagnósticos, evoluciones y anotaciones privadas de consultorio no se comparten automáticamente ni son visibles para el nuevo profesional, resguardando tu práctica y criterio profesional.
            </p>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "emitir-receta",
    category: "prescriptions",
    question: "¿Cómo emito una receta digital oficial paso a paso y qué datos se requieren?",
    tags: ["receta digital", "prescripción", "firmar", "vademecum", "farmalink", "cie-10"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          La emisión en Argentina se integra con la red nacional de validación farmacéutica <strong>Farmalink (IMED)</strong> y el circuito oficial de firma digital, mientras que en Brasil la emisión oficial opera mediante <strong>Memed con firma ICP-Brasil</strong>. Al confirmar la emisión oficial, la receta queda verificable por código QR y accesible para el paciente.
        </p>

        <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-5 space-y-4">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#0284C7] flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-[#0EA5E9]" strokeWidth={1.5} />
            DATOS REQUERIDOS Y UBICACIÓN EN LA INTERFAZ
          </h5>
          <ol className="list-decimal list-inside text-xs text-am-surface-600 space-y-3.5 pl-1">
            <li>
              <span className="font-semibold text-am-surface-900">Acceso al formulario:</span> En la barra lateral izquierda, hacé clic en la opción <span className="font-semibold text-[#0284C7]">&quot;Recetas / Certificados&quot;</span> y presioná el botón <span className="font-semibold text-am-surface-900">&quot;Nueva Receta&quot;</span> (arriba a la derecha). <em>Nota: Si estás dentro de una consulta por videollamada, podés emitir la receta sin salir del video desde el panel clínico lateral.</em>
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Buscador de vademécum por país:</span> En el campo <strong>&quot;Fármaco&quot;</strong>, escribí el principio activo o marca local del país de emisión; el catálogo muestra país, presentación comercial y condición de expendio antes de seleccionar.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Campos obligatorios de dosificación:</span>
              <ul className="list-disc list-inside ml-5 mt-1 space-y-1 text-am-surface-500">
                <li><span className="font-medium text-am-surface-700">Dosis / Concentración:</span> ej. &quot;500 mg&quot;.</li>
                <li><span className="font-medium text-am-surface-700">Frecuencia de toma:</span> ej. &quot;cada 8 horas&quot;.</li>
                <li><span className="font-medium text-am-surface-700">Duración del tratamiento:</span> ej. &quot;7 días&quot;.</li>
                <li><span className="font-medium text-am-surface-700">Presentación / cantidad:</span> seleccionada desde el catálogo vigente del país.</li>
              </ul>
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Asociación diagnóstica (CIE-10):</span> Buscá y vinculá el diagnóstico o patología en el campo correspondiente. Es obligatorio para medicamentos controlados o con validación reforzada.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Asistencia en la Redacción de Indicaciones (Opcional):</span> Completá las indicaciones de toma de forma manual, o generá pautas de autocuidado estandarizadas revisándolas siempre antes de emitir.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Firma y Emisión:</span> Confirmá la emisión oficial. El sistema verifica tu matrícula habilitada (REFEPS/SSS en AR o CRM/CFM + Memed en BR) antes de despachar el documento.
            </li>
          </ol>
        </div>
      </div>
    )
  },
  {
    id: "que-son-borradores",
    category: "prescriptions",
    question: "¿Qué son los borradores (Drafts) de recetas y para qué sirven?",
    tags: ["borradores", "drafts", "guardar", "firmar mas tarde", "edicion"],
    answer: (
      <div className="space-y-3 text-sm leading-relaxed text-am-surface-600">
        <p>
          Un <strong>borrador</strong> es una indicación pre-cargada y guardada temporalmente en tu historial médico personal que <strong>todavía no ha sido firmada digitalmente ni despachada al sistema de farmacias</strong>.
        </p>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-2">
          <div className="p-4 bg-am-danger-light/60 border border-am-danger-light rounded-xl space-y-1.5 text-am-danger-dark">
            <span className="font-bold flex items-center gap-1.5 uppercase tracking-wider text-am-danger-dark">
              <AlertTriangle className="h-4 w-4" strokeWidth={1.5} /> ALCANCE Y LIMITACIONES:
            </span>
            <ul className="list-disc list-inside space-y-1.5 text-am-surface-600 pl-1">
              <li>No le llega al paciente ni se registra en las farmacias.</li>
              <li>No tiene validez legal ni comercial en el mostrador.</li>
              <li>No consume tu cupo o firmas de recetas digitales.</li>
              <li>Permite edición total, cambio de fármaco o eliminación sin límites.</li>
            </ul>
          </div>
          
          <div className="p-4 bg-am-success-light/60 border border-am-success-light rounded-xl space-y-1.5 text-am-success-dark">
            <span className="font-bold flex items-center gap-1.5 uppercase tracking-wider text-am-success-dark">
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} /> BENEFICIOS OPERATIVOS:
            </span>
            <ul className="list-disc list-inside space-y-1.5 text-am-surface-600 pl-1">
              <li><span className="font-semibold text-am-surface-800">Carga anticipada:</span> Te permite pre-cargar las indicaciones y fármacos de tus turnos programados antes de iniciar el día.</li>
              <li><span className="font-semibold text-am-surface-800">Firma instantánea:</span> Durante la videoconsulta, tras evaluar la evolución del paciente en vivo, firmás y emitís la orden guardada con un solo toque.</li>
            </ul>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "donde-llega-paciente",
    category: "prescriptions",
    question: "¿Dónde y cómo le llega la receta emitida al paciente?",
    tags: ["envio", "notificación", "whatsapp", "email", "pdf", "qr"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          Al presionar "Firmar y Emitir", AutaMedica genera automáticamente un documento PDF firmado digitalmente con su correspondiente código QR homologado. El envío al paciente está automatizado y se despacha sin costo a través de dos canales inmediatos:
        </p>

        <div className="space-y-3">
          <div className="flex items-start gap-4 rounded-xl border border-am-surface-200 p-4 bg-white shadow-sm hover:border-am-surface-300 transition-all">
            <div className="p-3 rounded-xl bg-am-success-light text-am-success-dark shrink-0">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor">
                <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.513 2.262 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.188 1.449 4.825 1.451 5.436 0 9.86-4.37 9.864-9.742.002-2.602-1.01-5.05-2.85-6.89C16.643 2.133 14.191 1.12 11.59 1.12 6.155 1.12 1.73 5.49 1.727 10.862c-.001 1.724.46 3.41 1.332 4.888l-.991 3.62 3.731-.969c1.4.767 2.923 1.171 4.545 1.173H11.59z"/>
              </svg>
            </div>
            <div>
              <h5 className="text-xs font-bold text-am-surface-800 uppercase tracking-wide">WhatsApp Oficial de AutaMedica</h5>
              <p className="text-xs text-am-surface-500 leading-relaxed mt-1">
                El paciente recibe un mensaje de WhatsApp inmediato desde la línea oficial verificada. Contiene un enlace directo y protegido para que descargue el PDF clínico, presente el código QR directamente desde su celular en la farmacia y consulte la guía de indicaciones en formato de lectura ágil.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4 rounded-xl border border-am-surface-200 p-4 bg-white shadow-sm hover:border-am-surface-300 transition-all">
            <div className="p-3 rounded-xl bg-am-info-light text-am-info-dark shrink-0">
              <FileText className="h-6 w-6" strokeWidth={1.5} />
            </div>
            <div>
              <h5 className="text-xs font-bold text-am-surface-800 uppercase tracking-wide">Correo Electrónico</h5>
              <p className="text-xs text-am-surface-500 leading-relaxed mt-1">
                Si el paciente tiene un email registrado, se le envía un correo institucional desde `contacto@autamedica.com` con el PDF firmado digitalmente adjunto, listo para almacenar, imprimir o presentar ante las entidades médicas.
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "llamada-telemedicina",
    category: "calls",
    question: "¿Cómo hago una llamada de videoconsulta? (Uso de la sala virtual y controles)",
    tags: ["llamada", "video", "sala", "entrar a consulta", "adhoc", "instantanea", "controles"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          Podés iniciar videollamadas con tus pacientes por dos vías según la situación del turno:
        </p>

        <div className="space-y-3">
          <div className="rounded-xl border border-am-surface-200 p-4 bg-am-surface-50">
            <h5 className="text-xs font-bold text-am-surface-800 uppercase flex items-center gap-1.5">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-am-success-light text-am-success-dark font-bold text-xs">A</span>
              Para Turnos de tu Agenda (Programados):
            </h5>
            <p className="text-xs text-am-surface-600 leading-relaxed mt-1.5">
              <span className="font-semibold text-am-surface-900">Ubicación:</span> En tu pantalla de inicio (Inicio), ubicá la sección <strong>&quot;Turnos de Hoy&quot;</strong>. Al llegar la hora del turno, se habilitará el botón <strong>&quot;Entrar a Consulta&quot;</strong>. Al pulsarlo, ingresás a la sala virtual de atención y podés compartir el acceso seguro con el paciente.
            </p>
          </div>

          <div className="rounded-xl border border-am-surface-200 p-4 bg-am-surface-50">
            <h5 className="text-xs font-bold text-am-surface-800 uppercase flex items-center gap-1.5">
              <span className="flex h-5 w-5 items-center justify-center rounded bg-am-surface-200 text-am-surface-700 font-bold text-xs">B</span>
              Videollamada Instantánea (Ad-Hoc - Sin Turno Previo):
            </h5>
            <p className="text-xs text-am-surface-600 leading-relaxed mt-1.5">
              <span className="font-semibold text-am-surface-900">Ubicación:</span> En tu pantalla de Inicio, ubicá el panel <strong>&quot;Consulta Instantánea / Iniciar Videollamada Ad-Hoc&quot;</strong>. Seleccioná al paciente de tu listado y presioná <strong>&quot;Iniciar videollamada&quot;</strong> para abrir la sala y enviarle el enlace al instante.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-5 space-y-3">
          <h5 className="text-xs font-bold uppercase tracking-wider text-am-doctor-600 flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-am-doctor-500" strokeWidth={1.5} />
            PANTALLA DE VIDEOLLAMADA Y CONTROLES CLÍNICOS
          </h5>
          <p className="text-xs text-am-surface-600 leading-relaxed">
            La sala de consulta virtual divide la pantalla para que atiendas al paciente sin perder contacto visual mientras completás los registros médicos:
          </p>
          <ul className="list-disc list-inside space-y-2 text-xs text-am-surface-500 pl-1">
            <li><span className="font-semibold text-am-surface-800">Lado Izquierdo (Pantalla de Video):</span> Imagen del paciente en tiempo real y barra flotante de controles para silenciar micrófono, apagar cámara, compartir tu pantalla o colgar llamada.</li>
            <li><span className="font-semibold text-am-surface-800">Lado Derecho (Ficha clínica integrada):</span> Panel con pestañas operativas para cargar datos clínicos sin cerrar el video:
              <ul className="list-disc list-inside ml-5 mt-1 space-y-1 text-am-surface-500">
                <li><span className="font-medium text-am-surface-700">SOAP:</span> Carga estructurada de la evolución clínica del paciente.</li>
                <li><span className="font-medium text-am-surface-700">Recetas:</span> Búsqueda en vademécum y emisión de recetas en el acto.</li>
                <li><span className="font-medium text-am-surface-700">Estudios:</span> Petición de laboratorios o exámenes diagnósticos.</li>
                <li><span className="font-medium text-am-surface-700">Historial:</span> Consulta rápida de antecedentes clínicos.</li>
              </ul>
            </li>
          </ul>
        </div>
      </div>
    )
  },
  {
    id: "plataforma-da-pacientes",
    category: "agenda",
    question: "¿La plataforma me da pacientes o tengo que traer a los míos? (Modelo Híbrido)",
    tags: ["pacientes nuevos", "cartilla", "marketplace", "agenda", "honorarios"],
    answer: (
      <div className="space-y-3 text-sm leading-relaxed text-am-surface-600">
        <p>
          AutaMedica funciona bajo un <strong>modelo híbrido flexible</strong> diseñado para potenciar tu consultorio:
        </p>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="rounded-xl border border-am-surface-200 bg-white p-4 shadow-sm space-y-2">
            <span className="h-2 w-12 rounded-full bg-am-surface-900 block" />
            <h5 className="font-bold text-am-surface-800 text-xs uppercase tracking-wide">1. Tu Consultorio Privado (Sin costo)</h5>
            <p className="text-xs text-am-surface-600 leading-relaxed">
              Mudá a tus pacientes habituales compartiendo tu enlace personalizado. Atendelos por videollamada y emitiles recetas con firma oficial homologada de forma 100% gratuita para centralizar tu práctica profesional en un solo lugar.
            </p>
          </div>

          <div className="rounded-xl border border-am-doctor-100 bg-am-doctor-50/10 p-4 shadow-sm space-y-2">
            <span className="h-2 w-12 rounded-full bg-am-doctor-500 block" />
            <h5 className="font-bold text-am-doctor-800 text-xs uppercase tracking-wide">2. Nuevos pacientes de la Cartilla</h5>
            <p className="text-xs text-am-surface-600 leading-relaxed">
              Todos los días, personas buscan especialistas en AutaMedica. Si configurás tus horarios de disponibilidad pública en la sección <strong>&quot;Agenda&quot;</strong>, aparecerás automáticamente en la cartilla pública para que nuevos pacientes agenden consultas.
            </p>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "recomendar-medico",
    category: "agenda",
    question: "¿Cómo hago para que AutaMedica me recomiende en la cartilla pública?",
    tags: ["ranking", "algoritmo", "recomendacion", "reputacion", "sla", "asistencia"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          La cartilla de AutaMedica posiciona a los profesionales en base a la calidad y constancia de su servicio. El sistema evalúa y premia los siguientes procesos de tu consultorio de manera orgánica:
        </p>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          <div className="rounded-xl border border-am-surface-200 p-4 bg-am-surface-50 flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-am-success shrink-0 mt-0.5" strokeWidth={1.5} />
            <div>
              <span className="font-bold text-am-surface-800">Matrícula validada y al día</span>
              <p className="text-am-surface-500 mt-1 leading-relaxed">Tener tu matrícula nacional o provincial aprobada y conectada a SISA/REFEPS. Es el requisito de ingreso indispensable para aparecer en el listado público.</p>
            </div>
          </div>
          
          <div className="rounded-xl border border-am-surface-200 p-4 bg-am-surface-50 flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-am-doctor-600 shrink-0 mt-0.5" strokeWidth={1.5} />
            <div>
              <span className="font-bold text-am-surface-800">Asistencia a turnos</span>
              <p className="text-am-surface-500 mt-1 leading-relaxed">Cumplir con los turnos que aceptás. Reducir cancelaciones sobre la hora mantiene tu reputación en los niveles más altos.</p>
            </div>
          </div>
          
          <div className="rounded-xl border border-am-surface-200 p-4 bg-am-surface-50 flex items-start gap-3">
            <Clock className="h-5 w-5 text-[#0284C7] shrink-0 mt-0.5" strokeWidth={1.5} />
            <div>
              <span className="font-bold text-am-surface-800">Puntualidad en videollamadas</span>
              <p className="text-am-surface-500 mt-1 leading-relaxed">Estar a tiempo en la sala virtual. Iniciar la consulta en el horario acordado es clave para mantener tu perfil en los primeros puestos.</p>
            </div>
          </div>
          
          <div className="rounded-xl border border-am-surface-200 p-4 bg-am-surface-50 flex items-start gap-3">
            <FileText className="h-5 w-5 text-am-doctor-600 shrink-0 mt-0.5" strokeWidth={1.5} />
            <div>
              <span className="font-bold text-am-surface-800">Evolución y pautas médicas</span>
              <p className="text-am-surface-500 mt-1 leading-relaxed">Completar la ficha SOAP al finalizar la consulta y guardar las indicaciones médicas del paciente con pautas de alarma suma puntos de posicionamiento.</p>
            </div>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "solicitar-examenes",
    category: "agenda",
    question: "¿Puedo solicitar exámenes y estudios complementarios? ¿Cómo lo hago?",
    tags: ["estudios", "examenes", "laboratorio", "radiografia", "imagenes", "orden medica", "solicitud"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          <strong>Sí.</strong> Podés prescribir solicitudes de estudios y exámenes complementarios (laboratorios, imágenes, cardiología, etc.) con firma digital desde el módulo Exámenes.
        </p>

        <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-5 space-y-4">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#0284C7] flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-[#0EA5E9]" strokeWidth={1.5} />
            PASO A PASO EN LA INTERFAZ PARA EMITIR UNA SOLICITUD DE ESTUDIO
          </h5>
          <ol className="list-decimal list-inside text-xs text-am-surface-600 space-y-3 pl-1">
            <li>
              <span className="font-semibold text-am-surface-900">Ubicación del Botón:</span> En el menú lateral izquierdo abrí <span className="font-semibold text-[#0284C7]">&quot;Exámenes&quot;</span>, seleccioná al paciente y presioná <span className="font-semibold text-am-surface-900">&quot;Nueva solicitud&quot;</span> (también accesible desde la sala de videoconsulta).
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Selección de Categoría:</span> Elegí <strong>Laboratorio</strong>, <strong>Imágenes</strong>, <strong>Cardiología</strong> u <strong>Otros</strong>.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Carga de prácticas:</span> Escribí el examen deseado (ej. <em>&quot;Ecografía abdominal&quot;</em> o <em>&quot;Hemograma completo&quot;</em>) y agregá las prácticas necesarias.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Diagnóstico Presuntivo (Obligatorio):</span> Completá el diagnóstico presuntivo para que las coberturas médicas aprueben la práctica.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Firma y Envío:</span> Confirmá la emisión para registrar la solicitud con firma digital verificada.
            </li>
          </ol>
        </div>
      </div>
    )
  },
  {
    id: "que-escribir-soap",
    category: "calls",
    question: "¿Qué debo escribir en el SOAP? ¿Cómo funciona la asistencia para la redacción de notas?",
    tags: ["soap", "reporte clinico", "evolucion clinica", "notas", "autocompletado", "formateo", "notas rapidas", "organizacion"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          El registro de la evolución clínica en AutaMedica utiliza el formato estándar <strong>SOAP</strong> (Subjetivo, Objetivo, Análisis, Plan) para documentar historias clínicas con claridad sin perder contacto visual con el paciente:
        </p>

        <div className="rounded-xl border border-am-surface-200 bg-am-surface-50/50 p-4 space-y-3">
          <h6 className="text-xs font-bold text-am-surface-800 uppercase tracking-wide flex items-center gap-1.5">
            <Bookmark className="h-4 w-4 text-am-surface-500" strokeWidth={1.5} />
            Estructura simplificada del SOAP:
          </h6>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-white border border-am-surface-200 rounded-xl">
              <span className="font-bold text-[#0284C7] uppercase text-[10px]">S - Subjetivo (Lo que refiere tu paciente)</span>
              <p className="text-slate-600 mt-1 leading-relaxed">Su motivo de consulta, síntomas expresados, antecedentes y malestares referidos.</p>
            </div>
            <div className="p-3 bg-white border border-am-surface-200 rounded-xl">
              <span className="font-bold text-[#0284C7] uppercase text-[10px]">O - Objetivo (Lo que observás)</span>
              <p className="text-slate-600 mt-1 leading-relaxed">Tus observaciones visuales clínicas, signos vitales informados o estudios previos.</p>
            </div>
            <div className="p-3 bg-white border border-am-surface-200 rounded-xl">
              <span className="font-bold text-[#0284C7] uppercase text-[10px]">A - Análisis (Tu diagnóstico)</span>
              <p className="text-slate-600 mt-1 leading-relaxed">Tu criterio profesional y la asociación diagnóstica oficial (CIE-10).</p>
            </div>
            <div className="p-3 bg-white border border-am-surface-200 rounded-xl">
              <span className="font-bold text-[#0284C7] uppercase text-[10px]">P - Plan Clínico (El tratamiento)</span>
              <p className="text-slate-600 mt-1 leading-relaxed">La indicación médica: medicamentos, dosis, estudios solicitados y pautas de alarma.</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-5 space-y-4">
          <h5 className="text-xs font-bold uppercase tracking-wider text-[#0284C7] flex items-center gap-1.5">
            <Brain className="h-4 w-4 text-[#0EA5E9]" strokeWidth={1.5} />
            HERRAMIENTAS DE FORMATEO Y REDACCIÓN RÁPIDA
          </h5>
          <p className="text-xs text-am-surface-600 leading-relaxed">
            El sistema incluye asistencia opcional de estructuración que ordena tus anotaciones en formato SOAP para que siempre las revises antes de guardar:
          </p>
          <ol className="list-decimal list-inside text-xs text-am-surface-600 space-y-2.5 pl-1">
            <li>
              <span className="font-semibold text-am-surface-900">Anotaciones rápidas:</span> Durante la videollamada, podés anotar palabras clave o datos clínicos breves (ej.: <em>&quot;pcte 40a, cefalea, TA 140/90, indico reposo&quot;</em>).
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Estructuración asistida:</span> Al finalizar la consulta, ordená las notas en los 4 campos (S, O, A, P).
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Revisión y guardado:</span> Editá o completá cada sección bajo tu criterio médico antes de guardar la historia clínica.
            </li>
          </ol>
        </div>
      </div>
    )
  },
  {
    id: "agenda-eventos",
    category: "agenda",
    question: "¿La plataforma agenda automáticamente los eventos? ¿Qué son los eventos?",
    tags: ["eventos", "bloqueos", "agenda", "calendario", "citas", "guardias"],
    answer: (
      <div className="space-y-3 text-sm leading-relaxed text-am-surface-600">
        <p>
          <strong>Sí, la sincronización es inmediata.</strong> Tu tiempo y tu agenda son fundamentales: si bloqueás un horario en tu calendario, ese espacio desaparece automáticamente de tu disponibilidad pública para que ningún paciente reserve por error.
        </p>
        
        <div className="rounded-xl border border-am-surface-200 p-4 bg-am-surface-50 space-y-3">
          <h5 className="text-xs font-bold text-am-surface-800 uppercase flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-[#0284C7]" strokeWidth={1.5} />
            ¿Qué es un bloqueo de horario (Evento)?
          </h5>
          <p className="text-xs text-am-surface-600 leading-relaxed">
            Un <strong>evento</strong> es un bloqueo de tiempo personal o profesional externo a AutaMedica que registrás en tu calendario (ej. <em>&quot;Guardia hospitalaria&quot;</em>, <em>&quot;Congreso&quot;</em>, <em>&quot;Descanso&quot;</em> o <em>&quot;Trámite personal&quot;</em>). Al guardarlo, prevenís reservas en horarios comprometidos.
          </p>
          
          <span className="font-bold text-am-surface-800 text-xs block uppercase tracking-wider">Cómo se crea en tu agenda:</span>
          <ol className="list-decimal list-inside text-xs text-am-surface-600 space-y-2 pl-1">
            <li>Dirigite a la sección <span className="font-semibold text-am-surface-900">&quot;Agenda&quot;</span> (calendario) en la barra lateral izquierda.</li>
            <li>Configurá tus franjas disponibles o seleccioná el bloque horario que querés bloquear.</li>
            <li>Elegí la opción de bloqueo / evento, escribí una referencia descriptiva y guardá.</li>
          </ol>
          
          <p className="text-xs text-slate-800 bg-sky-50 p-3 rounded-xl border border-sky-200 leading-relaxed font-semibold">
            Sincronización automática de cartilla: Al guardar este bloqueo personal, el sistema actualiza instantáneamente la disponibilidad de tu perfil público para evitar reservas superpuestas.
          </p>
        </div>
      </div>
    )
  },
  {
    id: "vincular-mercadopago",
    category: "billing",
    question: "¿Cómo cobro mis consultas particulares y cómo vinculo MercadoPago?",
    tags: ["mercadopago", "cobros", "honorarios", "billetera", "vincular", "cuenta", "pagos"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          Los honorarios de tus videoconsultas particulares se acreditan directamente en tu cuenta de MercadoPago. Para habilitar los cobros:
        </p>

        <div className="rounded-xl border border-am-surface-200 bg-am-surface-50 p-5 space-y-4">
          <h5 className="text-xs font-bold uppercase tracking-wider text-am-doctor-600 flex items-center gap-1.5">
            <Compass className="h-4 w-4 text-am-doctor-500" strokeWidth={1.5} />
            PASO A PASO PARA VINCULAR TU CUENTA
          </h5>
          <ol className="list-decimal list-inside text-xs text-am-surface-600 space-y-3 pl-1">
            <li>
              <span className="font-semibold text-am-surface-900">Sección de Facturación:</span> En tu Dashboard de Doctor, dirigite a <span className="font-semibold text-am-surface-900">"Mi Cuenta"</span> (arriba a la derecha) y seleccioná la pestaña <span className="font-semibold text-am-doctor-600">"Facturación"</span>.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Conexión Segura:</span> Hacé clic en el botón principal <span className="font-semibold text-am-surface-900">"Vincular cuenta de MercadoPago"</span>.
            </li>
            <li>
              <span className="font-semibold text-am-surface-900">Autorización:</span> El sistema te redirigirá automáticamente al portal seguro de MercadoPago para ingresar tus credenciales y autorizar la sincronización en un solo clic.
            </li>
          </ol>
        </div>

        <p className="text-xs text-am-doctor-700 bg-am-doctor-50/30 p-4 rounded-xl border border-am-doctor-100 leading-relaxed font-semibold">
          Procesamiento y liberación: Al completarse la consulta, el pago del paciente se procesa a través de la plataforma. La disponibilidad final del dinero en tu cuenta de MercadoPago dependerá de los plazos estándar de clearing y liberación que tengas configurados en tu perfil de MercadoPago.
        </p>
      </div>
    )
  },
  {
    id: "comisiones-plataforma",
    category: "billing",
    question: "¿AutaMedica me cobra comisiones sobre mis consultas particulares?",
    tags: ["comisiones", "cobros", "honorarios", "costo", "procesamiento", "facturación"],
    answer: (
      <div className="space-y-3 text-sm leading-relaxed text-am-surface-600">
        <p>
          Las condiciones económicas de las consultas, las comisiones y los costos de procesamiento dependen de la configuración vigente del servicio, del país y del medio de pago.
        </p>
        <div className="rounded-xl bg-am-surface-50 border border-am-surface-200 p-4 flex gap-3 items-start mt-2">
          <Info className="h-5 w-5 text-am-surface-400 shrink-0 mt-0.5" strokeWidth={1.5} />
          <div>
            <h6 className="text-xs font-bold text-am-surface-800 uppercase">Condiciones comerciales vigentes</h6>
            <p className="text-xs text-am-surface-500 mt-1 leading-relaxed">
              Consultá las condiciones aplicables en la información de tu plan y en el detalle de cada operación. Esta guía no fija porcentajes universales de comisión ni cargos de pasarela.
            </p>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "suscripciones-planes",
    category: "billing",
    question: "¿Cómo funcionan las suscripciones de planes (Pro y Premium)?",
    tags: ["suscripción", "planes", "pago", "debito", "pro", "premium", "badges"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-am-surface-600">
          El uso básico de AutaMedica para atender a tus pacientes privados de siempre y emitir recetas digitales es <strong>100% gratuito</strong>. Si querés incorporar funciones operativas avanzadas, podés suscribirte a nuestros planes mensuales adicionales:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-am-surface-200 bg-white p-4 shadow-sm space-y-2">
            <span className="h-2 w-12 rounded-full bg-am-doctor-500 block" />
            <h5 className="font-bold text-am-surface-800 text-xs uppercase tracking-wide">Herramientas Avanzadas (Planes Pro / Premium)</h5>
            <p className="text-xs text-am-surface-500 leading-relaxed">
              Habilitan el uso ilimitado de la función de autocompletado y estructuración de notas SOAP, el pre-llenado de pautas de autocuidado para pacientes, destacan tu perfil con distintivos de verificación en la cartilla pública y priorizan tu visibilidad en las búsquedas del marketplace.
            </p>
          </div>

          <div className="rounded-xl border border-am-surface-200 bg-white p-4 shadow-sm space-y-2">
            <span className="h-2 w-12 rounded-full bg-am-surface-900 block" />
            <h5 className="font-bold text-am-surface-800 text-xs uppercase tracking-wide">Pago Recurrente Seguro</h5>
            <p className="text-xs text-am-surface-500 leading-relaxed">
              Las suscripciones se abonan de forma mensualizada mediante débito automático en tu tarjeta a través de la pasarela segura de MercadoPago. Podés pausar, cambiar de plan o volver al plan gratuito cuando quieras, sin contratos de permanencia ni cobros ocultos.
            </p>
          </div>
        </div>
      </div>
    )
  },
  {
    id: "certificados-medicos",
    category: "certificates",
    question: "¿Cómo emito, firmo y anulo certificados médicos o atestados con validez verificable?",
    tags: ["certificado", "certificados", "firmar", "reposo", "aptitud", "constancia", "anular", "qr", "pades"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-600">
          Los certificados médicos (AR) y atestados médicos (BR) se gestionan desde <strong>Recetas / Certificados</strong> en la pestaña <strong>Certificados</strong>. Un documento solo tiene validez oficial cuando cuenta con firma digital verificada.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-[#0284C7]">Argentina (FirmAR PAdES)</p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Creá el borrador, iniciá la firma remota FirmAR y aguardá la verificación criptográfica del PDF recibido. No entregues borradores sin firma confirmada.
            </p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-[#0284C7]">Brasil (Memed ICP-Brasil)</p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Atestados emitidos vía Memed con firma digital ICP-Brasil, código de acceso y enlace verificable para el paciente.
            </p>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: "vademecum-catalogo",
    category: "vademecum",
    question: "¿Cómo funciona el Vademécum por país, la búsqueda de medicamentos y la validación entre pares?",
    tags: ["vademecum", "interacciones", "medicamentos", "catalogo", "controlados", "marcas", "texto libre", "goodman"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-600">
          El buscador de prescripción trabaja exclusivamente sobre el catálogo vigente del país de emisión (<strong>AR</strong> o <strong>BR</strong>), mostrando principio activo local, marca comercial del país, presentaciones disponibles y condición de expendio antes de seleccionar.
        </p>
        <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 text-xs leading-relaxed text-slate-700 space-y-2">
          <p>
            <strong>Búsqueda tolerante y segura:</strong> admite búsqueda por principio activo, sinónimos y marcas locales con o sin acentos. Los medicamentos controlados muestran señalización específica del país y el texto libre queda registrado como excepción explícita.
          </p>
          <p>
            <strong>Validación entre pares:</strong> en el módulo Vademécum, médicos con matrícula verificada revisan interacciones publicadas (curaduría de Eduardo Marques sobre Goodman &amp; Gilman 14e) con consenso y matices visibles.
          </p>
        </div>
      </div>
    ),
  },
  {
    id: "verificacion-matricula",
    category: "verification",
    question: "¿Cómo funciona la verificación de matrícula / CRM y cómo se separa del idioma de la interfaz?",
    tags: ["verificacion", "matricula", "crm", "cfm", "refeps", "sisa", "idioma", "jurisdiccion", "perfil"],
    answer: (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate-600">
          Tu habilitación profesional depende del país y registro médico verificado (<strong>MN/MP + SSS/REFEPS</strong> en Argentina; <strong>CRM + UF + CFM</strong> en Brasil). El idioma de la interfaz (<strong>ES / PT</strong>) es una preferencia personal independiente.
        </p>
        <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 text-xs leading-relaxed text-slate-700">
          Podés alternar entre Español y Português desde la barra superior del portal médico en cualquier momento: la preferencia se guarda en tu sesión sin cambiar tu jurisdicción clínica ni el catálogo de medicamentos del país de emisión.
        </div>
      </div>
    ),
  },
];

export interface FAQItemLocaleMeta {
  questionPt: string;
  tagsPt: string[];
  summaryPt: string;
  relatedHref: string;
  relatedLabel: { es: string; pt: string };
}

export const faqMetaById: Record<string, FAQItemLocaleMeta> = Object.fromEntries(
  DOCTOR_HELP_ARTICLES.map((article) => [
    article.id,
    {
      questionPt: article.question.pt,
      tagsPt: article.tags.pt,
      summaryPt: article.summary.pt,
      relatedHref: article.relatedHref,
      relatedLabel: article.relatedLabel,
    },
  ]),
);
