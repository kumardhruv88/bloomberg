/**
 * One live voice conversation with Gemini Live, straight from the browser.
 *
 *   mic ─► AudioWorklet (16 kHz PCM16, 100 ms chunks) ─► WebSocket ─► model
 *   model ─► 24 kHz PCM16 chunks ─► gap-free scheduled playback ─► speaker
 *   model ─► toolCall ─► POST /v1/voice/tool (KUBER data) ─► toolResponse
 *
 * The model's own voice activity detection handles turn-taking and barge-in: when the user talks
 * over it, the server sends `interrupted` and queued audio is dropped at once.
 */

import { createVoiceSession, runVoiceTool, type VoiceSession } from '@/lib/api/voice';
import type { ToolEvent } from './cards';
import { ABUSE_REPLY, isAbusive, safeCaption } from './guard';
import { base64ToFloat, INPUT_RATE, pcm16ToBase64, rateOf } from './pcm';

export type VoiceStatus =
  'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'ended' | 'error';

export interface Caption {
  id: number;
  role: 'user' | 'agent' | 'note';
  text: string;
  final: boolean;
}

export interface VoiceEvents {
  status: (status: VoiceStatus, detail?: string) => void;
  caption: (caption: Caption) => void;
  /** A tool call starting ('reading') and finishing, with its data, for the live cards. */
  tool: (event: ToolEvent) => void;
}

/** Calls are capped to protect the free quota; the user can start another. */
const MAX_SESSION_MS = 10 * 60 * 1000;

interface ServerMessage {
  setupComplete?: unknown;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data: string; mimeType?: string } }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls?: { id: string; name: string; args?: unknown }[] };
  toolCallCancellation?: { ids?: string[] };
  goAway?: { timeLeft?: string };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
}

let captionId = 1;

export class LiveVoice {
  private ws: WebSocket | null = null;
  private stream: MediaStream | null = null;
  private micCtx: AudioContext | null = null;
  private outCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private inBins: Uint8Array<ArrayBuffer> | null = null;
  private outBins: Uint8Array<ArrayBuffer> | null = null;
  private worklet: AudioWorkletNode | null = null;
  private sources = new Set<AudioBufferSourceNode>();
  private nextTime = 0;
  private ready = false;
  private stopping = false;
  private handle: string | null = null;
  private session: VoiceSession | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cancelled = new Set<string>();
  private user: Caption | null = null;
  private agent: Caption | null = null;
  /** Set when the user's turn breaks the rules: the model's reply to it is not played. */
  private muteReply = false;
  private turnDone = false;
  private inputLevel = 0;
  /** Reconnects since the last successful setup; stops a rejected session from looping. */
  private retries = 0;

  constructor(
    private readonly language: string,
    private readonly voice: string,
    private readonly on: VoiceEvents,
  ) {}

  /** Call from a click handler: browsers only allow audio after a user gesture. */
  async start(): Promise<void> {
    this.on.status('connecting');
    try {
      // Create both contexts inside the gesture, before any await.
      this.micCtx = new AudioContext();
      this.outCtx = new AudioContext({ sampleRate: 24_000 });
      this.analyser = this.outCtx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.75;
      this.analyser.connect(this.outCtx.destination);

      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      await this.micCtx.audioWorklet.addModule('/voice/mic-worklet.js');
      const source = this.micCtx.createMediaStreamSource(this.stream);
      this.micAnalyser = this.micCtx.createAnalyser();
      this.micAnalyser.fftSize = 256;
      this.micAnalyser.smoothingTimeConstant = 0.7;
      source.connect(this.micAnalyser);
      this.worklet = new AudioWorkletNode(this.micCtx, 'kuber-mic-capture');
      // A silent sink keeps the worklet in the rendering graph without echoing the mic.
      const sink = this.micCtx.createGain();
      sink.gain.value = 0;
      source.connect(this.worklet).connect(sink).connect(this.micCtx.destination);
      this.worklet.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; level: number }>) =>
        this.sendAudio(e.data.pcm, e.data.level);

      this.session = await createVoiceSession(this.language, this.voice);
      this.connect(this.session);
      this.timer = setTimeout(() => {
        this.note('Calls end after 10 minutes. Start another to keep going.');
        this.stop();
      }, MAX_SESSION_MS);
    } catch (err) {
      this.fail(describe(err));
    }
  }

  stop(): void {
    if (this.stopping) return;
    this.stopping = true;
    if (this.timer) clearTimeout(this.timer);
    try {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      }
    } catch {
      /* closing anyway */
    }
    this.ws?.close(1000, 'user ended the call');
    this.ws = null;
    this.flushPlayback();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.worklet?.port.close();
    void this.micCtx?.close().catch(() => undefined);
    void this.outCtx?.close().catch(() => undefined);
    this.finishCaptions();
    this.on.status('ended');
  }

  /** Typed input during a call, guarded like speech. */
  sendText(text: string): void {
    const t = text.trim();
    if (!t || !this.ready || !this.ws) return;
    this.caption('user', t, true);
    if (isAbusive(t)) {
      this.note(ABUSE_REPLY);
      return;
    }
    this.ws.send(JSON.stringify({ realtimeInput: { text: t } }));
    this.on.status('thinking');
  }

  /** Frequency bins (0..255) of the user's mic and KUBER's voice, for the waveform. */
  spectrum(): { input: Uint8Array | null; output: Uint8Array | null } {
    if (this.micAnalyser) {
      this.inBins ??= new Uint8Array(this.micAnalyser.frequencyBinCount);
      this.micAnalyser.getByteFrequencyData(this.inBins);
    }
    if (this.analyser) {
      this.outBins ??= new Uint8Array(this.analyser.frequencyBinCount);
      if (this.sources.size > 0) this.analyser.getByteFrequencyData(this.outBins);
      else this.outBins.fill(0);
    }
    return { input: this.inBins, output: this.outBins };
  }

  /** 0..1 levels for the on-screen indicator, polled by the UI each frame. */
  levels(): { input: number; output: number } {
    let output = 0;
    if (this.analyser && this.sources.size > 0) {
      const buf = new Float32Array(this.analyser.fftSize);
      this.analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      output = Math.sqrt(sum / buf.length);
    }
    return { input: this.inputLevel, output };
  }

  // ── connection ──────────────────────────────────────────────────────────────

  private connect(session: VoiceSession): void {
    const ws = new WebSocket(`${session.ws_url}?access_token=${encodeURIComponent(session.token)}`);
    this.ws = ws;
    this.ready = false;
    ws.onopen = () => {
      // The token already locks model, instructions and tools; this only names the model and,
      // after a reconnect, the session to resume.
      const setup: Record<string, unknown> = { model: `models/${session.model}` };
      if (this.handle) setup.sessionResumption = { handle: this.handle };
      ws.send(JSON.stringify({ setup }));
    };
    ws.onmessage = (e: MessageEvent<string | Blob>) => {
      void (typeof e.data === 'string' ? Promise.resolve(e.data) : e.data.text()).then((raw) => {
        try {
          this.onMessage(JSON.parse(raw) as ServerMessage);
        } catch {
          /* ignore malformed frames */
        }
      });
    };
    ws.onclose = (e) => {
      if (this.ws !== ws || this.stopping) return;
      this.ready = false;
      if (this.handle && this.retries < 2) {
        this.retries += 1;
        void this.reconnect();
      } else {
        this.fail(closeReason(e.code, e.reason));
      }
    };
  }

  /** The server rotates connections (goAway, ~10 min): resume the same conversation. */
  private async reconnect(): Promise<void> {
    try {
      this.session = await createVoiceSession(this.language, this.voice);
      if (!this.stopping) this.connect(this.session);
    } catch (err) {
      this.fail(describe(err));
    }
  }

  private onMessage(msg: ServerMessage): void {
    if (msg.setupComplete !== undefined) {
      this.ready = true;
      this.retries = 0;
      this.on.status('listening');
      return;
    }
    if (msg.sessionResumptionUpdate?.resumable && msg.sessionResumptionUpdate.newHandle) {
      this.handle = msg.sessionResumptionUpdate.newHandle;
    }
    if (msg.goAway) {
      const old = this.ws;
      void this.reconnect().then(() => old?.close(1000, 'rotated'));
      return;
    }
    if (msg.toolCall?.functionCalls?.length) {
      void this.runTools(msg.toolCall.functionCalls);
      return;
    }
    if (msg.toolCallCancellation?.ids) {
      msg.toolCallCancellation.ids.forEach((id) => this.cancelled.add(id));
      return;
    }
    const sc = msg.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      // Barge-in: the user spoke over the reply.
      this.flushPlayback();
      this.agent = this.closeCaption(this.agent);
      this.on.status('listening');
    }
    if (sc.inputTranscription?.text) this.onUserSpeech(sc.inputTranscription.text);
    if (sc.outputTranscription?.text && !this.muteReply) {
      this.user = this.closeCaption(this.user);
      this.agent = this.appendCaption(this.agent, 'agent', sc.outputTranscription.text);
    }
    for (const part of sc.modelTurn?.parts ?? []) {
      if (part.inlineData && !this.muteReply) {
        this.play(part.inlineData.data, rateOf(part.inlineData.mimeType));
      }
    }
    if (sc.turnComplete) {
      this.user = this.closeCaption(this.user);
      this.agent = this.closeCaption(this.agent);
      this.muteReply = false;
      this.turnDone = true;
      if (this.sources.size === 0) this.on.status('listening');
    }
  }

  private onUserSpeech(text: string): void {
    this.user = this.appendCaption(this.user, 'user', text);
    this.turnDone = false;
    this.on.status('thinking');
    if (!this.muteReply && isAbusive(this.user.text)) {
      this.muteReply = true;
      this.flushPlayback();
      this.agent = null;
      this.note(ABUSE_REPLY);
    }
  }

  private async runTools(calls: { id: string; name: string; args?: unknown }[]): Promise<void> {
    this.on.status('thinking');
    const responses = await Promise.all(
      calls.map(async (c) => {
        const args = (c.args && typeof c.args === 'object' ? c.args : {}) as Record<
          string,
          unknown
        >;
        this.on.tool({ id: c.id, name: c.name, args, phase: 'reading' });
        try {
          const out = await runVoiceTool(c.name, args);
          this.on.tool({
            id: c.id,
            name: c.name,
            args,
            phase: out.error ? 'error' : 'done',
            label: out.label,
            source: out.source,
            asOf: out.as_of,
            result: out.result,
            error: out.error,
          });
          return {
            id: c.id,
            name: c.name,
            response: out.error ? { error: out.error } : { result: out },
          };
        } catch {
          const error = 'KUBER data is unavailable right now';
          this.on.tool({ id: c.id, name: c.name, args, phase: 'error', error });
          return { id: c.id, name: c.name, response: { error } };
        }
      }),
    );
    const live = responses.filter((r) => !this.cancelled.has(r.id));
    if (live.length && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ toolResponse: { functionResponses: live } }));
    }
  }

  // ── audio ───────────────────────────────────────────────────────────────────

  private sendAudio(pcm: ArrayBuffer, level: number): void {
    this.inputLevel = level;
    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            data: pcm16ToBase64(new Int16Array(pcm)),
            mimeType: `audio/pcm;rate=${INPUT_RATE}`,
          },
        },
      }),
    );
  }

  private play(b64: string, rate: number): void {
    const ctx = this.outCtx;
    if (!ctx || !this.analyser) return;
    const samples = base64ToFloat(b64);
    if (samples.length === 0) return;
    const buffer = ctx.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.analyser);
    // Queue chunks back to back so speech has no gaps or overlaps.
    this.nextTime = Math.max(this.nextTime, ctx.currentTime + 0.02);
    src.start(this.nextTime);
    this.nextTime += buffer.duration;
    this.sources.add(src);
    this.on.status('speaking');
    src.onended = () => {
      this.sources.delete(src);
      if (this.sources.size === 0 && this.turnDone && !this.stopping) this.on.status('listening');
    };
  }

  private flushPlayback(): void {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources.clear();
    this.nextTime = 0;
  }

  // ── captions ────────────────────────────────────────────────────────────────

  private appendCaption(current: Caption | null, role: Caption['role'], text: string): Caption {
    const c = current ?? { id: captionId++, role, text: '', final: false };
    c.text = safeCaption((c.text + text).replace(/\s+/g, ' ').trimStart());
    this.on.caption({ ...c });
    return c;
  }

  private closeCaption(c: Caption | null): null {
    if (c && c.text.trim()) this.on.caption({ ...c, text: c.text.trim(), final: true });
    return null;
  }

  private caption(role: Caption['role'], text: string, final: boolean): void {
    this.on.caption({ id: captionId++, role, text: safeCaption(text), final });
  }

  private note(text: string): void {
    this.caption('note', text, true);
  }

  private finishCaptions(): void {
    this.user = this.closeCaption(this.user);
    this.agent = this.closeCaption(this.agent);
  }

  private fail(message: string): void {
    if (this.stopping) return;
    this.on.status('error', message);
    this.stop();
    this.on.status('error', message);
  }
}

function describe(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError')
      return 'Microphone access was blocked. Allow it in the browser’s site settings, then try again.';
    if (err.name === 'NotFoundError') return 'No microphone was found. Connect one and try again.';
  }
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as { status: number }).status;
    if (status === 503) return 'Voice is not set up on this server (GEMINI_API_KEY is missing).';
    if (status === 429) return 'Too many calls in a minute. Wait a moment and try again.';
    if (status === 502) return 'The voice model is busy right now. Try again in a minute.';
  }
  return 'Could not start the call. Check your connection and try again.';
}

function closeReason(code: number, reason: string): string {
  if (code === 1008) return 'The call ended after a period of silence.';
  if (reason) return `The call ended: ${reason}`;
  return 'The call dropped. Start it again to continue.';
}

export function voiceSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof WebSocket !== 'undefined'
  );
}
