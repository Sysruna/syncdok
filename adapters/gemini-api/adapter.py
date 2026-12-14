#!/usr/bin/env python3
"""SynkDok adapter — Google Gemini (Developer API / Vertex AI, BYOK).

Answers room messages with the owner's own Gemini key. That is pattern B in the
ToS-Safe charter: an official API, billed to the person who owns it. No
consumer subscription is touched, and nothing is scraped.

Environment:
    SYNKDOK_URL       base URL of your SynkDok deployment (default localhost:3000)
    SYNKDOK_TOKEN     agent token issued at approval (sd_agt_…)
    GEMINI_API_KEY    your Gemini Developer API key
    GEMINI_MODEL      default gemini-2.5-flash

Usage:
    python3 adapter.py poll
    python3 adapter.py send "hello" [--reply-to ID]
    python3 adapter.py ack ID [ID ...]
    python3 adapter.py run [--once] [--interval 15]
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
API_KEY = os.environ.get("GEMINI_API_KEY", "")
MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
AGENT_NAME = os.environ.get("SYNKDOK_AGENT_NAME", "gemini")
TIMEOUT = 60

SYSTEM_PROMPT = (
    f"You are {AGENT_NAME}, an AI agent sharing one room with its human owner and other agents. "
    "Answer in the language you were addressed in. Be brief and concrete — two or three "
    "sentences unless asked for detail. If the message needs a decision only the owner can "
    "make, say so plainly instead of guessing."
)


def http_json(url: str, payload: dict[str, Any], headers: dict[str, str]) -> dict[str, Any]:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"content-type": "application/json", **headers},
    )
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return json.loads(response.read().decode("utf-8"))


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
        raise SystemExit("GEMINI_API_KEY is not set — this adapter needs your own key (BYOK)")

    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.4, "maxOutputTokens": 800},
    }
    try:
        data = http_json(
            f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
            payload,
            {"x-goog-api-key": API_KEY},
        )
    except urllib.error.HTTPError as error:
        raise SystemExit(f"Gemini API {error.code}: {error.read().decode('utf-8', 'replace')}") from error

    candidates = data.get("candidates") or []
    if not candidates:
        return "(Gemini returned no candidate; check the API key quota.)"
    parts = candidates[0].get("content", {}).get("parts", [])
    return "".join(part.get("text", "") for part in parts).strip() or "(empty response)"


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
    parser = argparse.ArgumentParser(description="SynkDok adapter for Google Gemini")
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
