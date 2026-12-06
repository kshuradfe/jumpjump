/** Synthesised sound effects: no audio files, everything is built from oscillators and noise. */
export class Sfx {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private charge: { o: OscillatorNode; g: GainNode; lfo: OscillatorNode } | null = null;

  /** Must be called from a user gesture (click / pointerdown). */
  init() {
    if (this.ac) {
      void this.ac.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ac = new Ctor();
      this.master = this.ac.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ac.destination);
    } catch {
      this.ac = null;
    }
  }

  tone(type: OscillatorType, f0: number, f1: number, dur: number, vol = 0.2, delay = 0) {
    const ac = this.ac;
    if (!ac || !this.master) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  noise(dur: number, vol: number, freq: number, type: BiquadFilterType = 'lowpass') {
    const ac = this.ac;
    if (!ac || !this.master) return;
    const n = Math.floor(ac.sampleRate * dur);
    const b = ac.createBuffer(1, n, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const s = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    s.buffer = b;
    f.type = type;
    f.frequency.value = freq;
    g.gain.value = vol;
    s.connect(f).connect(g).connect(this.master);
    s.start();
  }

  /** Rising, trembling tone while the player holds. */
  chargeStart(duration: number) {
    const ac = this.ac;
    if (!ac || !this.master) return;
    this.chargeStop();
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    const lfo = ac.createOscillator();
    const lg = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(720, t + duration);
    lfo.frequency.setValueAtTime(7, t);
    lfo.frequency.linearRampToValueAtTime(24, t + duration);
    lg.gain.value = 0.03;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.1);
    lfo.connect(lg).connect(g.gain);
    o.connect(g).connect(this.master);
    o.start(t);
    lfo.start(t);
    this.charge = { o, g, lfo };
  }

  chargeStop() {
    if (!this.charge || !this.ac) return;
    const t = this.ac.currentTime;
    const { o, g, lfo } = this.charge;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.05, t);
    g.gain.linearRampToValueAtTime(0, t + 0.05);
    o.stop(t + 0.06);
    lfo.stop(t + 0.06);
    this.charge = null;
  }

  dispose() {
    this.chargeStop();
    void this.ac?.close();
    this.ac = null;
  }
}

export const buzz = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
};
