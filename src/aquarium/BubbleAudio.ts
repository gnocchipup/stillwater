export class BubbleAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = false;
  private visible = true;
  private volume = 0.35;
  private nextBubble = 1.5;
  private clusterRemaining = 0;
  private clusterPan = 0;

  private ensureContext(): void {
    if (this.context) return;
    const AudioContextClass = window.AudioContext;
    this.context = new AudioContextClass();
    this.master = this.context.createGain();
    this.master.gain.value = 0;
    const compressor = this.context.createDynamicsCompressor();
    compressor.threshold.value = -22;
    compressor.knee.value = 16;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.18;
    this.master.connect(compressor);
    compressor.connect(this.context.destination);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.ensureContext();
      if (this.visible) void this.context?.resume();
      this.nextBubble = 0.35 + Math.random() * 1.2;
    }
    if (this.master && this.context) {
      this.master.gain.cancelScheduledValues(this.context.currentTime);
      this.master.gain.setTargetAtTime(enabled ? this.volume : 0, this.context.currentTime, 0.06);
    }
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.master && this.context && this.enabled) {
      this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.05);
    }
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (!this.context) return;
    if (visible && this.enabled) void this.context.resume();
    else void this.context.suspend();
  }

  private playBubble(pan: number, size: number, gainScale: number): void {
    if (!this.context || !this.master || this.context.state !== "running") return;
    const now = this.context.currentTime;
    const duration = 0.07 + size * 0.11 + Math.random() * 0.035;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    const panner = this.context.createStereoPanner();
    const startFrequency = (190 + Math.random() * 280) / (0.75 + size * 0.45);
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(startFrequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(startFrequency * (1.65 + Math.random() * 0.65), now + duration);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime((0.07 + Math.random() * 0.08) * gainScale, now + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    panner.pan.value = pan;
    oscillator.connect(envelope);
    envelope.connect(panner);
    panner.connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.015);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
      panner.disconnect();
    };
  }

  update(dt: number): void {
    if (!this.enabled || !this.visible || !this.context || this.context.state !== "running") return;
    this.nextBubble -= dt;
    if (this.nextBubble > 0) return;

    if (this.clusterRemaining > 0) {
      this.clusterRemaining -= 1;
      this.playBubble(this.clusterPan + (Math.random() - 0.5) * 0.14, Math.random(), 0.45 + Math.random() * 0.4);
      this.nextBubble = 0.1 + Math.random() * 0.22;
      if (this.clusterRemaining === 0) this.nextBubble = 1.8 + Math.random() * 4.8;
    } else {
      this.clusterPan = Math.random() * 1.7 - 0.85;
      this.playBubble(this.clusterPan, Math.random(), 0.55 + Math.random() * 0.45);
      if (Math.random() < 0.27) {
        this.clusterRemaining = 1 + Math.floor(Math.random() * 3);
        this.nextBubble = 0.12 + Math.random() * 0.25;
      } else {
        this.nextBubble = 1.6 + Math.random() * 5.4;
      }
    }
  }

  dispose(): void {
    this.enabled = false;
    if (this.context) void this.context.close();
    this.context = null;
    this.master = null;
  }
}
