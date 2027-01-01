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
from pygments.lexers import get_lexer_for_filename
from pygments.util import ClassNotFound

from generator.config import CONFIG

GENERATOR_FOLDER = Path(__file__).resolve().parent
BLOG_FOLDER = GENERATOR_FOLDER.parent / "blog"
STATIC_FOLDER = BLOG_FOLDER / CONFIG["static_folder"]
WIDGETS_FOLDER = STATIC_FOLDER / "widgets"

# The widgets there are (each has widgets/NAME.js, maybe widgets/NAME.css).
# They all sit in the text column like an image: no box, no background.
WIDGETS = {"sankey", "word-trends", "qwen-tts", "session"}

# Keys of the block the build consumes; everything else goes to the widget.
BUILD_KEYS = {"caption", "height", "fallback", "languages"}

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


_FENCE_RE = re.compile(
    r"^[ \t]*(```|~~~)[ \t]*(\S*)[^\n]*\n(.*?)(?:^[ \t]*\1|\Z)",
    re.MULTILINE | re.DOTALL,
)


def _highlight_files(config):
    """The files of a ``session``: their text highlighted (``html``).  Markdown
    keeps its text, which the widget renders, and gets the highlighted code
    blocks in order (``code``).  ``languages`` of the block maps suffixes to
    languages ({ml: mlang}) where Pygments would guess wrong."""
    # markup imports this module
    from generator.markup import highlight_code

    languages = config.get("languages") or {}
    data = config.get("data")
    session = data.get("session") if isinstance(data, dict) else None
    for file in (session or {}).get("files") or []:
        suffix = Path(file["path"]).suffix.lstrip(".")
        if suffix in ("md", "markdown"):
            file["code"] = [
                str(highlight_code(m.group(3), m.group(2)))
                for m in _FENCE_RE.finditer(file["text"])
            ]
            continue
        language = languages.get(suffix)
        if language is None:
            try:
                language = get_lexer_for_filename(file["path"]).aliases[0]
            except (ClassNotFound, IndexError):
                language = ""
        text = file.pop("text")
        file["lines"] = len(text.splitlines())
        file["html"] = str(highlight_code(text, language))


def render_widget(name, body):
    """HTML of a ``widget NAME`` block with the YAML ``body``."""
    name = name.strip()
    if name not in WIDGETS:
        raise WidgetError(
            f"unknown widget {name!r} (known: {', '.join(sorted(WIDGETS))})"
        )
    if not (WIDGETS_FOLDER / f"{name}.js").is_file():
        raise WidgetError(f"widget {name!r} has no widgets/{name}.js")
    config = yaml.safe_load(body) or {}
    if not isinstance(config, dict):
        raise WidgetError(f"widget {name!r}: the block must be a YAML mapping")

    caption = config.get("caption")
    fallback = config.get(
        "fallback", "This figure is interactive and needs JavaScript."
    )
    height = config.get("height")

    widget_config = {k: v for k, v in config.items() if k not in BUILD_KEYS}
    data = widget_config.get("data")
    if isinstance(data, str):
        widget_config["data"] = _load_data(data)
    elif isinstance(data, dict):
        # several files: {name: file} becomes {name: contents}
        widget_config["data"] = {
            key: _load_data(value)
            if isinstance(value, str) and Path(value).suffix in _DATA_SUFFIXES
            else value
            for key, value in data.items()
        }

    if name == "session":
        _highlight_files({**config, "data": widget_config.get("data")})

    used = _used_widgets.get()
    if used is not None:
        used.append(name)

    style = f' style="--widget-height: {int(height)}px"' if height else ""
    src = static_url(f"widgets/{name}.js")
    parts = [
        f'<figure class="widget widget-{name}" data-widget="{name}"'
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
        # (the folders too: removing a file changes only their mtime)
        deps.extend(p for p in [folder, *folder.rglob("*")])
    names = set(used_widgets(content))
    if names:
        deps.append(WIDGETS_FOLDER)
    for name in names:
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
