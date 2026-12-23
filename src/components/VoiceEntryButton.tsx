import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

export type VoiceEntryKind = 'eggs' | 'dead' | 'feed' | 'sell';

export interface VoiceEntryResult {
  kind: VoiceEntryKind;
  count: number;
  note: string;
}

export interface VoiceEntryButtonProps {
  onParsed: (result: VoiceEntryResult) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
  length: number;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  thousand: 1000
};

const KIND_PATTERNS: Array<{ kind: VoiceEntryKind; pattern: RegExp }> = [
  { kind: 'eggs', pattern: /\b(eggs?|anda|ande)\b|अंडे|अंडा/i },
  { kind: 'dead', pattern: /\b(dead|death|died|mortality|mortalities|mara|mare)\b|मृत|मेले/i },
  { kind: 'feed', pattern: /\b(feed|fodder|dana|grain|mash)\b|खाद्य|दाना/i },
  { kind: 'sell', pattern: /\b(sell|sold|sale|sales|income|revenue|becha|vikri)\b|बिक्री|विक्री/i }
];

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as SpeechWindow;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function extractCount(transcript: string): number | null {
  const normalized = transcript.replace(/(\d),(?=\d{3}\b)/g, '$1');
  const numericMatch = normalized.match(/\d+(?:\.\d+)?/);
  if (numericMatch) {
    const value = Number(numericMatch[0]);
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  const words = transcript
    .toLowerCase()
    .replace(/[^a-z\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);

  let current = 0;
  let total = 0;
  let found = false;

  for (const word of words) {
    const value = WORD_NUMBERS[word];
    if (value === undefined) {
      if (found) break;
      continue;
    }
    found = true;
    if (value === 100) {
      current = (current || 1) * 100;
    } else if (value === 1000) {
      total += (current || 1) * 1000;
      current = 0;
    } else {
      current += value;
    }
  }

  const parsed = total + current;
  return found && parsed > 0 ? parsed : null;
}

export function parseVoiceEntry(transcript: string): VoiceEntryResult | null {
  const note = transcript.trim();
  if (!note) return null;

  let kind: VoiceEntryKind | null = null;
  for (const entry of KIND_PATTERNS) {
    if (entry.pattern.test(note)) {
      kind = entry.kind;
      break;
    }
  }
  if (!kind) return null;

  const count = extractCount(note);
  if (count === null) return null;

  return { kind, count, note };
}

export function VoiceEntryButton({ onParsed }: VoiceEntryButtonProps) {
  const [supported, setSupported] = useState<boolean>(() => getSpeechRecognitionCtor() !== null);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onParsedRef = useRef(onParsed);

  onParsedRef.current = onParsed;

  useEffect(() => {
    setSupported(getSpeechRecognitionCtor() !== null);
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  if (!supported) return null;

  function showStatus(tone: 'ok' | 'error', text: string) {
    setStatus({ tone, text });
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      setStatus(null);
    }, 3500);
  }

  function handleToggle() {
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        setListening(false);
      }
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSupported(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setListening(true);
        setStatus(null);
      };

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        const parsed = parseVoiceEntry(transcript);
        if (parsed) {
          onParsedRef.current(parsed);
          showStatus('ok', `${parsed.count} ${parsed.kind}`);
        } else {
          showStatus(
            'error',
            transcript
              ? `Try "20 eggs", "2 dead", "10 kg feed", "500 sell" (heard "${transcript}")`
              : 'Could not recognize phrase'
          );
        }
      };

      recognition.onerror = (event) => {
        const err = event.error || '';
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          showStatus('error', 'Mic permission denied');
        } else if (err === 'no-speech') {
          showStatus('error', 'No speech heard');
        } else if (err !== 'aborted') {
          showStatus('error', 'Voice input failed');
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      showStatus('error', 'Could not start voice input');
    }
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={listening}
        aria-label={listening ? 'Stop voice entry' : 'Start voice entry'}
        title='Voice entry: say "20 eggs", "2 dead", "10 kg feed", or "500 sell"'
        className={`btn btn-sm ${listening ? 'btn-danger' : 'btn-secondary'}`}
        style={{
          minHeight: 44,
          borderRadius: 999,
          paddingInline: 14
        }}
      >
        {listening ? <Square size={14} /> : <Mic size={16} />}
        <span>{listening ? 'Listening...' : 'Voice'}</span>
      </button>

      {status && (
        <span
          role="status"
          aria-live="polite"
          className={`badge ${status.tone === 'ok' ? 'badge-ok' : 'badge-warn'}`}
        >
          {status.text}
        </span>
      )}
    </span>
  );
}

export default VoiceEntryButton;
