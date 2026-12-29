// Hybrid Live-Typing + Auto-Filtered Voice Dictation Controller
// Tier 1: Native Web Speech API (prefers Chrome 139+ on-device processLocally)
// Tier 2: Lazy-loaded On-Device AI (Transformers.js + Xenova/whisper-tiny.en) for Electron/Brave/network-blocked browsers
const win = typeof window !== "undefined" ? window : null;
const nav = typeof navigator !== "undefined" ? navigator : null;
const SpeechRec = win ? (win.SpeechRecognition || win.webkitSpeechRecognition || null) : null;

const TRANSFORMERS_CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3";
const WHISPER_MODEL = "onnx-community/whisper-tiny.en";
const TARGET_RATE = 16000;
const RMS_THRESHOLD = 0.0025;
const SILENCE_COMMIT_MS = 1500;
const MAX_UTTERANCE_SEC = 18;
const TRANSCRIBE_INTERVAL_MS = 1500;

let localPipelinePromise = null;
let webSpeechBlocked = false;
let localPackAvailable = false;

// Pre-probe Chrome 139+ on-device speech pack outside click handlers so r.start() stays synchronous!
if (SpeechRec && typeof SpeechRec.available === "function") {
  Promise.resolve()
    .then(() => SpeechRec.available({ langs: ["en-US"], processLocally: true }))
    .then((status) => { if (status === "available") localPackAvailable = true; })
    .catch(() => {});
}

export function cleanDictation(raw, { isFinal = false, filterEnabled = true } = {}) {
  if (!raw) return "";
  let s = String(raw);

  // Always strip ASR/Whisper non-speech markers and special tokens
  s = s.replace(/<\|[^|]*\|>/g, " ");
  s = s.replace(/\[(?:blank_audio|inaudible|music|applause|laughter|silence|noise|cough|sigh)\]/gi, " ");
  s = s.replace(/\((?:music|silence|applause|laughter|inaudible|blank audio)\)/gi, " ");

  if (!filterEnabled) {
    return s.replace(/[ \t]{2,}/g, " ").replace(/ *\n */g, "\n").trim();
  }

  // Safe spoken punctuation (deliberately avoids "period" because of school periods!)
  s = s.replace(/\b(?:new line|newline)\b/gi, "\n");
  s = s.replace(/\bquestion mark\b/gi, "?");
  s = s.replace(/\bexclamation (?:mark|point)\b/gi, "!");
  s = s.replace(/\bfull stop\b/gi, ".");
  s = s.replace(/\bcomma\b/gi, ",");

  // Strip filler disfluencies (preserves meaningful verbs like "I like")
  s = s.replace(/\b(?:u+m+|u+h+m*|e+r+m*|h+m+m+|a+h+h*)\b[,.]?/gi, " ");
  s = s.replace(/,\s*(?:you know|i mean|kind of like|sort of like)\s*,/gi, " ");
  s = s.replace(/(?:^|[\s,])(?:you know|i mean|kind of like|sort of like)(?=[,\s.!?]|$)/gi, " ");

  // Collapse immediate repeated stutter words (run twice for triple stutters)
  s = s.replace(/\b([a-zA-Z']{2,})(?:\s+\1)+\b/gi, "$1");
  s = s.replace(/\b([a-zA-Z']{2,})(?:\s+\1)+\b/gi, "$1");
  // Collapse single-letter "I I" stutter too
  s = s.replace(/\b(i)(?:\s+i)+\b/gi, "I");

  // Normalize whitespace & punctuation spacing
  s = s.replace(/[ \t]{2,}/g, " ");
  s = s.replace(/[ \t]+\n[ \t]*/g, "\n");
  s = s.replace(/\n[ \t]+/g, "\n");
  s = s.replace(/[ \t]+([,.?!;:])/g, "$1");
  s = s.replace(/,,+/g, ",");
  s = s.replace(/,\./g, ".");
  s = s.replace(/\.\.(?!\.)/g, ".");
  s = s.replace(/([,.?!;:])(?=[A-Za-z])/g, "$1 ");
  s = s.replace(/^[,;:\s]+/, "");
  s = s.trim();

  if (!s) return "";

  // Capitalize standalone pronoun I and contractions
  s = s.replace(/\bi\b/g, "I");
  s = s.replace(/\bi'(m|ll|ve|d)\b/gi, "I'$1");

  // Capitalize first letter of string and after sentence end / newline
  s = s.replace(/(^|[.!?]\s+|\n)([a-z])/g, (_, pre, ch) => `${pre}${ch.toUpperCase()}`);

  // Clean trailing comma before finalizing
  if (isFinal) {
    s = s.replace(/[,;:]\s*$/, "");
    const words = s.split(/\s+/).filter(Boolean);
    if (words.length >= 4 && /[A-Za-z0-9]$/.test(s)) {
      s = `${s}.`;
    }
  }
  return s;
}

export function isVoiceSupported() {
  return Boolean(SpeechRec || nav?.mediaDevices?.getUserMedia);
}

function resampleTo16k(input, srcRate) {
  if (!input || !input.length) return new Float32Array(0);
  if (srcRate === TARGET_RATE) return input;
  const ratio = srcRate / TARGET_RATE;
  const outLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] || 0;
    const b = idx + 1 < input.length ? input[idx + 1] : a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

function mergeChunks(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function computeRms(chunk) {
  let sum = 0;
  for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
  return Math.sqrt(sum / Math.max(1, chunk.length));
}

async function loadLocalPipeline(onProgress) {
  if (localPipelinePromise) return localPipelinePromise;
  localPipelinePromise = (async () => {
    const { env, pipeline } = await import(TRANSFORMERS_CDN);
    if (env) env.allowLocalModels = false;
    const hasGpu = Boolean(nav?.gpu);
    const makeOpts = (device, dtype) => ({
      device,
      dtype,
      progress_callback: (info) => {
        if (info?.status === "progress" && typeof info.progress === "number") {
          onProgress?.(Math.round(info.progress));
        }
      },
    });
    if (hasGpu) {
      try {
        return await pipeline(
          "automatic-speech-recognition",
          WHISPER_MODEL,
          makeOpts("webgpu", { encoder_model: "fp32", decoder_model_merged: "q4" })
        );
      } catch (gpuErr) {
        console.warn("[voice] WebGPU init failed, falling back to WASM:", gpuErr);
      }
    }
    return await pipeline(
      "automatic-speech-recognition",
      WHISPER_MODEL,
      makeOpts("wasm", { encoder_model: "q8", decoder_model_merged: "q8" })
    );
  })();
  try {
    return await localPipelinePromise;
  } catch (err) {
    localPipelinePromise = null;
    throw err;
  }
}

export function createVoiceController({ getPrefs, onTranscript, onState, onLevel, onError }) {
  let active = false;
  let mode = "idle"; // idle | web-local | web-cloud | loading | whisper-local
  let rec = null;
  let restartTimer = null;
  let restartTimes = [];
  let committedParts = [];
  let lastInterim = "";

  // Tier 2 audio resources
  let mediaStream = null;
  let audioCtx = null;
  let audioNode = null;
  let sourceNode = null;
  let silentGain = null;
  let workletUrl = null;
  let loopTimer = null;
  let busy = false;
  let utteranceChunks = [];
  let hasNewSpeech = false;
  let lastSpeechAt = 0;
  let utteranceStartedAt = 0;
  let activeTranscriber = null;
  let lastLevelAt = 0;
  let reportedInferErr = false;

  function emitLevel(lvl) {
    onLevel?.(Math.max(0, Math.min(1, Number(lvl) || 0)));
  }

  function prewarmAudioCtx() {
    const AudioCtx = win?.AudioContext || win?.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtx || audioCtx.state === "closed") {
      try { audioCtx = new AudioCtx(); } catch { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function emitState(nextActive, statusText, engine) {
    mode = nextActive ? engine : "idle";
    onState?.({ active: nextActive, statusText: statusText || "", engine: mode });
  }

  function emitTranscript(interim, isFinal) {
    onTranscript?.({
      committed: committedParts.join(" ").trim(),
      interim: String(interim || "").trim(),
      isFinal: Boolean(isFinal),
    });
  }

  function cleanupWebSpeech() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { rec.abort(); } catch { /* ignore */ }
      rec = null;
    }
  }

  function cleanupLocalAudio() {
    if (loopTimer) {
      clearInterval(loopTimer);
      loopTimer = null;
    }
    if (audioNode) {
      try { audioNode.disconnect(); } catch { /* ignore */ }
      if ("port" in audioNode) audioNode.port.onmessage = null;
      audioNode.onaudioprocess = null;
      audioNode = null;
    }
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch { /* ignore */ }
      sourceNode = null;
    }
    if (silentGain) {
      try { silentGain.disconnect(); } catch { /* ignore */ }
      silentGain = null;
    }
    if (mediaStream) {
      for (const tr of mediaStream.getTracks()) {
        try { tr.stop(); } catch { /* ignore */ }
      }
      mediaStream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch { /* ignore */ }
      audioCtx = null;
    }
    if (workletUrl) {
      try { URL.revokeObjectURL(workletUrl); } catch { /* ignore */ }
      workletUrl = null;
    }
    emitLevel(0);
  }

  function stop() {
    if (!active && !rec && !mediaStream) return;
    active = false;
    if (lastInterim) {
      committedParts.push(lastInterim);
      lastInterim = "";
    }
    cleanupWebSpeech();
    if (mediaStream && utteranceChunks.length && hasNewSpeech && activeTranscriber) {
      const chunksSnap = utteranceChunks;
      const rateSnap = audioCtx?.sampleRate || 48000;
      utteranceChunks = [];
      hasNewSpeech = false;
      cleanupLocalAudio();
      activeTranscriber(resampleTo16k(mergeChunks(chunksSnap), rateSnap))
        .then((out) => {
          const text = String(out?.text || "").trim();
          if (text) committedParts.push(text);
        })
        .catch(() => {})
        .finally(() => {
          emitTranscript("", true);
          emitState(false, "", "idle");
        });
      emitState(false, "", "idle");
      return;
    }
    cleanupLocalAudio();
    emitTranscript("", true);
    emitState(false, "", "idle");
  }

  async function startLocalAi(reasonNote = "") {
    if (!nav?.mediaDevices?.getUserMedia) {
      active = false;
      emitState(false, "", "idle");
      onError?.("Microphone isn't available in this browser — open the link in Chrome, Edge, or your phone.");
      return;
    }

    // 1. Acquire mic FIRST so blocked webviews fail fast before downloading the model
    emitState(true, reasonNote || "Requesting microphone…", "loading");
    let stream;
    try {
      stream = await nav.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      active = false;
      emitState(false, "", "idle");
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        onError?.("Mic blocked in this preview window — allow microphone permission or open the live link in Chrome/Edge/phone!");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        onError?.("No microphone detected — connect a mic or try on your phone.");
      } else {
        onError?.(`Could not access microphone (${name || "error"}). Try opening in Chrome/Edge.`);
      }
      return;
    }

    if (!active) {
      for (const tr of stream.getTracks()) tr.stop();
      return;
    }

    mediaStream = stream;
    emitState(true, "Loading local AI voice (first time, cached)…", "loading");

    let transcriber;
    try {
      transcriber = await loadLocalPipeline((pct) => {
        if (active) {
          emitState(true, `Loading local AI voice (first time, cached)… ${pct}%`, "loading");
        }
      });
    } catch (loadErr) {
      console.warn("[voice] Local model load failed:", loadErr);
      cleanupLocalAudio();
      active = false;
      emitState(false, "", "idle");
      const reason = String(loadErr?.message || loadErr || "model error").slice(0, 120);
      onError?.(`On-device AI voice failed to load: ${reason}. Try regular Chrome/Edge/Safari.`);
      return;
    }

    if (!active) {
      cleanupLocalAudio();
      return;
    }

    activeTranscriber = transcriber;
    reportedInferErr = false;
    if (!audioCtx || audioCtx.state === "closed") prewarmAudioCtx();
    if (!audioCtx) {
      cleanupLocalAudio();
      active = false;
      emitState(false, "", "idle");
      onError?.("Web Audio API unavailable in this browser.");
      return;
    }

    try {
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => {});
      }
      sourceNode = audioCtx.createMediaStreamSource(mediaStream);
      // Route through a muted GainNode so Chromium keeps pulling frames without speaker echo
      silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;
      utteranceChunks = [];
      hasNewSpeech = false;
      lastSpeechAt = 0;
      utteranceStartedAt = 0;

      const onPcm = (chunk) => {
        if (!active || !chunk?.length) return;
        const now = Date.now();
        const rms = computeRms(chunk);
        if (now - lastLevelAt >= 120) {
          lastLevelAt = now;
          emitLevel(Math.min(1, rms * 18));
        }
        if (rms > RMS_THRESHOLD) {
          if (!utteranceChunks.length) utteranceStartedAt = now;
          lastSpeechAt = now;
          hasNewSpeech = true;
        }
        if (utteranceChunks.length > 0) {
          const maxSamples = (audioCtx?.sampleRate || 48000) * 25;
          let len = 0;
          for (const c of utteranceChunks) len += c.length;
          if (len < maxSamples) utteranceChunks.push(chunk);
        } else if (rms > RMS_THRESHOLD) {
          utteranceChunks.push(chunk);
        }
      };

      if (audioCtx.audioWorklet && typeof Blob !== "undefined") {
        try {
          const code = 'class PcmTap extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice());return true}}registerProcessor("pcm-tap",PcmTap);';
          workletUrl = URL.createObjectURL(new Blob([code], { type: "application/javascript" }));
          await audioCtx.audioWorklet.addModule(workletUrl);
          audioNode = new AudioWorkletNode(audioCtx, "pcm-tap");
          audioNode.port.onmessage = (ev) => onPcm(ev.data);
        } catch {
          audioNode = audioCtx.createScriptProcessor(4096, 1, 1);
          audioNode.onaudioprocess = (ev) => onPcm(new Float32Array(ev.inputBuffer.getChannelData(0)));
        }
      } else {
        audioNode = audioCtx.createScriptProcessor(4096, 1, 1);
        audioNode.onaudioprocess = (ev) => onPcm(new Float32Array(ev.inputBuffer.getChannelData(0)));
      }
      sourceNode.connect(audioNode);
      audioNode.connect(silentGain);
      silentGain.connect(audioCtx.destination);

      emitState(true, "On-Device AI · Live Typing", "whisper-local");

      loopTimer = setInterval(async () => {
        if (!active || busy || !utteranceChunks.length || !hasNewSpeech) return;
        const now = Date.now();
        const silentFor = now - lastSpeechAt;
        const durSec = (now - utteranceStartedAt) / 1000;
        const shouldCommit = silentFor >= SILENCE_COMMIT_MS || durSec >= MAX_UTTERANCE_SEC;
        busy = true;
        try {
          const snap = shouldCommit ? utteranceChunks : [...utteranceChunks];
          if (shouldCommit) {
            utteranceChunks = [];
            hasNewSpeech = false;
            utteranceStartedAt = 0;
          }
          const pcm = resampleTo16k(mergeChunks(snap), audioCtx?.sampleRate || 48000);
          const out = await transcriber(pcm);
          const text = String(out?.text || "").trim();
          if (!active) return;
          if (shouldCommit) {
            if (text) committedParts.push(text);
            lastInterim = "";
            emitTranscript("", true);
          } else {
            lastInterim = text;
            emitTranscript(text, false);
          }
        } catch (inferErr) {
          console.warn("[voice] Inference error:", inferErr);
          if (!reportedInferErr) {
            reportedInferErr = true;
            onError?.(`Voice AI error: ${String(inferErr?.message || "inference failed").slice(0, 100)}`);
          }
        } finally {
          busy = false;
        }
      }, TRANSCRIBE_INTERVAL_MS);
    } catch (capErr) {
      console.warn("[voice] Audio capture init error:", capErr);
      cleanupLocalAudio();
      active = false;
      emitState(false, "", "idle");
      onError?.("Could not initialize on-device audio capture.");
    }
  }

  function startWebSpeech() {
    let switchingToLocal = false;
    const useLocalPack = localPackAvailable;
    const engineTag = useLocalPack ? "web-local" : "web-cloud";
    const statusLabel = useLocalPack ? "Listening (On-Device) · Live Typing" : "Listening · Live Typing";

    const r = new SpeechRec();
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = true;
    if (useLocalPack) {
      try { r.processLocally = true; } catch { /* ignore */ }
    }
    rec = r;

    r.onsoundstart = () => { if (active) emitLevel(0.45); };
    r.onspeechstart = () => { if (active) emitLevel(0.75); };
    r.onspeechend = () => { if (active) emitLevel(0.12); };

    r.onresult = (ev) => {
      if (!active) return;
      emitLevel(0.65);
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const t = res[0]?.transcript || "";
        if (res.isFinal) {
          const clean = t.trim();
          if (clean) committedParts.push(clean);
        } else {
          interim += t;
        }
      }
      lastInterim = interim.trim();
      emitTranscript(lastInterim, false);
    };

    r.onerror = (ev) => {
      const code = ev?.error || "";
      if (code === "no-speech" || code === "aborted") return;
      if (code === "network" || code === "service-not-allowed") {
        // Electron / Antigravity / Brave without Google cloud STT key
        webSpeechBlocked = true;
        switchingToLocal = true;
        cleanupWebSpeech();
        if (active) {
          startLocalAi("Browser voice blocked — switching to On-Device AI…");
        }
        return;
      }
      if (code === "not-allowed") {
        active = false;
        cleanupWebSpeech();
        emitState(false, "", "idle");
        onError?.("Microphone permission denied — click Allow or open this link in Chrome/Edge/phone.");
        return;
      }
      if (code === "audio-capture") {
        active = false;
        cleanupWebSpeech();
        emitState(false, "", "idle");
        onError?.("No microphone available — check your mic settings.");
        return;
      }
      if (code === "language-not-supported") {
        switchingToLocal = true;
        cleanupWebSpeech();
        if (active) startLocalAi("Language pack missing — switching to On-Device AI…");
      }
    };

    r.onend = () => {
      if (switchingToLocal) return;
      if (lastInterim) {
        committedParts.push(lastInterim);
        lastInterim = "";
        emitTranscript("", false);
      }
      if (!active) {
        emitTranscript("", true);
        emitState(false, "", "idle");
        return;
      }
      // Browser auto-ended after a pause — silently restart with rate guard
      const now = Date.now();
      restartTimes = restartTimes.filter((t) => now - t < 60000);
      if (restartTimes.length >= 12) {
        active = false;
        cleanupWebSpeech();
        emitTranscript("", true);
        emitState(false, "", "idle");
        return;
      }
      restartTimes.push(now);
      restartTimer = setTimeout(() => {
        if (!active || switchingToLocal) return;
        try {
          r.start();
        } catch {
          active = false;
          cleanupWebSpeech();
          emitTranscript("", true);
          emitState(false, "", "idle");
        }
      }, 150);
    };

    try {
      emitState(true, statusLabel, engineTag);
      r.start();
    } catch {
      webSpeechBlocked = true;
      cleanupWebSpeech();
      if (active) startLocalAi("Switching to On-Device AI…");
    }
  }

  function start() {
    if (active) {
      stop();
      return;
    }
    if (!isVoiceSupported()) {
      onError?.("Voice dictation isn't supported in this browser — try Chrome, Edge, or Safari.");
      return;
    }
    active = true;
    committedParts = [];
    lastInterim = "";
    restartTimes = [];

    const prefs = getPrefs?.() || {};
    const preferLocal = prefs.engine === "local";
    // Always unlock AudioContext synchronously inside user click gesture so Tier 2 never hangs suspended!
    prewarmAudioCtx();
    if (preferLocal || !SpeechRec || webSpeechBlocked) {
      startLocalAi();
    } else {
      startWebSpeech();
    }
  }

  return {
    start,
    stop,
    toggle: start,
    isActive: () => active,
    getEngine: () => mode,
  };
}
