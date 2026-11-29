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
