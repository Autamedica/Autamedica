/**
 * Helpers para integrar Auta AI en el onboarding
 */

import { type OnboardingStepInfo } from '@/hooks/patients/useOnboardingContext';

/**
 * Genera HTML de mini-chat de Auta para un paso del onboarding
 */
export function generateAutaMiniChatHTML(stepInfo: OnboardingStepInfo): string {
  const { autaTip, suggestedQuestions } = stepInfo;

  return `
    <div class="auta-minichat-container au-onboarding-minichat">
      <!-- Header -->
      <button
        type="button"
        aria-expanded="false"
        class="auta-minichat-header au-onboarding-minichat-header"
        onclick="const content = this.nextElementSibling; const nextOpen = content.style.display === 'none'; content.style.display = nextOpen ? 'block' : 'none'; this.setAttribute('aria-expanded', nextOpen ? 'true' : 'false'); this.querySelector('.chevron').textContent = nextOpen ? '▲' : '▼';"
      >
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <div class="au-onboarding-avatar">
            <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="10" x="3" y="11" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" x2="8" y1="16" y2="16"/><line x1="16" x2="16" y1="16" y2="16"/></svg>
          </div>
          <div style="text-align: left;">
            <p class="au-onboarding-title" style="margin: 0;">🤖 Pregúntale a Auta</p>
            <p class="au-onboarding-subtitle" style="margin: 0;">Asistente IA de este paso</p>
          </div>
        </div>
        <span class="chevron au-onboarding-chevron" aria-hidden="true">▼</span>
      </button>

      <!-- Content -->
      <div class="auta-minichat-content au-onboarding-minichat-body" style="display: none; max-height: 400px; overflow-y: auto;">
        <!-- Auta's Tip -->
        <div class="au-onboarding-tip" style="margin-bottom: 0.75rem;">
          <div style="display: flex; align-items: start; gap: 0.5rem;">
            <svg aria-hidden="true" class="au-onboarding-tip-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-top: 0.125rem;"><rect width="18" height="10" x="3" y="11" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" x2="8" y1="16" y2="16"/><line x1="16" x2="16" y1="16" y2="16"/></svg>
            <p class="au-onboarding-tip-text">${autaTip}</p>
          </div>
        </div>

        <!-- Suggested Questions -->
        <div>
          <p class="au-onboarding-subtitle" style="font-weight: 600; margin: 0 0 0.5rem 0;">💬 Preguntas frecuentes:</p>
          <div style="display: flex; flex-direction: column; gap: 0.5rem;">
            ${suggestedQuestions.map((question, idx) => `
              <button
                type="button"
                aria-expanded="false"
                class="auta-question-btn-${idx} au-onboarding-question-btn"
                onclick="
                  const answer = this.parentElement.parentElement.querySelector('.auta-answer-${idx}');
                  const nextOpen = answer.style.display === 'none';
                  answer.style.display = nextOpen ? 'block' : 'none';
                  this.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
                  this.classList.toggle('au-onboarding-question-btn--selected', nextOpen);
                "
              >
                ${question}
              </button>
              <div class="auta-answer-${idx} au-onboarding-answer" style="display: none; margin-bottom: 0.5rem;">
                <div style="display: flex; align-items: start; gap: 0.5rem;">
                  <div class="au-onboarding-avatar au-onboarding-avatar--sm">
                    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="10" x="3" y="11" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" x2="8" y1="16" y2="16"/><line x1="16" x2="16" y1="16" y2="16"/></svg>
                  </div>
                  <p class="au-onboarding-answer-text">${getQuickAnswer(question)}</p>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Call to Action -->
        <div style="text-align: center; padding-top: 0.5rem; margin-top: 0.75rem; border-top: 1px solid var(--au-border);">
          <button
            type="button"
            onclick="window.dispatchEvent(new CustomEvent('open-auta-chat'))"
            class="au-onboarding-link-btn"
          >
            💬 Abrir chat completo con Auta AI
          </button>
        </div>
      </div>
    </div>
  `;
}

/**
 * Respuestas rápidas para preguntas frecuentes
 */
function getQuickAnswer(question: string): string {
  const answers: Record<string, string> = {
    '¿Qué puedo hacer en AutaMedica?': 'AutaMedica integra telemedicina, historial médico, screenings preventivos y comunidad. Todo en un solo lugar.',
    '¿Cómo funciona la plataforma?': 'Es simple: navega por el menú, completa tu perfil, agenda citas o inicia videoconsultas. Auta AI te guía en cada paso.',
    '¿Es seguro mi historial médico?': 'Sí, cumplimos con HIPAA. Tu información está encriptada y solo tú y tus médicos autorizados pueden acceder.',
    '¿Dónde veo mis citas?': 'En 📅 Citas Médicas. Ahí puedes agendar, ver próximas y consultar historial.',
    '¿Cómo accedo a mi historial?': 'En 📋 Historial Médico encontrarás medicamentos, alergias, cirugías y condiciones.',
    '¿Qué hay en cada sección?': 'Inicio: dashboard. Anamnesis: historia clínica. Historial: registros. Preventiva: screenings. Citas: agenda. Telemedicina: videoconsultas.',
    '¿Qué es la anamnesis?': 'Es un cuestionario médico completo que ayuda a los doctores a conocer tu salud integral.',
    '¿Por qué debo completarla?': 'Mejora significativamente la calidad de tus consultas. El médico conoce tu historia antes de atenderte.',
    '¿Cuánto tiempo toma?': 'Aproximadamente 10-15 minutos. Puedes guardar y continuar después.',
    '¿Es obligatorio completarla?': 'No, pero es muy recomendado para mejores diagnósticos.',
    '¿Cómo agrego medicamentos?': 'Historial Médico → Medicamentos → ➕ Agregar. Incluye nombre, dosis y frecuencia.',
    '¿Puedo ver mis recetas?': 'Sí, las recetas digitales aparecen automáticamente después de cada consulta.',
    '¿Qué es HIPAA?': 'Ley de privacidad médica que garantiza que tu información de salud esté protegida y confidencial.',
    '¿Los médicos ven todo mi historial?': 'Solo los médicos que tú autorices pueden ver tu información. Tienes control total.',
    '¿Qué screenings necesito?': 'Según tu edad y género, te mostramos screenings personalizados (PSA, mamografía, colonoscopia, etc).',
    '¿Cada cuánto debo hacerme chequeos?': 'Varía por tipo: presión arterial anual, colonoscopia cada 10 años, mamografía cada 2 años.',
    '¿Qué es un screening PSA?': 'Análisis de sangre para detectar problemas de próstata. Recomendado para hombres 50+.',
    '¿Por qué la colonoscopia es importante?': 'Detecta cáncer colorrectal temprano cuando es más tratable. Crucial para mayores de 50.',
    '¿Qué es la Ley 27.610?': 'Garantiza el derecho a la Interrupción Voluntaria y Legal del Embarazo hasta semana 14 en Argentina.',
    '¿Qué derechos tengo?': 'Derecho a información, acceso gratuito, confidencialidad y atención sin discriminación.',
    '¿Es confidencial la información?': 'Sí, toda información es estrictamente confidencial y protegida por secreto médico.',
    '¿Cómo accedo a IVE/ILE?': 'Agenda una consulta con ginecología. Recibirás información completa y acompañamiento profesional.',
    '¿Cómo agendo una cita?': 'Citas Médicas → ➕ Nueva Cita → Selecciona especialidad y horario disponible.',
    '¿Qué especialistas hay?': 'Cardiología, ginecología, urología, medicina general, pediatría y más.',
    '¿Puedo cancelar o reprogramar?': 'Sí, hasta 24hs antes sin cargo. Después aplican políticas de cancelación.',
    '¿Recibo recordatorios?': 'Sí, enviamos recordatorios 24hs antes por email y notificación push.',
    '¿Cómo funcionan las videoconsultas?': 'El médico envía link, haces click, y se abre videollamada. Incluye chat y compartir archivos.',
    '¿Necesito cámara y micrófono?': 'Sí, puede ser desde computadora, tablet o celular con cámara y micrófono.',
    '¿Puedo compartir estudios?': 'Sí, puedes compartir imágenes, PDFs y archivos durante la videoconsulta.',
    '¿Me dan recetas digitales?': 'Sí, el médico envía recetas digitales durante o después de la consulta.',
    '¿Cómo funciona la comunidad?': 'Puedes crear publicaciones, comentar, unirte a grupos temáticos y recibir apoyo.',
    '¿Es anónimo?': 'Puedes usar tu nombre real o pseudónimo. Tú decides cuánta información compartir.',
    '¿Hay grupos de apoyo?': 'Sí, para diabetes, cáncer, salud mental, embarazo y más condiciones.',
    '¿Puedo crear publicaciones?': 'Sí, puedes compartir experiencias, hacer preguntas y apoyar a otros pacientes.',
    '¿Qué son las acciones rápidas?': 'Atajos para tareas frecuentes: medir presión, registrar síntomas, solicitar recetas.',
    '¿Cómo registro mi presión?': 'Acciones Rápidas → 💓 Registrar Presión → Ingresa valores → Guardar.',
    '¿Puedo anotar síntomas?': 'Sí, con intensidad, duración y notas. Útil para consultas médicas.',
    '¿Cómo solicito una receta?': 'Acciones Rápidas → 💊 Solicitar Receta → Medicamento → Médico revisa.',
    '¿Qué es Auta AI?': 'Tu asistente médico inteligente. Responde preguntas sobre tu salud y te ayuda a navegar.',
    '¿Puedo exportar mis datos?': 'Sí, puedes exportar todo tu historial en PDF o JSON desde Perfil → Exportar Datos.',
    '¿Hay tours para cada sección?': 'Sí, accede desde 📚 Centro de Ayuda (botón inferior izquierdo).',
    '¿Cómo activo las notificaciones?': 'Configuración → Notificaciones → Activa las que prefieras (email, push, SMS).',
  };

  // Buscar respuesta exacta o por keyword
  for (const [key, answer] of Object.entries(answers)) {
    if (question === key) return answer;
  }

  return 'Haz click en "💬 Abrir chat completo" para preguntar a Auta AI.';
}
