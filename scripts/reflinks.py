#!/usr/bin/env python3
"""Rewrite inline Markdown links ``[text](url)`` into reference links
``[text][label]`` with the definitions collected at the end of the post.

Images, code spans, fenced code blocks and front matter are left alone.
Existing reference definitions are reused when the URL matches.

Usage: scripts/reflinks.py FILE...
"""

import re
import sys
from urllib.parse import urlparse

FENCE_RE = re.compile(r"^\s*(```|~~~)")
DEF_RE = re.compile(r"^ {0,3}\[([^\]^][^\]]*)\]:\s*(\S+)", re.MULTILINE)
GENERIC = {
    "here",
    "this",
    "that",
    "link",
    "post",
    "article",
    "blog",
    "blog-post",
    "said",
    "wrote",
    "it",
    "source",
    "this-post",
    "this-article",
    "click-here",
    "here-is",
    "see",
    "the-post",
    "one",
    "this-one",
    "announced",
    "says",
    "argues",
    "noted",
    "mentioned",
    "described",
    "explained",
    "pointed-out",
}
STOP = {"the", "a", "an", "my", "his", "her", "their", "our", "your", "this"}
MAX_WORDS = 4


def slug_words(text):
    text = re.sub(r"[`*_~]", "", text)
    text = re.sub(r"<[^>]+>", "", text)
    return re.findall(r"[a-z0-9]+", text.lower())


def label_from_text(text):
    if re.match(r"\s*(https?://|www\.)", text):
        return None
    words = slug_words(text)
    while words and words[0] in STOP:
        words = words[1:]
    words = words[:MAX_WORDS]
    label = "-".join(words)
    if not label or label in GENERIC or len(label) < 2:
        return None
    return label


def label_from_url(url):
    p = urlparse(url)
    if not p.netloc:
        # internal link like /2025/6/4/changes/
        parts = [x for x in p.path.split("/") if x and not x.isdigit()]
        return (
            "-".join(slug_words(parts[-1] if parts else "home")[:MAX_WORDS]) or "link"
        )
    host = p.netloc.lower().removeprefix("www.")
    host_parts = host.split(".")
    base = host_parts[-2] if len(host_parts) >= 2 else host_parts[0]
    segs = [s for s in p.path.split("/") if s]
    tail = segs[-1] if segs else ""
    tail = re.sub(r"\.(html?|php|aspx?)$", "", tail)
    words = [base] + slug_words(tail)[: MAX_WORDS - 1]
    return "-".join(words)


def find_closing(s, i, open_ch, close_ch):
    """s[i] == open_ch; return index of matching close or -1."""
    depth = 0
    j = i
    while j < len(s):
        c = s[j]
        if c == "\\":
            j += 2
            continue
        if c == "`" and open_ch == "[":
            k = s.find("`", j + 1)
            if k == -1:
                return -1
            j = k + 1
            continue
        if c == open_ch:
            depth += 1
        elif c == close_ch:
            depth -= 1
            if depth == 0:
                return j
        elif c == "\n" and open_ch == "(":
            return -1
        j += 1
    return -1


class Rewriter:
    def __init__(self, text):
        self.text = text
        self.url_to_label = {}
        self.labels = set()
        self.new_defs = []
        for m in DEF_RE.finditer(text):
            label, url = m.group(1), m.group(2).strip("<>")
            self.labels.add(label.lower())
            self.url_to_label.setdefault(url, label)

    def get_label(self, text, url):
        if url in self.url_to_label:
            return self.url_to_label[url]
        base = label_from_text(text) or label_from_url(url)
        label = base
        n = 2
        while label.lower() in self.labels:
            label = f"{base}-{n}"
            n += 1
        self.labels.add(label.lower())
        self.url_to_label[url] = label
        self.new_defs.append((label, url))
        return label

    def rewrite_inline(self, s):
        out = []
        i = 0
        while i < len(s):
            c = s[i]
            if c == "\\":
                out.append(s[i : i + 2])
                i += 2
                continue
            if c == "`":
                m = re.match(r"`+", s[i:])
                ticks = m.group(0)
                k = s.find(ticks, i + len(ticks))
                if k == -1:
                    out.append(ticks)
                    i += len(ticks)
                    continue
                out.append(s[i : k + len(ticks)])
                i = k + len(ticks)
                continue
            if c == "[":
                is_image = i > 0 and s[i - 1] == "!"
                close = find_closing(s, i, "[", "]")
                if close != -1 and close + 1 < len(s) and s[close + 1] == "(":
                    pclose = find_closing(s, close + 1, "(", ")")
                    if pclose != -1:
                        inner = s[i + 1 : close]
                        dest = s[close + 2 : pclose].strip()
                        if is_image or s[i + 1 : i + 2] == "^":
                            # leave images and footnotes alone
                            out.append(s[i : pclose + 1])
                            i = pclose + 1
                            continue
                        m = re.match(r'^<?([^\s>]+)>?(\s+(".*"|\'.*\'|\(.*\)))?$', dest)
                        if not m or not dest:
                            out.append(c)
                            i += 1
                            continue
                        url, title = m.group(1), m.group(3)
                        if title:
                            # titles would be lost; keep inline
                            out.append(s[i : pclose + 1])
                            i = pclose + 1
                            continue
                        new_inner = self.rewrite_inline(inner)
                        label = self.get_label(inner, url)
                        out.append(f"[{new_inner}][{label}]")
                        i = pclose + 1
                        continue
            out.append(c)
            i += 1
        return "".join(out)

    def run(self):
        lines = self.text.split("\n")
        out = []
        i = 0
        # front matter
        if lines and lines[0].strip() == "---":
            j = 1
            while j < len(lines) and lines[j].strip() != "---":
                j += 1
            out.extend(lines[: j + 1])
            i = j + 1
        para = []
        fence = None

        def flush():
            if para and re.match(r"\s*<[a-zA-Z]", para[0]):
                # raw HTML block: markdown is not processed in there
                out.extend(para)
                para.clear()
            elif para:
                out.extend(self.rewrite_inline("\n".join(para)).split("\n"))
                para.clear()

        while i < len(lines):
            line = lines[i]
            m = FENCE_RE.match(line)
            if fence:
                out.append(line)
                if m and line.strip().startswith(fence):
                    fence = None
            elif m:
                flush()
                fence = m.group(1)
                out.append(line)
            elif not line.strip():
                flush()
                out.append(line)
            else:
                para.append(line)
            i += 1
        flush()
        result = "\n".join(out)
        if self.new_defs:
            result = result.rstrip("\n") + "\n\n"
            result += "\n".join(f"[{l}]: {u}" for l, u in self.new_defs) + "\n"
        return result


def main():
    changed = 0
    for path in sys.argv[1:]:
        with open(path, encoding="utf-8") as f:
            text = f.read()
        new = Rewriter(text).run()
        if new != text:
            with open(path, "w", encoding="utf-8") as f:
                f.write(new)
            changed += 1
    print(f"rewrote {changed} file(s)", file=sys.stderr)


if __name__ == "__main__":
    main()
