export interface CycleMeta {
  slotNumber: number;
  model: string;
  mode: string;
  attemptsMade: number;
  replenishedCount: number;
  readySlots: number;
  cycleSize: number;
}

export interface HealthCycleResponse {
  ok: boolean;
  geminiConfigured: boolean;
  cycle?: {
    cycleSize: number;
    configuredKeysCount: number;
    readySlots: number;
    coolingSlots: number;
    lastUsedSlot: number | null;
  };
}

export class SolaceApiClientError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'SolaceApiClientError';
    this.status = status;
    this.code = code;
  }
}

const RETRYABLE_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

export async function postSolaceAiJson<TResponse>(
  endpoint: string,
  payload: unknown,
  options?: {
    maxClientCycles?: number;
    timeoutMs?: number;
    onRetry?: (attempt: number, maxAttempts: number) => void;
  }
): Promise<TResponse> {
  const maxAttempts = Math.max(1, options?.maxClientCycles ?? 3);
  const timeoutMs = options?.timeoutMs ?? 26_000;

  let lastError: SolaceApiClientError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const rawText = await res.text();
      let parsed: Record<string, unknown> = {};
      if (rawText.trim().length > 0) {
        try {
          parsed = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          // Non-JSON gateway response (e.g., temporary HTML proxy error) should retry cleanly
          if (RETRYABLE_HTTP_STATUSES.has(res.status) && attempt < maxAttempts) {
            options?.onRetry?.(attempt, maxAttempts);
            await delay(attempt * 500);
            continue;
          }
          throw new SolaceApiClientError(
            'Solace AI cycle hit a temporary gateway hiccup. Tap Retry to continue.',
            res.status || 502,
            'GATEWAY_NON_JSON'
          );
        }
      }

      if (!res.ok) {
        const errCode = typeof parsed.code === 'string' ? parsed.code : undefined;
        const errMessage =
          typeof parsed.error === 'string' && parsed.error.trim().length > 0
            ? parsed.error
            : 'Solace AI is rotating to a fresh cycle slot.';

        if (
          RETRYABLE_HTTP_STATUSES.has(res.status) &&
          errCode !== 'GEMINI_API_KEY_MISSING' &&
          attempt < maxAttempts
        ) {
          options?.onRetry?.(attempt, maxAttempts);
          await delay(attempt * 550);
          continue;
        }

        throw new SolaceApiClientError(errMessage, res.status, errCode);
      }

      return parsed as TResponse;
    } catch (err: unknown) {
      if (err instanceof SolaceApiClientError) {
        lastError = err;
        if (err.code === 'GEMINI_API_KEY_MISSING' || attempt >= maxAttempts) {
          throw err;
        }
      } else {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        lastError = new SolaceApiClientError(
          isAbort
            ? 'Connection took slightly longer than usual while rotating AI slots.'
            : 'Connection to the Solace AI server was interrupted.',
          0,
          isAbort ? 'TIMEOUT' : 'CONNECTION_INTERRUPTED'
        );
      }

      if (attempt < maxAttempts) {
        options?.onRetry?.(attempt, maxAttempts);
        await delay(attempt * 550);
      }
    } finally {
      window.clearTimeout(timer);
    }
  }

  throw (
    lastError ??
    new SolaceApiClientError(
      'Unable to complete the request after cycling through all AI channels.',
      503,
      'CYCLE_EXHAUSTED'
    )
  );
}

export async function fetchSolaceHealth(): Promise<HealthCycleResponse | null> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return null;
    const text = await res.text();
    return JSON.parse(text) as HealthCycleResponse;
  } catch {
    return null;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
