// Pure Web Audio API sound synthesizer — zero external audio files required

export type AmbientSoundType = 'white' | 'binaural-alpha' | 'binaural-theta' | 'rain' | 'brown';

class SolaceAudioEngine {
  private ctx: AudioContext | null = null;
  private activeNodes: AudioNode[] = [];
  private stoppables: Array<{ stop: () => void }> = [];
  private gainNode: GainNode | null = null;
  private dropletInterval: number | null = null;
  private currentType: AmbientSoundType | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public startAmbient(type: AmbientSoundType, volume = 0.35): void {
    this.stopAmbient();
    const ctx = this.ensureContext();
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(Math.max(0.02, volume), ctx.currentTime + 1.0);
    masterGain.connect(ctx.destination);
    this.gainNode = masterGain;
    this.currentType = type;

    if (type === 'binaural-alpha' || type === 'binaural-theta') {
      // True stereo binaural beat synthesis: Left 200Hz, Right 200Hz + beatFreq (10Hz Alpha or 6Hz Theta)
      const baseFreq = 200;
      const beatFreq = type === 'binaural-alpha' ? 10 : 6;

      const oscLeft = ctx.createOscillator();
      const oscRight = ctx.createOscillator();
      oscLeft.type = 'sine';
      oscRight.type = 'sine';
      oscLeft.frequency.setValueAtTime(baseFreq, ctx.currentTime);
      oscRight.frequency.setValueAtTime(baseFreq + beatFreq, ctx.currentTime);

      const panLeft = ctx.createStereoPanner();
      const panRight = ctx.createStereoPanner();
      panLeft.pan.setValueAtTime(-1, ctx.currentTime);
      panRight.pan.setValueAtTime(1, ctx.currentTime);

      const toneGain = ctx.createGain();
      toneGain.gain.setValueAtTime(0.28, ctx.currentTime);

      oscLeft.connect(panLeft);
      oscRight.connect(panRight);
      panLeft.connect(toneGain);
      panRight.connect(toneGain);
      toneGain.connect(masterGain);

      oscLeft.start();
      oscRight.start();
      this.stoppables.push(oscLeft, oscRight);
      this.activeNodes.push(oscLeft, oscRight, panLeft, panRight, toneGain);
      return;
    }

    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.25;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(4200, ctx.currentTime);

      source.connect(filter);
      filter.connect(masterGain);
      source.start();
      this.stoppables.push(source);
      this.activeNodes.push(source, filter);
    } else if (type === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(260, ctx.currentTime);

      source.connect(lowpass);
      lowpass.connect(masterGain);
      source.start();
      this.stoppables.push(source);
      this.activeNodes.push(source, lowpass);
    } else {
      // Warm Rain
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'lowpass';
      bandpass.frequency.setValueAtTime(1400, ctx.currentTime);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.14, ctx.currentTime);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(320, ctx.currentTime);
      lfo.connect(lfoGain);
      lfoGain.connect(bandpass.frequency);

      source.connect(bandpass);
      bandpass.connect(masterGain);
      source.start();
      lfo.start();
      this.stoppables.push(source, lfo);
      this.activeNodes.push(source, bandpass, lfo, lfoGain);

      this.dropletInterval = window.setInterval(() => {
        if (!this.ctx || !this.gainNode) return;
        const osc = this.ctx.createOscillator();
        const dropGain = this.ctx.createGain();
        const freq = 900 + Math.random() * 1400;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.55, this.ctx.currentTime + 0.07);
        dropGain.gain.setValueAtTime(0.015, this.ctx.currentTime);
        dropGain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.08);
        osc.connect(dropGain);
        dropGain.connect(this.gainNode);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.09);
      }, 420);
    }
  }

  public setVolume(volume: number): void {
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(Math.max(0.01, volume), this.ctx.currentTime, 0.1);
    }
  }

  public stopAmbient(): void {
    if (this.dropletInterval !== null) {
      clearInterval(this.dropletInterval);
      this.dropletInterval = null;
    }
    for (const s of this.stoppables) {
      try {
        s.stop();
      } catch {
        // Ignore already stopped nodes
      }
    }
    this.stoppables = [];
    this.activeNodes = [];
    this.gainNode = null;
    this.currentType = null;
  }

  public getActiveType(): AmbientSoundType | null {
    return this.currentType;
  }

  public playSoftChime(freq = 528): void {
    try {
      const ctx = this.ensureContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.95);
    } catch {
      // Safe no-op if audio blocked
    }
  }
}

export const solaceAudio = new SolaceAudioEngine();
