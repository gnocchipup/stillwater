function createMaster(context: BaseAudioContext, volume: number) {
  const master = context.createGain();
  master.gain.value = volume;
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -22;
  compressor.knee.value = 16;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.18;
  master.connect(compressor);
  compressor.connect(context.destination);
  return master;
}

function playBubble(context: BaseAudioContext, master: GainNode, now: number, pan: number, size: number, gainScale: number) {
  const duration = 0.07 + size * 0.11 + Math.random() * 0.035;
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const panner = context.createStereoPanner();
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
  panner.connect(master);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.015);
  oscillator.onended = () => {
    oscillator.disconnect();
    envelope.disconnect();
    panner.disconnect();
  };
}

class BubbleSequence {
  remaining = 0;
  private clusterPan = 0;

  // Schedule one tone and return the delay to the next one.
  schedule(context: BaseAudioContext, master: GainNode, now: number): number {
    if (this.remaining > 0) {
      this.remaining -= 1;
      playBubble(context, master, now, this.clusterPan + (Math.random() - 0.5) * 0.14, Math.random(), 0.45 + Math.random() * 0.4);
      return this.remaining === 0 ? 1.8 + Math.random() * 4.8 : 0.1 + Math.random() * 0.22;
    } else {
      this.clusterPan = Math.random() * 1.7 - 0.85;
      playBubble(context, master, now, this.clusterPan, Math.random(), 0.55 + Math.random() * 0.45);
      if (Math.random() < 0.27) {
        this.remaining = 1 + Math.floor(Math.random() * 3);
        return 0.12 + Math.random() * 0.25;
      } else {
        return 1.6 + Math.random() * 5.4;
      }
    }
  }
}

export const SAMPLE_RATE = 48_000;

// Split only in quiet gaps so an oscillator's tail never gets cut by a block boundary.
export async function* bubbleTrack(seconds: number, volume: number) {
  const sequence = new BubbleSequence();
  let next = 0.35 + Math.random() * 1.2;
  let start = 0;
  while (start < seconds) {
    const capacity = Math.min(8, seconds - start);
    const context = new OfflineAudioContext(2, capacity * SAMPLE_RATE, SAMPLE_RATE);
    const master = createMaster(context, volume);
    // Extend a four-second block when a cluster straddles its end.
    let end = Math.min(start + 4, seconds);
    while (next < end && next < seconds - 0.3) {
      const delay = sequence.schedule(context, master, next - start);
      end = Math.min(seconds, Math.max(end, Math.ceil(next + 0.3)));
      next += delay;
    }
    const rendered = await context.startRendering();
    const length = (end - start) * SAMPLE_RATE;
    const block = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: SAMPLE_RATE });
    for (let channel = 0; channel < 2; channel++) {
      block.copyToChannel(rendered.getChannelData(channel).subarray(0, length), channel);
    }
    yield block;
    start = end;
  }
}

export class BubbleAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled = false;
  private visible = true;
  private volume = 0.35;
  private nextBubble = 1.5;
  private readonly sequence = new BubbleSequence();

  private ensureContext(): void {
    if (this.context) return;
    const AudioContextClass = window.AudioContext;
    this.context = new AudioContextClass();
    this.master = createMaster(this.context, 0);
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

  update(dt: number): void {
    if (!this.enabled || !this.visible || !this.context || !this.master || this.context.state !== "running") return;
    this.nextBubble -= dt;
    if (this.nextBubble > 0) return;

    this.nextBubble = this.sequence.schedule(this.context, this.master, this.context.currentTime);
  }

  dispose(): void {
    this.enabled = false;
    if (this.context) void this.context.close();
    this.context = null;
    this.master = null;
  }
}
