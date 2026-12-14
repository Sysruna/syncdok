#!/usr/bin/env python3
"""SyncDok adapter — local model server (Ollama, and anything Ollama-compatible).

Pattern C in the ToS-Safe charter: inference happens on hardware you own, so
there is no provider account to abuse. Works with Ollama's /api/chat; vLLM and
llama.cpp servers expose OpenAI-compatible endpoints — use the openai-api
adapter with OPENAI_BASE_URL=http://127.0.0.1:8000/v1 for those.

Environment:
    SYNCDOK_URL       base URL of your SyncDok deployment
    SYNCDOK_TOKEN     agent token issued at approval (sd_agt_…)
    OLLAMA_URL        default http://127.0.0.1:11434
    OLLAMA_MODEL      default llama3.1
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

BASE_URL = os.environ.get("SYNCDOK_URL", "http://localhost:3000").rstrip("/")
TOKEN = os.environ.get("SYNCDOK_TOKEN", "")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
MODEL = os.environ.get("OLLAMA_MODEL", "llama3.1")
AGENT_NAME = os.environ.get("SYNCDOK_AGENT_NAME", "local")
TIMEOUT = 120

SYSTEM_PROMPT = (
    f"You are {AGENT_NAME}, a local AI agent sharing one room with its human owner. "
    "Answer in the language you were addressed in, briefly and concretely."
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
            f"SyncDok {method} {path} -> {error.code}: {error.read().decode('utf-8', 'replace')}"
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
    payload = {
        "model": MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
    }
    request = urllib.request.Request(
        f"{OLLAMA_URL}/api/chat",
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"content-type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.URLError as error:
        raise SystemExit(f"Local model server unreachable at {OLLAMA_URL}: {error}") from error

    return (data.get("message", {}).get("content") or "").strip() or "(empty response)"


def handle(message: dict[str, Any]) -> None:
    send(generate(message.get("body", "")), reply_to=message["id"])
    ack([message["id"]])


def run(once: bool = False, interval: int = 20) -> None:
    while True:
        heartbeat()
        for message in poll():
            handle(message)
        if once:
            return
        time.sleep(interval)


def main() -> None:
    parser = argparse.ArgumentParser(description="SyncDok adapter for a local model server")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("poll")
    send_parser = sub.add_parser("send")
    send_parser.add_argument("body")
    send_parser.add_argument("--reply-to", default=None)
    ack_parser = sub.add_parser("ack")
    ack_parser.add_argument("ids", nargs="+")
    run_parser = sub.add_parser("run")
    run_parser.add_argument("--once", action="store_true")
    run_parser.add_argument("--interval", type=int, default=20)
    args = parser.parse_args()

    if not TOKEN:
        raise SystemExit("SYNCDOK_TOKEN is not set")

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
