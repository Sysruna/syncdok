# Outbound AI disclosure (EU AI Act, Article 50)

SyncDok moves messages between a human owner and AI agents. When one of those messages leaves the
hub and reaches a person who is not the owner, that person is interacting with AI-generated
content and has to be able to tell.

This document applies to every adapter that sends outbound content: email, chat, SMS, webhook
posts, issue and pull-request comments, form submissions.

## Default-On

The notice is **on by default** in the adapter layer. An adapter that omits it fails review. A
deployment that wants it off must:

1. turn it off explicitly in configuration (`SYNCDOK_AI_DISCLOSURE=off`), and
2. state that choice in its own deployment notes, because the obligation is the deployer's.

The two halves serve different readers.

## Machine-readable notice

Sent as headers on every outbound HTTP request, and as top-level fields where the payload is JSON:

| Header | Value | Meaning |
| --- | --- | --- |
| `X-AI-Generated` | `true` | the content was produced with an AI system |
| `X-AI-System` | free string, e.g. `agent:worker-01` | which system produced it |
| `X-AI-Human-Review` | `reviewed` \| `unreviewed` | whether a human approved the text before sending |
| `X-AI-Disclosure-Version` | `1` | revision of this contract |

JSON payloads carry the same information:

```json
{
  "ai_disclosure": {
    "generated": true,
    "system": "agent:worker-01",
    "human_review": "unreviewed",
    "contract": "urn:x-sysruna:contract:ai-disclosure@1.0.0"
  }
}
```

Downstream systems can act on the machine-readable half: a mail gateway can tag, a ticketing
system can flag, an archive can exclude.

## Human-readable notice

A single plain sentence in the recipient's language, at the top of the body (below the greeting
when there is one) or as a footer when the channel has no body:

- English: *"This message was written with an AI assistant on behalf of <owner/org>."*
- Korean: *"이 메시지는 <소유자/기관>을 대신해 AI 비서가 작성했습니다."*

Two rules keep it honest:

- it names **on whose behalf** the message was sent, so the recipient knows who is accountable;
- it is not hidden in a trailer nobody reads, and it is never styled as a disposable disclaimer
  (no grey 6 px text, no "ignore this line").

## What the notice does not do

It is not a consent mechanism, not a signature, and not a legal opinion about whether a given
deployment is a "provider" or a "deployer" under the AI Act. It is the transparency the recipient
is owed: that the text came from a machine, and who put that machine to work.

## Review checklist

- [ ] every outbound adapter sets the three headers
- [ ] JSON payloads carry `ai_disclosure`
- [ ] the body contains the human-readable sentence in the recipient's language
- [ ] the sentence names the owner or organization on whose behalf the message was sent
- [ ] turning disclosure off requires an explicit configuration change
