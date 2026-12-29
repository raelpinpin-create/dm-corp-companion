// Free built-in Web Speech API dictation controller (zero API keys, zero servers)
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

export function isVoiceSupported() {
  return Boolean(SpeechRec);
}

export function createVoiceController({ onInterim, onFinal, onState, onError }) {
  let rec = null;
  let active = false;

  function stop() {
    active = false;
    if (rec) {
      try { rec.stop(); } catch { /* ignore */ }
      rec = null;
    }
    onState?.(false);
  }

  function start() {
    if (!SpeechRec) {
      onError?.("Voice dictation isn't supported in this browser — try Chrome, Edge, or Safari.");
      return;
    }
    if (active) { stop(); return; }
    rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (ev) => {
      let interim = "";
      let finals = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const t = res[0]?.transcript || "";
        if (res.isFinal) finals += t;
        else interim += t;
      }
      if (finals) onFinal?.(finals.trim());
      onInterim?.(interim.trim());
    };
    rec.onerror = (ev) => {
      if (ev.error === "no-speech") return;
      onError?.(ev.error === "not-allowed" ? "Microphone permission denied." : `Voice error: ${ev.error}`);
      stop();
    };
    rec.onend = () => {
      active = false;
      rec = null;
      onInterim?.("");
      onState?.(false);
    };
    try {
      active = true;
      onState?.(true);
      rec.start();
    } catch {
      stop();
      onError?.("Could not start microphone.");
    }
  }

  return { start, stop, toggle: start, isActive: () => active };
}
