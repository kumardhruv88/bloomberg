/**
 * Microphone capture for the KUBER voice agent (AudioWorklet, runs off the main thread).
 * Downsamples the device rate (44.1/48 kHz) to 16 kHz, converts to 16-bit PCM and posts
 * ~100 ms chunks, plus an RMS level for the on-screen indicator.
 */
const TARGET_RATE = 16000;
const CHUNK = 1600; // 100 ms at 16 kHz

class MicCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / TARGET_RATE;
    this.pos = 0;
    this.buffer = new Int16Array(CHUNK);
    this.filled = 0;
    this.energy = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    // Walk the input at the downsampling ratio, interpolating between neighbours.
    while (this.pos < channel.length) {
      const left = Math.floor(this.pos);
      const right = Math.min(left + 1, channel.length - 1);
      const frac = this.pos - left;
      const s = Math.max(-1, Math.min(1, channel[left] * (1 - frac) + channel[right] * frac));
      this.energy += s * s;
      this.buffer[this.filled++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.filled === CHUNK) {
        const level = Math.sqrt(this.energy / CHUNK);
        this.port.postMessage({ pcm: this.buffer.buffer, level }, [this.buffer.buffer]);
        this.buffer = new Int16Array(CHUNK);
        this.filled = 0;
        this.energy = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= channel.length;
    return true;
  }
}

registerProcessor('kuber-mic-capture', MicCapture);
