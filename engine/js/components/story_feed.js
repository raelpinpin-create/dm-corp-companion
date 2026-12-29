// Primary Live Story Feed + In-UI Table Chat + Live-Typing Auto-Filtered Hybrid Voice
import { bandLabel, createDieSvg } from "../dice_2d6.js";
import { el, replace, richTextNodes } from "../dom_safe.js";
import { showToast } from "../store.js";
import { cleanDictation, createVoiceController, isVoiceSupported } from "../voice_input.js";

function renderFeedItem(msg, state) {
  if (!msg || typeof msg !== "object") return null;
  if (msg.kind === "system") {
    return el("div", { class: "feed-sys" }, el("span", { class: "pill mono" }, msg.text || ""));
  }
  if (msg.kind === "narration") {
    return el("article", { class: "story-card" },
      msg.scene_label ? el("div", { class: "story-scene mono" }, msg.scene_label) : null,
      el("div", { class: "story-prose" }, ...richTextNodes(msg.text || ""))
    );
  }
  if (msg.kind === "roll" && msg.roll) {
    const r = msg.roll;
    const oc = r.outcome === "fail" ? "on-fail" : r.outcome === "crit" ? "on-crit" : r.outcome === "success" ? "on-success" : "on-partial";
    return el("div", { class: "feed-roll" },
      el("div", { class: "feed-roll-dice" }, createDieSvg(r.dice?.[0] || 1, r.outcome), createDieSvg(r.dice?.[1] || 1, r.outcome)),
      el("div", { style: "display:grid;gap:.15rem;min-inline-size:0" },
        el("span", { class: "card-meta" }, `${r.source === "manual" ? "✋ Manual 2d6" : "🎲 Digital 2d6"} · ${msg.author_name || msg.author_id}`),
        el("strong", { style: "font-size:.86rem" }, r.label || msg.text || "2d6 Check"),
        el("span", { class: `band-cell ${oc}`, style: "justify-self:start;padding:.15rem .45rem" }, `${r.total} • ${bandLabel(r.outcome, r.dice?.[0] === 1 && r.dice?.[1] === 1, r.dice?.[0] === 6 && r.dice?.[1] === 6)}`)
      )
    );
  }
  const pcIds = Object.keys(state.publicState?.pcs || {});
  const isMe = msg.author_id === state.seat;
  const slotCls = pcIds.indexOf(msg.author_id) === 1 ? "player-b" : "player-a";
  return el("article", { class: `chat-bubble ${slotCls}${isMe ? " mine" : ""}` },
    el("div", { class: "chat-head" },
      el("strong", null, msg.author_name || msg.author_id),
      msg.tag === "ooc" ? el("span", { class: "pill" }, "OOC") : null,
      msg.status === "read_by_dm" ? el("span", { class: "card-meta mono" }, "✓ DM") : null
    ),
    el("div", { class: "story-prose" }, ...richTextNodes(msg.text || ""))
  );
}

// Persistent stage controller so live Firebase updates NEVER steal textarea focus or interrupt voice!
export function createStoryStageController({ onSend, onOpenDice, getVoicePrefs, onToggleFilter }) {
  const listEl = el("div", { class: "feed-list", role: "log", "aria-live": "polite", "aria-label": "Live story feed" });
  const telSlot = el("div", { class: "feed-tel-slot" });
  const jumpBtn = el("button", { type: "button", class: "btn jump-btn", hidden: true }, "↓ New Story Beat");
  const voiceStatusTxt = el("span", { class: "voice-status-txt" }, "Listening · Live Typing");
  const meterFill = el("span", { class: "voice-meter-fill" });
  const voiceMeter = el("span", { class: "voice-meter", "aria-hidden": "true" }, meterFill);
  const filterBtn = el("button", {
    type: "button",
    class: "chip voice-filter-btn",
    "aria-pressed": "true",
    title: "Automatically strip filler words, stutters, and fix punctuation while speaking",
  }, "Auto-Filter: ON");
  const voiceBar = el("div", { class: "voice-bar", role: "status", "aria-live": "polite", hidden: true },
    el("div", { class: "voice-pill" },
      el("span", { class: "voice-dot", "aria-hidden": "true" }),
      voiceMeter,
      voiceStatusTxt
    ),
    filterBtn
  );

  const textarea = el("textarea", {
    id: "story-input",
    rows: "2",
    maxlength: "2000",
    placeholder: "Type or dictate your action / dialogue... (Enter sends, Shift+Enter newline)",
    "aria-label": "Your action or dialogue",
  });

  let tagMode = "rp";
  let draftKey = "dmc_draft_default";
  let draftTimer = null;
  let lastCount = 0;
  let voiceBaseText = "";
  let lastSpoken = { committed: "", interim: "", isFinal: false };

  function autoGrowTextarea() {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
    textarea.scrollTop = textarea.scrollHeight;
  }

  function applyVoiceToTextarea({ committed, interim, isFinal }) {
    lastSpoken = { committed, interim, isFinal };
    const filterEnabled = getVoicePrefs?.().filter !== false;
    const rawSpoken = [committed, interim].filter(Boolean).join(" ");
    const cleaned = cleanDictation(rawSpoken, { isFinal, filterEnabled });
    const sep = voiceBaseText && cleaned ? (/\s$/.test(voiceBaseText) ? "" : " ") : "";
    textarea.value = `${voiceBaseText}${sep}${cleaned}`;
    autoGrowTextarea();
    localStorage.setItem(draftKey, textarea.value);
  }

  const syncFilterBtn = () => {
    const on = getVoicePrefs?.().filter !== false;
    filterBtn.setAttribute("aria-pressed", String(on));
    filterBtn.textContent = on ? "Auto-Filter: ON" : "Auto-Filter: OFF";
  };

  filterBtn.addEventListener("click", () => {
    onToggleFilter?.();
    syncFilterBtn();
    if (voice.isActive()) applyVoiceToTextarea(lastSpoken);
  });

  const rpBtn = el("button", { type: "button", class: "chip", "aria-pressed": "true" }, "RP");
  const oocBtn = el("button", { type: "button", class: "chip", "aria-pressed": "false" }, "OOC");
  const syncTag = () => {
    rpBtn.setAttribute("aria-pressed", String(tagMode === "rp"));
    oocBtn.setAttribute("aria-pressed", String(tagMode === "ooc"));
  };
  rpBtn.addEventListener("click", () => { tagMode = "rp"; syncTag(); });
  oocBtn.addEventListener("click", () => { tagMode = "ooc"; syncTag(); });

  const micBtn = el("button", {
    type: "button", class: "icon-btn mic-btn",
    "aria-label": isVoiceSupported() ? "Voice dictate" : "Voice dictation unavailable",
    title: isVoiceSupported() ? "Voice dictate action (live typing + auto-filter)" : "Use Chrome, Edge, or Safari for voice dictation",
    "aria-pressed": "false",
  }, "🎙️");

  const voice = createVoiceController({
    getPrefs: () => getVoicePrefs?.() || { engine: "auto", filter: true },
    onTranscript: (payload) => applyVoiceToTextarea(payload),
    onLevel: (lvl) => {
      meterFill.style.transform = `scaleX(${Math.max(0.08, Math.min(1, lvl)).toFixed(2)})`;
    },
    onState: ({ active, statusText }) => {
      micBtn.setAttribute("aria-pressed", String(active));
      micBtn.textContent = active ? "⏹" : "🎙️";
      micBtn.classList.toggle("is-listening", active);
      textarea.classList.toggle("is-dictating", active);
      voiceBar.hidden = !active;
      if (statusText) voiceStatusTxt.textContent = statusText;
      if (!active) {
        voiceStatusTxt.textContent = "";
        meterFill.style.transform = "scaleX(0.08)";
      }
    },
    onError: (msg) => showToast(msg, 4200),
  });

  micBtn.addEventListener("click", () => {
    if (!voice.isActive()) {
      voiceBaseText = textarea.value.trimEnd();
      lastSpoken = { committed: "", interim: "", isFinal: false };
      syncFilterBtn();
    }
    voice.toggle();
  });

  const diceBtn = el("button", { type: "button", class: "icon-btn", "aria-label": "Open 2d6 dice tray", title: "2d6 Dice (Digital or Manual)" }, "🎲");
  diceBtn.addEventListener("click", () => onOpenDice());

  const sendBtn = el("button", { type: "submit", class: "btn btn-primary send-btn" }, "Send");
  const form = el("form", { class: "composer" },
    voiceBar,
    el("div", { class: "composer-row" }, textarea, sendBtn),
    el("div", { class: "composer-bar" },
      el("div", { class: "chip-group" }, rpBtn, oocBtn),
      el("div", { class: "chip-group" }, micBtn, diceBtn),
      el("span", { class: "card-meta composer-hint" }, "After sending, nudge the DM in chat to push the next beat.")
    )
  );

  const watchNote = el("div", { class: "composer watch-note", hidden: true },
    el("span", { class: "muted", style: "font-size:.82rem" }, "Watch / Party View — read-only. Tap your name in the top bar to play or speak.")
  );

  textarea.addEventListener("input", (e) => {
    // If user manually edits while dictating, stop mic cleanly so their edits aren't overwritten
    if (e.isTrusted && voice.isActive()) voice.stop();
    autoGrowTextarea();
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => localStorage.setItem(draftKey, textarea.value), 250);
  });
  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && voice.isActive()) {
      e.preventDefault();
      voice.stop();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (e.isComposing || e.keyCode === 229) return;
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (voice.isActive()) voice.stop();
    const txt = textarea.value.trim();
    if (!txt) return;
    sendBtn.disabled = true;
    try {
      await onSend({ text: txt, tag: tagMode });
      textarea.value = "";
      textarea.style.height = "";
      voiceBaseText = "";
      localStorage.removeItem(draftKey);
    } catch (err) {
      showToast(err.message || "Could not send");
    } finally {
      sendBtn.disabled = false;
    }
  });

  listEl.addEventListener("scroll", () => {
    const gap = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight;
    if (gap < 80) jumpBtn.hidden = true;
  });
  jumpBtn.addEventListener("click", () => {
    listEl.scrollTo({ top: listEl.scrollHeight, behavior: "smooth" });
    jumpBtn.hidden = true;
  });

  const root = el("section", { class: "story-stage", "aria-label": "Live story feed" },
    listEl,
    jumpBtn,
    telSlot,
    form,
    watchNote
  );

  function update(state, telNode) {
    syncFilterBtn();
    const nextDraftKey = `dmc_draft_${state.config?.roomSlug || "demo"}_${state.seat || "party"}`;
    if (nextDraftKey !== draftKey) {
      draftKey = nextDraftKey;
      textarea.value = localStorage.getItem(draftKey) || "";
      autoGrowTextarea();
    }
    const isWatch = state.seat === "party";
    form.hidden = isWatch;
    watchNote.hidden = !isWatch;

    replace(telSlot, telNode || null);

    const msgs = Object.values(state.storyFeed || {})
      .filter((m) => m && typeof m === "object")
      .sort((a, b) => Number(a.created_at || 0) - Number(b.created_at || 0));
    const nearBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 120;
    const isNew = msgs.length > lastCount;
    lastCount = msgs.length;

    if (!msgs.length) {
      replace(listEl, el("div", { class: "feed-empty muted" }, "Waiting for the DM's opening scene…"));
    } else {
      replace(listEl, ...msgs.map((m) => renderFeedItem(m, state)));
    }
    if (isNew && (nearBottom || msgs.length <= 2)) {
      requestAnimationFrame(() => { listEl.scrollTop = listEl.scrollHeight; });
      jumpBtn.hidden = true;
    } else if (isNew && !nearBottom) {
      jumpBtn.hidden = false;
    }
  }

  return { root, update };
}
