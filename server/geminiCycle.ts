import { GoogleGenAI } from '@google/genai';

export type CycleModel = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
export type CycleMode = 'structured' | 'direct';

export interface ApiCycleSlotPublicStatus {
  slotNumber: number;
  model: CycleModel;
  mode: CycleMode;
  status: 'ready' | 'cooldown';
  cooldownRemainingSec: number;
  successCount: number;
  exhaustedCount: number;
  keyPoolSlot: number;
  lastError?: string;
}

export interface ApiCycleSummary {
  cycleSize: number;
  configuredKeysCount: number;
  readySlots: number;
  coolingSlots: number;
  lastUsedSlot: number | null;
  slots: ApiCycleSlotPublicStatus[];
}

export interface CycleAttemptMeta {
  slotNumber: number;
  model: CycleModel;
  mode: CycleMode;
  attemptsMade: number;
  replenishedCount: number;
  readySlots: number;
  cycleSize: number;
}

interface InternalSlotState {
  slotNumber: number;
  keyIndex: number;
  model: CycleModel;
  mode: CycleMode;
  cooldownUntil: number;
  consecutiveFailures: number;
  successCount: number;
  exhaustedCount: number;
  lastErrorMessage?: string;
}

const SLOT_DEFINITIONS: Array<{ model: CycleModel; mode: CycleMode }> = [
  { model: 'gemini-4-hydrogen', mode: 'structured' },
  { model: 'gemini-3.1-flash-lite', mode: 'structured' },
  { model: 'gemini-4-hydrogen', mode: 'direct' },
  { model: 'gemini-3.1-flash-lite', mode: 'direct' },
  { model: 'gemini-4-hydrogen', mode: 'structured' },
  { model: 'gemini-3.1-flash-lite', mode: 'structured' },
];

const PLACEHOLDER_KEYS = new Set([
  '',
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'YOUR_API_KEY',
]);

class SixApiCycleManager {
  private slots: InternalSlotState[] = SLOT_DEFINITIONS.map((def, idx) => ({
    slotNumber: idx + 1,
    keyIndex: idx,
    model: def.model,
    mode: def.mode,
    cooldownUntil: 0,
    consecutiveFailures: 0,
    successCount: 0,
    exhaustedCount: 0,
  }));

  private roundRobinCursor = 0;
  private lastUsedSlot: number | null = null;
  private clientCache = new Map<string, GoogleGenAI>();

  getConfiguredKeys(): string[] {
    const candidates: string[] = [];
    const envVars = [
      process.env.GEMINI_API_KEY,
      process.env.GEMINI_API_KEY_1,
      process.env.GEMINI_API_KEY_2,
      process.env.GEMINI_API_KEY_3,
      process.env.GEMINI_API_KEY_4,
      process.env.GEMINI_API_KEY_5,
      process.env.GEMINI_API_KEY_6,
    ];

    for (const raw of envVars) {
      if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed && !PLACEHOLDER_KEYS.has(trimmed)) {
          candidates.push(trimmed);
        }
      }
    }

    if (typeof process.env.GEMINI_API_KEYS === 'string') {
      const splitKeys = process.env.GEMINI_API_KEYS.split(/[\s,;]+/);
      for (const item of splitKeys) {
        const trimmed = item.trim();
        if (trimmed && !PLACEHOLDER_KEYS.has(trimmed)) {
          candidates.push(trimmed);
        }
      }
    }

    return Array.from(new Set(candidates)).slice(0, 6);
  }

  private getClientForKey(apiKey: string): GoogleGenAI {
    let client = this.clientCache.get(apiKey);
    if (!client) {
      client = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
      this.clientCache.set(apiKey, client);
    }
    return client;
  }

  /**
   * Automatically replenishes any exhausted slot whose cooldown window has elapsed.
   */
  replenishExpiredSlots(now = Date.now()): number {
    let replenished = 0;
    for (const slot of this.slots) {
      if (slot.cooldownUntil > 0 && now >= slot.cooldownUntil) {
        slot.cooldownUntil = 0;
        slot.consecutiveFailures = 0;
        replenished += 1;
      }
    }
    return replenished;
  }

  getSummary(): ApiCycleSummary {
    const now = Date.now();
    this.replenishExpiredSlots(now);
    const keys = this.getConfiguredKeys();
    const keyCount = keys.length;

    const slots: ApiCycleSlotPublicStatus[] = this.slots.map((slot, idx) => {
      const cooling = slot.cooldownUntil > now;
      return {
        slotNumber: slot.slotNumber,
        model: slot.model,
        mode: slot.mode,
        status: cooling ? 'cooldown' : 'ready',
        cooldownRemainingSec: cooling
          ? Math.max(1, Math.ceil((slot.cooldownUntil - now) / 1000))
          : 0,
        successCount: slot.successCount,
        exhaustedCount: slot.exhaustedCount,
        keyPoolSlot: keyCount > 0 ? (idx % keyCount) + 1 : 0,
        ...(slot.lastErrorMessage ? { lastError: slot.lastErrorMessage } : {}),
      };
    });

    const readySlots = slots.filter((s) => s.status === 'ready').length;
    return {
      cycleSize: slots.length,
      configuredKeysCount: keyCount,
      readySlots,
      coolingSlots: slots.length - readySlots,
      lastUsedSlot: this.lastUsedSlot,
      slots,
    };
  }

  private classifyCooldownMs(err: unknown): {
    cooldownMs: number;
    exhaustSameKeyModel: boolean;
    exhaustSameKeyAllModels: boolean;
    message: string;
  } {
    const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    const lower = rawMsg.toLowerCase();

    if (
      lower.includes('429') ||
      lower.includes('resource_exhausted') ||
      lower.includes('quota') ||
      lower.includes('rate limit')
    ) {
      return {
        cooldownMs: 45_000,
        exhaustSameKeyModel: true,
        exhaustSameKeyAllModels: false,
        message: rawMsg,
      };
    }

    if (
      lower.includes('401') ||
      lower.includes('403') ||
      lower.includes('api_key_invalid') ||
      lower.includes('permission_denied')
    ) {
      return {
        cooldownMs: 120_000,
        exhaustSameKeyModel: true,
        exhaustSameKeyAllModels: true,
        message: rawMsg,
      };
    }

    if (
      lower.includes('timeout') ||
      lower.includes('503') ||
      lower.includes('502') ||
      lower.includes('500') ||
      lower.includes('unavailable') ||
      lower.includes('network') ||
      lower.includes('fetch') ||
      lower.includes('econnreset')
    ) {
      return {
        cooldownMs: 12_000,
        exhaustSameKeyModel: false,
        exhaustSameKeyAllModels: false,
        message: rawMsg,
      };
    }

    return {
      cooldownMs: 15_000,
      exhaustSameKeyModel: false,
      exhaustSameKeyAllModels: false,
      message: rawMsg,
    };
  }

  async runWithCycle<T>(
    executor: (ctx: {
      ai: GoogleGenAI;
      model: CycleModel;
      mode: CycleMode;
      slotNumber: number;
    }) => Promise<T>,
    timeoutPerAttemptMs = 8_000
  ): Promise<{ result: T; meta: CycleAttemptMeta }> {
    const keys = this.getConfiguredKeys();
    if (keys.length === 0) {
      throw new Error('GEMINI_API_KEY_MISSING');
    }

    let replenishedTotal = this.replenishExpiredSlots();

    const startCursor = this.roundRobinCursor;
    this.roundRobinCursor = (this.roundRobinCursor + 1) % this.slots.length;

    // Build rotated 6-slot execution order: ready slots first in round-robin order,
    // followed by cooling slots sorted by soonest recovery time.
    const rotatedIndices = Array.from(
      { length: this.slots.length },
      (_, offset) => (startCursor + offset) % this.slots.length
    );

    const nowAtStart = Date.now();
    const readyOrder = rotatedIndices.filter(
      (idx) => this.slots[idx].cooldownUntil <= nowAtStart
    );
    const coolingOrder = rotatedIndices
      .filter((idx) => this.slots[idx].cooldownUntil > nowAtStart)
      .sort((a, b) => this.slots[a].cooldownUntil - this.slots[b].cooldownUntil);

    const executionOrder = [...readyOrder, ...coolingOrder];

    let lastError: unknown = null;
    let attemptsMade = 0;

    for (const slotIdx of executionOrder) {
      const slot = this.slots[slotIdx];
      const now = Date.now();
      replenishedTotal += this.replenishExpiredSlots(now);

      // If this slot is still cooling down and no other ready slot remains,
      // wait briefly if it is about to replenish, or force-probe it as a cycle recovery step.
      if (slot.cooldownUntil > now) {
        const waitMs = slot.cooldownUntil - now;
        if (waitMs > 0 && waitMs <= 1_200) {
          await new Promise((resolve) => setTimeout(resolve, waitMs + 25));
          replenishedTotal += this.replenishExpiredSlots();
        }
      }

      const effectiveKeyIdx = slotIdx % keys.length;
      const apiKey = keys[effectiveKeyIdx];
      const ai = this.getClientForKey(apiKey);

      attemptsMade += 1;
      try {
        const result = await withTimeout(
          executor({
            ai,
            model: slot.model,
            mode: slot.mode,
            slotNumber: slot.slotNumber,
          }),
          timeoutPerAttemptMs,
          `Cycle slot ${slot.slotNumber} timed out after ${timeoutPerAttemptMs}ms`
        );

        slot.cooldownUntil = 0;
        slot.consecutiveFailures = 0;
        slot.successCount += 1;
        slot.lastErrorMessage = undefined;
        this.lastUsedSlot = slot.slotNumber;

        const readySlots = this.slots.filter((s) => s.cooldownUntil <= Date.now()).length;
        return {
          result,
          meta: {
            slotNumber: slot.slotNumber,
            model: slot.model,
            mode: slot.mode,
            attemptsMade,
            replenishedCount: replenishedTotal,
            readySlots,
            cycleSize: this.slots.length,
          },
        };
      } catch (err: unknown) {
        lastError = err;
        const {
          cooldownMs,
          exhaustSameKeyModel,
          exhaustSameKeyAllModels,
          message,
        } = this.classifyCooldownMs(err);

        const failureNow = Date.now();
        slot.consecutiveFailures += 1;
        slot.exhaustedCount += 1;
        slot.cooldownUntil = failureNow + cooldownMs;
        slot.lastErrorMessage = message.slice(0, 160);

        // If a key+model quota or key permission is exhausted, propagate cooldown to matching sibling slots
        // so the cycle immediately steps to a fresh key or independent model quota pool.
        if (exhaustSameKeyModel || exhaustSameKeyAllModels) {
          this.slots.forEach((other, otherIdx) => {
            const otherKeyIdx = otherIdx % keys.length;
            if (otherIdx !== slotIdx && otherKeyIdx === effectiveKeyIdx) {
              if (exhaustSameKeyAllModels || other.model === slot.model) {
                other.cooldownUntil = Math.max(other.cooldownUntil, failureNow + cooldownMs);
                other.exhaustedCount += 1;
              }
            }
          });
        }
      }
    }

    const finalMsg =
      lastError instanceof Error ? lastError.message : 'All 6 API cycle slots temporarily unavailable.';
    throw new Error(`ALL_CYCLE_SLOTS_EXHAUSTED:${finalMsg}`);
  }

  /**
   * Cycles across up to 6 attempts (rotating through configured API keys) for specialized
   * audio transcription or TTS models without sharing text-chat slot cooldowns.
   */
  async runWithSpecialModelCycle<T>(
    executor: (ctx: { ai: GoogleGenAI; slotNumber: number }) => Promise<T>,
    timeoutPerAttemptMs = 12_000
  ): Promise<T> {
    const keys = this.getConfiguredKeys();
    if (keys.length === 0) {
      throw new Error('GEMINI_API_KEY_MISSING');
    }

    const totalAttempts = 6;
    const startOffset = this.roundRobinCursor % keys.length;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
      const apiKey = keys[(startOffset + attempt) % keys.length];
      const ai = this.getClientForKey(apiKey);
      try {
        return await withTimeout(
          executor({ ai, slotNumber: (attempt % 6) + 1 }),
          timeoutPerAttemptMs,
          `Audio/TTS slot ${attempt + 1} timed out`
        );
      } catch (err: unknown) {
        lastError = err;
        if (attempt < totalAttempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to complete specialized audio/TTS cycle.');
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export const solaceGeminiCycle = new SixApiCycleManager();
