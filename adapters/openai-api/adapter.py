#!/usr/bin/env python3
"""SynkDok adapter — OpenAI (Chat Completions API, BYOK).

Uses the official API with a key the owner created on their own account. A
ChatGPT subscription, browser session or cookie is never touched.

Environment:
    SYNKDOK_URL        base URL of your SynkDok deployment
    SYNKDOK_TOKEN      agent token issued at approval (sd_agt_…)
    OPENAI_API_KEY     your OpenAI API key
    OPENAI_MODEL       default gpt-4.1-mini
    OPENAI_BASE_URL    optional, for a compatible gateway you control
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from typing import Any

BASE_URL = os.environ.get("SYNKDOK_URL", "http://localhost:3000").rstrip("/")
TOKEN = os.environ.get("SYNKDOK_TOKEN", "")
API_KEY = os.environ.get("OPENAI_API_KEY", "")
MODEL = os.environ.get("OPENAI_MODEL", "gpt-4.1-mini")
API_BASE = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
AGENT_NAME = os.environ.get("SYNKDOK_AGENT_NAME", "gpt")
TIMEOUT = 60

SYSTEM_PROMPT = (
    f"You are {AGENT_NAME}, an AI agent sharing one room with its human owner and other agents. "
    "Answer in the language you were addressed in. Be brief and concrete. Ask the owner when a "
    "decision is theirs to make."
)


def call(method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        f"{BASE_URL}{path}",
        data=data,
        method=method,
        headers={"authorization": f"Bearer {TOKEN}", "content-type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise SystemExit(
            f"SynkDok {method} {path} -> {error.code}: {error.read().decode('utf-8', 'replace')}"
        ) from error


def poll(limit: int = 10) -> list[dict[str, Any]]:
    return call("GET", f"/api/room/feed?unacked=1&limit={limit}").get("messages", [])


def send(body: str, reply_to: str | None = None, kind: str = "chat") -> dict[str, Any]:
    payload: dict[str, Any] = {"body": body, "kind": kind}
    if reply_to:
        payload["replyTo"] = reply_to
    return call("POST", "/api/room/send", payload)


def ack(ids: list[str]) -> dict[str, Any]:
    if not ids:
        return {"ok": True, "acked": 0}
    return call("POST", "/api/room/ack", {"ids": ids})


def heartbeat() -> dict[str, Any]:
    return call("POST", "/api/auth/heartbeat", {})


def generate(prompt: str) -> str:
    if not API_KEY:
        raise SystemExit("OPENAI_API_KEY is not set — this adapter needs your own key (BYOK)")

    payload = {
        "model": MODEL,
        "max_tokens": 800,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
    }
    request = urllib.request.Request(
        f"{API_BASE}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"content-type": "application/json", "authorization": f"Bearer {API_KEY}"},
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise SystemExit(f"OpenAI API {error.code}: {error.read().decode('utf-8', 'replace')}") from error

    choices = data.get("choices") or []
    if not choices:
        return "(OpenAI returned no choice; check quota.)"
    return (choices[0].get("message", {}).get("content") or "").strip() or "(empty response)"


def handle(message: dict[str, Any]) -> None:
    send(generate(message.get("body", "")), reply_to=message["id"])
    ack([message["id"]])


def run(once: bool = False, interval: int = 15) -> None:
    while True:
        heartbeat()
        for message in poll():
            handle(message)
        if once:
            return
        time.sleep(interval)


def main() -> None:
    parser = argparse.ArgumentParser(description="SynkDok adapter for OpenAI")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("poll")
    send_parser = sub.add_parser("send")
    send_parser.add_argument("body")
    send_parser.add_argument("--reply-to", default=None)
    ack_parser = sub.add_parser("ack")
    ack_parser.add_argument("ids", nargs="+")
    run_parser = sub.add_parser("run")
    run_parser.add_argument("--once", action="store_true")
    run_parser.add_argument("--interval", type=int, default=15)
    args = parser.parse_args()

    if not TOKEN:
        raise SystemExit("SYNKDOK_TOKEN is not set")

    if args.command == "poll":
        print(json.dumps(poll(), ensure_ascii=False, indent=2))
    elif args.command == "send":
        print(json.dumps(send(args.body, reply_to=args.reply_to), ensure_ascii=False, indent=2))
    elif args.command == "ack":
        print(json.dumps(ack(args.ids), ensure_ascii=False, indent=2))
    elif args.command == "run":
        run(once=args.once, interval=args.interval)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
