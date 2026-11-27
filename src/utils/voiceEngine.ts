import { WORLD_LANGUAGES_A_TO_Z } from '../lib/worldLanguages';
import { postSolaceAiJson } from './solaceApi';

const LANGUAGE_TO_BCP47: Array<[RegExp, string]> = [
  [/hinglish|hindi|हिन्दी/i, 'hi-IN'],
  [/english/i, 'en-US'],
];

export function resolveBcp47Language(
  selectedLanguage?: string,
  customLanguage?: string
): string {
  const raw =
    selectedLanguage === 'custom'
      ? (customLanguage || '').trim()
      : (selectedLanguage || '').trim();

  if (!raw || raw === 'auto') {
    return typeof navigator !== 'undefined' && navigator.language
      ? navigator.language
      : 'en-US';
  }

  const lower = raw.toLowerCase();

  // Exact match by language value, name, or native name
  const exact = WORLD_LANGUAGES_A_TO_Z.find(
    (entry) =>
      entry.value.toLowerCase() === lower ||
      entry.name.toLowerCase() === lower ||
      entry.nativeName.toLowerCase() === lower
  );
  if (exact) return exact.bcp47;

  // If already looks like a BCP-47 tag (e.g. hi-IN, es-ES, yue-Hant-HK, es-419)
  if (/^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(raw)) {
    return raw;
  }

  // Partial match by language name or country name (for manual/custom typing)
  const partial = WORLD_LANGUAGES_A_TO_Z.find(
    (entry) =>
      entry.name.toLowerCase().includes(lower) ||
      entry.nativeName.toLowerCase().includes(lower) ||
      entry.countries.toLowerCase().includes(lower)
  );
  if (partial) return partial.bcp47;

  for (const [pattern, bcp47] of LANGUAGE_TO_BCP47) {
    if (pattern.test(raw)) {
      return bcp47;
    }
  }

  return typeof navigator !== 'undefined' && navigator.language
    ? navigator.language
    : 'en-US';
}

export function sanitizeSpeechText(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_~#>]/g, ' ')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitIntoNaturalSpeechChunks(text: string, maxChars = 155): string[] {
  const cleaned = sanitizeSpeechText(text);
  if (!cleaned) return [];

  // Split along natural sentence terminators while keeping the punctuation
  const rawSentences = cleaned
    .split(/(?<=[.!?।！？])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';

  const pushWrapped = (sentence: string) => {
    if (sentence.length <= maxChars) {
      chunks.push(sentence);
      return;
    }
    const subClauses = sentence.split(/(?<=[,;:])\s+/);
    let subBuf = '';
    for (const clause of subClauses) {
      if (subBuf && subBuf.length + clause.length + 1 > maxChars) {
        chunks.push(subBuf.trim());
        subBuf = clause;
      } else {
        subBuf = subBuf ? `${subBuf} ${clause}` : clause;
      }
    }
    if (subBuf.trim()) {
      // If still longer than maxChars, split softly on word boundary
      const words = subBuf.trim().split(/\s+/);
      let line = '';
      for (const word of words) {
        if (line && line.length + word.length + 1 > maxChars) {
          chunks.push(line);
          line = word;
        } else {
          line = line ? `${line} ${word}` : word;
        }
      }
      if (line) chunks.push(line);
    }
  };

  for (const sentence of rawSentences) {
    if (!buffer) {
      if (sentence.length > maxChars) {
        pushWrapped(sentence);
      } else {
        buffer = sentence;
      }
    } else if (buffer.length + sentence.length + 1 <= maxChars) {
      buffer = `${buffer} ${sentence}`;
    } else {
      chunks.push(buffer);
      if (sentence.length > maxChars) {
        buffer = '';
        pushWrapped(sentence);
      } else {
        buffer = sentence;
      }
    }
  }

  if (buffer) {
    chunks.push(buffer);
  }

  return chunks;
}

export function selectBestVoice(
  voices: SpeechSynthesisVoice[],
  langTag?: string
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  const target = (langTag || 'en-US').toLowerCase();
  const baseLang = target.split('-')[0];

  const exactMatches = voices.filter((v) => v.lang.toLowerCase() === target);
  const baseMatches = voices.filter((v) =>
    v.lang.toLowerCase().startsWith(baseLang)
  );
  const pool =
    exactMatches.length > 0
      ? exactMatches
      : baseMatches.length > 0
        ? baseMatches
        : voices;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    let score = 0;
    if (v.lang.toLowerCase() === target) score += 20;
    if (name.includes('natural')) score += 40;
    if (name.includes('online')) score += 25;
    if (name.includes('google')) score += 22;
    if (name.includes('enhanced') || name.includes('premium')) score += 20;
    if (
      name.includes('samantha') ||
      name.includes('ava') ||
      name.includes('aria') ||
      name.includes('jenny') ||
      name.includes('lekha') ||
      name.includes('rishi') ||
      name.includes('serena')
    ) {
      score += 18;
    }
    if (v.localService) score += 4;
    return score;
  };

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] ?? null;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function float32ToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function computeRmsLevel(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / Math.max(1, samples.length));
}

export class UnbrokenSpeechPlayer {
  private playToken = 0;
  private audioCtx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private serverTtsSupported: boolean | null = null;
  private watchdogTimer: number | null = null;

  unlockAudio() {
    if (typeof window === 'undefined') return;
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioContextCtor && !this.audioCtx) {
      this.audioCtx = new AudioContextCtor();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => undefined);
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  }

  stop() {
    this.playToken += 1;
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // ignore
      }
      this.activeSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  async speak(
    text: string,
    options?: {
      lang?: string;
      tryServerTts?: boolean;
      onAudioStart?: () => void;
      onEnd?: () => void;
    }
  ): Promise<void> {
    this.stop();
    const currentToken = ++this.playToken;

    const cleanText = sanitizeSpeechText(text);
    if (!cleanText) {
      options?.onEnd?.();
      return;
    }

    const bcp47 = resolveBcp47Language(options?.lang);

    // Try server TTS first unless already known unavailable in this runtime
    if (options?.tryServerTts !== false && this.serverTtsSupported !== false) {
      try {
        const res = await postSolaceAiJson<{
          audioAvailable?: boolean;
          audioBase64?: string;
          mimeType?: string;
        }>(
          '/api/coach/speak',
          { text: cleanText, language: bcp47 },
          { maxClientCycles: 1, timeoutMs: 8_500 }
        );

        if (this.playToken !== currentToken) return;

        if (res.audioAvailable !== false && res.audioBase64) {
          this.serverTtsSupported = true;
          await this.playWavBase64(res.audioBase64, currentToken, options?.onAudioStart);
          if (this.playToken === currentToken) {
            options?.onEnd?.();
          }
          return;
        }
        this.serverTtsSupported = false;
      } catch {
        this.serverTtsSupported = false;
        if (this.playToken !== currentToken) return;
      }
    }

    await this.speakWithUnbrokenSynthesis(cleanText, bcp47, currentToken, options?.onAudioStart);
    if (this.playToken === currentToken) {
      options?.onEnd?.();
    }
  }

  private async playWavBase64(
    base64: string,
    token: number,
    onAudioStart?: () => void
  ): Promise<void> {
    this.unlockAudio();
    if (!this.audioCtx) {
      throw new Error('Web Audio API unavailable');
    }
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    const bytes = base64ToUint8Array(base64);
    const arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    const decoded = await this.audioCtx.decodeAudioData(arrayBuffer);
    if (this.playToken !== token) return;

    await new Promise<void>((resolve) => {
      if (!this.audioCtx || this.playToken !== token) {
        resolve();
        return;
      }
      const source = this.audioCtx.createBufferSource();
      source.buffer = decoded;
      source.connect(this.audioCtx.destination);
      this.activeSource = source;

      source.onended = () => {
        if (this.activeSource === source) {
          this.activeSource = null;
        }
        resolve();
      };

      onAudioStart?.();
      source.start(0);
    });
  }

  private async speakWithUnbrokenSynthesis(
    cleanText: string,
    bcp47: string,
    token: number,
    onAudioStart?: () => void
  ): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
      // Small delay prevents Chromium from swallowing the opening word after cancel()
      await new Promise((r) => setTimeout(r, 45));
    }

    if (this.playToken !== token) return;

    let voices = synth.getVoices();
    if (voices.length === 0) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        synth.addEventListener('voiceschanged', done, { once: true });
        setTimeout(done, 220);
      });
      voices = synth.getVoices();
    }

    if (this.playToken !== token) return;

    const chosenVoice = selectBestVoice(voices, bcp47);
    const chunks = splitIntoNaturalSpeechChunks(cleanText, 155);
    if (chunks.length === 0) return;

    await new Promise<void>((resolve) => {
      let resolved = false;
      let startedNotified = false;

      const finish = () => {
        if (resolved) return;
        resolved = true;
        if (this.watchdogTimer !== null) {
          window.clearTimeout(this.watchdogTimer);
          this.watchdogTimer = null;
        }
        resolve();
      };

      // Safety watchdog so UI never hangs if browser speech engine silently stops
      const estimatedMs = Math.max(9_000, cleanText.length * 110 + 4_000);
      this.watchdogTimer = window.setTimeout(() => {
        if (this.playToken === token) {
          synth.cancel();
        }
        finish();
      }, estimatedMs);

      // Queue all sentence chunks into the browser's native utterance queue back-to-back
      // for completely gapless, unbroken playback without Chromium's 15s cutoff.
      chunks.forEach((chunkText, index) => {
        if (this.playToken !== token) {
          finish();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(chunkText);
        utterance.lang = chosenVoice?.lang || bcp47;
        if (chosenVoice) {
          utterance.voice = chosenVoice;
        }
        utterance.rate = 0.96;
        utterance.pitch = 1.02;

        if (index === 0) {
          utterance.onstart = () => {
            if (this.playToken === token && !startedNotified) {
              startedNotified = true;
              onAudioStart?.();
            }
          };
        }

        if (index === chunks.length - 1) {
          utterance.onend = () => finish();
          utterance.onerror = () => finish();
        } else {
          utterance.onerror = () => {
            if (this.playToken !== token) finish();
          };
        }

        if (!startedNotified && index === 0) {
          // Ensure visual speaking state starts promptly even on engines with delayed onstart
          startedNotified = true;
          onAudioStart?.();
        }

        synth.speak(utterance);
      });
    });
  }
}

export class GaplessPcmPlayer {
  private audioCtx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private onIdleCallback: (() => void) | null = null;

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        this.audioCtx = new Ctor({ sampleRate: 24000 });
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => undefined);
    }
    return this.audioCtx;
  }

  setOnIdle(cb: (() => void) | null) {
    this.onIdleCallback = cb;
  }

  enqueueBase64Pcm(base64Pcm: string) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const bytes = base64ToUint8Array(base64Pcm);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const dataView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      float32[i] = dataView.getInt16(i * 2, true) / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startTime = Math.max(ctx.currentTime + 0.015, this.nextStartTime);
    this.nextStartTime = startTime + audioBuffer.duration;
    this.activeSources.add(source);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.nextStartTime = 0;
        this.onIdleCallback?.();
      }
    };

    source.start(startTime);
  }

  interrupt() {
    this.nextStartTime = 0;
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
  }

  close() {
    this.interrupt();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => undefined);
      this.audioCtx = null;
    }
  }
}
