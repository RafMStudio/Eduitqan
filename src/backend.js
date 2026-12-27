(() => {
  'use strict';

  const SUPABASE_URL = 'https://bzqtgcopnnscvacynybl.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_C34DQ7afa0EjU6eJstFWJw_RizL3YzU';
  const SESSION_KEY = 'eduitqan_supabase_session_v2';
  const LEGACY_SESSION_KEYS = ['eduitqan_supabase_session_v1'];
  const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
  // Always use authenticated production identities.
  const adminEmail = 'rafedmoha@gmail.com';
  const adminOnly = false;
  const localTestMode = false;
  const testMode = false;
  const normalizeEmail = value => String(value || '').trim().toLowerCase();
  const validEmail = value => {
    const email = normalizeEmail(value);
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email);
  };

  // v1 stored refresh credentials in localStorage. Never restore them after this
  // security upgrade: a login is now limited to the current browser tab/session.
  for (const key of LEGACY_SESSION_KEYS) {
    try { localStorage.removeItem(key); } catch {}
  }

  function readSession() {
    try {
      const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
      if (!session) return null;
      const startedAt = Number(session.client_started_at || 0);
      if (!Number.isFinite(startedAt) || startedAt <= 0 || startedAt > Date.now() + 60000 || Date.now() - startedAt > SESSION_MAX_AGE_MS) {
        sessionStorage.removeItem(SESSION_KEY);
        return null;
      }
      return session;
    } catch { return null; }
  }

  function writeSession(session, preserveStartedAt=true) {
    try {
      if (!session) {
        sessionStorage.removeItem(SESSION_KEY);
        return;
      }
      const prior = preserveStartedAt ? readSession() : null;
      const client_started_at = Number(prior?.client_started_at || session.client_started_at || Date.now());
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, client_started_at }));
    } catch {}
  }

  function discardSession() { writeSession(null); }

  function captureAuthRedirectSession() {
    if (testMode || !location.hash) return;
    const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
    const access_token = hash.get('access_token');
    const refresh_token = hash.get('refresh_token');
    if (!access_token || !refresh_token) return;
    const expires_in = Number(hash.get('expires_in') || 3600);
    writeSession({ access_token, refresh_token, token_type: hash.get('token_type') || 'bearer', expires_in, expires_at: Math.floor(Date.now()/1000) + expires_in, client_started_at: Date.now() }, false);
    history.replaceState(null, document.title, location.pathname + location.search);
  }

  function jsonHeaders(token, extra={}) {
    return {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extra,
    };
  }

  captureAuthRedirectSession();

  async function parseError(response) {
    // Provider diagnostics may contain personal data or database details.
    const message = ({
      401: 'Please sign in again.',
      403: 'Access denied. Check your program and role.',
      409: 'Record conflict. Refresh and check the latest version.',
      429: 'Too many requests. Please wait and try again.'
    })[response.status] || 'Request failed. Check your input and try again.';
    const error = new Error(message);
    error.status = response.status;
    // Never attach provider responses to errors propagated to the interface.
    return error;
  }

  // Bound requests without replaying writes after ambiguous network failures.
  function request(path, options, timeout = 30000) {
    const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout
      ? AbortSignal.timeout(timeout) : undefined;
    return fetch(SUPABASE_URL + path, {
      ...options, signal, cache: 'no-store', redirect: 'error',
      credentials: 'omit', referrerPolicy: 'no-referrer'
    });
  }

  async function fetchJson(path, options={}) {
    if (testMode) throw new Error('Test workspaces use browser sample data only.');
    const response = await request(path, options);
    if (!response.ok) throw await parseError(response);
    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }

  // Renew inside the final minute while retaining the original session start time.
  let refreshPending;
  async function refreshSessionIfNeeded() {
    // Concurrent dashboard queries must share a single token rotation.
    if (!refreshPending) {
      refreshPending = refreshOnce().finally(() => { refreshPending = null; });
    }
    return refreshPending;
  }

  async function refreshOnce() {
    let session = readSession();
    if (!session?.access_token) return null;
    const expiresAt = Number(session.expires_at || 0) * 1000;
    if (expiresAt && Date.now() < expiresAt - 60_000) return session;
    if (!session.refresh_token) { discardSession(); return null; }
    try {
      const next = await fetchJson('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ refresh_token: session.refresh_token })
      });
      if (readSession()?.refresh_token !== session.refresh_token) return null;
      writeSession({ ...next, client_started_at: session.client_started_at });
      return readSession();
    } catch {
      if (readSession()?.refresh_token === session.refresh_token) discardSession();
      return null;
    }
  }

  async function accessToken() {
    if (testMode) return '';
    const session = await refreshSessionIfNeeded();
    return session?.access_token || '';
  }

  async function requestOtp(emailValue) {
    const email = normalizeEmail(emailValue);
    if (!validEmail(email)) throw new Error('Enter a complete valid email address.');
    if (adminOnly && email !== adminEmail) throw new Error('System Administrator login is restricted to ' + adminEmail + '.');
    // Starting a new sign-in must never inherit the identity of an older session.
    discardSession();
    return fetchJson('/auth/v1/otp', {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ email, create_user: false })
    });
  }

  async function verifyOtp(emailValue, tokenValue) {
    const email = normalizeEmail(emailValue);
    const token = String(tokenValue || '').trim();
    if (!validEmail(email)) throw new Error('Enter a complete valid email address.');
    if (adminOnly && email !== adminEmail) throw new Error('System Administrator login is restricted to ' + adminEmail + '.');
    if (!/^\d{6}$/.test(token)) throw new Error('Enter the six-digit sign-in code.');
    discardSession();
    const session = await fetchJson('/auth/v1/verify', {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ email, token, type: 'email' })
    });
    const sessionEmail = normalizeEmail(session?.user?.email);
    if (!session?.access_token || !session?.refresh_token || !session?.user?.id || sessionEmail !== email) {
      discardSession();
      throw new Error('The verified account did not match the requested email.');
    }
    writeSession({ ...session, client_started_at: Date.now() }, false);
    return session;
  }

  async function signOut() {
    const token = await accessToken();
    if (token) {
      try { await fetchJson('/auth/v1/logout', { method: 'POST', headers: jsonHeaders(token) }); } catch {}
    }
    discardSession();
  }

  async function currentAuthUser() {
    const token = await accessToken();
    if (!token) return null;
    try {
      const user = await fetchJson('/auth/v1/user', { headers: jsonHeaders(token) });
      if (!user?.id || !validEmail(user?.email)) throw new Error('Invalid authenticated user.');
      return user;
    } catch {
      discardSession();
      return null;
    }
  }

  // Context only: the database independently verifies the signed-in administrator.
  let workspaceRole = '';
  function setWorkspaceRole(role) {
    workspaceRole = ['HOD','Coordinator','Instructor','APU','VDAA'].includes(role) ? role : '';
  }

  async function db(path, options={}) {
    const token = await accessToken();
    if (!token) throw new Error('Your session has expired. Please sign in again.');
    return fetchJson(`/rest/v1/${path}`, {
      ...options,
      headers: jsonHeaders(token, {...(workspaceRole ? {'X-Client-Info': 'eduitqan-workspace/'+workspaceRole} : {}), ...(options.headers || {})}),
    });
  }

  const q = encodeURIComponent;
  async function select(table, query='select=*') { return db(`${table}?${query}`, { method: 'GET' }); }
  async function insert(table, row, options={}) {
    return db(`${table}${options.onConflict ? `?on_conflict=${q(options.onConflict)}` : ''}`, {
      method: 'POST', headers: { Prefer: options.upsert ? 'resolution=merge-duplicates,return=representation' : 'return=representation' }, body: JSON.stringify(row),
    });
  }
  async function patch(table, filter, changes) {
    return db(`${table}?${filter}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(changes) });
  }
  async function rpc(name, body={}) { return db(`rpc/${name}`, { method: 'POST', body: JSON.stringify(body) }); }

  // The active profile must belong to the identity returned by the authentication service.
  async function profile() {
    const user = await currentAuthUser();
    if (!user?.id) return null;
    const rows = await select('profiles', `id=eq.${q(user.id)}&select=id,email,title_prefix,first_name,last_name,department,role,active,default_program_id,limit_program_access,created_at`);
    const profile = rows?.[0] || null;
    if (!profile || profile.active !== true || profile.id !== user.id || normalizeEmail(profile.email) !== normalizeEmail(user.email)) {
      discardSession();
      return null;
    }
    const isAdmin = ['SystemAdmin', 'System Administrator'].includes(profile.role);
    if ((isAdmin && normalizeEmail(user.email) !== adminEmail) || (adminOnly && (!isAdmin || profile.active !== true))) {
      discardSession();
      return null;
    }
    return profile;
  }

  async function invoke(name, body, responseType='json') {
    const token = await accessToken();
    if (!token) throw new Error('Your session has expired. Please sign in again.');
    const response = await request(`/functions/v1/${name}`, {
      method: 'POST', headers: jsonHeaders(token), body: JSON.stringify(body || {})
    }, 120000);
    if (!response.ok) throw await parseError(response);
    if (responseType === 'blob') return response.blob();
    return response.json();
  }

  window.EduItqanBackend = {
    enabled: !testMode,
    hasSession: () => Boolean(readSession()?.access_token),
    testMode,
    localTestMode,

    adminEmail, adminOnly,
    url: SUPABASE_URL,
    requestOtp, verifyOtp, signOut, discardSession, currentAuthUser, profile,
    select, insert, patch, rpc, invoke, accessToken, setWorkspaceRole,
    session: readSession,
  };
})();

