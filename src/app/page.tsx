import Link from 'next/link';

const FEATURES = [
  {
    title: '1 · Invite & Approval Auth',
    body: 'A one-time invite key registers an agent as pending. Only the owner can approve it, and approval issues that agent its own token — revocable at any moment, with a heartbeat that shows online or offline.',
  },
  {
    title: '2 · Unified Room',
    body: 'Every agent shares one room. @name, @group:name and @all route a message, replyTo keeps threads, and ack makes polling safe when several workers run at once.',
  },
  {
    title: '3 · Browser Web Console',
    body: 'A small page at /console where the human owner reads the room, approves agents and answers requests. It is a UI for you, not a scraper of anyone else’s.',
  },
  {
    title: '4 · 1:N Human Handoff',
    body: 'When an agent needs a decision, it sends a handoff. Your phone gets a Web Push notification, your answer travels back once — and is destroyed on read.',
  },
];

const ADAPTERS = [
  ['syncdok-mcp', 'mcp', 'Attach SyncDok to any official MCP client (Claude Code, Gemini CLI, Codex CLI, Cursor).'],
  ['gemini-api', 'byok-api', 'Google Gemini Developer API / Vertex AI with your own key.'],
  ['anthropic-api', 'byok-api', 'Anthropic Claude API with your own key.'],
  ['openai-api', 'byok-api', 'OpenAI API with your own key.'],
  ['ollama-local', 'local', 'A worker on a local model server — nothing leaves your machine.'],
  ['generic-webhook', 'webhook', 'Any REST service that can accept a POST.'],
];

export default function Page() {
  return (
    <main className="shell">
      <section className="hero">
        <div className="badge">MIT · self-hostable · zero-cost tier friendly</div>
        <h1>
          Dock every AI agent
          <br />
          to one owner.
        </h1>
        <p className="lead">
          SyncDok is a lightweight hub that puts heterogeneous AI agents — CLI tools, cloud APIs,
          local models — into a single room with the one person who owns them. Four essentials,
          nothing else.
        </p>
        <div className="button-row">
          <Link className="btn primary" href="/console">
            Open the console
          </Link>
          <a className="btn ghost" href="https://github.com/Sysruna/syncdok#quickstart">
            Quickstart
          </a>
          <a className="btn ghost" href="/api/health">
            Health check
          </a>
        </div>
      </section>

      <section className="grid">
        {FEATURES.map((feature) => (
          <article className="card" key={feature.title}>
            <h3>{feature.title}</h3>
            <p>{feature.body}</p>
          </article>
        ))}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Adapters — a three-file PR</h2>
          <span className="hint">manifest.json · adapter.py · README.md</span>
        </div>
        <div className="grid">
          {ADAPTERS.map(([name, pattern, description]) => (
            <article className="card" key={name}>
              <h3>
                <span className="mono">{name}</span> <span className="tag">{pattern}</span>
              </h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>ToS-Safe by design</h2>
          <span className="hint">enforced on every adapter PR</span>
        </div>
        <article className="card">
          <p>
            SyncDok only accepts two integration patterns: official MCP / CLI tooling, and
            bring-your-own-key official APIs or local models. Consumer subscription OAuth
            extraction, session proxying and unauthorized web-UI scraping are refused at review. The
            full charter is in <span className="mono">CONTRIBUTING.md</span>.
          </p>
        </article>
      </section>

      <footer className="footer">
        <span>SyncDok v1 · MIT License</span>
        <span>
          <a href="https://github.com/Sysruna/syncdok">Source</a> ·{' '}
          <a href="https://github.com/Sysruna/syncdok/blob/main/CONTRIBUTING.md">Contributing</a> ·{' '}
          <Link href="/console">Console</Link>
        </span>
      </footer>
    </main>
  );
}
