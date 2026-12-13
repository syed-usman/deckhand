// Push-to-talk recorder: captures 16 kHz mono audio and hands it to the Whisper worker.

export class Voice {
  constructor({ model, language, onState, onLevel }) {
    this.model = model;
    this.language = language;
    this.onState = onState;   // ('loading', pct) | ('ready') | ('error', msg)
    this.onLevel = onLevel;   // 0..1 input level while recording
    this.worker = null;
    this.ready = false;
    this.pending = new Map();
    this.nextId = 1;
    this.stream = null;
    this.ctx = null;
    this.chunks = [];
    this.recording = false;
    this.files = new Map();
  }

  _ensureWorker() {
    if (this.worker) return;
    this.worker = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        this.files.set(data.file, data);
        let loaded = 0, total = 0;
        for (const f of this.files.values()) { loaded += f.loaded; total += f.total; }
        this.onState?.('loading', total ? Math.round((loaded / total) * 100) : 0);
      } else if (data.type === 'ready') {
        this.ready = true;
        this.onState?.('ready');
      } else if (data.type === 'result' || data.type === 'error') {
        const p = this.pending.get(data.id);
        if (data.type === 'error' && !p) this.onState?.('error', data.message);
        if (!p) return;
        this.pending.delete(data.id);
        if (data.type === 'result') { this.ready = true; this.onState?.('ready'); p.resolve(data.text); }
        else p.reject(new Error(data.message));
      }
    };
  }

  warmUp() {
    this._ensureWorker();
    if (!this.ready) this.worker.postMessage({ type: 'load', model: this.model });
  }

  async start() {
    if (this.recording) return;
    this.recording = true;
    this.chunks = [];
    try {
      this.stream ||= await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      this.recording = false;
      throw new Error('Microphone unavailable: ' + err.message);
    }
    this.ctx = new AudioContext({ sampleRate: 16000 });
    const src = this.ctx.createMediaStreamSource(this.stream);
    const node = this.ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      if (!this.recording) return;
      const data = e.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(data));
      let sum = 0;
      for (let i = 0; i < data.length; i += 8) sum += data[i] * data[i];
      this.onLevel?.(Math.min(1, Math.sqrt(sum / (data.length / 8)) * 6));
    };
    src.connect(node);
    node.connect(this.ctx.destination);
  }

  async stop() {
    if (!this.recording) return '';
    this.recording = false;
    await this.ctx?.close();
    this.ctx = null;
    this.onLevel?.(0);
    const length = this.chunks.reduce((n, c) => n + c.length, 0);
    if (length < 16000 * 0.3) return ''; // under 0.3 s: treat as an accidental tap
    const audio = new Float32Array(length);
    let off = 0;
    for (const c of this.chunks) { audio.set(c, off); off += c.length; }
    this.chunks = [];
    this._ensureWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'transcribe', id, audio, model: this.model, language: this.language }, [audio.buffer]);
    });
  }

  release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
