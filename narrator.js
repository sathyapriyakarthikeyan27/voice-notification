globalThis.Narrator = {
  // Text generation goes through the local backend ONLY. Any API keys (Claude,
  // etc.) live server-side in the backend — never in this extension. With the
  // backend off, narration falls back to the bundled local personality lines.
  async generateRagMessage(event, context, settings) {
    if (!settings.ragEnabled || !settings.ragEndpoint) return null;
    try {
      const response = await fetch(`${settings.ragEndpoint.replace(/\/$/, "")}/narrate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event,
          language: settings.language || "en",
          personality: settings.personality || "coach",
          context
        })
      });
      if (!response.ok) return null;
      const data = await response.json();
      return data.text?.trim() || null;
    } catch {
      return null;
    }
  },

  async generateMessage(event, context, settings) {
    return this.generateRagMessage(event, context, settings);
  },

  async create(rule, payload, state, settings) {
    const personalityId = settings.personality || "coach";
    const personality =
      globalThis.Personalities?.[personalityId] || globalThis.Personalities?.coach;
    const context = buildContext(payload, state);
    const aiMessage = await this.generateMessage(payload.event, context, settings);
    const messages =
      personality?.messages[payload.event] || personality?.messages.overfocus || [];
    const template =
      aiMessage || messages[Math.floor(Math.random() * messages.length)] || payload.event;

    return {
      text: fillTemplate(template, payload),
      personality: personalityId,
      severity: rule.severity,
      event: payload.event,
      speechOptions: {
        rate: Number(settings.rate) || personality?.voice?.rate || 1,
        pitch: Number(settings.pitch) || personality?.voice?.pitch || 1,
        voiceName: settings.voiceName || "",
        language: settings.language || "en",
        // High-quality TTS is proxied by the backend so the voice API key never
        // touches the client. Off => browser speech synthesis.
        ttsViaBackend: Boolean(settings.ttsViaBackend && settings.ragEndpoint),
        backendEndpoint: settings.ragEndpoint || ""
      }
    };
  },

  // High-quality TTS via the backend proxy (content-script context only).
  async speakWithBackendTTS(text, options) {
    try {
      const response = await fetch(`${options.backendEndpoint.replace(/\/$/, "")}/tts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, language: options.language || "en" })
      });
      if (!response.ok) return false;

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      return new Promise((resolve) => {
        audio.onended = () => { URL.revokeObjectURL(url); resolve(true); };
        audio.onerror = () => { URL.revokeObjectURL(url); resolve(false); };
        audio.play().catch(() => resolve(false));
      });
    } catch {
      return false;
    }
  },

  // Primary speak entry point — content-script context only.
  async speak(text, options = {}) {
    if (options.ttsViaBackend && options.backendEndpoint) {
      const ok = await this.speakWithBackendTTS(text, options);
      if (ok) return true;
    }
    return this.speakBrowser(text, options);
  },

  speakBrowser(text, options = {}) {
    if (!globalThis.speechSynthesis || !globalThis.SpeechSynthesisUtterance) return false;

    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = clamp(Number(options.rate) || 1, 0.6, 1.6);
    utterance.pitch = clamp(Number(options.pitch) || 1, 0.5, 2);
    utterance.volume = clamp(Number(options.volume) || 1, 0, 1);

    const voices = speechSynthesis.getVoices();
    let match = voices.find((v) => v.name === options.voiceName);
    if (!match && options.language) {
      const lang = options.language.toLowerCase();
      match = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(lang));
    }
    if (match) {
      utterance.voice = match;
      utterance.lang = match.lang;
    } else if (options.language) {
      utterance.lang = options.language;
    }

    speechSynthesis.speak(utterance);
    return true;
  }
};

// --- Context builder ---------------------------------------------------------
// Note: we pass only the site host (not the full URL) and a coarse site
// category — never the page title or page content — to the backend.

function buildContext(payload, state) {
  const metrics = payload.metrics || {};
  const now = new Date();
  return {
    event: payload.event,
    site: payload.site || "",
    siteCategory: metrics.siteCategory || "other",
    idleSeconds: metrics.idleSeconds || 0,
    pageSeconds: metrics.pageSeconds || 0,
    scrollSessionSeconds: metrics.scrollSessionSeconds || 0,
    secondsSinceLastActivation: metrics.secondsSinceLastActivation || 0,
    recentTabCount: metrics.recentTabCount || 0,
    hourOfDay: now.getHours(),
    sessionMinutes: state?.sessionStartedAt
      ? Math.round((Date.now() - state.sessionStartedAt) / 60000)
      : 0
  };
}

function fillTemplate(template, payload) {
  const metrics = payload.metrics || {};
  const values = {
    site: payload.site || "this site",
    idleMinutes: Math.max(1, Math.round((metrics.idleSeconds || 0) / 60)),
    pageMinutes: Math.max(1, Math.round((metrics.pageSeconds || 0) / 60)),
    scrollMinutes: Math.max(1, Math.round((metrics.scrollSessionSeconds || 0) / 60))
  };
  return template.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
