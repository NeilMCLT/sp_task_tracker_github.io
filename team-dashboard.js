// team-dashboard.js — Users list with inline summaries + details modal + PST-correct ranges & rendering
(function () {
  const qs = (s) => document.querySelector(s);

  // === endpoints used when no app-level edit/delete funcs exist ===
  const API_ENDPOINTS = {
    updateLog: 'api/time-log-update.php', // POST {id, task_name, team, started_at, ended_at, note}
    deleteLog: 'api/time-log-delete.php', // POST {id}
    teamUsers: 'api/team-users.php',
    userTasks: 'api/team-user-tasks.php',
    exportCSV: 'api/team-export.php',
    activityLogs: 'api/activity-logs.php' // history
  };

  /* ---------------- CSRF helpers (cached) ---------------- */
  let __csrfToken = null;
  async function __fetchCsrf() {
    const r = await fetch('csrf_token.php', { credentials: 'same-origin' });
    const { csrf } = await r.json();
    __csrfToken = csrf;
    return csrf;
  }
  async function getCsrf() { return __csrfToken ?? __fetchCsrf(); }
  async function postJSONWithCsrf(url, payload) {
    let res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': await getCsrf() },
      credentials: 'same-origin',
      body: JSON.stringify(payload)
    });
    if (res.status === 419) {
      await __fetchCsrf();
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': __csrfToken },
        credentials: 'same-origin',
        body: JSON.stringify(payload)
      });
    }
    return res;
  }

  // ===== PAGE REFS =====
  const usersGrid  = qs("#usersGrid");
  const qInput     = qs("#q");
  const btnSearch  = qs("#btnSearch");
  const btnClearQ  = qs("#btnClearQ");
  const btnExport  = qs("#btnExport");
  const btnGlobalHistory = qs("#btnGlobalHistory");

  // Page filters
  const fStart   = qs("#fStart");
  const fEnd     = qs("#fEnd");
  const quick    = qs("#quickRange");
  const fltTeam  = qs("#fltTeam");
  const fltTask  = qs("#fltTask");

  // ===== MODAL REFS =====
  const modal       = qs("#userModal");
  const mCloseAll   = modal ? modal.querySelectorAll("[data-close]") : [];
  const umTitle     = qs("#umTitle");
  const umSub       = qs("#umSub");
  const umTasksWrap = qs("#umTasks");
  const umTasksCnt  = qs("#umTasksCount");
  const umMinutes   = qs("#umMinutes");
  const umStatus    = qs("#umStatus")?.querySelector(".v");

  // Modal filters
  const mStart  = qs("#mStart");
  const mEnd    = qs("#mEnd");
  const mQuick  = qs("#mQuick");
  const mTeam   = qs("#mTeam");
  const mTask   = qs("#mTask");
  const mQ      = qs("#mQ");
  const mApply  = qs("#mApply");
  const mExport = qs("#mExport");

  // ===== COMMON HELPERS =====
  const esc =
    window.esc ||
    ((s = "") =>
      String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));

  function debounce(fn, wait = 250) {
    let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn.apply(null, args), wait); };
  }
  function escRe(s){ return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function highlightMatch(s, q){
    if (!q) return esc(s);
    const rx = new RegExp(escRe(q), 'gi');
    return esc(String(s)).replace(rx, m => `<mark>${m}</mark>`);
  }

  // === Basic local Y-M-D ===
  function ymd(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  // Accepts "YYYY-MM-DD" or "dd/mm/YYYY" and returns "YYYY-MM-DD" (or "" if invalid)
  function toYMD(v) {
    if (!v) return "";
    v = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    return "";
  }

  // ====== PST helpers ======
  const PST_TZ = "America/Los_Angeles";
  const FMT_YMD_PST = new Intl.DateTimeFormat('en-CA', { year:'numeric', month:'2-digit', day:'2-digit', timeZone:PST_TZ });
  function ymdPST(d = new Date()){ return FMT_YMD_PST.format(d); }

  // PST local -> UTC (correct sign)
  function pstLocalToUTCString(dateStr, hh, mm, ss) {
    if (!dateStr) return "";
    const seed = new Date(`${dateStr}T${String(hh).padStart(2,"0")}:${String(mm).padStart(2,"0")}:${String(ss).padStart(2,"0")}.000Z`);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: PST_TZ, timeZoneName: "shortOffset",
      year:"numeric", month:"2-digit", day:"2-digit",
      hour12:false, hour:"2-digit", minute:"2-digit", second:"2-digit"
    }).formatToParts(seed);
    const tzName = parts.find(p=>p.type==="timeZoneName")?.value || "GMT-08:00";
    const m = tzName.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
    const offsetSign = (m && m[1] === "-") ? -1 : 1;
    const oh = m ? parseInt(m[2]||"0",10) : 8;
    const om = m ? parseInt(m[3]||"0",10) : 0;
    const offsetMin = offsetSign * (oh*60 + om);

    const localMS = Date.UTC(
      parseInt(dateStr.slice(0,4),10),
      parseInt(dateStr.slice(5,7),10)-1,
      parseInt(dateStr.slice(8,10),10),
      hh, mm, ss, 0
    );
    const utcMS = localMS - (offsetMin * 60 * 1000);

    const u = new Date(utcMS);
    const y = u.getUTCFullYear();
    const mo = String(u.getUTCMonth()+1).padStart(2,"0");
    const da = String(u.getUTCDate()).padStart(2,"0");
    const H  = String(u.getUTCHours()).padStart(2,"0");
    const M  = String(u.getUTCMinutes()).padStart(2,"0");
    const S  = String(u.getUTCSeconds()).padStart(2,"0");
    return `${y}-${mo}-${da} ${H}:${M}:${S}`;
  }
  const startOfDay = (s) => pstLocalToUTCString(s, 0, 0, 0);
  const endOfDay   = (s) => pstLocalToUTCString(s, 23, 59, 59);

  function fmtHM(mins) {
    mins = mins | 0;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
  }
  function parseServerUTC(dateTimeStr){
    const d = new Date(String(dateTimeStr || '').replace(' ', 'T') + 'Z');
    return isNaN(d) ? null : d;
  }
  function fmtPST_HM(d){
    if (!d) return "—";
    const p = new Intl.DateTimeFormat("en-US", { timeZone: PST_TZ, hour12:false, hour:"2-digit", minute:"2-digit" }).formatToParts(d);
    const hh = p.find(x=>x.type==="hour")?.value ?? "00";
    const mm = p.find(x=>x.type==="minute")?.value ?? "00";
    return `${hh}:${mm}`;
  }
  function pstKey(d){
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: PST_TZ, year:"numeric", month:"2-digit", day:"2-digit" }).formatToParts(d);
    const y = p.find(x=>x.type==="year")?.value ?? "0000";
    const m = p.find(x=>x.type==="month")?.value ?? "01";
    const a = p.find(x=>x.type==="day")?.value ?? "01";
    return `${y}-${m}-${a}`;
  }
  function pstHeading(d){
    return new Intl.DateTimeFormat(undefined, { timeZone: PST_TZ, weekday:"long", year:"numeric", month:"long", day:"numeric" }).format(d);
  }
  function labelForYMD(ymd){
    const now = new Date();
    const todayKey = pstKey(now);
    const y = new Date(now); y.setDate(y.getDate()-1);
    const yKey = pstKey(y);
    if (ymd === todayKey) return `Today • ${pstHeading(now)}`;
    if (ymd === yKey)    return `Yesterday • ${pstHeading(y)}`;
    return pstHeading(new Date(`${ymd}T00:00:00Z`));
  }

  // ===== RANGES (PST-aware) =====
  function setRange(kind, $start, $end) {
    const now = new Date();
    const ymdp = d => ymdPST(d);
    let s, e;

    if (kind === 'today') {
      s = ymdp(now); e = ymdp(now);
    } else if (kind === 'last7') {
      const d = new Date(now); d.setDate(d.getDate() - 6);
      s = ymdp(d); e = ymdp(now);
    } else if (kind === 'this_week') {
      const d = new Date(now);
      const day = (d.getDay()+6)%7; // Monday start
      d.setDate(d.getDate()-day);
      s = ymdp(d);
      const eD = new Date(d); eD.setDate(eD.getDate()+6);
      e = ymdp(eD);
    } else if (kind === 'this_month') {
      const d = new Date(now.getFullYear(), now.getMonth(), 1); s = ymdp(d);
      const eD = new Date(now.getFullYear(), now.getMonth()+1, 0); e = ymdp(eD);
    } else if (kind === 'last_month') {
      const d = new Date(now.getFullYear(), now.getMonth()-1, 1); s = ymdp(d);
      const eD = new Date(now.getFullYear(), now.getMonth(), 0); e = ymdp(eD);
    } else {
      s = ymdp(now); e = ymdp(now);
    }

    if ($start) $start.value = s;
    if ($end)   $end.value   = e;
  }

/* =========================
   Presence / Status helpers
   ========================= */
const HEARTBEAT_MS = 60_000;
const IDLE_MS = 5 * 60_000;          // exactly 5 min
const WORKING_STICKY_MS = 90_000;    // keep "Working" for a short time to mask jitter

// ---------- utils ----------
function parseTs(ts) {
  if (!ts) return NaN;
  return Date.parse(String(ts).replace(' ', 'T') + (String(ts).includes('Z') ? '' : 'Z'));
}
const truthy = (v) => v === true || v === 1 || (typeof v === 'string' && /^(1|true|yes|y)$/i.test(v));
const falsey = (v) => v === false || v === 0 || (typeof v === 'string' && /^(0|false|no)$/i.test(v));

// ---------- sticky/grace state (with persistence) ----------
const LAST_PRESENCE   = new Map();   // userId -> {key,label}
const WORK_LOCK_UNTIL = new Map();   // userId -> ms
const GRACE_UNTIL     = new Map();   // userId -> ms

const LS_KEY = 'tdb_presence_state_v1';

function loadPresenceStateFromStorage(nowMs = Date.now()){
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    const wl = obj?.workLock || {};
    const gr = obj?.grace || {};
    // hydrate non-expired only
    for (const [uid, ts] of Object.entries(wl)) {
      if ((ts|0) > nowMs) WORK_LOCK_UNTIL.set(uid, ts|0);
    }
    for (const [uid, ts] of Object.entries(gr)) {
      if ((ts|0) > nowMs) GRACE_UNTIL.set(uid, ts|0);
    }
  } catch {}
}

let _savePresenceTimer = null;
function savePresenceStateToStorage(){
  clearTimeout(_savePresenceTimer);
  _savePresenceTimer = setTimeout(() => {
    try {
      const nowMs = Date.now();
      const wl = {};
      const gr = {};
      for (const [uid, ts] of WORK_LOCK_UNTIL.entries()) {
        if (ts > nowMs) wl[uid] = ts;
      }
      for (const [uid, ts] of GRACE_UNTIL.entries()) {
        if (ts > nowMs) gr[uid] = ts;
      }
      localStorage.setItem(LS_KEY, JSON.stringify({ workLock: wl, grace: gr }));
    } catch {}
  }, 0);
}

// call once on boot
loadPresenceStateFromStorage();

// ---------- core rules ----------
/** Raw presence (no sticky/grace):
 *  - Working  = has active task (wins unless explicit logout)
 *  - Online   = logged (or unknown) + no active task + seen ≤5m
 *  - Idle     = logged (or unknown) + no active task + seen  >5m
 *  - Offline  = explicit logout
 */
function computePresenceRaw(u, nowMs = Date.now()) {
  const explicitlyLoggedOut = truthy(u.is_logged_out) || falsey(u.is_logged_in);

  // signal that clearly says "not active"
  const explicitNoActive =
    (('has_active_task' in u) && !truthy(u.has_active_task)) ||
    (('active_count' in u) && ((u.active_count|0) === 0));

  const hasActiveTask =
    ((u.active_count | 0) > 0) ||
    !!u.active_task_started_at ||
    !!u.has_active_task;

  if (explicitlyLoggedOut) return { key: 'offline', label: 'Offline', _explicitNoActive: explicitNoActive };
  if (hasActiveTask)       return { key: 'working', label: 'Working', _explicitNoActive: false };

  const lastSeenMs =
    parseTs(u.last_seen_utc) ||
    parseTs(u.last_seen_at) ||
    parseTs(u.last_seen) ||
    NaN;

  if (!Number.isNaN(lastSeenMs) && (nowMs - lastSeenMs) > IDLE_MS) {
    return { key: 'idle', label: 'Idle', _explicitNoActive: explicitNoActive };
  }
  return { key: 'active', label: 'Online', _explicitNoActive: explicitNoActive };
}

/** Apply hysteresis + grace.
 *  - Keep Working briefly to smooth out jitter, UNLESS we have an explicit "no active" signal → cancel lock.
 *  - After transitioning away from Working (or coming from Offline), keep Online up to 5 minutes.
 *  - Persist both windows so reloads behave correctly.
 */
function applyHysteresis(userId, rawPresence, nowMs = Date.now(), rawObj = {}) {
  const prev = LAST_PRESENCE.get(userId);

  // A. If explicit "no active task", cancel any working lock immediately.
  const explicitNoActive =
    rawPresence._explicitNoActive === true ||
    (('has_active_task' in rawObj) && !truthy(rawObj.has_active_task)) ||
    (('active_count' in rawObj) && ((rawObj.active_count|0) === 0));

  if (explicitNoActive) {
    WORK_LOCK_UNTIL.delete(userId);
    savePresenceStateToStorage();
  }

  // B. Extend working lock when we do see Working; otherwise, honor lock if not expired.
  if (rawPresence.key === 'working') {
    WORK_LOCK_UNTIL.set(userId, nowMs + WORKING_STICKY_MS);
    savePresenceStateToStorage();
  } else {
    const lockUntil = WORK_LOCK_UNTIL.get(userId) || 0;
    if (!explicitNoActive && nowMs < lockUntil) {
      rawPresence = { key: 'working', label: 'Working' };
    }
  }

  // C. Online grace (after stop or after login)
  if (prev?.key === 'working' && rawPresence.key !== 'working') {
    GRACE_UNTIL.set(userId, nowMs + IDLE_MS);
    savePresenceStateToStorage();
  }
  if (prev?.key === 'offline' && rawPresence.key !== 'offline') {
    GRACE_UNTIL.set(userId, nowMs + IDLE_MS);
    savePresenceStateToStorage();
  }
  const graceUntil = GRACE_UNTIL.get(userId) || 0;
  if (rawPresence.key !== 'working' && rawPresence.key !== 'offline' && nowMs < graceUntil) {
    rawPresence = { key: 'active', label: 'Online' };
  }

  LAST_PRESENCE.set(userId, rawPresence);
  return rawPresence;
}

function computePresence(u, nowMs = Date.now()){
  const raw = computePresenceRaw(u, nowMs);
  return applyHysteresis(String(u.id ?? u.user_id ?? ''), raw, nowMs, u);
}

function paintCardStatus(card, presence) {
  const pill = card.querySelector('.stat.status');
  if (!pill) return;
  pill.classList.remove('status--working','status--online','status--idle','status--offline','status--active','ok');
  pill.classList.add('status--' + presence.key);
  const v = pill.querySelector('.v');
  if (v) v.textContent = presence.label;
  card.dataset.active = (presence.key === 'working' || presence.key === 'active') ? '1' : '0';
}

  // Soft status refresh every 60s (cheap request + DOM update)
  let presenceTimer = null;
  async function softRefreshStatuses() {
    let url = API_ENDPOINTS.teamUsers + '?action=status&limit=500';
    try {
      let res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) {
        url = API_ENDPOINTS.teamUsers + '?action=list&limit=500';
        res = await fetch(url, { credentials: 'same-origin' });
      }
      const j = await res.json().catch(()=>null);
      const rows = Array.isArray(j?.items) ? j.items : [];
      const nowMs = Date.now();
      for (const u of rows) {
        const sel = `.user-card[data-user-id="${CSS.escape(String(u.id))}"]`;
        const card = document.querySelector(sel);
        if (!card) continue;
        const presence = computePresence(u, nowMs);
        paintCardStatus(card, presence);
      }
    } catch {/* ignore */}
  }
  function startPresenceTicker() {
    clearInterval(presenceTimer);
    presenceTimer = setInterval(() => {
      if (document.hidden) return;
      softRefreshStatuses();
    }, HEARTBEAT_MS);
  }

  // ===== LOAD USERS (page) =====
  fStart?.addEventListener('change', () => { loadUsers(); reopenSSE(); });
  fEnd  ?.addEventListener('change', () => { loadUsers(); reopenSSE(); });

  async function loadUsers() {
    usersGrid.innerHTML = '<article class="task-card"><h3>Loading…</h3></article>';
    try {
      const url = API_ENDPOINTS.teamUsers + "?" + buildUserParams().toString();
      const res = await fetch(url, { credentials: "same-origin" });

      let data = null, text = '';
      try { data = await res.json(); } catch { try { text = await res.text(); } catch {} }

      if (!res.ok) {
        const snippet = (text || JSON.stringify(data)).slice(0, 200);
        usersGrid.innerHTML =
          `<article class="task-card"><h3>Could not load users</h3><div style="color:#6b7280;font-size:12px;margin-top:6px">HTTP ${res.status} • ${esc(snippet)}</div></article>`;
        return;
      }

      if (!data || data.ok === false || !Array.isArray(data.items)) {
        const err = (data && data.error) ? `• ${esc(data.error)}` : '';
        usersGrid.innerHTML = `<article class="task-card"><h3>Could not load users</h3><div style="color:#6b7280;font-size:12px;margin-top:6px">Bad response ${err}</div></article>`;
        return;
      }

      const items = (data.items || [])
        .map(u => ({
          ...u,
          __tasksInitial: (u.logs_count != null ? u.logs_count|0 : u.tasks_count|0),
          __minutes:      u.minutes_total|0
        }))
        .sort((a,b) =>
          (b.__minutes - a.__minutes) ||
          (b.__tasksInitial - a.__tasksInitial) ||
          String(a.name||'').localeCompare(String(b.name||'')));

      usersGrid.innerHTML = items.length
        ? items.map(userCardHTML).join("")
        : '<article class="task-card"><h3>No users found</h3></article>';

      // initial presence paint & click bindings
      const nowMs = Date.now();
      usersGrid.querySelectorAll('.user-card').forEach(card => {
        const id = decodeURIComponent(card.dataset.userId);
        const u  = items.find(x => String(x.id) === String(id));
        if (u) {
          const presence = computePresence(u, nowMs);
          paintCardStatus(card, presence);
        }
        card.addEventListener('click', () => openUserModalFromCard(card));
      });

      hydrateUserCardsCounts(items); // counts + possible presence upgrade
      startPresenceTicker(); // after render
    } catch (e) {
      console.error('loadUsers error:', e);
      usersGrid.innerHTML = '<article class="task-card"><h3>Could not load users</h3><div style="color:#6b7280;font-size:12px;margin-top:6px">Fetch failed (network/JS)</div></article>';
    }
  }

  // Update each user card counts using team-user-tasks.php (same filters)
  async function hydrateUserCardsCounts(users) {
    const s = toYMD(fStart?.value || '');
    const e = toYMD(fEnd  ?.value || '');
    const team = fltTeam?.value || '';
    const task = fltTask?.value || '';

    const MAX_CONCURRENCY = 4;
    let idx = 0;

    async function worker() {
      while (idx < users.length) {
        const i = idx++;
        const u = users[i];
        try {
          const p = new URLSearchParams({ user_id: String(u.id) });
          if (s) p.set('from', startOfDay(s));
          if (e) p.set('to',   endOfDay(e));
          if (team) p.set('team', team);
          if (task) p.set('task', task);

          const res = await fetch(`${API_ENDPOINTS.userTasks}?${p.toString()}`, { credentials: 'same-origin' });
          const j = await res.json().catch(()=>null);
          if (!res.ok || !j || j.ok === false) continue;

          const trueTasks   = j.summary?.tasks_count ?? (Array.isArray(j.items) ? j.items.length : null);
          const trueMinutes = j.summary?.minutes_total ??
                              (Array.isArray(j.items) ? j.items.reduce((s,x)=> s+(x.duration_min|0),0) : null);
          const sel = `.user-card[data-user-id="${encodeURIComponent(u.id)}"]`;
          const card = usersGrid.querySelector(sel);
          if (!card) continue;

          if (trueTasks != null) {
            card.dataset.tasks = String(trueTasks);
            const tEl = card.querySelector('.summary-row .stat .v'); // first .v = Tasks
            if (tEl) tEl.textContent = String(trueTasks);
          }
          if (trueMinutes != null) {
            card.dataset.mins = String(trueMinutes|0);
            const minsEl = card.querySelectorAll('.summary-row .stat .v')[1]; // second .v = Minutes
            if (minsEl) minsEl.textContent = fmtHM(trueMinutes|0);
          }

          // Presence: only upgrade to Working here (never force a downgrade).
          const hintActive =
            ((j.summary?.active_count | 0) > 0) ||
            !!j.summary?.has_active_task ||
            !!j.summary?.active_task_started_at;
          if (hintActive) {
            const nowMs = Date.now();
            const presence = computePresence({ id: u.id, has_active_task: true }, nowMs);
            paintCardStatus(card, presence);
          }
        } catch {/* ignore single user errors */}
      }
    }

    await Promise.all(Array.from({length: Math.min(MAX_CONCURRENCY, users.length)}, worker));
  }

  function userCardHTML(u){
    const presence = computePresence(u);
    const tasksPreferred = (u.logs_count != null ? (u.logs_count|0) : (u.tasks_count|0));
    const minutes = u.minutes_total|0;
    return `
      <article class="task-card user-card" data-user-id="${encodeURIComponent(u.id)}"
               data-name="${esc(u.name || '')}" data-email="${esc(u.email || '')}"
               data-tasks="${tasksPreferred}" data-mins="${minutes}" data-active="${(presence.key==='working'||presence.key==='active')?1:0}">
        <div class="title-wrap">
          <div class="title">${esc(u.name || '')}</div>
          <div class="sub">${esc(u.email || '')}</div>
        </div>
        <div class="summary-row">
          <div class="stat"><span class="k">Tasks</span><span class="v">${esc(tasksPreferred)}</span></div>
          <div class="stat"><span class="k">Minutes</span><span class="v">${esc(fmtHM(minutes))}</span></div>
          <div class="stat status status--${presence.key}">
            <span class="k">Status</span><span class="v">${presence.label}</span>
          </div>
        </div>
      </article>
    `;
  }

  function buildUserParams() {
    const p = new URLSearchParams({ action: "list", limit: "500" });

    const q = qInput?.value?.trim?.() || '';
    if (q) p.set("q", q);

    const s = toYMD(fStart?.value || '');
    const e = toYMD(fEnd  ?.value || '');
    if (s) p.set('from', startOfDay(s));
    if (e) p.set('to',   endOfDay(e));

    const team = fltTeam?.value || "";
    const task = fltTask?.value || "";
    if (team) p.set("team", team);
    if (task) p.set("task", task);

    return p;
  }

  function bindSingleClick(button, handler) {
    if (!button) return;
    const clone = button.cloneNode(true);
    button.parentNode.replaceChild(clone, button);
    clone.addEventListener('click', handler);
    return clone;
  }

  // ===== Export CSV for whole page =====
  async function exportCSV() {
    const btn = document.querySelector('#btnExport');
    try {
      btn?.setAttribute('disabled','disabled');

      const s = toYMD(fStart?.value || '');
      const e = toYMD(fEnd  ?.value || '');
      const team = fltTeam?.value || '';
      const task = fltTask?.value || '';

      const params = new URLSearchParams();
      if (s) params.set('start', s);
      if (e) params.set('end',   e);
      if (team) params.set('team', team);
      if (task) params.set('task', task);

      const url = API_ENDPOINTS.exportCSV + '?' + params.toString();
      const res = await fetch(url, { credentials: 'same-origin' });

      const ct = (res.headers.get('Content-Type') || '').toLowerCase();
      const cd = (res.headers.get('Content-Disposition') || '').toLowerCase();
      const isCsv = ct.includes('csv') || cd.includes('attachment');

      if (!res.ok || !isCsv) {
        let snippet = '';
        try { snippet = (await res.text()).slice(0, 300); } catch {}
        alert(`Export failed\nHTTP ${res.status}\n${snippet}`);
        return;
      }

      const blob = await res.blob();
      const fs = s || 'all';
      const fe = e || 'all';

      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `team_logs_PST_${fs}_to_${fe}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
    } catch (err) {
      alert(`Export failed\n\n${err?.message || 'Unexpected error'}`);
      console.error('Export failed', err);
    } finally {
      btn?.removeAttribute('disabled');
    }
  }

  // ===== Modal Export (per user) =====
  async function exportUserCSV() {
    if (!currentUser) { alert('No user selected.'); return; }

    const btn = document.querySelector('#mExport');
    try {
      btn?.setAttribute('disabled','disabled');

      const s = toYMD(mStart?.value || '');
      const e = toYMD(mEnd  ?.value || '');
      const team = mTeam?.value || '';
      const task = mTask?.value || '';
      const q    = mQ   ?.value?.trim?.() || '';

      const params = new URLSearchParams();
      params.set('user_id', String(currentUser.id));

      if (s) params.set('start', s);
      if (e) params.set('end',   e);
      if (s) params.set('from', startOfDay(s));
      if (e) params.set('to',   endOfDay(e));

      if (team) params.set('team', team);
      if (task) params.set('task', task);
      if (q)    params.set('q', q);

      const url = API_ENDPOINTS.exportCSV + '?' + params.toString();
      const res = await fetch(url, { credentials: 'same-origin' });

      const ct = (res.headers.get('Content-Type') || '').toLowerCase();
      const cd = (res.headers.get('Content-Disposition') || '').toLowerCase();
      const isCsv = ct.includes('csv') || cd.includes('attachment');

      if (!res.ok || !isCsv) {
        let snippet = '';
        try { snippet = (await res.text()).slice(0, 300); } catch {}
        alert(`Export failed\nHTTP ${res.status}\n${snippet}`);
        return;
      }

      const blob = await res.blob();
      const fs = s || 'all';
      const fe = e || 'all';
      const uname = (umTitle?.textContent || 'user').toLowerCase().replace(/\s+/g,'_').replace(/[^a-z0-9_]/g,'');

      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${uname}_PST_${fs}_to_${fe}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
    } catch (err) {
      alert(`Export failed\n\n${err?.message || 'Unexpected error'}`);
      console.error('Modal export failed', err);
    } finally {
      btn?.removeAttribute('disabled');
    }
  }

  // ====== MODAL LOGIC ======
  let currentUser = null;

  // Local TEAM → TASKS helper for the modal/selects
  const TEAM_TO_TASKS_LOCAL = {
    "Ops Admin":   ["SP QP", "UW APPS", "Training", "Meeting", "BP", "Docking", "Online quoting", "Qs ans update", "Others"],
    "Ops Service": ["Certificates", "Endorsements", "Training", "Meeting", "Others"],
    "Accounting":  ["Pbilling", "Training", "Meeting", "Others"],
    "Media":       ["Video editing", "Photo editing", "Scheduling", "Uploading", "Training", "Meeting", "Others"]
  };
  function populateTasksIntoSelect(team, keepCurrent, selectEl){
    if (!selectEl) return;
    const tasks = TEAM_TO_TASKS_LOCAL[team] || [];
    const current = selectEl.value;
    selectEl.innerHTML = `<option value="">All tasks</option>` + tasks.map(t => `<option value="${t}">${t}</option>`).join('');
    selectEl.disabled = tasks.length === 0;
    if (keepCurrent && current && tasks.includes(current)) selectEl.value = current;
  }

  function syncModalFiltersFromPage() {
    if (!mStart || !mEnd) return;
    mStart.value = fStart?.value || '';
    mEnd.value   = fEnd  ?.value || '';
    mTeam.value  = fltTeam?.value || '';
    populateTasksIntoSelect(mTeam.value || "", true, mTask);
    mTask.value  = fltTask?.value || '';
  }

  function openUserModalFromCard(card) {
    currentUser = {
      id: decodeURIComponent(card.dataset.userId),
      name: card.dataset.name || 'User',
      email: card.dataset.email || '',
      tasks: Number(card.dataset.tasks || 0),
      minutes: Number(card.dataset.mins || 0),
      active: card.dataset.active === '1'
    };

    umTitle.textContent = currentUser.name;
    umSub.textContent   = currentUser.email;
    umTasksCnt.textContent = String(currentUser.tasks);
    umMinutes.textContent  = fmtHM(currentUser.minutes);

    // Mirror the pill from the clicked card (supports status--active)
    const presenceKey =
      (card.querySelector('.stat.status')?.className.match(/status--(working|active|online|idle|offline)/)?.[1]) || 'active';
    if (umStatus) umStatus.textContent =
      presenceKey === 'working' ? 'Working' :
      presenceKey === 'idle'    ? 'Idle'    :
      presenceKey === 'offline' ? 'Offline' : 'Online';

    syncModalFiltersFromPage();
    setRange((qs('#quickRange')?.value || 'today'), mStart, mEnd);

    showModal();
    loadUserTasks();
  }

  function showModal() {
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    ensureUserModalScrollArea();
  }
  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    currentUser = null;
    umTasksWrap.innerHTML = '';
  }
  mCloseAll.forEach(b => b.addEventListener('click', closeModal));
  modal?.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  modal?.addEventListener('click', (e) => { if (e.target && e.target.hasAttribute('data-close')) closeModal(); });

  function ensureUserModalScrollArea() {
    const card = document.querySelector('#userModal .modal-card');
    if (!card) return;
    Object.assign(card.style, { height: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' });
    if (card.querySelector('.um-scroll')) return;

    const keepers = [];
    const title = card.querySelector('#umTitle');      if (title) keepers.push(title);
    const sub   = card.querySelector('#umSub');        if (sub)   keepers.push(sub);
    const stats = card.querySelector('#umStats');      if (stats) keepers.push(stats);
    const tools = card.querySelector('.toolbar');      if (tools) keepers.push(tools);

    const body = document.createElement('div');
    body.className = 'um-scroll';
    Object.assign(body.style, { flex: '1 1 auto', minHeight: '0', overflow: 'auto', paddingTop: '8px' });

    const anchor = keepers.length ? keepers[keepers.length - 1] : null;
    if (anchor && anchor.parentNode === card) { anchor.after(body); } else { card.appendChild(body); }

    const isKeeper = (el) => keepers.includes(el) || el.classList?.contains('modal-close');
    const toMove = [];
    Array.from(card.children).forEach(el => { if (el !== body && !isKeeper(el)) toMove.push(el); });
    toMove.forEach(el => body.appendChild(el));
  }

  function buildUserTaskParams() {
    const p = new URLSearchParams({ user_id: String(currentUser.id) });

    const s = toYMD(mStart?.value || '');
    const e = toYMD(mEnd  ?.value || '');
    if (s) p.set('from', startOfDay(s));
    if (e) p.set('to',   endOfDay(e));

    const team = mTeam?.value || '';
    const task = mTask?.value || '';
    const q    = mQ   ?.value?.trim?.() || '';
    if (team) p.set('team', team);
    if (task) p.set('task', task);
    if (q)    p.set('q', q);
    return p;
  }

  // ====== TASKS RENDERING (GROUPED) ======
  function taskCardHTML(t, q){
    const payload = {
      id: t.id, task_name: t.task_name, team: t.team,
      duration_min: t.duration_min|0, start: t.start, end: t.end, note: t.note || '',
      started_at_raw: t.started_at_raw || '', ended_at_raw: t.ended_at_raw || ''
    };
    const trashSVG = `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zm3.5-8h1.5v8h-1.5v-8zm3.5 0h1.5v8H13V11zM9 4l1-1h4l1 1h4v2H5V4h4z"/>
      </svg>`;

    const nameHTML = highlightMatch(t.task_name || 'Task', q);
    const noteHTML = t.note ? highlightMatch(t.note, q) : '';

    return `
      <article class="task-card" data-log-id="${t.id}" data-task='${esc(JSON.stringify(payload))}'>
        <div class="card-actions">
          <button class="icon-btn btn delete" title="Delete" aria-label="Delete">${trashSVG}</button>
        </div>
        <h3>${nameHTML}</h3>
        <div class="sub">${esc(t.team || '')}</div>
        <dl class="meta">
          <div><dt>Start</dt><dd>${esc(t.start || '—')}</dd></div>
          <div><dt>End</dt><dd>${esc(t.end || '—')}</dd></div>
          <div><dt>Duration</dt><dd>${esc(fmtHM(t.duration_min || 0))}</dd></div>
          ${t.note ? `<div><dt>Note</dt><dd class="note-val">${noteHTML}</dd></div>` : ''}
        </dl>
      </article>
    `;
  }

  function buildGroupedUMHTML(rows) {
    const byDay = new Map();
    for (const it of rows){
      const s = parseServerUTC(it.started_at);
      const e = it.ended_at ? parseServerUTC(it.ended_at) : null;
      const key  = s ? pstKey(s) : (it.started_at?.slice(0,10) || 'unknown');

      const norm = {
        id: it.id,
        task_name: it.task_name,
        team: it.team,
        duration_min: it.duration_min|0,
        start: fmtPST_HM(s),
        end: fmtPST_HM(e),
        note: it.note || '',
        started_at_raw: it.started_at,
        ended_at_raw: it.ended_at || ''
      };

      if (!byDay.has(key)) byDay.set(key, { ymd: key, rows: [] });
      byDay.get(key).rows.push(norm);
    }

    const days = Array.from(byDay.values())
      .sort((a,b) => b.ymd.localeCompare(a.ymd))
      .map(day => { day.rows.sort((x,y) => String(x.start).localeCompare(String(y.start))); return day; });

    if (!days.length) {
      return `
        <section class="task-section">
          <header class="section-header">
            <h2>${pstHeading(new Date())}</h2>
            <div class="scroll-hint">Start a task to see it here</div>
          </header>
          <div class="empty"><h3>No tasks</h3><div>Try another range or create a log.</div></div>
        </section>`;
    }

    let html = '';
    for (const day of days){
      html += `
        <section class="task-section" data-date="${day.ymd}">
          <header class="section-header">
            <h2>${labelForYMD(day.ymd)}</h2>
            <div class="scroll-hint">— Scroll inside —</div>
          </header>
          <div class="task-row">
            ${day.rows.map(taskCardHTML).join('')}
          </div>
        </section>`;
    }
    return html;
  }

  // ------- ACTIONS -------
  function callFirst(names, ...args){
    for (const n of names) {
      const fn = n && typeof window[n] === 'function' ? window[n] : null;
      if (!fn) continue;
      try { return fn(...args); } catch (e) { console.error(`Error in legacy handler ${n}:`, e); }
    }
    return undefined;
  }

  async function handleDelete(card){
    const id = card?.dataset?.logId;
    if (!id) return;

    const handled = callFirst(['confirmDeleteLog','askDeleteLog','deleteLog','onDeleteLog'], id, { source:'team-modal' });
    if (handled === true || handled === 'handled') return;

    let ok = true;
    if (typeof window.confirmDialog === 'function') {
      ok = await window.confirmDialog({
        title: "Delete time log?",
        message: "This action is permanent and cannot be undone.",
        yesText: "Delete",
        noText: "Cancel"
      }).then(r => r.ok);
    } else {
      ok = window.confirm('Delete this time log? This cannot be undone.');
    }
    if (!ok) return;

    try {
      const res = await postJSONWithCsrf(API_ENDPOINTS.deleteLog, { id });
      const j = await res.json().catch(()=>null);
      if (!res.ok || (j && j.ok === false)) throw new Error(j?.detail || j?.error || `HTTP ${res.status}`);
      toast('Task deleted');
      await loadUserTasks();
    } catch (err) {
      console.error('Delete failed', err);
      alert(`Delete failed:\n${err?.message || err}`);
    }
  }

  function toast(msg, kind='ok'){
    let stack = document.querySelector('.toast-stack');
    if (!stack){
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      document.body.appendChild(stack);
    }
    const t = document.createElement('div');
    t.className = 'toast ' + (kind === 'error' ? 'toast--error' : 'toast--ok');
    t.textContent = msg;
    stack.appendChild(t);
    setTimeout(() => { t.classList.add('toast--hide'); setTimeout(() => t.remove(), 280); }, 1800);
  }

  // ------- Loader using grouped renderer -------
  let actionsBound = false;

  async function loadUserTasks() {
    if (!currentUser) return;
    umTasksWrap.innerHTML = '<div class="task-card"><h3>Loading…</h3></div>';

    try {
      const url = API_ENDPOINTS.userTasks + "?" + buildUserTaskParams().toString();
      const res = await fetch(url, { credentials: 'same-origin' });

      let data = null, text = '';
      try { data = await res.json(); } catch { try { text = await res.text(); } catch {} }

      if (!res.ok) {
        const snippet = (text || JSON.stringify(data)).slice(0, 200);
        umTasksWrap.innerHTML =
          `<div class="task-card"><h3>Could not load tasks</h3><div style="color:#6b7280;font-size:12px;margin-top:6px">HTTP ${res.status} • ${esc(snippet)}</div></div>`;
        return;
      }

      if (!data || data.ok === false || !Array.isArray(data.items)) {
        const err = (data && data.error) ? `• ${esc(data.error)}` : '';
        umTasksWrap.innerHTML =
          `<div class="task-card"><h3>Could not load tasks</h3><div style="color:#6b7280;font-size:12px;margin-top:6px">Bad response ${err}</div></div>`;
        return;
      }

      umTasksCnt.textContent = String(data.summary?.tasks_count ?? data.items.length);
      umMinutes.textContent  = fmtHM(
        data.summary?.minutes_total ??
        data.items.reduce((s,x)=> s + (x.duration_min|0), 0)
      );

      if (umStatus) {
        // show presence inside modal using same hysteresis rules
        const presence = computePresence({
          id: currentUser.id,
          active_count: data.summary?.active_count|0,
          has_active_task: data.summary?.has_active_task,
          active_task_started_at: data.summary?.active_task_started_at,
          last_seen_utc: data.summary?.last_seen_utc,
          is_logged_in: data.summary?.is_logged_in,
          is_logged_out: data.summary?.is_logged_out
        });
        umStatus.textContent = presence.label;
      }

      umTasksWrap.innerHTML = buildGroupedUMHTML(data.items);

      // Horizontal scroll UX on each task-row
      umTasksWrap.querySelectorAll('.task-row').forEach(row => {
        row.addEventListener('wheel', (e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            row.scrollLeft += e.deltaY;
            e.preventDefault();
          }
        }, { passive:false });
      });

      if (!actionsBound){
        umTasksWrap.addEventListener('click', (e) => {
          const del = e.target.closest('.icon-btn.btn.delete');
          if (!del) return;
          e.preventDefault(); e.stopPropagation();
          const card = del.closest('.task-card');
          if (card) handleDelete(card);
        });
        umTasksWrap.addEventListener('click', (e) => {
          const card = e.target.closest('.task-card');
          if (!card) return;
          if (e.target.closest('.icon-btn.btn')) return;
          openTaskDetailsModal(card, { mode: 'view' });
        });
        actionsBound = true;
      }

      ensureUserModalScrollArea();

    } catch (e) {
      console.error('loadUserTasks error:', e);
      umTasksWrap.innerHTML =
        '<div class="task-card"><h3>Could not load tasks</h3><div style="color:#6b7280;font-size:12px;margin-top:6px">Fetch failed (network/JS)</div></div>';
    }
  }

  // ======= HISTORY helpers (render + modal) =======
  function safeParse(v){ try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; } }

  function renderLogRow(row){
    let before = {};
    let after  = {};
    try { before = safeParse(row.before_json) || {}; } catch {}
    try { after  = safeParse(row.after_json)  || {}; } catch {}

    const fields = ['task_name','team','started_at','ended_at','duration_min','note'];
    const diffs = fields.map(k => {
      const b = before?.[k]; const a = after?.[k];
      if (b === a) return '';
      return `<div class="diff">
        <div><strong>${esc(k)}</strong></div>
        <div style="font-size:12px;color:#6b7280">from: ${esc(b ?? '—')}</div>
        <div style="font-size:12px;">to: ${esc(a ?? '—')}</div>
      </div>`;
    }).filter(Boolean).join('');

    const who = row.actor_name || row.actor_email || (row.actor_user_id != null ? ('User #' + row.actor_user_id) : 'Unknown');
    const meta = `${esc(row.action)} • ${esc(row.created_at)} • by ${esc(who)}`;

    const entity = row.entity_type && row.entity_id ? `<div class="sub" style="margin-bottom:6px;color:#6b7280">(${esc(row.entity_type)} #${esc(row.entity_id)})</div>` : '';

    return `
      <article class="task-card">
        <div class="sub">${meta}</div>
        ${entity}
        ${diffs || '<div style="font-size:12px;color:#6b7280">No visible field changes</div>'}
      </article>`;
  }

  function injectHistoryCSS(){
    if (document.getElementById('hist-css')) return;
    const el = document.createElement('style'); el.id='hist-css';
    el.textContent = `
      .hist-wrap{max-height:65vh;overflow:auto}
      .hist-item{border:1px solid #e5e7eb;border-radius:12px;padding:12px;margin:10px 0;background:#fff}
      .hist-item header{display:flex;gap:10px;align-items:center;font-size:13px;color:#374151;margin-bottom:6px;flex-wrap:wrap}
      .hist-item header em{font-style:normal;background:#eef2ff;padding:2px 8px;border-radius:10px;font-weight:600}
      .hist-item .diff-line{font-size:14px;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
      .hist-item .diff-line .k{display:inline-block;min-width:120px;color:#6b7280}
      .hist-item .diff-line .old{background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:2px 6px}
      .hist-item .diff-line .new{background:#ecfeff;border:1px solid #a5f3fc;border-radius:8px;padding:2px 6px}
      .hist-item .muted{color:#6b7280}
    `;
    document.head.appendChild(el);
  }

  function showHistoryModal(items, title = 'Change History'){
    const m = document.createElement('div');
    m.className = 'modal sp-modal';
    m.innerHTML = `
      <div class="modal-backdrop" data-close></div>
      <div class="modal-card" style="max-width:900px">
        <button class="modal-close" data-close>&times;</button>
        <h3 class="modal-title">${esc(title)}</h3>
        <div class="um-scroll" style="max-height:65vh; overflow:auto">
          ${items.length ? items.map(renderLogRow).join('') : '<div class="task-card"><h3>No history</h3></div>'}
        </div>
      </div>`;
    document.body.appendChild(m);
    m.addEventListener('click', (e)=>{ if (e.target.closest('[data-close]')) m.remove(); });
    injectHistoryCSS();
  }

  async function openHistoryPanel(logId) {
    const url = `${API_ENDPOINTS.activityLogs}?entity_type=time_log&entity_id=${encodeURIComponent(logId)}&limit=50`;
    const res = await fetch(url, { credentials:'same-origin' });
    const j = await res.json().catch(()=>null);
    if (!res.ok || !j?.ok) { alert('Could not load history'); return; }
    showHistoryModal(Array.isArray(j.items) ? j.items : []);
  }

  // ======= GLOBAL HISTORY =======
  async function openGlobalHistory() {
    try {
      const s = toYMD(fStart?.value || '');
      const e = toYMD(fEnd  ?.value || '');
      const params = new URLSearchParams();
      params.set('entity_type', 'time_log');
      params.set('limit', '200');
      params.set('order', 'desc');
      if (s) params.set('from', startOfDay(s));
      if (e) params.set('to',   endOfDay(e));

      const team = fltTeam?.value || '';
      const task = fltTask?.value || '';
      if (team) params.set('team', team);
      if (task) params.set('task', task);

      const url = `${API_ENDPOINTS.activityLogs}?${params.toString()}`;
      const res = await fetch(url, { credentials: 'same-origin' });
      const j   = await res.json().catch(()=>null);
      if (!res.ok || !j || j.ok === false) throw new Error(j?.error || `HTTP ${res.status}`);

      showHistoryModal(Array.isArray(j.items) ? j.items : [], 'Team Activity');
    } catch (err) {
      alert(`Could not load history:\n${err?.message || err}`);
    }
  }

  // reuse with custom title
  function showHistoryModal(items, title='Change History'){
    const m = document.createElement('div');
    m.className = 'modal sp-modal';
    m.innerHTML = `
      <div class="modal-backdrop" data-close></div>
      <div class="modal-card" style="max-width:900px">
        <button class="modal-close" data-close>&times;</button>
        <h3 class="modal-title">${esc(title)}</h3>
        <div class="um-scroll" style="max-height:65vh; overflow:auto">
          ${items.length ? items.map(renderLogRow).join('') : '<div class="task-card"><h3>No history for this range</h3></div>'}
        </div>
      </div>`;
    document.body.appendChild(m);
    m.addEventListener('click', (e)=>{ if (e.target.closest('[data-close]')) m.remove(); });
  }

  // ======= DETAILS / EDIT MODAL =======
  function openTaskDetailsModal(card, { mode = 'view' } = {}){
    let data = {};
    try { data = JSON.parse(card.dataset.task || '{}'); } catch {}
    const start = parseServerUTC(data.started_at_raw);
    const end   = data.ended_at_raw ? parseServerUTC(data.ended_at_raw) : null;

    const dateStr = start ? pstKey(start) : ymd();
    const startHM = start ? fmtPST_HM(start) : '00:00';
    const endHM   = end ? fmtPST_HM(end) : '';

    let shell = document.getElementById('editTaskModal');
    if (!shell){
      shell = document.createElement('div');
      shell.id = 'editTaskModal';
      shell.className = 'modal sp-modal';
      shell.innerHTML = `
        <div class="modal-backdrop" data-close></div>
        <div class="modal-card edit-card">
          <button class="modal-close" data-close>&times;</button>
          <h3 class="modal-title">Task Details</h3>

          <form id="editTaskForm" class="form-grid" novalidate>
            <div class="kv grid">
              <div class="row"><dt>Log ID</dt><dd id="etId">—</dd></div>

              <label class="row">
                <dt>Team</dt>
                <dd><select id="etTeam" class="select-native"></select></dd>
              </label>

              <label class="row">
                <dt>Task</dt>
                <dd>
                  <input id="etTaskInput" class="input" type="text" required>
                  <select id="etTaskSel" class="select-native" style="display:none"></select>
                </dd>
              </label>

              <label class="row">
                <dt>Date</dt>
                <dd><input id="etDate" class="input" type="date" required></dd>
              </label>

              <label class="row">
                <dt>Start</dt>
                <dd><input id="etStart" class="input" type="time" step="60" required></dd>
              </label>

              <label class="row">
                <dt>End</dt>
                <dd><input id="etEnd" class="input" type="time" step="60"></dd>
              </label>

              <div class="row"><dt>Duration</dt><dd><span id="etDur" class="pill">—</span></dd></div>
            </div>

            <label class="field" style="margin-top:10px;">
              <span class="lab">Note</span>
              <textarea id="etNote" class="input" rows="4" style="height:auto"></textarea>
            </label>

            <div class="modal-actions">
              <button type="button" id="btnHistory" class="btn btn-secondary">History</button>
              <button type="button" id="btnEdit" class="btn">Edit</button>
              <button type="submit" id="btnSave" class="btn btn-primary" style="display:none">Save</button>
            </div>
          </form>
        </div>`;
      document.body.appendChild(shell);

      shell.addEventListener('click', (e)=>{ if (e.target.closest('[data-close]')) shell.remove(); });
    }

    // Populate fields
    shell.querySelector('#etId').textContent  = String(data.id || '—');
    shell.querySelector('#etDate').value      = dateStr;
    shell.querySelector('#etStart').value     = startHM;
    shell.querySelector('#etEnd').value       = endHM;
    shell.querySelector('#etNote').value      = data.note || '';

    const teamSel = shell.querySelector('#etTeam');
    teamSel.innerHTML = '';
    const teams = Object.keys(TEAM_TO_TASKS_LOCAL);
    teams.forEach(t => { const o = document.createElement('option'); o.value = t; o.textContent = t; teamSel.appendChild(o); });
    if (!teams.length) { const o = document.createElement('option'); o.value = data.team || ''; o.textContent = data.team || '(none)'; teamSel.appendChild(o); }
    teamSel.value = data.team || teamSel.value;

    const taskInput = shell.querySelector('#etTaskInput');
    const taskSel   = shell.querySelector('#etTaskSel');

    if (TEAM_TO_TASKS_LOCAL[teamSel.value || '']) {
      taskSel.style.display = '';
      taskInput.style.display = 'none';
      populateTasksIntoSelect(teamSel.value || "", true, taskSel);
      let found = false;
      for (const opt of taskSel.options) { if (opt.value === (data.task_name || '')) { found = true; break; } }
      if (!found && data.task_name) { const o = document.createElement('option'); o.value = data.task_name; o.textContent = data.task_name; taskSel.appendChild(o); }
      taskSel.value = data.task_name || '';
      teamSel.addEventListener('change', () => populateTasksIntoSelect(teamSel.value || "", true, taskSel));
    } else {
      taskInput.style.display = '';
      taskSel.style.display = 'none';
      taskInput.value = data.task_name || '';
    }

    const etDate  = shell.querySelector('#etDate');
    const etStart = shell.querySelector('#etStart');
    const etEnd   = shell.querySelector('#etEnd');
    const etDur   = shell.querySelector('#etDur');

    const recompute = () => {
      const d = etDate.value, s = etStart.value, e = etEnd.value;
      if (!d || !s || !e) { etDur.textContent = '—'; return; }
      const [sh, sm] = s.split(':').map(n=>parseInt(n,10));
      const [eh, em] = e.split(':').map(n=>parseInt(n,10));
      const sUTC = Date.parse(pstLocalToUTCString(d, sh, sm, 0));
      let   eUTC = Date.parse(pstLocalToUTCString(d, eh, em, 0));
      if (eUTC < sUTC) eUTC += 24*60*60*1000;
      const mins = Math.max(0, Math.round((eUTC - sUTC)/60000));
      etDur.textContent = fmtHM(mins);
    };

    etDate.addEventListener('input', recompute);
    etStart.addEventListener('input', recompute);
    etEnd.addEventListener('input', recompute);
    recompute();

    // View mode by default
    setEditMode(false);
    function setEditMode(on){
      const inputs = [taskInput, taskSel, teamSel, etDate, etStart, etEnd, shell.querySelector('#etNote')];
      inputs.forEach(i => { if (i) i.disabled = !on; });
      shell.querySelector('#btnEdit').style.display = on ? 'none' : '';
      shell.querySelector('#btnSave').style.display = on ? '' : 'none';
      shell.querySelector('.modal-title').textContent = on ? 'Edit Task' : 'Task Details';
    }

    shell.querySelector('#btnEdit').onclick = () => setEditMode(true);
    shell.querySelector('#btnHistory').onclick = () => openHistoryPanel(card.dataset.logId);

    shell.querySelector('#editTaskForm').onsubmit = async (ev) => {
      ev.preventDefault();
      const id        = card.dataset.logId;
      const task_name = (taskSel.style.display !== 'none' ? taskSel.value : taskInput.value).trim();
      const team      = teamSel.value.trim();
      const d         = etDate.value;
      const s         = etStart.value;
      const eVal      = etEnd.value;
      const note      = shell.querySelector('#etNote').value;

      if (!task_name || !d || !s){ alert('Task, date, and start are required.'); return; }
      if (!eVal) { alert('Please set an End time.'); return; }

      const [sh, sm] = s.split(':').map(n=>parseInt(n,10));
      const started_at = pstLocalToUTCString(d, sh, sm, 0);

      let ended_at = '';
      if (eVal){
        const [eh, em] = eVal.split(':').map(n=>parseInt(n,10));
        ended_at = pstLocalToUTCString(d, eh, em, 0);
        if (Date.parse(ended_at) < Date.parse(started_at)) {
          const eMs = Date.parse(ended_at) + 24*60*60*1000;
          const ed  = new Date(eMs);
          ended_at = `${ed.getUTCFullYear()}-${String(ed.getUTCMonth()+1).padStart(2,'0')}-${String(ed.getUTCDate()).padStart(2,'0')} ${String(ed.getUTCHours()).padStart(2,'0')}:${String(ed.getUTCMinutes()).padStart(2,'0')}:${String(ed.getUTCSeconds()).padStart(2,'0')}`;
        }
      }

      try {
        const res = await postJSONWithCsrf(API_ENDPOINTS.updateLog, { id, task_name, team, started_at, ended_at, note });
        const bodyText = await res.text();
        let j; try { j = JSON.parse(bodyText); } catch {}
        if (!res.ok || (j && j.ok === false)) throw new Error((j && j.error) || bodyText || `HTTP ${res.status}`);

        shell.remove();
        toast('Task updated');
        await loadUserTasks();
      } catch (err) {
        console.error('Update failed', err);
        alert(`Update failed:\n${err?.message || err}`);
      }
    };
  }

  // ===== Modal filters behavior (auto-apply) =====
  mQuick?.addEventListener('change', () => { setRange(mQuick.value, mStart, mEnd); loadUserTasks(); });
  const onModalDateInput = debounce(() => loadUserTasks(), 300);
  [mStart, mEnd].forEach(inp => {
    inp?.addEventListener('input', onModalDateInput);
    inp?.addEventListener('change', () => loadUserTasks());
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); loadUserTasks(); } });
  });
  mTeam?.addEventListener('change', () => { populateTasksIntoSelect(mTeam.value || "", true, mTask); loadUserTasks(); });
  mTask?.addEventListener('change', loadUserTasks);
  const onMQInput = debounce(() => loadUserTasks(), 350);
  mQ?.addEventListener('input', onMQInput);
  mQ?.addEventListener('keydown', (e)=>{ if (e.key === 'Enter') { e.preventDefault(); loadUserTasks(); } });
  mApply?.remove?.();

  // ====== PAGE EVENTS (auto-apply) ======
  quick?.addEventListener("change", () => { setRange(quick.value, fStart, fEnd); loadUsers(); reopenSSE(); });
  const onPageDateInput = debounce(() => { loadUsers(); reopenSSE(); }, 300);
  [fStart, fEnd].forEach(inp => {
    inp?.addEventListener('input', onPageDateInput);
    inp?.addEventListener('change', () => { loadUsers(); reopenSSE(); });
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); loadUsers(); reopenSSE(); } });
  });
  fltTeam?.addEventListener("change", loadUsers);
  fltTask?.addEventListener("change", loadUsers);
  const onQInput = debounce(() => loadUsers(), 350);
  qInput?.addEventListener('input', onQInput);
  qInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); loadUsers(); } });
  btnSearch?.addEventListener("click", loadUsers);
  btnClearQ?.addEventListener("click", () => { if (qInput) qInput.value = ""; loadUsers(); });

  // Export
  bindSingleClick(btnExport, exportCSV);

  // Modal export — delegated
  document.addEventListener('click', (e) => {
    const b = e.target?.closest?.('#mExport');
    if (!b) return;
    e.preventDefault();
    exportUserCSV();
  });

  // Global History
  document.addEventListener('click', (e) => {
    const b = e.target?.closest?.('#btnGlobalHistory');
    if (!b) return;
    e.preventDefault();
    openGlobalHistory();
  });

  // ---------- SSE + Fallback ----------
  let es = null;
  let sseActive = false;
  let livePollTimer = null;

  function getRangeParams() {
    const s = toYMD(fStart?.value || '');
    const e = toYMD(fEnd  ?.value || '');
    const params = new URLSearchParams();
    if (s) params.set('from', startOfDay(s));
    if (e) params.set('to',   endOfDay(e));
    return params.toString();
  }

  function closeSSE() {
    if (es) { try { es.close(); } catch {} }
    es = null; sseActive = false;
  }

  function startLivePolling() {
    if (livePollTimer) return;
    const PERIOD_MS = 8000;
    livePollTimer = setInterval(() => {
      if (document.hidden) return;
      softRefreshStatuses();
      // refresh counts for all visible cards
      const ids = Array.from(document.querySelectorAll('.user-card')).map(c => ({
        id: decodeURIComponent(c.dataset.userId)
      }));
      if (ids.length) hydrateUserCardsCounts(ids);
    }, PERIOD_MS);
  }

  function stopLivePolling() {
    if (livePollTimer) clearInterval(livePollTimer);
    livePollTimer = null;
  }

  function openSSE() {
    if (!('EventSource' in window)) { startLivePolling(); return; }
    closeSSE(); stopLivePolling();

    const qp = getRangeParams();
    es = new EventSource('api/stream.php' + (qp ? ('?' + qp) : ''));
    sseActive = true;

    es.addEventListener('presence', (ev) => {
      const rows = JSON.parse(ev.data || '[]');
      const nowMs = Date.now();
      for (const u of rows) {
        const sel = `.user-card[data-user-id="${CSS.escape(String(u.id))}"]`;
        const card = document.querySelector(sel);
        if (!card) continue;
        const presence = computePresence(u, nowMs);
        paintCardStatus(card, presence);
      }
    });

    es.addEventListener('summary', (ev) => {
      const rows = JSON.parse(ev.data || '[]');
      for (const s of rows) {
        const sel = `.user-card[data-user-id="${CSS.escape(String(s.id))}"]`;
        const card = document.querySelector(sel);
        if (!card) continue;
        if (s.tasks_count != null) {
          card.dataset.tasks = String(s.tasks_count);
          const taskEl = card.querySelector('.summary-row .stat .v'); // first .v
          if (taskEl) taskEl.textContent = String(s.tasks_count);
        }
        if (s.minutes_total != null) {
          card.dataset.mins = String(s.minutes_total|0);
          const minsEl = card.querySelectorAll('.summary-row .stat .v')[1]; // second .v
          if (minsEl) minsEl.textContent = fmtHM(s.minutes_total|0);
        }
      }
    });

    es.onerror = () => {
      sseActive = false;
      // fallback if SSE drops
      startLivePolling();
    };
  }

  function reopenSSE() {
    if (!sseActive && !('EventSource' in window)) return; // polling already active
    openSSE();
  }

  // ---------- INIT ----------
  setRange(quick?.value || 'today', fStart, fEnd);

  if (window.populateFilterTasksForTeam && fltTeam && fltTask) {
    window.populateFilterTasksForTeam(fltTeam.value || "", true);
    fltTeam.addEventListener("change", () => window.populateFilterTasksForTeam(fltTeam.value, true));
  }

  // Attach SSE (with fallback)
  openSSE();

  // Minimal one-time CSS injection
  (function injectModalCSS(){
    if (document.getElementById('tdb-modal-css')) return;
    const css = `
      #userModal .modal-card{ width:min(1100px,95vw); height:88vh; display:flex; flex-direction:column; overflow:hidden; }
      body.modal-open{ overflow:hidden; }
      #userModal .um-scroll{ flex:1 1 auto; min-height:0; overflow:auto; padding-top:8px; }
      #umTasks .card-actions{ position:absolute; top:6px; right:6px; display:flex; gap:8px; }
      #umTasks .icon-btn{ width:34px; height:34px; border-radius:10px; border:1px solid rgba(0,0,0,.08); background:#fff; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; }
      #umTasks .icon-btn svg{ width:19px; height:19px; display:block; pointer-events:none; }
      #umTasks .icon-btn:hover{ background:#f3f6fb; }

      /* status pill colors */
      .summary-row .stat.status .v{ font-weight:700; }
      .summary-row .stat.status.status--working .v{ color:#166534; } /* green */
      .summary-row .stat.status.status--active  .v{ color:#1d4ed8; } /* blue  */
      .summary-row .stat.status.status--idle    .v{ color:#b45309; } /* amber */
      .summary-row .stat.status.status--offline .v{ color:#6b7280; } /* gray  */
    `;
    const el = document.createElement('style');
    el.id = 'tdb-modal-css';
    el.textContent = css;
    document.head.appendChild(el);
  })();

  loadUsers();
  startPresenceTicker();
})();
