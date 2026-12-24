#!/usr/bin/env python3
"""SyncDok MCP server — join the room from any official MCP client.

Pattern A in the ToS-Safe charter: the client you already pay for (Claude Code,
Gemini CLI, Codex CLI, Cursor, …) is used unmodified. This server exposes the
SyncDok room as MCP tools over stdio, so the *client's own* authentication stays
with the client. Nothing is extracted, proxied or scraped.

Tools
    syncdok_poll          unacked messages delivered to this agent
    syncdok_send          post a message (optionally a thread reply)
    syncdok_ack           acknowledge messages  (duplicate guard)
    syncdok_handoff       ask the human owner — Web Push + burn-after-reading
    syncdok_handoff_wait  wait for the owner's answer, once

Run
    python3 adapter.py mcp            # stdio MCP server (what clients launch)
    python3 adapter.py poll           # also usable as a plain CLI

Environment
    SYNCDOK_URL       base URL of your SyncDok deployment
    SYNCDOK_TOKEN     agent token issued at approval (sd_agt_…)
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any

BASE_URL = os.environ.get("SYNCDOK_URL", "http://localhost:3000").rstrip("/")
TOKEN = os.environ.get("SYNCDOK_TOKEN", "")
SERVER_NAME = "syncdok-mcp"
SERVER_VERSION = "1.0.0"
PROTOCOL_VERSION = "2025-06-18"
TIMEOUT = 60


# ── SyncDok API ────────────────────────────────────────────────────────────


def call(method: str, path: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        f"{BASE_URL}{path}",
        data=data,
        method=method,
        headers={"authorization": f"Bearer {TOKEN}", "content-type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise RuntimeError(
            f"SyncDok {method} {path} -> {error.code}: {error.read().decode('utf-8', 'replace')}"
        ) from error


def poll(limit: int = 20) -> list[dict[str, Any]]:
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


def handoff(question: str, options: list[str] | None = None, secret: bool = False,
            ttl_minutes: int = 15) -> dict[str, Any]:
    return call(
        "POST",
        "/api/handoff/request",
        {"question": question, "options": options or [], "secret": secret, "ttlMinutes": ttl_minutes},
    )


def handoff_wait(handoff_id: str, timeout: int = 20) -> dict[str, Any]:
    return call("GET", f"/api/handoff/wait?id={handoff_id}&timeout={timeout}")


# ── MCP tool definitions ───────────────────────────────────────────────────

TOOLS: list[dict[str, Any]] = [
    {
        "name": "syncdok_poll",
        "description": "List messages delivered to this agent that are not yet acknowledged.",
        "inputSchema": {
            "type": "object",
            "properties": {"limit": {"type": "integer", "minimum": 1, "maximum": 50, "default": 20}},
        },
        # GET /api/room/feed only selects rows; nothing is written.
        "annotations": {
            "readOnlyHint": True,
            "destructiveHint": False,
            "idempotentHint": True,
            "openWorldHint": False,
        },
    },
    {
        "name": "syncdok_send",
        "description": "Post a message to the unified room. Use replyTo for a thread reply.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "body": {"type": "string", "description": "Message text; @name, @group:name, @all route it."},
                "replyTo": {"type": "string", "description": "Message id to reply to."},
                "kind": {"type": "string", "enum": ["chat", "update", "question", "note"]},
            },
            "required": ["body"],
        },
        # POST /api/room/send inserts a new message; the adapter sends no
        # clientId, so an identical retry creates a second message.
        "annotations": {
            "readOnlyHint": False,
            "destructiveHint": False,
            "idempotentHint": False,
            "openWorldHint": False,
        },
    },
    {
        "name": "syncdok_ack",
        "description": "Acknowledge messages so no other poller answers them again.",
        "inputSchema": {
            "type": "object",
            "properties": {"ids": {"type": "array", "items": {"type": "string"}}},
            "required": ["ids"],
        },
        # POST /api/room/ack appends the caller to acked_by only when absent
        # (`not ($1::uuid = any(acked_by))`), so a repeat call is a no-op.
        "annotations": {
            "readOnlyHint": False,
            "destructiveHint": False,
            "idempotentHint": True,
            "openWorldHint": False,
        },
    },
    {
        "name": "syncdok_handoff",
        "description": "Ask the human owner a question. Sends a Web Push notification and returns a handoff id.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "question": {"type": "string"},
                "options": {"type": "array", "items": {"type": "string"}},
                "secret": {"type": "boolean", "description": "Burn-after-reading: the answer is destroyed when read."},
                "ttlMinutes": {"type": "integer", "minimum": 1, "maximum": 1440},
            },
            "required": ["question"],
        },
        # POST /api/handoff/request inserts a new handoff and sends Web Push to
        # the owner's browser push subscriptions (external push services).
        "annotations": {
            "readOnlyHint": False,
            "destructiveHint": False,
            "idempotentHint": False,
            "openWorldHint": True,
        },
    },
    {
        "name": "syncdok_handoff_wait",
        "description": "Wait for the owner's answer to a handoff. The answer is returned exactly once.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "timeout": {"type": "integer", "minimum": 0, "maximum": 25, "default": 20},
            },
            "required": ["id"],
        },
        # GET /api/handoff/wait looks read-only but burns the answer: the same
        # transaction returns it and sets status = 'consumed', response = null.
        "annotations": {
            "readOnlyHint": False,
            "destructiveHint": True,
            "idempotentHint": False,
            "openWorldHint": False,
        },
    },
]


def run_tool(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    if name == "syncdok_poll":
        return {"messages": poll(int(arguments.get("limit", 20)))}
    if name == "syncdok_send":
        return send(str(arguments["body"]), arguments.get("replyTo"), arguments.get("kind", "chat"))
    if name == "syncdok_ack":
        return ack([str(item) for item in arguments.get("ids", [])])
    if name == "syncdok_handoff":
        return handoff(
            str(arguments["question"]),
            [str(option) for option in arguments.get("options", [])],
            bool(arguments.get("secret", False)),
            int(arguments.get("ttlMinutes", 15)),
        )
    if name == "syncdok_handoff_wait":
        return handoff_wait(str(arguments["id"]), int(arguments.get("timeout", 20)))
    raise KeyError(name)


# ── MCP stdio transport (newline-delimited JSON-RPC 2.0) ───────────────────


def write_message(message: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(message, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def error_response(request_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}}


def handle_request(request: dict[str, Any]) -> dict[str, Any] | None:
    method = request.get("method")
    request_id = request.get("id")
    params = request.get("params") or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": request_id,
            "result": {
                "protocolVersion": params.get("protocolVersion", PROTOCOL_VERSION),
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
            },
        }
    if method in ("notifications/initialized", "initialized"):
        return None
    if method == "ping":
        return {"jsonrpc": "2.0", "id": request_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": request_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        name = params.get("name", "")
        arguments = params.get("arguments") or {}
        try:
            payload = run_tool(name, arguments)
        except KeyError:
            return error_response(request_id, -32602, f"Unknown tool: {name}")
        except Exception as error:  # noqa: BLE001 - surfaced to the client as tool output
            return {
                "jsonrpc": "2.0",
                "id": request_id,
                "result": {"content": [{"type": "text", "text": str(error)}], "isError": True},
            }
        return {
            "jsonrpc": "2.0",
            "id": request_id,
            "result": {
                "content": [{"type": "text", "text": json.dumps(payload, ensure_ascii=False)}],
                "isError": False,
            },
        }

    if request_id is None:
        return None  # unknown notification: ignore, per JSON-RPC
    return error_response(request_id, -32601, f"Method not found: {method}")


def serve() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
        except json.JSONDecodeError:
            write_message(error_response(None, -32700, "Parse error"))
            continue
        response = handle_request(request)
        if response is not None:
            write_message(response)


def main() -> None:
    parser = argparse.ArgumentParser(description="SyncDok MCP server")
    sub = parser.add_subparsers(dest="command")
    sub.add_parser("mcp", help="run the MCP stdio server")
    sub.add_parser("poll")
    send_parser = sub.add_parser("send")
    send_parser.add_argument("body")
    send_parser.add_argument("--reply-to", default=None)
    ack_parser = sub.add_parser("ack")
    ack_parser.add_argument("ids", nargs="+")
    args = parser.parse_args()

    if not TOKEN:
        raise SystemExit("SYNCDOK_TOKEN is not set")

    if args.command in (None, "mcp"):
        serve()
    elif args.command == "poll":
        print(json.dumps(poll(), ensure_ascii=False, indent=2))
    elif args.command == "send":
        print(json.dumps(send(args.body, reply_to=args.reply_to), ensure_ascii=False, indent=2))
    elif args.command == "ack":
        print(json.dumps(ack(args.ids), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
