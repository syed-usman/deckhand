// Speech-to-text worker: Whisper via Transformers.js, running on the Deck itself.
// Audio never leaves the device; only the model files are downloaded once and cached.
import { pipeline, env } from '/vendor/transformers/transformers.min.js';

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = '/vendor/transformers/';

let asr = null;
let loading = null;

async function load(model) {
  if (asr) return asr;
  loading ||= pipeline('automatic-speech-recognition', model, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p) => {
      if (p.status === 'progress' && p.total) postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total });
    },
  }).then((p) => { asr = p; return p; });
  return loading;
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'ping') {
      postMessage({ type: 'pong' });
    } else if (data.type === 'load') {
      await load(data.model);
      postMessage({ type: 'ready' });
    } else if (data.type === 'transcribe') {
      const p = await load(data.model);
      const opts = { chunk_length_s: 30 };
      // English-only models (*.en) take no language option; multilingual ones do.
      if (!data.model.endsWith('.en')) Object.assign(opts, { language: data.language, task: 'transcribe' });
      const out = await p(data.audio, opts);
      postMessage({ type: 'result', id: data.id, text: (out.text || '').trim() });
    }
  } catch (err) {
    postMessage({ type: 'error', id: data.id, message: String(err?.message || err) });
  }
};
