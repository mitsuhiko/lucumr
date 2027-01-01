# Interactive figures (widgets)

Charts and small tools inside posts.  A post asks for one in markdown; the
build turns it into a figure, a small runtime on every page mounts it, and the
shared stylesheet makes all of them look like they belong to the same blog.

## In a post

A fenced block whose info string is `widget NAME`, with YAML inside:

````markdown
```widget sankey
data: crates.yaml
title: The top 2,000 crates and what they lock
caption: >
  Counted in crates: a crate with several bugs counts once.
```
````

The build uses these keys itself:

| Key | What |
|---|---|
| `title` | Shown above the widget in small caps (and passed on: charts use it as their accessible name). |
| `caption` | Markdown, shown below the widget.  Put explanations here, not in the widget's code. |
| `data` | A data file (`.json`, `.yaml`, `.yml`) in the post's folder, inlined into the page as `config.data`.  A path starting with `/` is relative to `blog/`.  Several files: a mapping (`{session: session.json, story: story.yaml}`) becomes a mapping of their contents. |
| `height` | Pixels to keep free while the widget loads, so the page doesn't jump. |
| `fallback` | Text for readers without JavaScript. |

Everything else goes to the widget as its configuration.

A post's files live in a folder named like the post, next to it:
`blog/posts/2026/11-28-poisoning-numbers.md` keeps its data in
`blog/posts/2026/11-28-poisoning-numbers/`.  A change to anything in there
rebuilds the post, as does a change to the files of a widget it uses.

Feeds and the markdown copy don't run widgets: in the feeds a figure keeps its
title and caption and gets a link to the post instead of the widget.

## Look

Every widget sits in the text column like an image: no box around it, no
background of its own.  Title and caption are centred above and below it.

## Files

| File | What |
|---|---|
| `generator/widgets.py` | Build side: the registry (`WIDGETS`), the ```` ```widget ```` block, data files, head assets, feeds. |
| `blog/static/widgets/core.js` | On every page: finds `figure[data-widget]`, imports the widget's module, mounts it, unmounts it on htmx navigation; the components (`ctx.ui`). |
| `blog/static/widgets/widgets.css` | On every page: the palette, the figure, and the look of every component and chart class. |
| `blog/static/widgets/NAME.js` | A widget: an ES module. |
| `blog/static/widgets/NAME.css` | Optional, rare: what is that widget's own alone.  It goes into the head of the posts that use it. |

The widgets now: `sankey` (generic), `word-trends` (content for content's
sake), `qwen-tts` (the Qwen3-TTS post; its audio and JSON stay in
`static/qwen3-tts/`), `session` (generic: an agent session, see below).

### Agent sessions

The `session` widget shows a pi session as a story: phases with a title and a
summary each, their tool calls a click away, and under each call the reasoning
before it, the exact command and its output (codemode scripts with the tool
calls they made).  Two files in the post's folder:

1. `session.json`, exported from the session:

   ```sh
   scripts/session-export.py ~/.pi/agent/sessions/…/SESSION.jsonl \
       -o blog/posts/2027/01-01-agents-dont-hallucinate/session.json \
       --replace /Users/me/Development/project=~/project
   ```

   It drops the system prompt and signatures, shortens long outputs (head and
   tail, `--max-lines`) and turns the home folder into `~`.  A session with
   several prompts keeps them as turns (each with its steps and its answer);
   `--turns N` keeps only the first N.  Read through it for
   anything private before publishing.
   `--files` adds the files the agent wrote into its folder, shown under the
   answer with syntax highlighting.  They are reconstructed from the session
   (`write`, `edit`, heredocs, codemode edits), which runs parts of it in a
   temporary folder: only for sessions you trust.  When the agent ran a
   formatter over them, name it: `--format .ml='./mlang fmt'`.  The block's
   `languages: {ml: mlang}` sets the language of a suffix.
2. `story.yaml`, the commentary, by hand: `phases: [{steps: [first, last],
   title, summary}]` (steps are the tool calls, numbered from 1; steps no phase
   covers get a phase of their own) and `notes: {step: text}` for single steps,
   which are marked on the timeline.

````markdown
```widget session
data:
  session: session.json
  story: story.yaml
title: The session
open: [3, answer]  # optional: steps (and the answer) to show opened
```
````

## Writing a widget

```js
// blog/static/widgets/NAME.js
export function mount(body, config, ctx) {
  // body: the empty element to draw into; config: the block, data inlined
  const { ui } = ctx;
  const like = ui.bars([["sounds like me", "orange"]]);
  body.append(ui.status("…"), like.el);
  ctx.onResize((width) => { /* draw at `width` */ });
  return () => { /* optional: undo what ctx doesn't know about */ };
}
```

Then add `"NAME"` to `WIDGETS` in `generator/widgets.py`.

A widget is assembled from the components below; it arranges them, it does not
style them.  Their look lives in `widgets.css` only, so restyling one there
restyles it in every post.  When a widget needs something that isn't here and
another one could use it too, add it as a component (to `ui` in `core.js`, its
style to `widgets.css`) rather than to the widget.  Only what is truly one
widget's own goes into `widgets/NAME.css` (the ribbons of the sankey).

### Components (`ctx.ui`)

Colours are palette names (`"red"`, `"orange"`, …), handed to the component's
CSS as `--tone`.

| Component | Returns | What |
|---|---|---|
| `select(label, [[value, text]], onchange)` | `{el, select}` | A labelled dropdown. |
| `toggles(label, [[value, text]], onpick)` | `{el, buttons, update(value, disabled?)}` | A label and buttons of which one is on. |
| `range({start, end, label, min, max, step, value}, oninput)` | `{el, input}` | A slider between two named ends. |
| `button(text, onclick)` | element | A button. |
| `play(onclick)` | `{el, set(playing)}` | A play/pause icon button. |
| `field(label, control)` | element | A small-caps label over a control. |
| `controls(...children)` | element | A field with a note beside it (stacked on phones). |
| `note(text)` / `status(text)` | element | A faded paragraph beside controls / a line saying what is shown now. |
| `stats([[label, accent?]])` | `{el, set([texts])}` | Numbers with a small-caps label each. |
| `bars([[label, colour]])` | `{el, update([[fraction, text, hidden?]])}` | Horizontal bars. |
| `legend([[label, colour]], note?)` | element | Swatches and labels. |
| `tokens()` | `{el, set([[text, colour \| "off", strong?]])}` | A row of code-like tokens. |
| `entry({action, name, note}, ...content)` | element | An item: a head line (a button, a name, a note), its content below. |
| `markdown(text, class?)` | element | Markdown, rendered: paragraphs, headings, lists, quotes, fenced code, tables, rules; `code`, bold, italics, links.  Builds elements, so the text can't inject markup. |
| `split(main, side)` | element | Content with a narrow column beside it. |
| `canvas(height, draw)` | `{el, redraw}` | A canvas as wide as its box; `draw(g, width, height)` runs on resize, on theme changes and on `redraw()`. |
| `tone(colour)` | string | The `style` that sets `--tone`. |

Classes for what has no component: `widget-row` (a wrapping row),
`widget-grow`, `widget-muted`, `widget-mono`, `widget-num`, `widget-label`,
`widget-panel` (a bordered box), `widget-scroll` (for charts with a minimum
width).

### Charts in SVG

Give the `<svg>` the class `widget-svg` and use the shared classes; colour them
with `style: ui.tone("red")`:

| Class | What |
|---|---|
| `series` | A data line. |
| `point` | A data point. |
| `ref` | A reference line (a mean, a threshold); dashed. |
| `grid`, `axis`, `break` | Gridlines, axes, an axis break. |
| `is-dotted`, `is-dashed`, `is-faint` | Variations of the above. |
| `text.is-strong`, `text.is-toned` | Labels in the text colour or in `--tone` (others are faded). |
| `text.halo` | A label over lines and areas, with a halo in the page colour. |

### The rest of `ctx`

- `h(tag, classOrProps, ...children)` and `svg(tag, props, ...children)` to make
  elements (`onclick` and friends become listeners);
- `onResize(fn, element = body)`: `fn(width)` now and whenever the width changes.
  Draw at the width you get, with text at its real size, instead of scaling an
  SVG `viewBox`: on phones a scaled chart has 6px text;
- `onTheme(fn)`: after the colour scheme changed.  CSS follows by itself; canvases
  need to redraw (`ui.canvas` does);
- `color(name)`: a palette colour (`"red"`), a variable (`"--faded-color"`) or any
  CSS colour, resolved for canvas; `font(px, weight)`: the chart font, for canvas;
- `listen(target, type, fn)` and `cleanup(fn)`: removed or run on unmount;
- `id(prefix)`: a unique id for `aria-*` references.

### Rules

- **No colours in code.**  Use the palette (`blue`, `red`, `navy`, `orange`,
  `purple`, `yellow`, `green`, `grey`; `--chart-grid`, `--chart-text`,
  `--chart-faded`) or the site's variables.  Data colour maps (a spectrogram)
  are the exception.
- **No `<style>` from JavaScript, no fonts or sizes in code** other than in
  canvases (`ctx.font`).
- **No prose in code.**  Explanations go into the post's `caption`, or into the
  block's configuration (as `word-trends` does with `intro`).
- **Data next to the post, code generic.**  Prefer a widget that draws any data
  of its kind (`sankey`) over one made for one post.
- **Clean up.**  Everything registered through `ctx` goes when the page changes;
  module-level state (audio, caches) survives navigation, so stop what plays in
  the function `mount` returns.

## How it runs

`core.js` mounts on load and after htmx swaps a page in.  Before htmx swaps a
page out, and before it snapshots a page for the history, it unmounts: the
widgets' cleanups run and each figure gets its placeholder back, so going back
restores a placeholder that mounts again instead of a lifeless copy of the
widget.  Modules are imported once per page load and stay cached across
navigation.  The widget's stylesheet and a `modulepreload` for its module are
in the head of the posts that use it; htmx's head support adds and removes them
on navigation.  URLs carry a content hash (`static_url`), so caches let go of a
changed widget.
