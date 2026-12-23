import { useCallback, useEffect, useRef, useState } from 'react'
import { logger } from '@autamedica/shared'
import { resolveClientLocale } from '@/i18n/index'

interface SpeechRecognitionResultLike {
  transcript: string
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<SpeechRecognitionResultLike>>
}

interface SpeechRecognitionErrorEventLike {
  error: string
}

interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onstart: ((event: Event) => void) | null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: ((event: Event) => void) | null
  start: () => void
  stop: () => void
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

export function useSpeechRecognition(lang?: string) {
  const [transcript, setTranscript] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const isPt = lang ? lang.toLowerCase().startsWith('pt') : resolveClientLocale() === 'pt'

  useEffect(() => {
    const speechWindow = window as unknown as SpeechWindow
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!SpeechRecognition) return

    const recognition = new SpeechRecognition()
    recognition.continuous = false
    recognition.interimResults = false

    const defaultLang = resolveClientLocale() === 'pt' ? 'pt-BR' : 'es-AR'
    recognition.lang = lang ?? defaultLang

    recognition.onstart = () => {
      setIsListening(true)
      setError(null)
    }

    recognition.onresult = (event) => {
      setTranscript(event.results[0]?.[0]?.transcript ?? '')
    }

    recognition.onerror = (event) => {
      logger.error('[PreconsultationVoiceAssistant] Speech recognition error', { error: event.error })
      setError(
        isPt
          ? 'Não conseguimos ouvir bem sua voz. Tente falar novamente ou use o teclado.'
          : 'No pudimos escuchar bien tu voz. Intentá hablar de nuevo o usá el teclado.',
      )
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = recognition
  }, [lang, isPt])

  const toggleListening = useCallback((): boolean => {
    if (!recognitionRef.current) {
      setError(
        isPt
          ? 'O reconhecimento de voz não é compatível com este navegador. Use a opção de digitar.'
          : 'El reconocimiento de voz no está soportado en este navegador. Usá la opción de escribir.',
      )
      return false
    }

    if (isListening) {
      recognitionRef.current.stop()
    } else {
      setTranscript('')
      recognitionRef.current.start()
    }

    return true
  }, [isListening, isPt])

  return {
    transcript,
    setTranscript,
    isListening,
    error,
    setError,
    toggleListening,
  }
}
