#!/usr/bin/env python3
"""SyncDok adapter — generic REST / webhook bridge.

For an agent that already has an HTTP endpoint. Each unacked room message is
POSTed to WEBHOOK_URL; the endpoint answers JSON and the reply goes back to the
room. This is how you attach a service SyncDok has no manifest for yet.

Request (SyncDok → your endpoint):
    {"messageId","author","body","mentions","kind","createdAt","agent"}

Response (your endpoint → SyncDok) — any of:
    {"reply": "text"}
    {"text": "text"}
    "text"

Environment:
    SYNCDOK_URL        base URL of your SyncDok deployment
    SYNCDOK_TOKEN      agent token issued at approval (sd_agt_…)
    WEBHOOK_URL        https endpoint that answers a message
    WEBHOOK_SECRET     optional shared secret, sent as X-SyncDok-Secret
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
WEBHOOK_URL = os.environ.get("WEBHOOK_URL", "")
WEBHOOK_SECRET = os.environ.get("WEBHOOK_SECRET", "")
AGENT_NAME = os.environ.get("SYNCDOK_AGENT_NAME", "webhook")
TIMEOUT = 60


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


def forward(message: dict[str, Any]) -> str:
    if not WEBHOOK_URL:
        raise SystemExit("WEBHOOK_URL is not set")

    payload = {
        "messageId": message.get("id"),
        "author": message.get("authorName"),
        "body": message.get("body", ""),
        "mentions": message.get("mentions", []),
        "kind": message.get("kind", "chat"),
        "createdAt": message.get("createdAt"),
        "agent": AGENT_NAME,
    }
    headers = {"content-type": "application/json"}
    if WEBHOOK_SECRET:
        headers["x-syncdok-secret"] = WEBHOOK_SECRET

    request = urllib.request.Request(
        WEBHOOK_URL,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers=headers,
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            raw = response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as error:
        return f"(webhook error {error.code})"
    except urllib.error.URLError as error:
        return f"(webhook unreachable: {error.reason})"

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return raw.strip() or "(empty response)"

    if isinstance(data, str):
        return data
    if isinstance(data, dict):
        for key in ("reply", "text", "message", "output"):
            value = data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return json.dumps(data, ensure_ascii=False)[:4000]


def handle(message: dict[str, Any]) -> None:
    send(forward(message), reply_to=message["id"])
    ack([message["id"]])


def run(once: bool = False, interval: int = 10) -> None:
    while True:
        heartbeat()
        for message in poll():
            handle(message)
        if once:
            return
        time.sleep(interval)


def main() -> None:
    parser = argparse.ArgumentParser(description="SyncDok generic webhook adapter")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("poll")
    send_parser = sub.add_parser("send")
    send_parser.add_argument("body")
    send_parser.add_argument("--reply-to", default=None)
    ack_parser = sub.add_parser("ack")
    ack_parser.add_argument("ids", nargs="+")
    run_parser = sub.add_parser("run")
    run_parser.add_argument("--once", action="store_true")
    run_parser.add_argument("--interval", type=int, default=10)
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
