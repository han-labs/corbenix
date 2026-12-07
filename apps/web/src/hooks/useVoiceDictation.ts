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
  readonly resultIndex?: number;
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
  const [interimTranscript, setInterimTranscript] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastFinalIndexRef = useRef(0);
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
    lastFinalIndexRef.current = 0;
    setInterimTranscript("");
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
      recognition.interimResults = true;
      lastFinalIndexRef.current = 0;

      recognition.onresult = (event) => {
        const finalChunks: string[] = [];
        const interimChunks: string[] = [];
        const startIdx = Math.max(lastFinalIndexRef.current, event.resultIndex ?? 0);

        for (let i = startIdx; i < event.results.length; i += 1) {
          const result = event.results[i];
          const chunk = result?.[0]?.transcript?.trim();
          if (!chunk) continue;
          if (result?.isFinal === false) {
            interimChunks.push(chunk);
          } else {
            finalChunks.push(chunk);
            lastFinalIndexRef.current = i + 1;
          }
        }

        setInterimTranscript(interimChunks.join(" "));
        if (finalChunks.length > 0) {
          callbackRef.current(finalChunks.join(" "));
          setStatusMessage(null);
          if (interimChunks.length === 0) {
            setInterimTranscript("");
          }
        }
      };

      recognition.onerror = () => {
        lastFinalIndexRef.current = 0;
        setInterimTranscript("");
        setIsListening(false);
        recognitionRef.current = null;
        setStatusMessage(
          "Không thể thu âm từ micro lúc này — bạn vẫn có thể nhập tay hoặc nhấn Enter để gửi."
        );
      };

      recognition.onend = () => {
        lastFinalIndexRef.current = 0;
        setInterimTranscript("");
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setInterimTranscript("");
      setStatusMessage(null);
      setIsListening(true);
      recognition.start();
    } catch {
      lastFinalIndexRef.current = 0;
      setInterimTranscript("");
      setIsListening(false);
      recognitionRef.current = null;
      setStatusMessage(
        "Trình duyệt chưa hỗ trợ thu âm trực tiếp — sẵn sàng kết nối Whisper khi cần."
      );
    }
  }, [isListening, stopListening]);

  return {
    isListening,
    interimTranscript,
    statusMessage,
    toggleListening,
    stopListening,
    clearStatus: () => setStatusMessage(null),
  };
}
