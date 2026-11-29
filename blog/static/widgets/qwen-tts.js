// Voice samples for /2026/10/29/qwen3-custom-voices/.
//
//   ```widget qwen-tts
//   view: voices          # voices | blend | slot | gender | detect
//   caption: …
//   ```
//
// Everything was rendered ahead of time with Qwen3-TTS (1.7B Base, CustomVoice
// and VoiceDesign); the browser only plays the clips and draws them.  The files
// are in /static/qwen3-tts/ (config.base): data.json holds the voices' speaker
// embeddings (2048 numbers each), and for every clip its pitch, how alike a
// speaker verification model (WavLM) finds it to each reference voice, and what
// an emotion classifier (HuBERT, IEMOCAP) hears in it.  gender.json holds the
// gender view: where the voices sit along the gender direction, and the clips
// of the clone moved along it.  detect.json holds the speaker detection view:
// for every second of a podcast episode, how alike each method finds it to me,
// and its transcript.

const NAMES = { armin: "Armin", designed: "Designed", final: "Final", ryan: "Ryan" };
const EMOTIONS = { neu: "neutral", hap: "happy", ang: "angry", sad: "sad" };
// palette colours (widgets.css) of who and what
const COLORS = {
  armin: "orange", designed: "blue", now: "purple",
  neu: "grey", hap: "yellow", ang: "red", sad: "blue",
  f: "orange", m: "blue",
};
// extra data some views need, next to data.json
const EXTRA = { gender: "gender.json", detect: "detect.json?v=20min" };

// ---- loading (shared by every view on the page, kept across navigation) -------------------------
const loaded = new Map();
const loadJSON = (url) => {
  if (!loaded.has(url)) {
    loaded.set(url, fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.json();
    }));
  }
  return loaded.get(url);
};

// ---- sound: one clip at a time ----------------------------------------------------------------
let ac = null;
let base = "/static/qwen3-tts/";
const buffers = new Map();
let playing = null;
const listeners = new Set();   // redraws while something plays
const streams = new Set();     // long audio in <audio> elements; they pause when a clip plays
const audio = () => {
  if (!ac) {
    // iOS puts Web Audio in the "ambient" session, which the silent switch mutes
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    ac = new AudioContext();
  }
  return ac;
};
function bufferOf(file) {
  if (!buffers.has(file)) {
    buffers.set(file, fetch(base + file).then((r) => r.arrayBuffer()).then((b) => audio().decodeAudioData(b)));
  }
  return buffers.get(file);
}
function stop() {
  if (playing) {
    try { playing.src.stop(); } catch (e) { /* not started */ }
    playing = null;
  }
}
async function play(file, offset = 0) {
  streams.forEach((s) => s.pause());
  const a = audio();
  if (a.state === "suspended") await a.resume();
  const buffer = await bufferOf(file);
  stop();
  const src = a.createBufferSource();
  src.buffer = buffer;
  src.connect(a.destination);
  const at = a.currentTime + 0.03;
  const p = { src, file, start: at - offset };
  src.onended = () => { if (playing === p) playing = null; };
  src.start(at, offset);
  playing = p;
  pausedAt.delete(file);
  tick();
}
// where a clip was paused, to go on from there
const pausedAt = new Map();
function pause() {
  if (!playing) return;
  pausedAt.set(playing.file, playedOf(playing.file));
  stop();
  tick();
}
// pauses `file` if it is playing, else plays it: from where it was paused, or from `from`
function toggle(file, from = 0) {
  if (playing && playing.file === file) pause();
  else play(file, pausedAt.get(file) ?? from);
}
const playedOf = (file) => (playing && playing.file === file ? Math.max(0, ac.currentTime - playing.start) : null);
let ticking = false;
function tick() {
  listeners.forEach((fn) => fn());
  if (playing) {
    ticking = true;
    requestAnimationFrame(tick);
  } else if (ticking) {
    ticking = false;
    listeners.forEach((fn) => fn());
  }
}

// ---- spectrograms -----------------------------------------------------------------------------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2;
        const tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}
const mel = (hz) => 2595 * Math.log10(1 + hz / 700);
const unmel = (m) => 700 * (10 ** (m / 2595) - 1);
// the spectrogram's colour map: a data scale, the same in both themes
const SPECTRUM = [[7, 9, 16], [52, 22, 92], [150, 40, 110], [240, 100, 50], [255, 210, 110], [255, 250, 225]];
const SPECTRUM_BG = "#070910";
function paint(v) {
  const x = Math.max(0, Math.min(1, v)) * (SPECTRUM.length - 1);
  const i = Math.min(SPECTRUM.length - 2, Math.floor(x)), f = x - i;
  return SPECTRUM[i].map((c, k) => c + (SPECTRUM[i + 1][k] - c) * f);
}
const pictures = new Map();
function pictureOf(file, maxHz = 6000) {
  if (!pictures.has(file)) {
    pictures.set(file, bufferOf(file).then((buffer) => {
      const x = buffer.getChannelData(0), rate = buffer.sampleRate;
      const N = rate > 32000 ? 2048 : 1024, hop = Math.round(rate / 100), B = 80;
      const frames = Math.max(1, Math.floor((x.length - N) / hop));
      const edges = Array.from({ length: B + 1 }, (_, i) =>
        Math.round((unmel(mel(50) + ((mel(maxHz) - mel(50)) * i) / B) / rate) * N));
      const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
      const db = new Float32Array(frames * B), re = new Float32Array(N), im = new Float32Array(N);
      let top = -Infinity;
      for (let f = 0; f < frames; f++) {
        for (let i = 0; i < N; i++) { re[i] = (x[f * hop + i] || 0) * win[i]; im[i] = 0; }
        fft(re, im);
        for (let b = 0; b < B; b++) {
          const lo = edges[b], hi = Math.max(lo + 1, edges[b + 1]);
          let p = 0;
          for (let k = lo; k < hi; k++) p += re[k] * re[k] + im[k] * im[k];
          const v = 10 * Math.log10(p / (hi - lo) + 1e-12);
          db[f * B + b] = v;
          if (v > top) top = v;
        }
      }
      const img = document.createElement("canvas");
      img.width = frames;
      img.height = B;
      const g = img.getContext("2d"), pix = g.createImageData(frames, B);
      for (let f = 0; f < frames; f++) {
        for (let b = 0; b < B; b++) {
          const [r, gg, bb] = paint((db[f * B + b] - top + 70) / 70), o = ((B - 1 - b) * frames + f) * 4;
          pix.data[o] = r; pix.data[o + 1] = gg; pix.data[o + 2] = bb; pix.data[o + 3] = 255;
        }
      }
      g.putImageData(pix, 0, 0);
      return { img, seconds: buffer.duration };
    }));
  }
  return pictures.get(file);
}

// a fingerprint: 2048 numbers as 64 x 32 squares, orange above zero, blue below (a data scale)
function drawPrint(g, x, y, w, h, values) {
  const cols = 64, rows = Math.ceil(values.length / cols);
  const s = [...values].map(Math.abs).sort((a, b) => a - b)[Math.floor(values.length * 0.97)];
  const cw = w / cols, ch = h / rows;
  for (let i = 0; i < values.length; i++) {
    const v = Math.max(-1, Math.min(1, values[i] / s)), a = Math.abs(v);
    g.fillStyle = v >= 0
      ? `rgb(${30 + 225 * a},${30 + 108 * a},${40 * (1 - a) + 20})`
      : `rgb(${30 * (1 - a) + 20},${30 + 181 * a},${40 + 215 * a})`;
    g.fillRect(x + (i % cols) * cw, y + Math.floor(i / cols) * ch, Math.ceil(cw), Math.ceil(ch));
  }
}
// as in the post: the weighted average, scaled to the weighted length
function blendPrints(a, b, t) {
  const len = (v) => Math.hypot(...v);
  const m = a.map((x, i) => (1 - t) * x + t * b[i]);
  const want = (1 - t) * len(a) + t * len(b), have = len(m);
  return m.map((v) => (v / have) * want);
}

// the play/pause buttons show an icon only (text arrows turn into emoji on some phones)
const ICONS = {
  play: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.5v9h-2.5zM7 1.5h2.5v9h-2.5z" fill="currentColor"/></svg>',
};
function showPlaying(b, on) {
  const icon = on ? "pause" : "play";
  if (b.dataset.icon === icon) return;
  b.dataset.icon = icon;
  b.innerHTML = ICONS[icon];
  b.setAttribute("aria-label", icon);
  b.title = icon;
}
// speaker verification scores as bars, from 0.5 (a stranger) to 1.0 (the same recording)
const likeBar = (v) => [(v - 0.5) / 0.5, v.toFixed(2)];

// ---- the pieces of a view, bound to its mount ----------------------------------------------------
function kit(ctx) {
  const el = (parent, tag, cls, text) => {
    const n = ctx.h(tag, cls || null, text ?? null);
    if (parent) parent.append(n);
    return n;
  };
  const button = (parent, label, onclick, cls = "") => {
    const b = el(parent, "button", `widget-button ${cls}`.trim(), label);
    b.type = "button";
    b.addEventListener("click", onclick);
    return b;
  };
  // redraws while something plays, until unmounted
  const follow = (fn) => {
    listeners.add(fn);
    ctx.cleanup(() => listeners.delete(fn));
  };
  // a canvas that follows its box's width and the theme, drawn by `draw(g, w, h)`
  const makeCanvas = (parent, height, draw) => {
    const c = el(parent, "canvas", "widget-canvas");
    c.style.height = height + "px";
    const g = c.getContext("2d");
    let busy = false, again = false;
    async function redraw() {
      if (busy) { again = true; return; }
      busy = true;
      const dpr = window.devicePixelRatio || 1, w = c.clientWidth || 600;
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(height * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      try { await draw(g, w, height); } finally { busy = false; }
      if (again) { again = false; redraw(); }
    }
    follow(redraw);
    ctx.onTheme(redraw);
    // (first drawn once the view is built: drawing may need what comes after)
    ctx.onResize(() => queueMicrotask(redraw), c);
    return { c, redraw };
  };
  // a clip's spectrogram with a play head; `spanOf` keeps clips side by side to the same time scale
  const spectrogram = (parent, height, fileOf, spanOf) => {
    const view = makeCanvas(parent, height, async (g, w, h) => {
      const file = fileOf();
      g.fillStyle = SPECTRUM_BG;
      g.fillRect(0, 0, w, h);
      if (!file) return;
      const p = await pictureOf(file);
      if (file !== fileOf()) return;
      const pw = spanOf ? w * Math.min(1, p.seconds / spanOf()) : w;
      g.fillStyle = SPECTRUM_BG;
      g.fillRect(0, 0, w, h);
      g.imageSmoothingEnabled = true;
      g.drawImage(p.img, 0, 0, pw, h);
      const at = playedOf(file);
      if (at != null && at <= p.seconds) {
        g.fillStyle = "rgba(255,255,255,0.85)";
        g.fillRect((at / p.seconds) * pw - 1, 0, 2, h);
      }
    });
    view.c.style.cursor = "pointer";
    view.c.addEventListener("click", () => fileOf() && toggle(fileOf()));
    return view;
  };
  // a play/pause button for a clip
  const playButton = (parent, fileOf, from = 0) => {
    const b = button(parent, "", () => { const f = fileOf(); if (f) toggle(f, from); }, "widget-play");
    const sync = () => showPlaying(b, playing && playing.file === fileOf());
    follow(sync);
    sync();
    return b;
  };
  // bars: [[label, palette colour]] → update([[fraction, text, hidden]])
  const bars = (parent, items) => {
    const box = el(parent, "div", "widget-bars");
    const rows = items.map(([label, color]) => {
      const row = el(box, "div", "widget-bar");
      el(row, "span", "widget-bar-label", label);
      const fill = el(el(row, "span", "widget-bar-track"), "span", "widget-bar-fill");
      fill.style.background = `var(--chart-${color})`;
      const value = el(row, "span", "widget-bar-value");
      return { row, fill, value };
    });
    return (values) => rows.forEach((r, i) => {
      const [v, text, hidden] = values[i];
      r.row.style.display = hidden ? "none" : "";
      r.fill.style.width = Math.max(0, Math.min(1, v)) * 100 + "%";
      r.value.textContent = text;
    });
  };
  // a row of toggle buttons
  const chips = (parent, title, options, onpick) => {
    const row = el(parent, "div", "widget-row");
    el(row, "span", "widget-label qtts-key", title);
    return options.map(([value, label]) => {
      const b = button(row, label, () => onpick(value));
      b.dataset.value = value;
      return b;
    });
  };
  return { el, button, makeCanvas, spectrogram, playButton, bars, chips };
}

// ---- view: the three voices ---------------------------------------------------------------------
function voices(root, d, ctx) {
  const { el, makeCanvas, spectrogram, playButton } = kit(ctx);
  const about = {
    armin: "Me, 28 seconds from a conference talk. The reference recording.",
    designed: "Invented by VoiceDesign from a text description, saying the same words.",
    final: "A blend of the two, baked: the model reading the same words in the blended voice.",
  };
  const span = () => 9.5;
  for (const key of ["armin", "designed", "final"]) {
    const v = d.voices[key];
    const row = el(root, "div", "qtts-voice");
    const head = el(row, "div", "widget-row qtts-voice-head");
    playButton(head, () => v.file);
    el(head, "b", "qtts-name", NAMES[key]);
    el(head, "span", "widget-muted", `${about[key]} Median pitch ${v.pitch} Hz.`);
    const body = el(row, "div", "qtts-pair");
    spectrogram(el(body, "div", "widget-grow"), 64, () => v.file, span);
    makeCanvas(el(body, "div", "qtts-print"), 64, (g, w, h) => drawPrint(g, 0, 0, w, h, v.print));
  }
}

// ---- view: blending -----------------------------------------------------------------------------
function blend(root, d, ctx) {
  const { el, makeCanvas, spectrogram, playButton, bars } = kit(ctx);
  const steps = d.blends.slice().sort((a, b) => a.designed - b.designed);
  const head = el(root, "div", "widget-row");
  el(head, "span", "qtts-end", "Armin");
  const slider = el(head, "input", "widget-slider");
  slider.type = "range";
  slider.min = 0;
  slider.max = steps.length - 1;
  slider.step = 1;
  slider.value = Math.round(d.final * (steps.length - 1));
  slider.setAttribute("aria-label", "blend from Armin to Designed");
  el(head, "span", "qtts-end", "Designed");
  const label = el(root, "div", "qtts-status");
  const body = el(root, "div", "qtts-pair");
  const left = el(body, "div", "widget-grow");
  const pr = el(body, "div", "qtts-print");
  let cur = steps[+slider.value];
  const playRow = el(left, "div", "widget-row");
  playButton(playRow, () => cur.file);
  el(playRow, "span", "widget-muted", `\u201C${d.blendLine}\u201D`);
  const spec = spectrogram(left, 64, () => cur.file);
  const print = makeCanvas(pr, 64, (g, w, h) =>
    drawPrint(g, 0, 0, w, h, blendPrints(d.voices.armin.print, d.voices.designed.print, cur.designed)));
  const show = bars(root, [["sounds like Armin", COLORS.armin], ["sounds like Designed", COLORS.designed]]);
  function update() {
    cur = steps[+slider.value];
    const pct = Math.round(cur.designed * 100);
    label.textContent = `${100 - pct}% Armin, ${pct}% Designed \u00B7 median pitch ${cur.pitch} Hz` +
      (Math.abs(cur.designed - d.final) < 1e-6 ? " \u00B7 the blend that was baked into Final" : "");
    show([likeBar(cur.sv.armin), likeBar(cur.sv.designed)]);
    spec.redraw();
    print.redraw();
  }
  ctx.listen(slider, "input", () => { update(); play(cur.file); });
  update();
}

// ---- view: what goes into the speaker slot ------------------------------------------------------
function slot(root, d, ctx) {
  const { el, spectrogram, playButton, bars, chips } = kit(ctx);
  const state = { speaker: "armin", model: "CustomVoice", instruct: "sad" };
  const clipOf = () => d.clips.find((c) => c.speaker === state.speaker && c.model === state.model &&
    c.instruct === (state.model === "Base" ? "none" : state.instruct));
  const pick = (key) => (value) => { state[key] = value; update(true); };
  const groups = {
    speaker: chips(root, "Speaker", [["ryan", "Ryan (built in)"], ["armin", "Armin (clone)"]], pick("speaker")),
    model: chips(root, "Model", [["CustomVoice", "CustomVoice"], ["Base", "Base"]], pick("model")),
    instruct: chips(root, "Instruction", Object.keys(d.instructions).map((k) => [k, k]), pick("instruct")),
  };
  const prompt = el(root, "div", "qtts-prompt");
  const playRow = el(root, "div", "widget-row");
  playButton(playRow, () => clipOf() && clipOf().file);
  el(playRow, "span", "widget-muted", `\u201C${d.line}\u201D`);
  const longest = Math.max(...d.clips.map((c) => c.seconds));
  const spec = spectrogram(root, 72, () => clipOf() && clipOf().file, () => longest);
  const stats = el(root, "div", "qtts-status");
  const emo = bars(root, Object.entries(EMOTIONS).map(([k, label]) => [label, COLORS[k]]));
  const like = bars(root, [["sounds like Armin", COLORS.armin]]);
  function update(sound) {
    if (state.speaker === "ryan") state.model = "CustomVoice";
    for (const [key, buttons] of Object.entries(groups)) {
      for (const b of buttons) {
        b.disabled = (key === "model" && b.dataset.value === "Base" && state.speaker === "ryan") ||
          (key === "instruct" && state.model === "Base");
        b.classList.toggle("is-on", b.dataset.value === state[key] && !b.disabled);
      }
    }
    const c = clipOf();
    const instruct = state.model === "Base" ? null : d.instructions[state.instruct];
    const slotText = state.speaker === "ryan" ? "spk_id[\u201Cryan\u201D] \u2192 a row of the embedding table"
      : `x-vector of ${NAMES[state.speaker]} (Base\u2019s speaker encoder)`;
    prompt.replaceChildren();
    const part = (cls, text) => el(prompt, "span", `qtts-token ${cls}`.trim(), text);
    if (state.model === "Base") part("is-off", "no instruction input");
    else part("is-instruct", instruct ? `instruct: \u201C${instruct}\u201D` : "instruct: (none)");
    part("", "English");
    part("is-slot", "speaker: " + slotText);
    part("", "codec BOS");
    part("", "text \u2192 speech tokens");
    stats.textContent = `${state.model}, ${c.seconds.toFixed(1)} s, median pitch ${c.pitch} Hz \u00B7 Whisper heard: \u201C${c.heard}\u201D`;
    emo(Object.keys(EMOTIONS).map((k) => [c.emotion[k] || 0, Math.round((c.emotion[k] || 0) * 100) + "%"]));
    like([[...likeBar(c.sv.armin), state.speaker === "ryan"]]);
    spec.redraw();
    if (sound) play(c.file);
  }
  update(false);
}

// ---- view: moving a voice along the gender direction --------------------------------------------
function gender(root, d, ctx) {
  const { el, button, makeCanvas, spectrogram, playButton, bars } = kit(ctx);
  const g = d.gender;
  const state = { index: 0, shifted: null };
  const voice = g.voices.armin;
  const steps = () => voice.steps;
  const original = () => steps().findIndex((s) => s.original);
  const cur = () => (state.shifted != null ? g.shifted[state.shifted] : steps()[state.index]);

  // the axis: where the designed voices, the built-in speakers and this voice sit
  const LO = -3.3, HI = 3.3;
  const axis = makeCanvas(root, 116, (c, w, h) => {
    const text = ctx.color("--text-color"), faded = ctx.color("--faded-color");
    const color = { f: ctx.color(COLORS.f), m: ctx.color(COLORS.m) };
    const pad = 14, x = (t) => pad + ((t - LO) / (HI - LO)) * (w - 2 * pad);
    c.clearRect(0, 0, w, h);
    c.font = ctx.font(12);
    c.textBaseline = "middle";
    for (const [label, y] of [["designed women", 18], ["designed men", 38], ["built-in speakers", 58]]) {
      c.fillStyle = faded;
      c.globalAlpha = 0.25;
      c.fillRect(pad, y, w - 2 * pad, 1);
      c.globalAlpha = 1;
      c.textAlign = "left";
      c.fillText(label, pad, y - 9);
    }
    const dot = (t, y, fill, hollow) => {
      c.beginPath();
      c.arc(x(t), y, 4, 0, 2 * Math.PI);
      if (hollow) { c.strokeStyle = fill; c.lineWidth = 2; c.stroke(); } else { c.fillStyle = fill; c.fill(); }
    };
    for (const [name, t] of Object.entries(g.designed)) dot(t, name[0] === "f" ? 18 : 38, color[name[0]]);
    for (const b of Object.values(g.builtin)) dot(b.t, 58, color[b.gender], true);
    // the midpoint, the voice where it started, the voice now
    c.fillStyle = faded;
    c.fillRect(x(0) - 0.5, 8, 1, 62);
    c.textAlign = "center";
    c.fillText("\u2190 more male", x(-2.2), 84);
    c.fillText("more female \u2192", x(2.2), 84);
    c.fillText("midpoint", x(0), 84);
    const start = voice.start, now = cur().t;
    c.setLineDash([3, 3]);
    c.strokeStyle = text;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x(start), 6);
    c.lineTo(x(start), 70);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = ctx.color(COLORS.now);
    c.fillRect(x(now) - 1.5, 4, 3, 68);
    c.beginPath();
    c.moveTo(x(now), 96);
    c.lineTo(x(now) - 6, 108);
    c.lineTo(x(now) + 6, 108);
    c.fill();
  });

  const head = el(root, "div", "widget-row");
  el(head, "span", "qtts-end", "male");
  const slider = el(head, "input", "widget-slider");
  slider.type = "range";
  slider.min = 0;
  slider.step = 1;
  slider.setAttribute("aria-label", "move the voice from male to female");
  el(head, "span", "qtts-end", "female");
  const label = el(root, "div", "qtts-status");
  const playRow = el(root, "div", "widget-row");
  playButton(playRow, () => cur().file);
  button(playRow, "original", () => { state.index = original(); state.shifted = null; update(true); });
  el(playRow, "span", "widget-muted", `\u201C${d.line}\u201D`);
  const spec = spectrogram(root, 64, () => cur().file);
  const show = bars(root, [["classifier: female", COLORS.f], ["sounds like original", COLORS.now]]);
  const cmp = el(root, "div", "widget-row");
  el(cmp, "span", "widget-label qtts-key", "Instead");
  const shiftButtons = g.shifted.map((s, i) => button(cmp, `pitch-shift my recording +${s.semitones} st`, () => {
    state.shifted = i;
    update(true);
  }));

  function update(sound) {
    slider.max = steps().length - 1;
    slider.value = state.index;
    shiftButtons.forEach((b, i) => b.classList.toggle("is-on", state.shifted === i));
    const c = cur();
    label.textContent = state.shifted != null
      ? `My recording pitch-shifted up ${c.semitones} semitones, then cloned (lands at ${c.t.toFixed(2)}) \u00B7 median pitch ${c.pitch} Hz`
      : (c.original ? `Armin as is (${c.t.toFixed(2)})` : `Armin moved to ${c.t.toFixed(2)}`) +
        ` \u00B7 median pitch ${c.pitch} Hz`;
    show([[c.female, Math.round(c.female * 100) + "%"], likeBar(c.like)]);
    axis.redraw();
    spec.redraw();
    if (sound) play(c.file);
  }
  ctx.listen(slider, "input", () => { state.index = +slider.value; state.shifted = null; update(true); });
  state.index = original();
  update(false);
}

// ---- view: finding me in a podcast ----------------------------------------------------------
function detect(root, d, ctx) {
  const { el, button, makeCanvas } = kit(ctx);
  const x = d.detect, n = x.ref.length, SPAN = 120;
  const ROWS = [
    ["qwen", "Qwen encoder, my conference clip"],
    ["qwen_enrolled", "Qwen encoder, 20 s of me from this episode"],
    ["ecapa", "ECAPA, my conference clip"],
  ];
  const WHO = { 1: COLORS.armin, 0: COLORS.designed };
  // who each row says is talking in window i: 1 me, 0 not me, -1 no speech
  const says = (row, i) => {
    if (!x.speech[i]) return -1;
    const m = x.methods[row];
    return m.sim[i] / 1000 > m.threshold ? 1 : 0;
  };
  const state = { lo: 20 };
  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

  const legend = el(root, "div", "widget-row widget-legend");
  for (const [who, label] of [[1, "Armin (me)"], [0, "Ben"]]) {
    const item = el(legend, "span", "widget-legend-item");
    el(item, "span", "widget-swatch").style.background = `var(--chart-${WHO[who]})`;
    item.append(label);
  }
  el(legend, "span", "widget-muted", "gaps: nobody talking");

  const ROW_H = 10, ROW_GAP = 17, DETAIL_H = 16, TOP = 16;
  const overviewH = TOP + ROWS.length * ROW_GAP + 6;
  const detailTop = overviewH + 24;
  const height = detailTop + ROWS.length * (DETAIL_H + 17) + 14;
  const view = makeCanvas(root, height, (g, w, h) => {
    const faded = ctx.color("--faded-color"), text = ctx.color("--text-color");
    const color = { 1: ctx.color(WHO[1]), 0: ctx.color(WHO[0]) };
    g.clearRect(0, 0, w, h);
    g.font = ctx.font(12);
    g.textBaseline = "alphabetic";
    g.fillStyle = faded;
    g.fillText("The first 20 minutes, same rows as below; click or drag to look closer", 0, 10);
    ROWS.forEach(([row], r) => {
      const y = TOP + r * ROW_GAP;
      for (let i = 0; i < n; i++) {
        const who = says(row, i);
        if (who < 0) continue;
        g.fillStyle = color[who];
        g.fillRect((i / n) * w, y, Math.max(1, w / n), ROW_H);
      }
    });
    const t = episode.currentTime;
    // the part shown below, and where the player is
    g.strokeStyle = text;
    g.lineWidth = 1.5;
    g.strokeRect((state.lo / n) * w, TOP - 3, (SPAN / n) * w, ROWS.length * ROW_GAP + 2);
    g.fillStyle = text;
    g.fillRect((t / n) * w - 0.5, TOP - 5, 1, ROWS.length * ROW_GAP + 6);
    g.fillStyle = faded;
    g.fillText(`${clock(state.lo)} to ${clock(state.lo + SPAN)} (click to listen from there)`, 0, detailTop - 9);
    ROWS.forEach(([row, label], r) => {
      const y = detailTop + r * (DETAIL_H + 17) + 12;
      g.fillStyle = faded;
      const m = x.methods[row];
      g.fillText(`${label} \u00B7 right on ${Math.round(m.accuracy * 100)}% of the 20 minutes`, 0, y - 4);
      for (let s = 0; s < SPAN; s++) {
        const i = state.lo + s, who = i < n ? says(row, i) : -1;
        if (who < 0) continue;
        g.fillStyle = color[who];
        g.fillRect((s / SPAN) * w, y, w / SPAN - 0.5, DETAIL_H);
      }
    });
    if (t >= state.lo && t <= state.lo + SPAN) {
      g.fillStyle = text;
      g.fillRect(((t - state.lo) / SPAN) * w - 1, detailTop, 2, h - detailTop);
    }
  });

  // the whole episode in an audio element (it streams); the timeline moves it around
  const episode = new Audio(base + "detect-episode.m4a?v=20min");
  episode.preload = "metadata";
  streams.add(episode);
  ctx.cleanup(() => { episode.pause(); streams.delete(episode); episode.removeAttribute("src"); episode.load(); });
  const controls = el(root, "div", "widget-row");
  const playToggle = button(controls, "", () => {
    if (!episode.paused) return episode.pause();
    const t = episode.currentTime;
    if (t < state.lo || t > state.lo + SPAN) seek(state.lo);   // (start where you are looking)
    episode.play();
  }, "widget-play");
  const line = el(controls, "span", "widget-muted");
  const said = (t) => x.transcript.find(([a, b]) => t >= a && t < b);
  function caption(t) {
    const seg = said(t);
    line.textContent = seg ? `${clock(t)}  \u201C${seg[2]}\u201D` : clock(t);
  }
  // Seeking: a browser may ignore a seek while it is still loading the file, so it is
  // repeated until the player is where it was told to go.
  let target = null, tries = 0;
  function seek(t) {
    target = t;
    tries = 0;
    if (episode.readyState >= 1) episode.currentTime = t;
    caption(t);
    view.redraw();
  }
  const settle = () => {
    if (target == null || episode.readyState < 1) return;
    if (Math.abs(episode.currentTime - target) > 1 && tries++ < 5) episode.currentTime = target;
    else target = null;
  };
  for (const name of ["loadedmetadata", "canplay", "playing", "seeked"]) episode.addEventListener(name, settle);
  // The view follows the player while the play head is in it; moving the view elsewhere stops
  // that until the play head is shown again.
  let following = true;
  function update() {
    const t = episode.currentTime, inView = t >= state.lo && t <= state.lo + SPAN;
    if (following && !inView) state.lo = Math.max(0, Math.min(n - SPAN, Math.floor(t) - 10));
    if (!episode.paused || following) caption(t);
    view.redraw();
  }
  let alive = true;
  ctx.cleanup(() => { alive = false; });
  function loop() {
    if (!alive) return;
    update();
    if (!episode.paused) requestAnimationFrame(loop);
  }
  const sync = () => showPlaying(playToggle, !episode.paused);
  episode.addEventListener("play", () => { stop(); tick(); following = true; sync(); loop(); });
  episode.addEventListener("seeked", update);
  episode.addEventListener("pause", () => { sync(); update(); });
  sync();

  // the overview: click or drag to move the part shown below; the rows: click to listen there
  const at = (e) => {
    const r = view.c.getBoundingClientRect();
    return { fx: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: e.clientY - r.top };
  };
  const moveTo = (fx) => {
    state.lo = Math.max(0, Math.min(n - SPAN, Math.round(fx * n - SPAN / 2)));
    const t = episode.currentTime;
    following = t >= state.lo && t <= state.lo + SPAN;
    if (episode.paused) caption(state.lo + SPAN / 2);
    view.redraw();
  };
  let dragging = false;
  view.c.style.touchAction = "pan-y";
  view.c.addEventListener("pointerdown", (e) => {
    const { fx, y } = at(e);
    if (y >= overviewH) return;
    dragging = true;
    view.c.setPointerCapture(e.pointerId);
    moveTo(fx);
    e.preventDefault();
  });
  view.c.addEventListener("pointermove", (e) => {
    const { fx, y } = at(e);
    if (dragging) { moveTo(fx); return; }
    view.c.style.cursor = y < overviewH ? "grab" : y > detailTop - 20 ? "pointer" : "default";
  });
  const end = () => { dragging = false; };
  view.c.addEventListener("pointerup", end);
  view.c.addEventListener("pointercancel", end);
  view.c.addEventListener("click", (e) => {
    const { fx, y } = at(e);
    if (y < detailTop - 20) return;
    following = true;
    seek(state.lo + fx * SPAN);
    if (episode.paused) episode.play();
  });
  caption(30);
  view.redraw();
}

const VIEWS = { voices, blend, slot, gender, detect };

export async function mount(body, config, ctx) {
  const view = VIEWS[config.view];
  if (!view) throw new Error(`qwen-tts: unknown view ${config.view}`);
  base = config.base || base;
  const [data, extra] = await Promise.all([
    loadJSON(base + "data.json"),
    EXTRA[config.view] ? loadJSON(base + EXTRA[config.view]) : null,
  ]);
  const d = extra ? { ...data, [config.view]: extra } : data;
  view(body, d, ctx);
  // leaving the page stops what plays
  return () => {
    stop();
    streams.forEach((s) => s.pause());
  };
}
