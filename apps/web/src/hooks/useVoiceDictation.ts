import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

interface UseVoiceDictationOptions {
  onTranscript: (transcript: string) => void;
}

/** Lightweight browser Web Speech API (vi-VN) toggle hook shared across Liod & Quick Capture. */
export function useVoiceDictation({ onTranscript }: UseVoiceDictationOptions) {
  const [isListening, setIsListening] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const callbackRef = useRef(onTranscript);
  callbackRef.current = onTranscript;

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors on closed sessions
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  useEffect(() => stopListening, [stopListening]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
      return;
    }

    const speechWindow = window as SpeechWindow;
    const RecognitionCtor =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

    if (!RecognitionCtor) {
      setStatusMessage(
        "Trình duyệt chưa hỗ trợ thu âm trực tiếp — sẵn sàng kết nối Whisper khi cần."
      );
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = "vi-VN";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const chunk = event.results[i]?.[0]?.transcript?.trim();
          if (chunk) chunks.push(chunk);
        }
        if (chunks.length > 0) {
          callbackRef.current(chunks.join(" "));
          setStatusMessage(null);
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
        recognitionRef.current = null;
        setStatusMessage(
          "Không thể thu âm từ micro lúc này — bạn vẫn có thể nhập tay hoặc nhấn Enter để gửi."
        );
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setStatusMessage(null);
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
      setStatusMessage(
        "Trình duyệt chưa hỗ trợ thu âm trực tiếp — sẵn sàng kết nối Whisper khi cần."
      );
    }
  }, [isListening, stopListening]);

  return {
    isListening,
    statusMessage,
    toggleListening,
    stopListening,
    clearStatus: () => setStatusMessage(null),
  };
}
