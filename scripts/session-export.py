#!/usr/bin/env python3
"""Turns a pi session (.jsonl) into the data of the ``session`` widget.

    scripts/session-export.py SESSION.jsonl -o blog/posts/…/POST/session.json \
        [--replace /long/path=~/short] [--max-lines 80]

Keeps what a reader can follow: the prompts, every tool call with the reasoning
before it, its arguments and its output, and the answers.  Drops the
system prompt, signatures and usage.  Long outputs keep their head and tail.
codemode calls keep their script and the tool calls the script made
(``details.calls``).  The commentary that groups the steps into a story is
written by hand next to it (see WIDGETS.md, ``session``).

``--files`` adds the files the agent wrote into the folder it worked in, as
they were at the end.  They are reconstructed by replaying the parts of the
session that write files in a temporary folder: that runs code of the session
(Python heredocs, codemode scripts), so only use it on sessions you trust.
"""

import argparse
import json
import os
import re
import shlex
import subprocess
import tempfile
from datetime import datetime
from pathlib import Path


def parse_time(value):
    if isinstance(value, (int, float)):
        return value / 1000
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def clip(text, max_lines, head_share=0.7):
    lines = text.rstrip("\n").split("\n")
    if len(lines) <= max_lines:
        return "\n".join(lines)
    head = int(max_lines * head_share)
    tail = max_lines - head
    omitted = len(lines) - head - tail
    return "\n".join(lines[:head] + [f"[… {omitted} lines omitted …]"] + lines[-tail:])


class Rewriter:
    def __init__(self, replacements):
        self.replacements = replacements

    def __call__(self, value):
        if isinstance(value, str):
            for old, new in self.replacements:
                value = value.replace(old, new)
            return value
        if isinstance(value, list):
            return [self(v) for v in value]
        if isinstance(value, dict):
            return {k: self(v) for k, v in value.items()}
        return value


def result_text(message, max_lines):
    parts = []
    for part in message.get("content") or []:
        if part.get("type") == "text":
            parts.append(part["text"])
        elif part.get("type") == "image":
            parts.append(f"[image: {part.get('mimeType', 'image')}]")
    text = "".join(parts) if message.get("toolName") == "codemode" else "\n".join(parts)
    if message.get("toolName") == "codemode":
        # "Script completed\nWall time 0.2 seconds\nOutput:\n" is the harness talking
        text = re.sub(r"^Script completed\nWall time [^\n]*\nOutput:\n", "", text)
    return clip(text, max_lines)


def clip_args(args, max_lines, max_write_lines):
    out = {}
    for key, value in args.items():
        # commands and scripts often write files (heredocs), and what an agent
        # writes is often the result: keep more of them than of outputs
        if isinstance(value, str) and key in ("code", "command", "content"):
            value = clip(value, max_write_lines)
        out[key] = value
    return out


def nested_calls(details):
    calls = []
    for call in (details or {}).get("calls") or []:
        args = call.get("args")
        if isinstance(args, str):
            try:
                args = json.loads(args)
            except ValueError:
                pass
        calls.append(
            {
                "tool": call.get("name"),
                "args": args,
                "error": call.get("status") not in (None, "ok"),
                "ms": round(call["durationMs"]) if call.get("durationMs") else None,
            }
        )
    return calls


_HEREDOC_RE = re.compile(r"<<-?\s*(['\"]?)(\w+)\1")
_CAT_RE = re.compile(r"\bcat\s*(>>?)\s*(\S+)\s*<<")
_CD_RE = re.compile(r"(?:^|&&|;)\s*cd\s+([^\s;&|]+)")

# runs a codemode script with tools that only record writes and edits
_CODEMODE_STUB = """
const calls = [];
const tools = new Proxy({}, {get: (_, name) => async (args) => {
  if (name === "edit" || name === "write") calls.push([name, args]);
  return "";
}});
const text = () => {}, store = () => {}, load = () => undefined;
const AsyncFunction = (async () => {}).constructor;
const source = require("fs").readFileSync(0, "utf8");
new AsyncFunction("tools", "text", "store", "load", source)(tools, text, store, load)
  .catch(() => {}).then(() => console.log(JSON.stringify(calls)));
"""


class Replay:
    """The files a session wrote below the folder it ran in (``root``)."""

    def __init__(self, root, folder):
        self.root = root
        self.folder = Path(folder).resolve()
        self.written = []

    def local(self, path, cwd):
        """Where ``path`` of the session is in the replay (None: outside)."""
        path = os.path.normpath(os.path.join(cwd, os.path.expanduser(path)))
        if path != self.root and not path.startswith(self.root + os.sep):
            return None
        return self.folder / os.path.relpath(path, self.root)

    def write(self, path, text, cwd, append=False):
        target = self.local(path, cwd)
        if target is None:
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        with open(target, "a" if append else "w", encoding="utf-8") as f:
            f.write(text)
        if target not in self.written:
            self.written.append(target)

    def call(self, name, args):
        if name == "write":
            self.write(args["path"], args["content"], self.root)
        elif name == "edit":
            target = self.local(args["path"], self.root)
            if target is None:
                return
            text = target.read_text(encoding="utf-8")
            for edit in args["edits"]:
                if text.count(edit["oldText"]) != 1:
                    raise SystemExit(f"replay: an edit of {args['path']} doesn't match")
                text = text.replace(edit["oldText"], edit["newText"])
            self.write(args["path"], text, self.root)
        elif name == "bash":
            self.bash(args["command"])
        elif name == "codemode":
            result = subprocess.run(
                ["node", "-e", _CODEMODE_STUB],
                input=args["code"],
                capture_output=True,
                text=True,
                check=True,
            )
            for nested in json.loads(result.stdout):
                self.call(*nested)

    def sed(self, line, cwd):
        """``sed -i '' EXPRESSION FILE`` on a file the agent wrote."""
        try:
            args = shlex.split(line)
        except ValueError:
            return
        target = self.local(args[-1], cwd)
        if target in self.written:
            subprocess.run([*args[:-1], str(target)], check=False)

    def bash(self, command):
        cwd = self.root
        lines = iter(command.split("\n"))
        for line in lines:
            for folder in _CD_RE.findall(line):
                cwd = os.path.normpath(os.path.join(cwd, os.path.expanduser(folder)))
            if line.startswith("sed -i "):
                self.sed(line, cwd)
            heredoc = _HEREDOC_RE.search(line)
            if not heredoc:
                continue
            body = []
            for text in lines:
                if text.strip() == heredoc.group(2):
                    break
                body.append(text + "\n")
            body = "".join(body)
            cat = _CAT_RE.search(line)
            if cat:
                self.write(cat.group(2), body, cwd, cat.group(1) == ">>")
            elif re.search(r"\bpython3? - <<", line):
                here = self.local(cwd, self.root)
                if here is not None and here.is_dir():
                    # (it may have failed in the session too)
                    subprocess.run(
                        ["python3", "-"], input=body, text=True, cwd=here, check=False
                    )


def written_files(entries, formatters, max_turns=None):
    root = next(e["cwd"] for e in entries if e.get("type") == "session")
    calls = {}
    turns = 0
    with tempfile.TemporaryDirectory() as folder:
        replay = Replay(root, folder)
        for entry in entries:
            message = entry.get("message") or {}
            if message.get("role") == "user":
                turns += 1
                if max_turns is not None and turns > max_turns:
                    break
            for part in message.get("content") or []:
                if isinstance(part, dict) and part.get("type") == "toolCall":
                    calls[part["id"]] = part
            if message.get("role") != "toolResult":
                continue
            call = calls.get(message.get("toolCallId"))
            if call is None:
                continue
            args = call.get("arguments") or {}
            if call["name"] == "read":
                # a file from before the session: the edits need its contents
                target = replay.local(args["path"], root)
                whole = args.get("offset") is None and args.get("limit") is None
                if target and whole and not target.exists():
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_text(
                        "".join(p.get("text", "") for p in message["content"]),
                        encoding="utf-8",
                    )
            elif not (message.get("isError") and call["name"] in ("edit", "write")):
                replay.call(call["name"], args)
        files = []
        for target in replay.written:
            command = formatters.get(target.suffix)
            if command:
                text = subprocess.run(
                    [*shlex.split(os.path.expanduser(command)), str(target)],
                    capture_output=True,
                    text=True,
                    check=True,
                ).stdout
            else:
                text = target.read_text(encoding="utf-8")
            files.append({"path": str(target.relative_to(replay.folder)), "text": text})
        return files


def export(
    path, replacements, max_lines, max_write_lines, max_turns=None, formatters=None
):
    """``formatters`` ({suffix: command}) turns on the files (``--files``)."""
    rewrite = Rewriter(replacements)
    meta = {"model": None, "provider": None, "thinking": None}
    # a turn: a prompt of the user, the steps it led to, the answer
    turns = []
    steps = []
    by_id = {}
    pending_thinking = []
    pending_text = []
    start = end = None
    cost = 0.0
    output_tokens = 0

    with open(path, encoding="utf-8") as f:
        entries = [json.loads(line) for line in f if line.strip()]

    for entry in entries:
        kind = entry.get("type")
        if kind == "session":
            start = parse_time(entry["timestamp"])
        elif kind == "model_change":
            meta["model"] = entry.get("modelId")
            meta["provider"] = entry.get("provider")
        elif kind == "thinking_level_change":
            meta["thinking"] = entry.get("thinkingLevel")
        if kind != "message":
            continue
        message = entry["message"]
        role = message.get("role")
        if role == "user" and max_turns is not None and len(turns) >= max_turns:
            break
        when = parse_time(entry["timestamp"])
        if start is None:
            start = when
        end = when

        if role == "user":
            content = message.get("content")
            if isinstance(content, str):
                text = content
            else:
                text = "\n\n".join(
                    p["text"] for p in content if p.get("type") == "text"
                )
            turns.append(
                {
                    "prompt": text,
                    "t": round(when - start, 1),
                    "steps": [len(steps) + 1, len(steps)],
                }
            )
        elif role == "assistant":
            usage = message.get("usage") or {}
            cost += (usage.get("cost") or {}).get("total") or 0
            output_tokens += usage.get("output") or 0
            calls = []
            for part in message.get("content") or []:
                if part["type"] == "thinking" and part.get("thinking", "").strip():
                    pending_thinking.append(part["thinking"].strip())
                elif part["type"] == "text" and part.get("text", "").strip():
                    pending_text.append(part["text"].strip())
                elif part["type"] == "toolCall":
                    calls.append(part)
            if not calls:
                if pending_text and turns:
                    answer = "\n\n".join(pending_text)
                    turns[-1]["answer"] = (
                        turns[-1]["answer"] + "\n\n" + answer
                        if turns[-1].get("answer")
                        else answer
                    )
                    turns[-1]["answerT"] = round(when - start, 1)
                pending_text = []
                pending_thinking = []
                continue
            for call in calls:
                step = {
                    "n": len(steps) + 1,
                    "t": round(when - start, 1),
                    "tool": call["name"],
                    "args": clip_args(
                        call.get("arguments") or {}, max_lines, max_write_lines
                    ),
                }
                if pending_thinking:
                    step["thinking"] = "\n\n".join(pending_thinking)
                if pending_text:
                    step["text"] = "\n\n".join(pending_text)
                pending_thinking, pending_text = [], []
                steps.append(step)
                by_id[call["id"]] = step
                if turns:
                    turns[-1]["steps"][1] = step["n"]
        elif role == "toolResult":
            step = by_id.get(message.get("toolCallId"))
            if step is None:
                continue
            step["output"] = result_text(message, max_lines)
            if message.get("isError"):
                step["error"] = True
            if message.get("durationMs") is not None:
                step["ms"] = round(message["durationMs"])
            calls = nested_calls(message.get("details"))
            if calls:
                step["calls"] = calls

    meta.update(
        {
            "started": datetime.fromtimestamp(start)
            .astimezone()
            .isoformat(timespec="seconds")
            if start
            else None,
            "duration": round(end - start) if start and end else None,
            "calls": len(steps),
            "errors": sum(1 for s in steps if s.get("error")),
            "cost": round(cost, 4),
            "outputTokens": output_tokens,
        }
    )
    files = {}
    if formatters is not None:
        files["files"] = written_files(entries, formatters, max_turns)
    return rewrite(
        {
            "meta": meta,
            "prompt": turns[0]["prompt"] if turns else "",
            "turns": turns,
            "steps": steps,
            "answer": turns[-1].get("answer", "") if turns else "",
            **files,
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("session")
    parser.add_argument("-o", "--output", required=True)
    parser.add_argument(
        "--replace",
        action="append",
        default=[],
        metavar="OLD=NEW",
        help="replace a string everywhere (paths); the home folder becomes ~",
    )
    parser.add_argument("--max-lines", type=int, default=80)
    parser.add_argument(
        "--turns",
        type=int,
        metavar="N",
        help="keep only the first N prompts of the user and what followed them",
    )
    parser.add_argument(
        "--max-write-lines",
        type=int,
        default=1000,
        help="how much of the files the agent writes to keep",
    )
    parser.add_argument(
        "--files",
        action="store_true",
        help="add the files the agent wrote (replays parts of the session)",
    )
    parser.add_argument(
        "--format",
        action="append",
        default=[],
        metavar="SUFFIX=COMMAND",
        help="with --files: a formatter the agent ran over its files; COMMAND "
        "gets the file and prints the result (.ml='./mlang fmt')",
    )
    args = parser.parse_args()

    replacements = [tuple(r.split("=", 1)) for r in args.replace]
    replacements.append((os.path.expanduser("~"), "~"))
    data = export(
        args.session,
        replacements,
        args.max_lines,
        args.max_write_lines,
        args.turns,
        dict(f.split("=", 1) for f in args.format) if args.files else None,
    )
    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(
        f"{args.output}: {data['meta']['calls']} steps, "
        f"{os.path.getsize(args.output) // 1024} KB"
    )


if __name__ == "__main__":
    main()
