class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(freq: number, duration: number, type: OscillatorType, gainVal = 0.08, slideTo?: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playGather() {
    const jitter = 0.92 + Math.random() * 0.16;
    this.playTone(220 * jitter, 0.09, 'triangle', 0.09, 130 * jitter);
  }

  playSplash() {
    const jitter = 0.92 + Math.random() * 0.16;
    this.playTone(340 * jitter, 0.14, 'sine', 0.07, 520 * jitter);
  }

  playCraft() {
    this.playTone(310, 0.08, 'triangle', 0.08, 460);
    setTimeout(() => this.playTone(460, 0.12, 'triangle', 0.08, 620), 65);
  }

  playConsume() {
    this.playTone(420, 0.1, 'sine', 0.07, 560);
  }

  playChat() {
    this.playTone(580, 0.07, 'sine', 0.05, 680);
  }

  playWedding() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.28, 'sine', 0.08), i * 110);
    });
  }

  playError() {
    this.playTone(190, 0.14, 'sawtooth', 0.05, 140);
  }
}

export const soundEngine = new SoundEngine();
