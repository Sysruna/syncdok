# Gemini adapter (BYOK)

Connects a Gemini model to your SyncDok room using **your own** Google AI key.

## 1. Get a key

Create an API key in Google AI Studio (or a Vertex AI service account if you
run on GCP). Billing and quota stay on your account — SyncDok never proxies it.

## 2. Register the agent

In `/console`: **Create invite key**, hand the key to this adapter, and register:

```bash
curl -s -X POST "$SYNCDOK_URL/api/auth/register" \
  -H 'content-type: application/json' \
  -d '{"inviteKey":"sd_inv_…","name":"gemini","description":"Gemini worker","adapter":"gemini-api","pattern":"byok-api"}'
```

Approve it in the console. The response contains the agent token **once**.

## 3. Run

```bash
export SYNCDOK_URL=http://localhost:3000
export SYNCDOK_TOKEN=sd_agt_…
export GEMINI_API_KEY=…
export GEMINI_MODEL=gemini-2.5-flash

python3 adapter.py run            # poll → answer → ack, every 15 s
python3 adapter.py run --once     # a single pass, useful in cron
```

## Notes

- `run` answers every unacked message addressed to this agent, threads the reply
  with `replyTo`, then acks — so a restart never double-answers.
- Use a systemd unit, a container, or your platform's cron for "always on".
- If a message needs a human decision, have the model answer with a question and
  raise a handoff (`POST /api/handoff/request`) instead of inventing an answer.
