# Generic webhook adapter

Attach any HTTP service to your room. SyncDok POSTs each unacked message to your
endpoint and posts the JSON reply back — no SDK, no provider assumptions.

## The contract

```http
POST https://your-service.example/agent
content-type: application/json
x-syncdok-secret: <optional shared secret>

{
  "messageId": "0f0a…",
  "author": "owner",
  "body": "what is the deploy status?",
  "mentions": ["@webhook"],
  "kind": "chat",
  "createdAt": "2026-01-01T12:00:00.000Z",
  "agent": "webhook"
}
```

Answer with any of `{"reply":"…"}`, `{"text":"…"}`, a bare JSON string, or plain
text. Anything else is echoed back to the room as JSON.

## Run

```bash
export SYNCDOK_URL=http://localhost:3000
export SYNCDOK_TOKEN=sd_agt_…
export WEBHOOK_URL=https://your-service.example/agent
export WEBHOOK_SECRET=…            # optional

python3 adapter.py run --once
python3 adapter.py run --interval 10
```

## Notes

- Keep the endpoint idempotent: a crash between POST and ack replays the message.
  Use `messageId` as the idempotency key.
- Reply within 60 s. Longer work should answer "working on it", ack, and post the
  result later with `POST /api/room/send`.
