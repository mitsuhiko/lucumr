"""Interactive figures ("widgets") in posts.  See WIDGETS.md.

A post asks for one with a fenced block whose info string is ``widget NAME``
and whose body is YAML:

    ```widget sankey
    data: crates.yaml
    title: The top 2,000 crates
    caption: Counted in crates.
    ```

The build turns that into a ``<figure data-widget>`` with the configuration
inlined as JSON, a ``<noscript>`` fallback and a caption, and puts the widget's
stylesheet and module into the page's head.  ``blog/static/widgets/core.js``
(on every page) mounts it.  Feeds get a link to the post instead.
"""

import hashlib
import json
import re
from contextvars import ContextVar
from pathlib import Path

import marko
import yaml
from markupsafe import Markup, escape

from generator.config import CONFIG

GENERATOR_FOLDER = Path(__file__).resolve().parent
BLOG_FOLDER = GENERATOR_FOLDER.parent / "blog"
STATIC_FOLDER = BLOG_FOLDER / CONFIG["static_folder"]
WIDGETS_FOLDER = STATIC_FOLDER / "widgets"

# What a widget looks like unless its block says otherwise.  ``card`` is a
# panel the width of a code block, for widgets with controls; ``plain`` is a
# figure in the text column, for charts that are mostly looked at.
WIDGETS = {
    "sankey": {"frame": "plain"},
    "word-trends": {"frame": "card"},
    "qwen-tts": {"frame": "card"},
}
FRAMES = ("card", "plain")

# Keys of the block the build consumes; everything else goes to the widget.
BUILD_KEYS = {"caption", "frame", "height", "fallback"}

_DATA_SUFFIXES = {".json", ".yaml", ".yml"}

# the markdown file being rendered, and the widgets it used so far
_current_source = ContextVar("widget_source", default=None)
_used_widgets = ContextVar("widget_used", default=None)

# captions are rendered on their own: the post's parser is busy rendering the
# post when it gets to a widget
_caption_parser = marko.Markdown()


class WidgetError(Exception):
    pass


class render_context:
    """Collects the widgets of one markdown render (``with render_context(path)
    as used``) and resolves data files against ``path``."""

    def __init__(self, source_path):
        self.source_path = Path(source_path) if source_path else None
        self.used = []

    def __enter__(self):
        self._tokens = (
            _current_source.set(self.source_path),
            _used_widgets.set(self.used),
        )
        return self.used

    def __exit__(self, *exc):
        _current_source.reset(self._tokens[0])
        _used_widgets.reset(self._tokens[1])


def asset_folder(source_path):
    """Where a post's files live: next to it, in a folder named like it
    (``posts/2026/11-28-poisoning-numbers/`` for ``…/11-28-poisoning-numbers.md``)."""
    source_path = Path(source_path)
    return source_path.parent / source_path.stem


_hash_cache = {}


def static_url(path):
    """URL of a static file with a content hash, so caches let go of it when
    it changes."""
    file = STATIC_FOLDER / path
    try:
        mtime = file.stat().st_mtime
    except FileNotFoundError:
        return f"/static/{path}"
    cached = _hash_cache.get(path)
    if cached is None or cached[0] != mtime:
        digest = hashlib.sha1(file.read_bytes()).hexdigest()[:10]
        cached = _hash_cache[path] = (mtime, digest)
    return f"/static/{path}?v={cached[1]}"


def widget_assets(names):
    """The head entries of the widgets ``names``: (kind, url) pairs."""
    assets = []
    for name in dict.fromkeys(names):
        if (WIDGETS_FOLDER / f"{name}.css").is_file():
            assets.append(("stylesheet", static_url(f"widgets/{name}.css")))
        assets.append(("modulepreload", static_url(f"widgets/{name}.js")))
    return assets


def _load_data(ref):
    source = _current_source.get()
    if ref.startswith("/"):
        path = BLOG_FOLDER / ref.lstrip("/")
    elif source is None:
        raise WidgetError(f"data file {ref!r} outside of a post")
    else:
        path = BLOG_FOLDER / asset_folder(source) / ref
    if path.suffix not in _DATA_SUFFIXES:
        raise WidgetError(f"data file {ref!r}: not one of {sorted(_DATA_SUFFIXES)}")
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        raise WidgetError(f"data file {ref!r} not found (looked at {path})")
    return json.loads(text) if path.suffix == ".json" else yaml.safe_load(text)


def _inline_json(value):
    # safe inside <script>: no "</script>", no "<!--"
    return (
        json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("&", "\\u0026")
    )


def render_widget(name, body):
    """HTML of a ``widget NAME`` block with the YAML ``body``."""
    name = name.strip()
    if name not in WIDGETS:
        raise WidgetError(f"unknown widget {name!r} (known: {', '.join(WIDGETS)})")
    if not (WIDGETS_FOLDER / f"{name}.js").is_file():
        raise WidgetError(f"widget {name!r} has no widgets/{name}.js")
    config = yaml.safe_load(body) or {}
    if not isinstance(config, dict):
        raise WidgetError(f"widget {name!r}: the block must be a YAML mapping")

    frame = config.get("frame", WIDGETS[name]["frame"])
    if frame not in FRAMES:
        raise WidgetError(f"widget {name!r}: frame must be one of {FRAMES}")
    caption = config.get("caption")
    fallback = config.get(
        "fallback", "This figure is interactive and needs JavaScript."
    )
    height = config.get("height")

    widget_config = {k: v for k, v in config.items() if k not in BUILD_KEYS}
    if isinstance(widget_config.get("data"), str):
        widget_config["data"] = _load_data(widget_config["data"])

    used = _used_widgets.get()
    if used is not None:
        used.append(name)

    style = f' style="--widget-height: {int(height)}px"' if height else ""
    src = static_url(f"widgets/{name}.js")
    parts = [
        f'<figure class="widget widget-{name} widget-{frame}" data-widget="{name}"'
        + f' data-widget-src="{src}"{style}>',
    ]
    if config.get("title"):
        parts.append(f'<p class="widget-title">{escape(config["title"])}</p>')
    parts.append(
        f'<script type="application/json" class="widget-config">'
        f"{_inline_json(widget_config)}</script>"
    )
    parts.append(
        f'<div class="widget-body"><noscript><p class="widget-fallback">'
        f"{escape(fallback)}</p></noscript></div>"
    )
    if caption:
        parts.append(
            f"<figcaption>{_caption_parser(str(caption)).strip()}</figcaption>"
        )
    parts.append("</figure>\n")
    return "".join(parts)


def used_widgets(content):
    """Names of the widgets a post's markdown asks for, without rendering it."""
    return re.findall(r"^\s*(?:```|~~~)\s*widget\s+([\w-]+)", content, re.MULTILINE)


def dependencies(source_path, content):
    """Files besides the post itself whose change makes its page stale: its
    asset folder and the files of the widgets it uses."""
    deps = []
    folder = BLOG_FOLDER / asset_folder(source_path)
    if folder.is_dir():
        deps.extend(p for p in folder.rglob("*") if p.is_file())
    for name in set(used_widgets(content)):
        deps.extend(WIDGETS_FOLDER.glob(f"{name}.*"))
    return deps


# every page loads these (layout.html): a change to them is a change to every page
SHARED_FILES = (WIDGETS_FOLDER / "core.js", WIDGETS_FOLDER / "widgets.css")


_FEED_WIDGET_BODY_RE = re.compile(
    r'<script type="application/json" class="widget-config">.*?</script>'
    r'|<div class="widget-body">.*?</div>',
    re.DOTALL,
)

_FEED_FIGURE_RE = re.compile(r'<figure class="widget [^"]*" data-widget="[^"]*"[^>]*>')
_FEED_TITLE_RE = re.compile(r'<p class="widget-title">(.*?)</p>', re.DOTALL)


def feed_html(html, post_url):
    """Widgets in feeds: the caption stays, the widget becomes a link to the post."""
    link = Markup(
        '<p class="widget-feed"><em><a href="{0}">Interactive figure: see it in '
        "the post on the website.</a></em></p>"
    ).format(post_url)

    def replace(match):
        return link if match.group(0).startswith("<div") else ""

    html = _FEED_WIDGET_BODY_RE.sub(replace, html)
    html = _FEED_FIGURE_RE.sub("<figure>", html)
    return _FEED_TITLE_RE.sub(r"<p><strong>\1</strong></p>", html)
