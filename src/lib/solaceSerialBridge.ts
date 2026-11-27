export type SolaceSerialCommand =
  | 'STATE:CALM'
  | 'STATE:NUDGE'
  | 'STATE:ALLY_PING'
  | 'STATE:WELFARE_ALERT';

export interface SerialBridgeSnapshot {
  supported: boolean;
  connected: boolean;
  portLabel: string;
  lastCommand: SolaceSerialCommand | null;
  lastSentAtIso: string | null;
  transportNote: string;
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

const SERIAL_HISTORY_KEY = 'solace_web_serial_bridge_v1';

class SolaceWebSerialBridge {
  private port: SerialPortLike | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private listeners = new Set<(snap: SerialBridgeSnapshot) => void>();
  private snapshot: SerialBridgeSnapshot = {
    supported: typeof navigator !== 'undefined' && 'serial' in navigator,
    connected: false,
    portLabel: 'No USB Solace Bot paired',
    lastCommand: null,
    lastSentAtIso: null,
    transportNote: 'Ready to connect Solace Bot over Web Serial (115200 baud).',
  };

  constructor() {
    this.hydrateLastCommand();
  }

  private hydrateLastCommand() {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(SERIAL_HISTORY_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SerialBridgeSnapshot>;
      if (parsed.lastCommand) {
        this.snapshot = {
          ...this.snapshot,
          lastCommand: parsed.lastCommand,
          lastSentAtIso: parsed.lastSentAtIso ?? null,
        };
      }
    } catch {
      // ignore invalid stored state
    }
  }

  private persistLastCommand() {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        SERIAL_HISTORY_KEY,
        JSON.stringify({
          lastCommand: this.snapshot.lastCommand,
          lastSentAtIso: this.snapshot.lastSentAtIso,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  private emit() {
    for (const cb of this.listeners) {
      cb({ ...this.snapshot });
    }
  }

  public getSnapshot(): SerialBridgeSnapshot {
    return { ...this.snapshot };
  }

  public subscribe(cb: (snap: SerialBridgeSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.getSnapshot());
    return () => {
      this.listeners.delete(cb);
    };
  }

  public async connect(): Promise<SerialBridgeSnapshot> {
    if (typeof navigator === 'undefined' || !('serial' in navigator)) {
      this.snapshot = {
        ...this.snapshot,
        supported: false,
        connected: false,
        transportNote: 'Web Serial is unavailable in this browser; LED state cues run in on-screen preview.',
      };
      this.emit();
      return this.getSnapshot();
    }

    try {
      const serialNav = navigator as Navigator & {
        serial: {
          requestPort: () => Promise<SerialPortLike>;
        };
      };
      const selectedPort = await serialNav.serial.requestPort();
      await selectedPort.open({ baudRate: 115200 });
      this.port = selectedPort;
      this.writer = selectedPort.writable ? selectedPort.writable.getWriter() : null;
      const info = selectedPort.getInfo?.();
      const label = info?.usbVendorId
        ? `Solace Bot USB (${info.usbVendorId.toString(16).toUpperCase()})`
        : 'Solace Bot USB (115200 baud)';

      this.snapshot = {
        ...this.snapshot,
        supported: true,
        connected: true,
        portLabel: label,
        transportNote: `Connected to ${label}. Ready for STATE:NUDGE & STATE:CALM LED cues.`,
      };
      this.emit();
      return this.getSnapshot();
    } catch {
      this.snapshot = {
        ...this.snapshot,
        connected: false,
        transportNote: 'Serial port selection canceled or busy. Commands stay synced locally.',
      };
      this.emit();
      return this.getSnapshot();
    }
  }

  public async disconnect(): Promise<void> {
    try {
      if (this.writer) {
        this.writer.releaseLock();
        this.writer = null;
      }
      if (this.port) {
        await this.port.close();
        this.port = null;
      }
    } catch {
      this.writer = null;
      this.port = null;
    }
    this.snapshot = {
      ...this.snapshot,
      connected: false,
      portLabel: 'No USB Solace Bot paired',
      transportNote: 'Disconnected from USB Solace Bot.',
    };
    this.emit();
  }

  public async sendCommand(command: SolaceSerialCommand): Promise<void> {
    const nowIso = new Date().toISOString();
    let sentOverUsb = false;

    if (this.writer) {
      try {
        const encoder = new TextEncoder();
        await this.writer.write(encoder.encode(`${command}\n`));
        sentOverUsb = true;
      } catch {
        sentOverUsb = false;
      }
    }

    this.snapshot = {
      ...this.snapshot,
      lastCommand: command,
      lastSentAtIso: nowIso,
      transportNote: sentOverUsb
        ? `Sent "${command}" over USB Web Serial to Solace Bot LED ring.`
        : command === 'STATE:NUDGE'
          ? 'Queued "STATE:NUDGE" for Solace Bot amber LED ring pulse (connect USB to drive hardware).'
          : `Queued "${command}" for Solace Bot LED ring.`,
    };
    this.persistLastCommand();
    this.emit();
  }
}

export const solaceSerialBridge = new SolaceWebSerialBridge();
