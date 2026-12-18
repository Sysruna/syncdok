'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// ── types mirrored from the API ────────────────────────────────────────────

interface AgentInfo {
  id: string;
  name: string;
  description: string;
  adapter: string;
  pattern: string;
  status: 'pending' | 'active' | 'revoked';
  tokenPrefix: string;
  online: boolean;
  lastSeenAt: string | null;
  createdAt: string;
}

interface MessageInfo {
  id: string;
  authorKind: 'agent' | 'owner';
  authorName: string;
  kind: string;
  body: string;
  mentions: string[];
  replyTo: string | null;
  createdAt: string;
  ackedByMe: boolean;
  ackCount: number;
}

interface HandoffInfo {
  id: string;
  question: string;
  options: string[];
  secret: boolean;
  status: string;
  createdAt: string;
  expiresAt: string;
  expiresInSeconds: number;
  response?: string | null;
  agentName?: string;
}

interface SessionInfo {
  checked: boolean;
  authenticated: boolean;
  pushConfigured: boolean;
  vapidPublicKey: string | null;
}

class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    ...init,
  });
  const text = await response.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!response.ok) {
    throw new ApiError(response.status, String(data.error ?? response.status));
  }
  return data as T;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff)) return '';
  const seconds = Math.round(diff / 1000);
  if (seconds < 60) return `${Math.max(seconds, 0)}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function timeLeft(iso: string): string {
  const diff = Date.parse(iso) - Date.now();
  if (diff <= 0) return 'expired';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return `${Math.ceil(diff / 1000)}s left`;
  if (minutes < 60) return `${minutes}m left`;
  return `${Math.floor(minutes / 60)}h left`;
}

function urlBase64ToBytes(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalised = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalised);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export default function ConsolePage() {
  const [session, setSession] = useState<SessionInfo>({
    checked: false,
    authenticated: false,
    pushConfigured: false,
    vapidPublicKey: null,
  });
  const [keyInput, setKeyInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [handoffs, setHandoffs] = useState<HandoffInfo[]>([]);
  const [messages, setMessages] = useState<MessageInfo[]>([]);
  const [unacked, setUnacked] = useState(0);
  const [compose, setCompose] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<{ label: string; value: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pushState, setPushState] = useState<'idle' | 'on' | 'error'>('idle');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const flash = useCallback((message: string) => {
    setNotice(message);
    setError('');
    window.setTimeout(() => setNotice(''), 5000);
  }, []);

  const fail = useCallback((message: string) => {
    setError(message);
    setNotice('');
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const data = await api<{ authenticated: boolean; pushConfigured: boolean; vapidPublicKey: string | null }>(
        '/api/owner/session',
      );
      setSession({
        checked: true,
        authenticated: data.authenticated,
        pushConfigured: data.pushConfigured,
        vapidPublicKey: data.vapidPublicKey,
      });
    } catch {
      setSession((prev) => ({ ...prev, checked: true, authenticated: false }));
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [agentData, handoffData, feedData] = await Promise.all([
        api<{ agents: AgentInfo[] }>('/api/auth/agents'),
        api<{ handoffs: HandoffInfo[] }>('/api/handoff/list?status=open'),
        api<{ messages: MessageInfo[]; counts: { unacked: number } }>('/api/room/feed?limit=60'),
      ]);
      setAgents(agentData.agents);
      setHandoffs(handoffData.handoffs);
      setMessages(feedData.messages);
      setUnacked(feedData.counts.unacked);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSession((prev) => ({ ...prev, authenticated: false }));
      }
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!session.authenticated) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(timer);
  }, [session.authenticated, refresh]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setLoginError('');
    try {
      await api('/api/owner/session', { method: 'POST', body: JSON.stringify({ key: keyInput }) });
      setKeyInput('');
      await loadSession();
    } catch (err) {
      setLoginError(err instanceof ApiError ? 'That key was not accepted.' : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await api('/api/owner/session', { method: 'DELETE' }).catch(() => undefined);
    setSession({ checked: true, authenticated: false, pushConfigured: false, vapidPublicKey: null });
    setAgents([]);
    setHandoffs([]);
    setMessages([]);
  }

  async function createInvite() {
    setBusy(true);
    try {
      const data = await api<{ invite: { key: string; expiresAt: string } }>('/api/auth/invite', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setRevealed({ label: `Invite key · expires ${new Date(data.invite.expiresAt).toLocaleString()}`, value: data.invite.key });
      flash('Invite created — copy it now, it is shown once.');
      await refresh();
    } catch {
      fail('Could not create an invite.');
    } finally {
      setBusy(false);
    }
  }

  async function approve(agentId: string, name: string) {
    setBusy(true);
    try {
      const data = await api<{ token: string }>('/api/auth/approve', {
        method: 'POST',
        body: JSON.stringify({ agentId }),
      });
      setRevealed({ label: `Agent token for ${name} · shown once`, value: data.token });
      flash(`${name} approved.`);
      await refresh();
    } catch {
      fail('Approval failed.');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(agentId: string, name: string) {
    if (!window.confirm(`Revoke ${name}? Its token stops working immediately.`)) return;
    setBusy(true);
    try {
      await api('/api/auth/revoke', { method: 'POST', body: JSON.stringify({ agentId }) });
      flash(`${name} revoked.`);
      await refresh();
    } catch {
      fail('Revoke failed.');
    } finally {
      setBusy(false);
    }
  }

  async function respond(handoff: HandoffInfo) {
    const answer = (answers[handoff.id] ?? '').trim();
    if (answer === '') {
      fail('Write an answer first.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/handoff/respond', {
        method: 'POST',
        body: JSON.stringify({ id: handoff.id, response: answer }),
      });
      setAnswers((prev) => ({ ...prev, [handoff.id]: '' }));
      flash('Answer delivered to the agent.');
      await refresh();
    } catch (err) {
      fail(
        err instanceof ApiError && err.code === 'seal_key_missing'
          ? 'This handoff is secret: set SYNCDOK_SEAL_KEY on the server.'
          : 'Could not send the answer.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const body = compose.trim();
    if (body === '') return;
    setBusy(true);
    try {
      await api('/api/room/send', {
        method: 'POST',
        body: JSON.stringify({ body, replyTo: replyTo?.id ?? null }),
      });
      setCompose('');
      setReplyTo(null);
      await refresh();
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch {
      fail('Message not sent.');
    } finally {
      setBusy(false);
    }
  }

  async function ack(message: MessageInfo) {
    try {
      await api('/api/room/ack', { method: 'POST', body: JSON.stringify({ ids: [message.id] }) });
      await refresh();
    } catch {
      fail('Could not mark as read.');
    }
  }

  async function enablePush() {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('unsupported');
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('denied');
      const registration = await navigator.serviceWorker.register('/sw.js');
      const key = session.vapidPublicKey;
      if (!key) throw new Error('no-vapid');
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToBytes(key) as unknown as BufferSource,
      });
      await api('/api/handoff/subscribe', {
        method: 'POST',
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      setPushState('on');
      flash('This device will now receive handoff notifications.');
    } catch {
      setPushState('error');
      fail('Push could not be enabled on this device.');
    }
  }

  const pendingAgents = useMemo(() => agents.filter((agent) => agent.status === 'pending'), [agents]);
  const activeAgents = useMemo(() => agents.filter((agent) => agent.status === 'active'), [agents]);
  const onlineCount = useMemo(() => activeAgents.filter((agent) => agent.online).length, [activeAgents]);
  const openHandoffs = useMemo(
    () => handoffs.filter((handoff) => handoff.status === 'pending'),
    [handoffs],
  );
  const threadParent = useMemo(() => {
    const map = new Map<string, MessageInfo>();
    for (const message of messages) map.set(message.id, message);
    return map;
  }, [messages]);

  if (!session.checked) {
    return (
      <main className="shell">
        <div className="empty">Loading console…</div>
      </main>
    );
  }

  if (!session.authenticated) {
    return (
      <main className="shell">
        <div className="login-wrap">
          <div className="badge">SyncDok · owner console</div>
          <h1 style={{ fontSize: '1.6rem', margin: '0 0 8px' }}>Sign in</h1>
          <p style={{ color: 'var(--muted)', marginTop: 0 }}>
            Enter the owner key configured as <span className="mono">SYNCDOK_OWNER_KEY</span>.
          </p>
          <form onSubmit={login}>
            <div className="field">
              <label htmlFor="owner-key">Owner key</label>
              <input
                id="owner-key"
                type="password"
                autoComplete="current-password"
                value={keyInput}
                onChange={(event) => setKeyInput(event.target.value)}
                placeholder="long random string"
              />
            </div>
            <button className="btn primary" type="submit" disabled={busy || keyInput.length < 8}>
              Sign in
            </button>
            {loginError !== '' && <p className="error">{loginError}</p>}
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="shell">
      <div className="topbar">
        <div className="brand">
          Sync<span>Dok</span> · owner console
        </div>
        <div className="status-line">
          <span>
            <span className={`dot ${onlineCount > 0 ? 'on' : 'off'}`} />
            {onlineCount}/{activeAgents.length} agents online
          </span>
          <span>{pendingAgents.length} pending</span>
          <span>{openHandoffs.length} handoffs</span>
          <span>{unacked} unread</span>
          <button className="btn ghost" type="button" onClick={() => void refresh()}>
            Refresh
          </button>
          <button className="btn ghost" type="button" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </div>

      {notice !== '' && <p className="notice">{notice}</p>}
      {error !== '' && <p className="error">{error}</p>}

      {revealed && (
        <section className="section">
          <div className="row" style={{ display: 'block' }}>
            <div className="meta">{revealed.label}</div>
            <div className="secret-box">{revealed.value}</div>
            <div className="button-row" style={{ marginTop: 10 }}>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(revealed.value);
                  flash('Copied to clipboard.');
                }}
              >
                Copy
              </button>
              <button className="btn ghost" type="button" onClick={() => setRevealed(null)}>
                Hide
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-head">
          <h2>Human handoff</h2>
          <span className="hint">
            {session.pushConfigured ? (
              <button className="btn ghost" type="button" onClick={() => void enablePush()}>
                {pushState === 'on' ? 'Notifications on' : 'Enable push on this device'}
              </button>
            ) : (
              'Web Push not configured (VAPID keys missing)'
            )}
          </span>
        </div>
        {openHandoffs.length === 0 && <div className="empty">No agent is waiting on you.</div>}
        {openHandoffs.map((handoff) => (
          <div className="row" key={handoff.id} style={{ display: 'block' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <strong>
                {handoff.agentName ?? 'agent'} · {handoff.question}
              </strong>
              <span className="meta">
                {handoff.secret && <span className="tag pending">secret</span>} {timeLeft(handoff.expiresAt)}
              </span>
            </div>
            {handoff.options.length > 0 && (
              <div className="button-row" style={{ marginTop: 10 }}>
                {handoff.options.map((option) => (
                  <button
                    key={option}
                    className="btn"
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [handoff.id]: option }))}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
            <div className="field" style={{ marginTop: 10 }}>
              <textarea
                value={answers[handoff.id] ?? ''}
                onChange={(event) =>
                  setAnswers((prev) => ({ ...prev, [handoff.id]: event.target.value }))
                }
                placeholder={handoff.secret ? 'Answer (destroyed when the agent reads it)' : 'Your answer'}
              />
            </div>
            <button className="btn primary" type="button" disabled={busy} onClick={() => void respond(handoff)}>
              Send answer
            </button>
          </div>
        ))}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Agents</h2>
          <span className="hint">
            <button className="btn ghost" type="button" disabled={busy} onClick={() => void createInvite()}>
              Create invite key
            </button>
          </span>
        </div>
        {pendingAgents.map((agent) => (
          <div className="row" key={agent.id}>
            <div>
              <strong>{agent.name}</strong> <span className="tag pending">pending</span>
              <div className="meta">
                {agent.description || 'no description'} · {timeAgo(agent.createdAt)}
              </div>
            </div>
            <div className="button-row">
              <button
                className="btn primary"
                type="button"
                disabled={busy}
                onClick={() => void approve(agent.id, agent.name)}
              >
                Approve
              </button>
              <button className="btn danger" type="button" disabled={busy} onClick={() => void revoke(agent.id, agent.name)}>
                Reject
              </button>
            </div>
          </div>
        ))}
        {agents.filter((agent) => agent.status !== 'pending').length === 0 && pendingAgents.length === 0 && (
          <div className="empty">No agents yet. Create an invite key and hand it to an agent operator.</div>
        )}
        {agents
          .filter((agent) => agent.status !== 'pending')
          .map((agent) => (
            <div className="row" key={agent.id}>
              <div>
                <span className={`dot ${agent.online ? 'on' : 'off'}`} />
                <strong>{agent.name}</strong>{' '}
                <span className={`tag ${agent.status}`}>{agent.status}</span>{' '}
                {agent.pattern && <span className="tag">{agent.pattern}</span>}
                <div className="meta">
                  {agent.tokenPrefix ? `${agent.tokenPrefix}…` : 'no token'}
                  {agent.lastSeenAt ? ` · seen ${timeAgo(agent.lastSeenAt)}` : ' · never seen'}
                </div>
              </div>
              <div className="button-row">
                {agent.status === 'active' && (
                  <button className="btn danger" type="button" disabled={busy} onClick={() => void revoke(agent.id, agent.name)}>
                    Revoke
                  </button>
                )}
              </div>
            </div>
          ))}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Unified room</h2>
          <span className="hint">@name · @group:name · @all</span>
        </div>
        <div className="messages">
          {messages.length === 0 && <div className="empty">Nothing said yet.</div>}
          {messages.map((message) => {
            const parent = message.replyTo ? threadParent.get(message.replyTo) : undefined;
            return (
              <article className={`message ${message.authorKind === 'owner' ? 'mine' : ''}`} key={message.id}>
                <div className="who">
                  <strong>{message.authorName}</strong>
                  <span className={`tag ${message.authorKind === 'owner' ? 'active' : ''}`}>{message.kind}</span>
                  <span>{timeAgo(message.createdAt)}</span>
                  {message.ackCount > 0 && <span>{message.ackCount} acked</span>}
                  {parent && (
                    <span className="meta">
                      ↳ {parent.authorName}: {parent.body.slice(0, 60)}
                      {parent.body.length > 60 ? '…' : ''}
                    </span>
                  )}
                </div>
                <div className="body">{message.body}</div>
                <div className="actions">
                  {message.authorKind !== 'owner' && !message.ackedByMe && (
                    <button className="btn ghost" type="button" onClick={() => void ack(message)}>
                      Mark read
                    </button>
                  )}
                  <button
                    className="btn ghost"
                    type="button"
                    onClick={() => setReplyTo({ id: message.id, name: message.authorName })}
                  >
                    Reply
                  </button>
                </div>
              </article>
            );
          })}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={sendMessage} style={{ marginTop: 14 }}>
          {replyTo && (
            <div className="meta" style={{ marginBottom: 6 }}>
              Replying to {replyTo.name}{' '}
              <button className="btn ghost" type="button" onClick={() => setReplyTo(null)}>
                cancel
              </button>
            </div>
          )}
          <textarea
            value={compose}
            onChange={(event) => setCompose(event.target.value)}
            placeholder="Message the room — @agent, @group:ops or @all. No mention reaches every agent."
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) void sendMessage(event);
            }}
          />
          <div className="button-row">
            <button className="btn primary" type="submit" disabled={busy || compose.trim() === ''}>
              Send
            </button>
          </div>
        </form>
      </section>

      <footer className="footer">
        <span>SyncDok v1 · owner console</span>
        <span>
          <a href="/">Home</a> · <a href="https://github.com/Sysruna/syncdok">Source</a>
        </span>
      </footer>
    </main>
  );
}
