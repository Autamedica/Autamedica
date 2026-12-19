'use client';

import { useId, useState } from 'react';
import { Bot, ChevronDown, ChevronUp } from 'lucide-react';
import { useAutaOnboardingResponse, type OnboardingStep } from '@/hooks/patients/useOnboardingContext';

interface AutaMiniChatProps {
  stepId: OnboardingStep;
  tip: string;
  suggestedQuestions: string[];
}

/**
 * Mini-chat contextual de Auta para onboarding
 */
export function AutaMiniChat({ stepId, tip, suggestedQuestions }: AutaMiniChatProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedQuestion, setSelectedQuestion] = useState<string | null>(null);
  const contentId = useId();

  const handleQuestionClick = (question: string) => {
    setSelectedQuestion(question);
    setIsExpanded(true);
  };

  const response = useAutaOnboardingResponse(stepId, selectedQuestion || '');

  return (
    <div className="au-onboarding-minichat">
      {/* Header */}
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={contentId}
        onClick={() => setIsExpanded(!isExpanded)}
        className="au-onboarding-minichat-header"
      >
        <div className="flex items-center gap-2">
          <div className="au-onboarding-avatar">
            <Bot aria-hidden="true" className="h-4 w-4" />
          </div>
          <div className="text-left">
            <p className="au-onboarding-title">🤖 Pregúntale a Auta</p>
            <p className="au-onboarding-subtitle">Asistente IA de este paso</p>
          </div>
        </div>
        {isExpanded ? (
          <ChevronUp aria-hidden="true" className="au-onboarding-chevron h-4 w-4" />
        ) : (
          <ChevronDown aria-hidden="true" className="au-onboarding-chevron h-4 w-4" />
        )}
      </button>

      {/* Content */}
      {isExpanded && (
        <div id={contentId} className="au-onboarding-minichat-body space-y-3">
          {/* Auta's Tip */}
          <div className="au-onboarding-tip">
            <div className="flex items-start gap-2">
              <Bot aria-hidden="true" className="au-onboarding-tip-icon h-4 w-4 mt-0.5" />
              <p className="au-onboarding-tip-text">{tip}</p>
            </div>
          </div>

          {/* Suggested Questions */}
          <div>
            <p className="au-onboarding-subtitle font-semibold mb-2">
              💬 Preguntas frecuentes:
            </p>
            <div className="space-y-2">
              {suggestedQuestions.map((question, idx) => (
                <button
                  type="button"
                  key={idx}
                  aria-pressed={selectedQuestion === question}
                  onClick={() => handleQuestionClick(question)}
                  className={`au-onboarding-question-btn ${
                    selectedQuestion === question
                      ? 'au-onboarding-question-btn--selected'
                      : ''
                  }`}
                >
                  {question}
                </button>
              ))}
            </div>
          </div>

          {/* Answer */}
          {selectedQuestion && response && (
            <div className="au-onboarding-answer">
              <div className="flex items-start gap-2">
                <div className="au-onboarding-avatar au-onboarding-avatar--sm">
                  <Bot aria-hidden="true" className="h-3 w-3" />
                </div>
                <p className="au-onboarding-answer-text">{response}</p>
              </div>
            </div>
          )}

          {/* Call to Action */}
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={() => {
                // Abrir chat completo de Auta
                const event = new CustomEvent('open-auta-chat');
                window.dispatchEvent(event);
              }}
              className="au-onboarding-link-btn"
            >
              💬 Abrir chat completo con Auta AI
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
