export class AtmosphericAudioEngine {
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private active = false;

  public isActive(): boolean {
    return this.active;
  }

  public setEnabled(enabled: boolean): void {
    this.active = enabled;
    try {
      if (enabled) {
        if (!this.audioCtx) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) return;

          this.audioCtx = new AudioCtx();
          this.masterGain = this.audioCtx.createGain();
          this.masterGain.gain.value = 0.0001;
          this.masterGain.connect(this.audioCtx.destination);

          // Deep sub-bass & ethereal fifth harmonic
          const freqs = [55, 82.41, 110, 164.81];
          freqs.forEach((f, idx) => {
            if (!this.audioCtx || !this.masterGain) return;
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();
            osc.type = idx === 0 ? 'sine' : 'triangle';
            osc.frequency.value = f;
            gain.gain.value = idx === 0 ? 0.14 : 0.04 / (idx + 1);
            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.start();
            this.oscillators.push(osc);
          });
        }

        if (this.audioCtx.state === 'suspended') {
          void this.audioCtx.resume();
        }
        if (this.masterGain) {
          const now = this.audioCtx.currentTime;
          this.masterGain.gain.cancelScheduledValues(now);
          this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
          this.masterGain.gain.exponentialRampToValueAtTime(0.28, now + 1.2);
        }
      } else if (this.audioCtx && this.masterGain) {
        const now = this.audioCtx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      }
    } catch {
      // Ignore Web Audio autoplay restrictions or unsupported contexts
    }
  }

  public playWarpPulse(): void {
    if (!this.active || !this.audioCtx || !this.masterGain) return;
    try {
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.45);
      osc.frequency.exponentialRampToValueAtTime(73.42, now + 0.9);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.92);
    } catch {
      // Ignore audio pulse errors
    }
  }

  public dispose(): void {
    try {
      this.oscillators.forEach((osc) => {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // Ignore already stopped oscillators
        }
      });
      this.oscillators = [];
      if (this.audioCtx) {
        void this.audioCtx.close();
        this.audioCtx = null;
      }
      this.masterGain = null;
    } catch {
      // Ignore cleanup errors
    }
  }
}
