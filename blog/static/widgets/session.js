// An agent session, told as a story: the phases of the session with a
// summary each, and under them, a click away, the exact tool calls.
//
// config.data.session: written by scripts/session-export.py from a pi session
//
//   meta: {model, duration, calls, errors, …}
//   turns: [{prompt, answer, steps: [first, last], t, answerT}]
//     (one per prompt of the user; older exports have only prompt and answer)
//   steps: [{n, t, tool, args, thinking?, text?, output?, error?, ms?, calls?}]
//     (calls: the tool calls a codemode script made: [{tool, args, error, ms}])
//
//   files: [{path, html, lines} | {path, text, code}]  (optional: what the agent
//     wrote, shown under the last answer; the build highlights them: html is the
//     whole file, code the code blocks of a markdown file in order)
//
// config.data.story: the commentary, written by hand
//
//   phases: [{steps: [first, last], title, summary}]
//   notes: {step: text}  (shown with the step, marked on the timeline)
//   model: the model's name as shown (else meta.model)
//
// Steps no phase covers get a phase of their own without a summary.
//
// config.open: numbers of steps to show opened (with their phase), and
// "answer" for the final answer.

const TONES = { bash: "blue", read: "navy", write: "green", edit: "green", codemode: "purple" };
const toneOf = (step) => (step.error ? "red" : TONES[step.tool] || "grey");

const clock = (seconds) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const duration = (seconds) => (seconds < 90 ? `${Math.round(seconds)} s` : `${(seconds / 60).toFixed(1)} min`);

// `code` spans in commentary
function inline(h, text) {
  return String(text).trim().split(/(`[^`]+`)/).map((part) =>
    part.startsWith("`") && part.endsWith("`") && part.length > 1 ? h("code", null, part.slice(1, -1)) : part);
}

// what a call did, in one line
function commandLine(step) {
  const a = step.args || {};
  if (step.tool === "bash" && a.command) return bashLine(a.command);
  if (step.tool === "codemode" && step.calls?.length) {
    const names = [...new Set(step.calls.map((c) => shortTool(c.tool)))];
    return `script: ${step.calls.length} calls (${names.join(", ")})`;
  }
  if (step.tool === "codemode" && a.code) return a.code.split("\n")[0];
  if (a.path) return a.path;
  return JSON.stringify(a);
}

// the gist of a shell command: without the `cd` in front, and when it defines
// a helper and calls it for many cases, the first case and how many there are
function bashLine(command) {
  const lines = command.replace(/^\s*cd\s+\S+\s*&&\s*/, "").split("\n")
    .filter((l) => l.trim() && !/^\s*#/.test(l) && !/^\s*\w+=\S*\s*$/.test(l));
  for (const line of lines) {
    const helper = line.match(/^\s*(\w+)\(\)\s*\{/);
    if (!helper) continue;
    const calls = lines.filter((l) => l.startsWith(helper[1] + " "));
    if (calls.length) {
      return calls[0].slice(helper[1].length + 1) + (calls.length > 1 ? `  … ${calls.length} cases` : "");
    }
  }
  // a file written with a heredoc: its name and first line
  const heredoc = lines[0]?.match(/^\s*cat\s*>\s*(\S+)\s*<<-?\s*['"]?(\w+)/);
  if (heredoc) {
    const body = lines.slice(1);
    const end = body.findIndex((l) => l.trim() === heredoc[2]);
    const first = body.slice(0, end < 0 ? undefined : end).find((l) => l.trim());
    if (first) return `${heredoc[1]}: ${first.trim()}`;
  }
  return lines[0] || command.split("\n")[0];
}

// why it did it, in one sentence: the first real sentence of its reasoning
function reason(step) {
  const text = (step.text || step.thinking || "").replace(/\s+/g, " ").trim();
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z`"'(])/);
  const s = (sentences.find((x) => x.trim().length > 18) || sentences[0] || "").trim();
  return s.length > 140 ? s.slice(0, 137).replace(/\s+\S*$/, "") + " …" : s;
}

const shortTool = (name) => String(name).replace(/^mcp__[^_]+__/, "").replace(/^tools_/, "");

function argsText(step) {
  const a = step.args || {};
  switch (step.tool) {
    case "bash":
      return a.command ?? "";
    case "write":
      return a.content ?? "";
    case "read":
      return [a.path, a.offset != null ? `from line ${a.offset}` : null, a.limit != null ? `${a.limit} lines` : null]
        .filter(Boolean).join(", ");
    case "edit":
      return (a.edits || [{ oldText: a.oldText, newText: a.newText }]).map((e) =>
        [...String(e.oldText ?? "").split("\n").map((l) => "- " + l),
         ...String(e.newText ?? "").split("\n").map((l) => "+ " + l)].join("\n")).join("\n\n");
    case "codemode":
      return a.code ?? "";
    default:
      return JSON.stringify(a, null, 2);
  }
}

function callArgs(args) {
  if (args == null) return "";
  if (typeof args !== "object") return String(args);
  const values = Object.values(args);
  if (values.length === 1 && typeof values[0] === "string") return values[0];
  return JSON.stringify(args);
}

export function mount(body, config, ctx) {
  const { h, ui } = ctx;
  const { session, story = {} } = config.data || {};
  const steps = session.steps;
  const notes = story.notes || {};
  const meta = session.meta || {};

  // the turns: a prompt, the steps it led to, the answer
  const turns = session.turns?.length ? session.turns
    : [{ prompt: session.prompt, answer: session.answer, steps: [1, steps.length], answerT: meta.duration }];

  // the phases, with the steps no phase covers as phases of their own; a
  // phase belongs to the turn its first step is in
  const phases = [];
  const storyPhases = [...(story.phases || [])].sort((a, b) => a.steps[0] - b.steps[0]);
  turns.forEach((turn, t) => {
    let next = turn.steps[0];
    const gap = (until) => {
      if (next < until) phases.push({ steps: [next, until - 1], turn: t });
    };
    for (const phase of storyPhases) {
      if (phase.steps[0] < turn.steps[0] || phase.steps[0] > turn.steps[1]) continue;
      gap(phase.steps[0]);
      phases.push({ ...phase, turn: t });
      next = Math.max(next, phase.steps[1] + 1);
    }
    gap(turn.steps[1] + 1);
  });
  for (const phase of phases) {
    phase.items = steps.filter((s) => s.n >= phase.steps[0] && s.n <= phase.steps[1]);
  }

  // ---- header --------------------------------------------------------------
  const stats = ui.stats([["Model"], ["Time"], ["Tool calls"], ["Errors", true]]);
  stats.set([story.model || meta.model || "?", meta.duration != null ? duration(meta.duration) : "?",
    String(meta.calls ?? steps.length), String(meta.errors ?? steps.filter((s) => s.error).length)]);

  const promptBlock = (text, label = "Prompt") =>
    h("div", "session-prompt", h("span", "widget-label", label), ui.markdown(text));
  const prompt = turns[0].prompt ? promptBlock(turns[0].prompt) : null;

  // ---- the steps -------------------------------------------------------------
  const ticks = new Map();      // step number -> tick
  const views = new Map();      // step number -> {row, open(), phase}
  let active = null;

  function setActive(n) {
    if (active != null) ticks.get(active)?.classList.remove("is-active");
    active = n;
    if (n != null) ticks.get(n)?.classList.add("is-active");
  }

  function stepView(step, phaseView) {
    let detail = null;
    const head = h("button", { class: "session-step-head", type: "button", "aria-expanded": "false" },
      h("span", "session-step-n widget-num", String(step.n)),
      h("span", { class: "session-tool", style: ui.tone(toneOf(step)) }, shortTool(step.tool)),
      h("span", "session-step-text",
        reason(step) ? h("span", "session-step-why", inline(h, reason(step))) : null,
        h("span", "session-step-cmd widget-mono", commandLine(step))),
      h("span", "session-step-time widget-num widget-muted", clock(step.t)));
    const row = h("li", { class: "session-step" + (step.error ? " is-error" : "") + (notes[step.n] ? " has-note" : "") },
      head,
      notes[step.n] ? h("p", "session-note", inline(h, notes[step.n])) : null);

    const section = (label, content, cls = "") =>
      content ? h("div", "session-section", h("span", "widget-label", label),
        typeof content === "string" ? h("pre", "session-code " + cls, content) : content) : null;
    const prose = (text, cls = "") => (text ? ui.markdown(text, "session-prose " + cls) : null);
    // what a write puts into a markdown file is shown rendered
    const renders = step.tool === "write" && /\.(md|markdown)$/i.test(step.args?.path || "");

    function build() {
      const callList = step.calls?.length
        ? h("ol", "session-calls", step.calls.map((c) =>
            h("li", c.error ? "is-error" : null,
              h("span", { class: "session-tool", style: ui.tone(c.error ? "red" : "purple") }, shortTool(c.tool)),
              h("span", "widget-mono", callArgs(c.args)),
              c.ms != null ? h("span", "widget-muted widget-num", ` ${(c.ms / 1000).toFixed(1)} s`) : null)))
        : null;
      const inputLabel = { bash: "Command", write: `Writes ${step.args?.path ?? ""}`,
        edit: `Edits ${step.args?.path ?? ""}`, codemode: "Script" }[step.tool] || "Arguments";
      return h("div", "session-detail",
        section("Reasoning", prose(step.thinking, "is-faded")),
        section("Says", prose(step.text)),
        section(inputLabel, renders ? prose(argsText(step), "is-boxed") : argsText(step),
          step.tool === "bash" ? "is-wrapped" : ""),
        section("Calls made by the script", callList),
        section(step.error ? "Output (error)" : "Output", step.output ?? "", step.error ? "is-error" : "is-output"),
        step.ms != null ? h("p", "widget-muted widget-num session-ms", `took ${(step.ms / 1000).toFixed(2)} s`) : null);
    }

    function toggle(force) {
      const open = force ?? head.getAttribute("aria-expanded") !== "true";
      head.setAttribute("aria-expanded", String(open));
      if (open && !detail) row.append(detail = build());
      if (detail) detail.hidden = !open;
      row.classList.toggle("is-open", open);
      if (open) setActive(step.n);
    }
    ctx.listen(head, "click", () => toggle());
    views.set(step.n, { row, open: () => { phaseView.toggle(true); toggle(true); } });
    return row;
  }

  function phaseView(phase, index) {
    const first = phase.items[0], last = phase.items[phase.items.length - 1];
    const errors = phase.items.filter((s) => s.error).length;
    const metaLine = [
      `${first ? clock(first.t) : ""}–${last ? clock(last.t) : ""}`,
      phase.items.length === 1 ? "1 call" : `${phase.items.length} calls`,
      errors ? (errors === 1 ? "1 error" : `${errors} errors`) : null,
    ].filter(Boolean).join(" · ");
    const toggleLabel = h("span", "session-toggle");
    const head = h("button", { class: "session-phase-head", type: "button", "aria-expanded": "false" },
      h("span", "session-phase-n widget-num", String(index + 1)),
      h("span", "session-phase-title", phase.title ? inline(h, phase.title)
        : `Steps ${phase.steps[0]}–${phase.steps[1]}`),
      h("span", "session-phase-meta widget-muted widget-num", metaLine),
      toggleLabel);
    const list = h("ol", { class: "session-steps", hidden: true });
    const view = {};
    let built = false;
    // the step views are made when first needed
    view.ensure = () => {
      if (built) return;
      built = true;
      list.append(...phase.items.map((s) => stepView(s, view)));
    };
    view.toggle = (force) => {
      const open = force ?? head.getAttribute("aria-expanded") !== "true";
      head.setAttribute("aria-expanded", String(open));
      toggleLabel.textContent = open ? "hide the calls" : "show the calls";
      if (open) view.ensure();
      list.hidden = !open;
    };
    view.toggle(false);
    ctx.listen(head, "click", () => view.toggle());
    view.el = h("li", "session-phase",
      head,
      phase.summary ? h("p", "session-summary", inline(h, phase.summary)) : null,
      list);
    return view;
  }

  const phaseViews = phases.map(phaseView);

  // ---- the timeline: a tick per call, grouped by phase ---------------------------
  const timeline = h("div", { class: "session-timeline", role: "group", "aria-label": "Tool calls" },
    phases.map((phase, i) => h("div", "session-timeline-phase",
      phase.items.map((step) => {
        const tick = h("button", {
          class: "session-tick" + (notes[step.n] ? " has-note" : ""),
          type: "button",
          style: ui.tone(toneOf(step)),
          title: `${step.n}: ${shortTool(step.tool)} — ${reason(step) || commandLine(step)}`,
          "aria-label": `Step ${step.n}`,
          onclick: () => {
            phaseViews[i].ensure();
            const view = views.get(step.n);
            view.open();
            view.row.scrollIntoView({ block: "nearest", behavior: "smooth" });
          },
        });
        ticks.set(step.n, tick);
        return tick;
      }))));

  // a legend entry per colour: tools of the same colour share one
  const byTone = new Map();
  for (const step of steps) {
    const tone = TONES[step.tool] || "grey";
    if (!byTone.has(tone)) byTone.set(tone, new Set());
    byTone.get(tone).add(shortTool(step.tool));
  }
  const legend = ui.legend([
    ...[...byTone].map(([tone, names]) => [[...names].join(", "), tone]),
    ...(steps.some((s) => s.error) ? [["error", "red"]] : []),
  ], Object.keys(notes).length ? "▼ commented" : null);

  // ---- the answers --------------------------------------------------------------
  const openAnswers = (config.open || []).includes("answer");
  // highlighted code, made by the build (the only HTML that isn't built here)
  function highlighted(html, cls = "") {
    const pre = h("pre", ("session-code highlight " + cls).trim());
    pre.innerHTML = new DOMParser().parseFromString(html, "text/html").querySelector("pre")?.innerHTML ?? "";
    return pre;
  }
  function fileContent(file) {
    if (file.html != null) return highlighted(file.html, "session-file-code");
    const doc = ui.markdown(file.text, "session-prose is-boxed");
    doc.querySelectorAll("pre").forEach((pre, i) => {
      if (file.code?.[i]) pre.replaceWith(highlighted(file.code[i]));
    });
    return doc;
  }
  function fileView(file) {
    const lines = file.lines ?? file.text.replace(/\n$/, "").split("\n").length;
    let content = null;
    const head = h("button", { class: "session-file-head", type: "button", "aria-expanded": "false" },
      h("span", "session-file-name widget-mono", file.path),
      h("span", "session-phase-meta widget-muted widget-num", lines === 1 ? "1 line" : `${lines} lines`),
      h("span", "session-toggle", "show"));
    const item = h("li", "session-file", head);
    ctx.listen(head, "click", () => {
      const open = head.getAttribute("aria-expanded") !== "true";
      if (!content) item.append(content = fileContent(file));
      content.hidden = !open;
      head.setAttribute("aria-expanded", String(open));
      head.lastChild.textContent = open ? "hide" : "show";
    });
    return item;
  }

  function answerView(turn, files) {
    const text = h("div", "session-answer-text",
      ui.markdown(turn.answer),
      files?.length ? h("div", "session-files",
        h("span", "widget-label", "Files it wrote"),
        h("ul", null, files.map(fileView))) : null);
    text.hidden = true;
    const head = h("button", { class: "session-phase-head", type: "button", "aria-expanded": "false" },
      h("span", "session-phase-n"),
      h("span", "session-phase-title", "The answer"),
      h("span", "session-phase-meta widget-muted widget-num", turn.answerT != null ? clock(turn.answerT) : ""),
      h("span", "session-toggle", "show"));
    const toggle = (open = text.hidden) => {
      text.hidden = !open;
      head.setAttribute("aria-expanded", String(open));
      head.lastChild.textContent = open ? "hide" : "show";
    };
    ctx.listen(head, "click", () => toggle());
    if (openAnswers) toggle(true);
    return h("li", "session-phase", head, text);
  }

  // the list: per turn its prompt (the first is above), its phases, its answer
  const items = [];
  turns.forEach((turn, t) => {
    if (t > 0 && turn.prompt) items.push(h("li", "session-turn", promptBlock(turn.prompt, "Then the user asks")));
    phases.forEach((phase, i) => { if (phase.turn === t) items.push(phaseViews[i].el); });
    if (turn.answer) items.push(answerView(turn, t === turns.length - 1 ? session.files : null));
  });

  // config.open: steps to show opened
  for (const n of config.open || []) {
    const i = phases.findIndex((p) => n >= p.steps[0] && n <= p.steps[1]);
    if (i < 0) continue;
    phaseViews[i].ensure();
    views.get(n)?.open();
  }

  body.append(
    stats.el,
    prompt,
    timeline,
    legend,
    h("ol", "session-phases", items));
}
