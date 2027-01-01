// Mounts the interactive figures of posts (see WIDGETS.md).
//
// The build turns a ```widget NAME block into
//
//   <figure class="widget widget-NAME widget-FRAME" data-widget="NAME"
//           data-widget-src="/static/widgets/NAME.js?v=…">
//     <script type="application/json" class="widget-config">{…}</script>
//     <div class="widget-body"><noscript>…</noscript></div>
//     <figcaption>…</figcaption>
//   </figure>
//
// and this imports the module of each and calls its
//
//   export function mount(body, config, ctx) { …; return cleanup? }
//
// with the empty .widget-body to draw into, the block's configuration (its
// data file inlined as config.data) and the helpers below.  Everything a widget
// registers through ctx goes away when it is unmounted: before htmx swaps the
// page out, and before htmx snapshots the page for the history (so going back
// restores the placeholder, which mounts again, not a dead copy).
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const MONO = "'Ubuntu Mono', Consolas, monospace";
  const mounted = new Map();   // figure -> its mount
  let ids = 0;

  // ---- theme changes (the colour variables use light-dark()) --------------
  const themeHandlers = new Set();
  function themeChanged() {
    // after the new colours are in effect
    requestAnimationFrame(() => themeHandlers.forEach((fn) => fn()));
  }
  new MutationObserver(themeChanged)
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", themeChanged);

  // ---- element helpers -------------------------------------------------------
  // h("div", "class names", ...children) or h("button", { class, type, onclick, … }, ...children)
  function build(node, props, children) {
    if (typeof props === "string") {
      node.setAttribute("class", props);
    } else if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value == null || value === false) continue;
        if (key.startsWith("on") && typeof value === "function") {
          node.addEventListener(key.slice(2), value);
        } else if (key === "style" && typeof value === "object") {
          Object.assign(node.style, value);
        } else {
          node.setAttribute(key, value === true ? "" : String(value));
        }
      }
    }
    for (const child of children.flat()) {
      if (child != null && child !== false) node.append(child);
    }
    return node;
  }
  const h = (tag, props, ...children) => build(document.createElement(tag), props, children);
  const svg = (tag, props, ...children) => build(document.createElementNS(SVG_NS, tag), props, children);

  // ---- components --------------------------------------------------------------
  // The pieces widgets are built from.  Their look is in widgets.css; a widget
  // composes these and lays them out, it doesn't style them.  Colours are
  // palette names ("red", "blue", …), passed on as --tone.
  const ICONS = {
    play: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 1.5h2.5v9h-2.5zM7 1.5h2.5v9h-2.5z" fill="currentColor"/></svg>',
  };
  // style="--tone: var(--chart-red)" for a palette name
  const tone = (name) => (name ? `--tone: var(--chart-${name})` : null);

  // ---- a small markdown renderer ---------------------------------------------
  // Enough for text from agents and READMEs: paragraphs, headings, lists,
  // quotes, fenced code, tables, rules; `code`, **strong**, *em*, [links](…).
  // Builds elements (no innerHTML), so the text can't inject markup.
  const INLINE = /`([^`]+)`|\*\*(\S(?:[^*]*\S)?)\*\*|(?<![\w*])[*_](\S(?:[^*_]*\S)?)[*_](?![\w*])|\[([^\]]+)\]\(([^)\s]+)\)/g;
  function mdInline(text) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(INLINE)) {
      if (m.index > last) out.push(text.slice(last, m.index));
      if (m[1] != null) out.push(h("code", null, m[1]));
      else if (m[2] != null) out.push(h("strong", null, mdInline(m[2])));
      else if (m[3] != null) out.push(h("em", null, mdInline(m[3])));
      else {
        const safe = /^(https?:|mailto:|\/|#)/.test(m[5]);
        out.push(safe ? h("a", { href: m[5] }, mdInline(m[4])) : m[0]);
      }
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }
  const cells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));
  const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  const BLOCK_START = /^(```|~~~|#{1,6}\s|>|\s*([-*+]|\d+[.)])\s|\||(-{3,}|\*{3,}|_{3,})\s*$)/;
  function markdown(text) {
    const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      let m;
      if (!line.trim()) { i++; continue; }
      if ((m = line.match(/^\s*(```|~~~)\s*(\S*)/))) {
        const fence = m[1], body = [];
        for (i++; i < lines.length && !lines[i].trim().startsWith(fence); i++) body.push(lines[i]);
        i++;
        blocks.push(h("pre", null, h("code", null, body.join("\n"))));
      } else if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
        blocks.push(h("p", `widget-md-h widget-md-h${m[1].length}`, mdInline(m[2])));
        i++;
      } else if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
        blocks.push(h("hr"));
        i++;
      } else if (line.startsWith(">")) {
        const body = [];
        for (; i < lines.length && lines[i].startsWith(">"); i++) body.push(lines[i].replace(/^>\s?/, ""));
        blocks.push(h("blockquote", null, markdown(body.join("\n"))));
      } else if (line.trim().startsWith("|") && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] || "") && lines[i + 1].includes("-")) {
        const head = cells(line), rows = [];
        for (i += 2; i < lines.length && lines[i].trim().startsWith("|"); i++) rows.push(cells(lines[i]));
        blocks.push(h("div", "widget-md-table", h("table", null,
          h("thead", null, h("tr", null, head.map((c) => h("th", null, mdInline(c))))),
          h("tbody", null, rows.map((r) => h("tr", null, r.map((c) => h("td", null, mdInline(c)))))))));
      } else if ((m = line.match(LIST))) {
        const ordered = /\d/.test(m[2]), indent = m[1].length, items = [];
        while (i < lines.length) {
          const item = lines[i].match(LIST);
          if (item && item[1].length === indent) { items.push([item[3]]); i++; continue; }
          // continuation lines and nested lists: indented, or blank before indented
          if (items.length && lines[i].trim() && /^\s/.test(lines[i])) {
            items[items.length - 1].push(lines[i].slice(Math.min(indent + 2, lines[i].search(/\S/))));
            i++; continue;
          }
          if (!lines[i].trim() && /^\s+\S/.test(lines[i + 1] || "") && !(lines[i + 1].match(LIST)?.[1].length === indent)) { items[items.length - 1].push(""); i++; continue; }
          break;
        }
        blocks.push(h(ordered ? "ol" : "ul", null, items.map((body) => {
          const [first, ...rest] = body;
          return h("li", null, rest.some((l) => l.trim()) ? markdown([first, ...rest].join("\n")) : mdInline(first));
        })));
      } else {
        const body = [line];
        for (i++; i < lines.length && lines[i].trim() && !BLOCK_START.test(lines[i]); i++) body.push(lines[i]);
        blocks.push(h("p", null, mdInline(body.map((l) => l.trim()).join(" "))));
      }
    }
    return blocks;
  }

  function makeUI(ctx) {
    const ui = {
      tone,

      // a label (small caps) over a control
      field(label, control) {
        const id = control.id || (control.id = ctx.id("field"));
        return h("div", "widget-field", h("label", { class: "widget-label", for: id }, label), control);
      },
      // a row of controls with a note beside them
      controls(...children) {
        return h("div", "widget-controls", ...children);
      },
      note: (text) => h("p", "widget-note", text),
      // a line of text that says what is shown now
      status: (text = "") => h("div", "widget-status", text),
      button(label, onclick, props = {}) {
        return h("button", { class: "widget-button", type: "button", onclick, ...props }, label);
      },
      // a play/pause button: an icon only (text arrows turn into emoji on phones)
      play(onclick) {
        const el = h("button", { class: "widget-button widget-play", type: "button", onclick });
        const set = (playing) => {
          const icon = playing ? "pause" : "play";
          if (el.dataset.icon === icon) return;
          el.dataset.icon = icon;
          el.innerHTML = ICONS[icon];
          el.setAttribute("aria-label", icon);
          el.title = icon;
        };
        set(false);
        return { el, set };
      },
      // select: options as [[value, text]]
      select(label, options, onchange) {
        const select = h("select", { class: "widget-select" },
          options.map(([value, text]) => h("option", { value }, text)));
        ctx.listen(select, "change", () => onchange(select.value));
        return { el: ui.field(label, select), select };
      },
      // buttons of which one is on: options as [[value, text]]
      toggles(label, options, onpick) {
        const buttons = options.map(([value, text]) => {
          const b = ui.button(text, () => onpick(value));
          b.dataset.value = value;
          return b;
        });
        const el = h("div", "widget-row widget-toggles", h("span", "widget-label", label), buttons);
        // value: the one that is on; disabled(value): whether one can't be picked
        const update = (value, disabled = () => false) => {
          for (const b of buttons) {
            b.disabled = disabled(b.dataset.value);
            b.classList.toggle("is-on", b.dataset.value === String(value) && !b.disabled);
          }
        };
        return { el, buttons, update };
      },
      // a slider between two named ends
      range({ start, end, label, min = 0, max = 1, step = 1, value = 0 }, oninput) {
        const input = h("input", { class: "widget-slider", type: "range", min, max, step, "aria-label": label });
        input.value = value;
        if (oninput) ctx.listen(input, "input", () => oninput(+input.value));
        const el = h("div", "widget-row widget-range",
          h("span", "widget-range-end", start), input, h("span", "widget-range-end", end));
        return { el, input };
      },
      // horizontal bars: items as [[label, colour]]; update([[fraction, text, hidden]])
      bars(items) {
        const rows = items.map(([label, color]) => {
          const fill = h("span", { class: "widget-bar-fill" });
          const value = h("span", "widget-bar-value");
          const row = h("div", { class: "widget-bar", style: tone(color) },
            h("span", "widget-bar-label", label), h("span", "widget-bar-track", fill), value);
          return { row, fill, value };
        });
        const update = (values) => rows.forEach((r, i) => {
          const [v, text, hidden] = values[i];
          r.row.hidden = !!hidden;
          r.fill.style.width = Math.max(0, Math.min(1, v)) * 100 + "%";
          r.value.textContent = text;
        });
        return { el: h("div", "widget-bars", rows.map((r) => r.row)), update };
      },
      // swatches and labels: items as [[label, colour]], then a note
      legend(items, note) {
        return h("div", "widget-row widget-legend",
          items.map(([label, color]) => h("span", { class: "widget-legend-item", style: tone(color) },
            h("span", "widget-swatch"), label)),
          note ? h("span", "widget-muted", note) : null);
      },
      // numbers with a label each: items as [[label, accent]]; set([values])
      stats(items) {
        const values = items.map(([, accent]) => h("span", accent ? "widget-stat-value is-accent" : "widget-stat-value", "—"));
        const el = h("div", { class: "widget-stats", "aria-live": "polite" },
          items.map(([label], i) => h("div", "widget-stat", h("span", "widget-label", label), values[i])));
        return { el, set: (texts) => texts.forEach((t, i) => { values[i].textContent = t; }) };
      },
      // a row of tokens: set([[text, colour | "off" | null, strong]])
      tokens() {
        const el = h("div", "widget-tokens");
        const set = (tokens) => el.replaceChildren(...tokens.map(([text, color, strong]) =>
          h("span", {
            class: `widget-token${color === "off" ? " is-off" : color ? " is-toned" : ""}${strong ? " is-strong" : ""}`,
            style: color && color !== "off" ? tone(color) : null,
          }, text)));
        return { el, set };
      },
      // an item with a head line (action, name, note) and its content below
      entry({ action, name, note }, ...content) {
        return h("div", "widget-entry",
          h("div", "widget-row widget-entry-head", action, name ? h("b", "widget-entry-name", name) : null,
            note ? h("span", "widget-muted", note) : null),
          ...content);
      },
      // markdown, rendered (see markdown() above)
      markdown(text, className = "") {
        return h("div", `widget-md ${className}`.trim(), markdown(text));
      },
      // main content with a narrow column beside it
      split(main, side) {
        return h("div", "widget-split", h("div", "widget-grow", main), h("div", "widget-side", side));
      },
      // a canvas as wide as its box, drawn by draw(g, width, height) when it
      // resizes, when the theme changes and when redraw() is called
      canvas(height, draw) {
        const el = h("canvas", { class: "widget-canvas", style: { height: height + "px" } });
        const g = el.getContext("2d");
        let busy = false, again = false;
        async function redraw() {
          if (!el.isConnected) return;
          if (busy) { again = true; return; }
          busy = true;
          const dpr = window.devicePixelRatio || 1, w = el.clientWidth || 600;
          if (el.width !== Math.round(w * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(height * dpr); }
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
          try { await draw(g, w, height); } finally { busy = false; }
          if (again) { again = false; redraw(); }
        }
        ctx.onTheme(redraw);
        // (first drawn once the widget is built: drawing may need what comes after)
        queueMicrotask(() => ctx.onResize(redraw, el));
        return { el, redraw };
      },
    };
    return ui;
  }

  // ---- mounting --------------------------------------------------------------
  function makeContext(figure, body, config) {
    const cleanups = [];
    const cleanup = (fn) => { cleanups.push(fn); };

    // a hidden element to resolve colours with (for canvas drawing)
    let probe = null;
    function color(name) {
      if (!probe) {
        probe = h("span", { "aria-hidden": "true", style: { display: "none" } });
        figure.append(probe);
      }
      probe.style.color = name.startsWith("--") ? `var(${name})`
        : /^[a-z]+$/.test(name) ? `var(--chart-${name})` : name;
      return getComputedStyle(probe).color;
    }

    const ctx = {
      figure,
      body,
      config,
      h,
      svg,
      cleanup,
      // a unique id for aria references
      id: (prefix = "widget") => `${prefix}-${++ids}`,
      // addEventListener, removed on unmount
      listen(target, type, fn, options) {
        target.addEventListener(type, fn, options);
        cleanup(() => target.removeEventListener(type, fn, options));
      },
      // fn(width) now and whenever the body's width changes (once per frame)
      onResize(fn, element = body) {
        let last = -1, frame = 0;
        const run = () => {
          frame = 0;
          const width = Math.round(element.clientWidth);
          if (width && width !== last) { last = width; fn(width); }
        };
        const observer = new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(run); });
        observer.observe(element);
        cleanup(() => { observer.disconnect(); cancelAnimationFrame(frame); });
        run();
      },
      // fn() after the colour scheme changed (CSS follows by itself; canvases don't)
      onTheme(fn) {
        themeHandlers.add(fn);
        cleanup(() => themeHandlers.delete(fn));
      },
      // a palette colour ("blue", "red", …: --chart-*), a variable ("--faded-color")
      // or any CSS colour, as the rgb() string canvas wants
      color,
      // the font of labels in charts, for canvas
      font: (px = 12, weight = 400) => `${weight} ${px}px ${MONO}`,
    };
    ctx.ui = makeUI(ctx);
    // the last registered goes first
    const dispose = () => {
      while (cleanups.length) {
        try { cleanups.pop()(); } catch (err) { console.error(err); }
      }
      if (probe) probe.remove();
    };
    return { ctx, dispose };
  }

  async function mount(figure) {
    if (mounted.has(figure)) return;
    const body = figure.querySelector(":scope > .widget-body");
    const configNode = figure.querySelector(":scope > script.widget-config");
    if (!body) return;
    const record = { original: body.innerHTML, dispose: null, alive: true };
    mounted.set(figure, record);
    try {
      const config = configNode ? JSON.parse(configNode.textContent) : {};
      const module = await import(figure.dataset.widgetSrc);
      if (!record.alive) return;
      body.textContent = "";
      const { ctx, dispose } = makeContext(figure, body, config);
      record.dispose = dispose;
      const done = await module.mount(body, config, ctx);
      if (typeof done === "function") ctx.cleanup(done);
      if (!record.alive) { dispose(); return; }
      figure.classList.add("is-mounted");
    } catch (err) {
      console.error(`widget ${figure.dataset.widget}:`, err);
      if (record.alive) {
        body.replaceChildren(h("p", "widget-fallback", "This figure could not be loaded."));
      }
    }
  }

  function unmount(figure) {
    const record = mounted.get(figure);
    if (!record) return;
    mounted.delete(figure);
    record.alive = false;
    if (record.dispose) record.dispose();
    figure.classList.remove("is-mounted");
    const body = figure.querySelector(":scope > .widget-body");
    if (body) body.innerHTML = record.original;
  }

  function mountAll(root = document) {
    root.querySelectorAll("figure[data-widget]").forEach(mount);
  }
  function unmountAll(root = document) {
    for (const figure of [...mounted.keys()]) {
      if (root === document || root.contains(figure)) unmount(figure);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => mountAll());
  } else {
    mountAll();
  }
  document.addEventListener("htmx:beforeHistorySave", () => unmountAll());
  document.addEventListener("htmx:beforeSwap", (e) => unmountAll(e.detail.target || document));
  document.addEventListener("htmx:afterSettle", () => mountAll());
  document.addEventListener("htmx:historyRestore", () => mountAll());

  window.LucumrWidgets = { mountAll, unmountAll };
})();
