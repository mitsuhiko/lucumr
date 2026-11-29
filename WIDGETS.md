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
| `data` | A data file (`.json`, `.yaml`, `.yml`) in the post's folder, inlined into the page as `config.data`.  A path starting with `/` is relative to `blog/`. |
| `frame` | `card` or `plain` (see below); each widget has a default. |
| `height` | Pixels to keep free while the widget loads, so the page doesn't jump. |
| `fallback` | Text for readers without JavaScript. |

Everything else goes to the widget as its configuration.

A post's files live in a folder named like the post, next to it:
`blog/posts/2026/11-28-poisoning-numbers.md` keeps its data in
`blog/posts/2026/11-28-poisoning-numbers/`.  A change to anything in there
rebuilds the post, as does a change to the files of a widget it uses.

Feeds and the markdown copy don't run widgets: in the feeds a figure keeps its
title and caption and gets a link to the post instead of the widget.

## Frames

- **card**: a panel exactly as wide as a code block (30px past the text on each
  side, with the shadow and radius of `pre`), its contents in line with the text.
  On phones it runs to the edges of the screen.  For widgets you operate:
  pickers, sliders, play buttons.
- **plain**: a figure in the text column, centred like an image.  For charts you
  look at.

## Files

| File | What |
|---|---|
| `generator/widgets.py` | Build side: the registry (`WIDGETS`: name → default frame), the ```` ```widget ```` block, data files, head assets, feeds. |
| `blog/static/widgets/core.js` | On every page: finds `figure[data-widget]`, imports the widget's module, mounts it, unmounts it on htmx navigation. |
| `blog/static/widgets/widgets.css` | On every page: the chart palette, frames, title and caption, controls (buttons, selects, sliders, play buttons), bars, legends, stats. |
| `blog/static/widgets/NAME.js` | A widget: an ES module. |
| `blog/static/widgets/NAME.css` | Optional: the layout of that widget's insides.  It goes into the head of the posts that use it. |

The widgets now: `sankey` (generic), `word-trends` (content for content's
sake), `qwen-tts` (the Qwen3-TTS post; its audio and JSON stay in
`static/qwen3-tts/`).

## Writing a widget

```js
// blog/static/widgets/NAME.js
export function mount(body, config, ctx) {
  // body: the empty element to draw into; config: the block, data inlined
  ctx.onResize((width) => { /* draw at `width` */ });
  return () => { /* optional: undo what ctx doesn't know about */ };
}
```

Then add `"NAME": {"frame": "card"}` to `WIDGETS` in `generator/widgets.py`.

`ctx` has:

- `h(tag, classOrProps, ...children)` and `svg(tag, props, ...children)` to make
  elements (`onclick` and friends become listeners);
- `onResize(fn, element = body)`: `fn(width)` now and whenever the width changes.
  Draw at the width you get, with text at its real size, instead of scaling an
  SVG `viewBox`: on phones a scaled chart has 6px text.  When a chart has a
  minimum width, put it in a `div.widget-scroll`;
- `onTheme(fn)`: after the colour scheme changed.  CSS follows by itself; canvases
  need to redraw;
- `color(name)`: a palette colour (`"red"`), a variable (`"--faded-color"`) or any
  CSS colour, resolved for canvas;
- `font(px, weight)`: the chart font, for canvas;
- `listen(target, type, fn)` and `cleanup(fn)`: removed or run on unmount;
- `id(prefix)`: a unique id for `aria-*` references.

Rules that keep them consistent:

- **No colours in code.**  Use the palette (`--chart-blue`, `red`, `navy`,
  `orange`, `purple`, `yellow`, `green`, `grey`, plus `--chart-grid`,
  `--chart-text`, `--chart-faded`) or the site's variables.  Data colour maps
  (a spectrogram) are the exception.
- **No `<style>` from JavaScript, no fonts in code.**  Shared pieces come from
  `widgets.css` (`widget-button`, `widget-select`, `widget-slider`, `widget-play`,
  `widget-label`, `widget-muted`, `widget-row`, `widget-panel`, `widget-stats`,
  `widget-bars`, `widget-legend`, `widget-svg`, `widget-canvas`); the widget's own
  CSS only lays out its insides.  If two widgets need the same thing, it goes into
  `widgets.css`.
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
