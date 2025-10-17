/* =====================================================================
   Sierra Pacific — App JS (v106, PST)
   - Profile hydration (includes role) + role-aware sidebar toggle
   - Time tracker (start/stop/range/summary) in PST (server-stamped)
   - Toast + Unified confirm dialog (used by Start + Logout)
   - View modal (log details)
   - Settings page single toggle (Edit→Save)
   - Logout guard
   - TEAM → TASK dependent dropdowns (start form)
   - Team/Task Filters (toolbar) with client-side render + summary
   - Realtime: insert running card immediately + disable delete
   - Empty dashboard guard
   - All times/dates in UI render as America/Los_Angeles
   ===================================================================== */

console.info('Loaded app.js v106 on', location.pathname);

/* ===========================
   USER PROFILE → hydrate UI
   =========================== */

document.addEventListener("DOMContentLoaded", () => {
  loadUserProfileIntoUI();
});

function canSeeTeamDashboard(user){
  const r = (user?.role || '').toLowerCase();
  return r === 'manager' || r === 'admin';
}

function toggleTeamDashboardNav(user){
  const anchors = Array.from(document.querySelectorAll(
    '.nav a[href*="team-dashboard"], .nav a[data-nav="team-dashboard"]'
  ));
  const items   = Array.from(document.querySelectorAll('.nav .team-link'));

  const show = canSeeTeamDashboard(user);
  const displayValue = show ? 'block' : 'none';

  anchors.forEach(a => {
    a.style.display = displayValue;
    a.setAttribute('aria-hidden', show ? 'false' : 'true');
    const li = a.closest('.nav-item');
    if (li) li.style.display = displayValue;
  });

  items.forEach(li => {
    li.style.display = displayValue;
    const a = li.querySelector('a');
    if (a) a.setAttribute('aria-hidden', show ? 'false' : 'true');
  });
}

async function loadUserProfileIntoUI() {
  let user = null;
  let gotFromServer = false;

  try {
    const r = await fetch('api/settings.php?action=me', { credentials: 'same-origin' });
    if (r.status === 401) { location.href = 'index.html'; return; }
    if (r.ok) {
      const data = await r.json().catch(() => ({}));
      const u = data?.user ?? data;
      if (u && typeof u.role === 'string') {
        user = u; gotFromServer = true;
      }
    }
  } catch {}

  if (!user) {
    try {
      const cached = JSON.parse(localStorage.getItem('sp_user') || 'null');
      if (cached && (cached.name || cached.email)) user = cached;
    } catch {}
  }

  const name  = user?.name  || '—';
  const email = user?.email || '—';
  document.querySelectorAll('.profile-name').forEach(el => (el.textContent = name));
  document.querySelectorAll('.profile-email').forEach(el => { el.textContent = email; el.title = email || ''; });

  toggleTeamDashboardNav(gotFromServer ? user : { role: '' });

  try {
    const cached = JSON.parse(localStorage.getItem('sp_user') || '{}');
    localStorage.setItem('sp_user', JSON.stringify({
      ...cached,
      name: user?.name || cached.name || '',
      email: user?.email || cached.email || '',
      ...(gotFromServer ? { role: user.role || '' } : {}),
      time_format: user?.time_format ?? cached.time_format ?? 24
    }));
  } catch {}
}

/* ===========================
   Small utilities
   =========================== */

   // Debounce helper (prevents multiple rapid reloads while typing)
function debounce(fn, wait = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(null, args), wait);
  };
}

function pad(n){ return n.toString().padStart(2,"0"); }
const esc = (s='') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ====== PST helpers (render everything in America/Los_Angeles) ====== */
const FMT_HM_PST      = new Intl.DateTimeFormat('en-US', { hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'America/Los_Angeles' });
const FMT_HM_12_PST   = new Intl.DateTimeFormat('en-US', { hour:'2-digit', minute:'2-digit', hour12:true,  timeZone:'America/Los_Angeles' });
const FMT_YMD_PST     = new Intl.DateTimeFormat('en-CA', { year:'numeric', month:'2-digit', day:'2-digit', timeZone:'America/Los_Angeles' });
const FMT_MDY_PST     = new Intl.DateTimeFormat('en-US', { month:'2-digit', day:'2-digit', year:'numeric', timeZone:'America/Los_Angeles' });
const FMT_FULLDATE_PST= new Intl.DateTimeFormat('en-US', { weekday:'long', month:'long', day:'numeric', year:'numeric', timeZone:'America/Los_Angeles' });

function hhmmPST(isoOrDate){ const d=typeof isoOrDate==='string'?new Date(isoOrDate):isoOrDate; return FMT_HM_PST.format(d); }
function hhmm12PST(isoOrDate){ const d=typeof isoOrDate==='string'?new Date(isoOrDate):isoOrDate; return FMT_HM_12_PST.format(d).toLowerCase(); }
function ymdPST(isoOrDate=new Date()){ const d=typeof isoOrDate==='string'?new Date(isoOrDate):isoOrDate; return FMT_YMD_PST.format(d); }
function mdyPST(isoOrDate=new Date()){ const d=typeof isoOrDate==='string'?new Date(isoOrDate):isoOrDate; return FMT_MDY_PST.format(d); }
function fullDatePST(isoOrDate=new Date()){ const d=typeof isoOrDate==='string'?new Date(isoOrDate):isoOrDate; return FMT_FULLDATE_PST.format(d); }
function isTodayPST(iso){ return ymdPST(iso) === ymdPST(new Date()); }

function labelForYMD(ymd){
  const today = ymdPST(new Date());
  const y     = new Date(); // local date object; label funcs format with PST anyway
  y.setDate(y.getDate()-1);
  const ymdY  = ymdPST(y);
  if (ymd === today) return `Today • ${fullDatePST(new Date())}`;
  if (ymd === ymdY)  return `Yesterday • ${fullDatePST(y)}`;
  // show full PST date for arbitrary ymd
  return fullDatePST(`${ymd}T00:00:00`);
}

/* ===== Sidebar clock/date in strict PST ===== */
(function renderSidebarClockPST(){
  function render(){
    const labels = document.querySelectorAll('.task-controls .small-label strong');
    if (labels && labels.length >= 2) {
      labels[0].textContent = hhmm12PST(new Date()); // "01:52 pm"
      labels[1].textContent = mdyPST(new Date());    // "09/29/2025"
    }
    const todayLongEl = document.getElementById("todayLong");
    if (todayLongEl) todayLongEl.textContent = fullDatePST(new Date());
  }
  render();
  setInterval(render, 30_000);
})();

/* ===========================
   CSRF
   =========================== */
let CSRF = null;
async function ensureCSRF() {
  if (CSRF) return CSRF;
  try {
    const r = await fetch('csrf_token.php', { credentials: 'same-origin' });
    const j = await r.json();
    CSRF = j.csrf || null;
    window.CSRF = CSRF;
  } catch { CSRF = null; }
  return CSRF;
}

/* ===== UI helpers: toast + UNIFIED confirm dialog ===== */
function ensureToastStack(){
  let stack = document.getElementById('toastStack');
  if (!stack){
    stack = document.createElement('div');
    stack.id = 'toastStack';
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  return stack;
}

function toast(msgOrOpts, type='ok', ms=2600){
  const opts = typeof msgOrOpts === 'string'
    ? { message: msgOrOpts, type, ms }
    : (msgOrOpts || {});

  const t   = (opts.type || 'ok').toLowerCase();
  const ttl = opts.title || (t === 'error' ? 'Something went wrong'
                     : t === 'info'  ? 'Heads up'
                                      : 'Success');
  const body = opts.message || '';

  const stack = ensureToastStack();
  const el = document.createElement('div');
  el.className = `toast toast--${t}`;
  el.innerHTML = `
    <div class="toast__title">${ttl}</div>
    <div class="toast__msg">${body}</div>
    <div class="toast__progress"><span></span></div>
  `;
  stack.appendChild(el);

  // show (fade/slide in)
  requestAnimationFrame(()=> el.classList.add('toast--show'));

  // progress bar + auto-close
  const bar = el.querySelector('.toast__progress > span');
  const dur = Math.max(1200, Number(opts.ms ?? 2600));

  requestAnimationFrame(()=>{
    bar.style.transitionDuration = `${dur}ms`;
    bar.style.width = '100%';
  });

  const close = () => {
    el.classList.remove('toast--show');
    setTimeout(()=> el.remove(), 180);
  };

  setTimeout(close, dur);
}


function confirmDialog(opts={}){
  return new Promise(resolve=>{
    let wrap = document.getElementById('uiConfirm');
    if (!wrap){
      wrap = document.createElement('div');
      wrap.id = 'uiConfirm';
      wrap.className = 'modal';
      wrap.hidden = true;
      wrap.innerHTML = `
  <div class="modal-backdrop"></div>
  <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="uiConfirmTitle">
    <h3 id="uiConfirmTitle" style="margin:0 0 8px;font-size:20px;color:#0f274e;font-weight:800"></h3>
    <div id="uiConfirmBody" style="font-size:14px;color:#0f274e;opacity:.9;margin-bottom:8px"></div>
    <dl id="uiConfirmKV" class="modal-meta" style="margin-top:6px;display:none"></dl>
    <div id="uiConfirmNoteRow" style="display:none; margin-top:10px;">
      <label for="uiConfirmNote" class="label" style="margin:0 0 6px">Free form</label>
      <div style="position:relative">
        <textarea id="uiConfirmNote" class="input" rows="3" placeholder="Type notes (optional)" style="resize:none; padding-right:52px;"></textarea>
        <div id="uiConfirmNoteCount" style="position:absolute;right:10px;bottom:8px;font-size:12px;color:#6b7280;">0/500</div>
      </div>
    </div>
    <div class="modal-actions" style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px">
      <button id="uiConfirmNo" class="btn btn-secondary" type="button"></button>
      <button id="uiConfirmYes" class="btn" type="button" style="background:var(--accent);color:#fff"></button>
    </div>
  </div>`;
      document.body.appendChild(wrap);
    }

    const title = wrap.querySelector('#uiConfirmTitle');
    const body  = wrap.querySelector('#uiConfirmBody');
    const kvBox = wrap.querySelector('#uiConfirmKV');
    const noteRow = wrap.querySelector('#uiConfirmNoteRow');
    const noteTA = wrap.querySelector('#uiConfirmNote');
    const noteCount = wrap.querySelector('#uiConfirmNoteCount');
    const noBtn = wrap.querySelector('#uiConfirmNo');
    const yesBtn= wrap.querySelector('#uiConfirmYes');

    title.textContent = opts.title || 'Are you sure?';
    body.innerHTML    = opts.message || '';
    noBtn.textContent = opts.noText || 'Cancel';
    yesBtn.textContent= opts.yesText|| 'OK';

    kvBox.innerHTML = '';
    if (opts.kv && typeof opts.kv === 'object' && Object.keys(opts.kv).length){
      kvBox.style.display = '';
      for (const [k,v] of Object.entries(opts.kv)){
        const row = document.createElement('div');
        row.innerHTML = `<dt>${esc(k)}</dt><dd>${esc(String(v ?? '—'))}</dd>`;
        kvBox.appendChild(row);
      }
    } else {
      kvBox.style.display = 'none';
    }

    const maxLen = Number(opts.noteMax || 500);
    noteRow.style.display = opts.noteInput ? '' : 'none';
    if (opts.noteInput) {
      noteTA.maxLength = maxLen;
      noteTA.value = '';
      noteCount.textContent = `0/${maxLen}`;
      noteTA.oninput = () => noteCount.textContent = `${noteTA.value.length}/${maxLen}`;
    }

    function close(ok){
      const payload = { ok };
      if (opts.noteInput) payload.note = noteTA.value || '';
      wrap.hidden = true; yesBtn.disabled=noBtn.disabled=false; resolve(payload);
    }
    noBtn.onclick  = ()=> close(false);
    yesBtn.onclick = ()=> close(true);
    wrap.querySelector('.modal-backdrop').onclick = ()=> close(false);
    wrap.hidden = false;
  });
}

/* ===========================
   Element handles
   =========================== */
const btnStart=document.querySelector(".btn-start");
const btnStop =document.querySelector(".btn-stop");
const taskSel =document.getElementById("taskSelect");
const docSel  =document.getElementById("doctypeSelect");
const groupsWrap=document.getElementById('day-groups');

const fStart=document.getElementById('fStart');
const fEnd  =document.getElementById('fEnd');
const quick =document.getElementById('quickRange');
const btnExport=document.getElementById('btnExport');
const summaryGrid=document.getElementById('summaryGrid');

/* NEW: toolbar Team/Task filters */
const fltTeam = document.getElementById('fltTeam');
const fltTask = document.getElementById('fltTask');

/* ===========================
   TEAM → TASK mapping & wiring
   =========================== */
const TEAM_TO_TASKS = {
  "Ops Admin":   ["SP QP", "UW APPS", "Training", "Meeting", "BP", "Docking", "Online quoting", "Qs ans update", "Others"],
  "Ops Service": ["Certificates", "Endorsements", "Training", "Meeting", "Others"],
  "Accounting":  ["Pbilling", "Training", "Meeting", "Others"],
  "Media":       ["Video editing", "Photo editing", "Scheduling", "Uploading", "Training", "Meeting", "Others"]
};

function populateTasksForTeam(team, keepCurrent=false){
  if (!taskSel) return;
  const tasks = TEAM_TO_TASKS[team] || [];
  const current = taskSel.value;

  taskSel.innerHTML = `<option value="">TASK</option>` +
    tasks.map(t => `<option value="${t}">${t}</option>`).join('');

  taskSel.disabled = tasks.length === 0;

  if (keepCurrent && current && tasks.includes(current)) {
    taskSel.value = current;
  } else {
    taskSel.value = "";
  }
}

function populateFilterTasksForTeam(team, keepCurrent=false){
  if (!fltTask) return;
  const tasks = team ? (TEAM_TO_TASKS[team] || []) : [];
  const current = fltTask.value;

  if (!team) {
    fltTask.innerHTML = `<option value="">All tasks</option>`;
    fltTask.disabled = true;
    fltTask.value = "";
    return;
  }

  fltTask.innerHTML = `<option value="">All tasks</option>` +
    tasks.map(t => `<option value="${t}">${t}</option>`).join('');
  fltTask.disabled = tasks.length === 0;

  if (keepCurrent && current && tasks.includes(current)) {
    fltTask.value = current;
  } else {
    fltTask.value = "";
  }
}

docSel?.addEventListener('change', () => {
  populateTasksForTeam(docSel.value);
});
if (docSel?.value) populateTasksForTeam(docSel.value);

fltTeam?.addEventListener('change', () => {
  populateFilterTasksForTeam(fltTeam.value, true);
  rerenderWithActiveFilters();
});
fltTask?.addEventListener('change', () => {
  rerenderWithActiveFilters();
});
if (fltTeam && fltTask) populateFilterTasksForTeam(fltTeam.value || '', true);

/* ===========================
   Running state + helpers
   =========================== */
let currentLog=null;
function ensureOption(select,val){
  if(!select) return;
  if([...(select.options||[])].some(o=>o.value===val)) return;
  const opt=document.createElement('option'); opt.value=val; opt.textContent=val; select.appendChild(opt);
}
function resumeUIFromRunning(r){
  if(!r) return;
  currentLog={id:r.id, task:r.task, doctype:r.doctype, started_at:r.started_at_iso};
  const strongs=document.querySelectorAll(".task-controls .small-label strong");
  const startedTimeEl=strongs[0]||null;
  if(startedTimeEl){ startedTimeEl.textContent=hhmm12PST(currentLog.started_at); startedTimeEl.dataset.startIso=currentLog.started_at; }

  if (docSel){
    ensureOption(docSel, r.doctype);
    docSel.value = r.doctype;
    populateTasksForTeam(r.doctype, true);
    docSel.disabled = true;
  }
  if (taskSel){
    ensureOption(taskSel, r.task);
    taskSel.value = r.task;
    taskSel.disabled = true;
  }

  if(btnStart) btnStart.disabled=true;
  if(btnStop)  btnStop.disabled=false;
}
async function fetchRunning(){
  try{
    const r=await fetch('api/time-logs.php?action=running',{credentials:'same-origin'});
    if(!r.ok) return;
    const j=await r.json();
    if(j?.running) resumeUIFromRunning(j.running);
  }catch(e){}
}

/* ===========================
   Quick ranges + Apply (PST)
   =========================== */
/* ===========================
   Quick ranges + Auto-Apply (PST)
   =========================== */

// Keep your PST-aware range setter
function setQuickRange(val){
  const now = new Date();
  const ymd = d => ymdPST(d);
  let s,e;

  if (val === 'today') {
    s = ymd(now); e = ymd(now);
  } else if (val === 'this_week') {
    const d = new Date(now);
    const day = (d.getDay()+6)%7; // Monday start
    d.setDate(d.getDate()-day);
    s = ymd(d);
    const eD = new Date(d);
    eD.setDate(eD.getDate()+6);
    e = ymd(eD);
  } else if (val === 'this_month') {
    const d = new Date(now.getFullYear(), now.getMonth(), 1); s = ymd(d);
    const eD = new Date(now.getFullYear(), now.getMonth()+1, 0); e = ymd(eD);
  } else if (val === 'last_month') {
    const d = new Date(now.getFullYear(), now.getMonth()-1, 1); s = ymd(d);
    const eD = new Date(now.getFullYear(), now.getMonth(), 0); e = ymd(eD);
  } else { // last7
    const d = new Date(now);
    d.setDate(d.getDate()-6);
    s = ymd(d);
    e = ymd(now);
  }

  if (fStart) fStart.value = s;
  if (fEnd)   fEnd.value   = e;
}

// Central trigger
function applyCurrentRange() {
  const s = fStart?.value || ymdPST(new Date());
  const e = fEnd  ?.value || ymdPST(new Date());
  loadRange(s, e);
}

// Quick range changes → set dates & load immediately
quick?.addEventListener('change', () => {
  setQuickRange(quick.value);
  applyCurrentRange();
});

// Date inputs → auto-apply on type/pick (with debounce)
const onDateChange = debounce(() => applyCurrentRange(), 300);
fStart?.addEventListener('input', onDateChange);
fEnd  ?.addEventListener('input', onDateChange);
fStart?.addEventListener('change', applyCurrentRange);
fEnd  ?.addEventListener('change', applyCurrentRange);

// Enter key inside date inputs → apply now
[fStart, fEnd].forEach(inp => {
  inp?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); applyCurrentRange(); }
  });
});

/* ===========================
   Summary + Group renderers
   =========================== */
function renderSummary(data){
  if(!summaryGrid) return;
  summaryGrid.innerHTML = '';

  const totalMin  = data.total?.total_minutes ?? 0;
  const logsCount = data.total?.logs_count ?? 0;

  const card = (label, val) => `
    <div class="card">
      <div class="label">${label}</div>
      <div class="value">${val}</div>
    </div>`;

  summaryGrid.insertAdjacentHTML('beforeend', card('Total minutes', `${totalMin} min`));
  summaryGrid.insertAdjacentHTML('beforeend', card('Logs count', logsCount));
}

function excerpt(text, max=60){
  if (!text) return '—';
  const s = String(text).replace(/\s+/g,' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function createCardEl(log){
  const start=log.started_at_iso?hhmmPST(log.started_at_iso):'—';
  const end  =log.ended_at_iso  ?hhmmPST(log.ended_at_iso)  :'—';
  const dur  =(log.duration_min ?? null)!==null ? `${log.duration_min} min` : '—';
  const running = !log.ended_at_iso;

  const card=document.createElement('article');
  card.className='task-card';
  card.dataset.id=log.id;
  card.dataset.note = log.note || '';
  if (running) card.dataset.running = '1';

  card.innerHTML=`
    <div class="card-actions">
      <button class="icon-btn delete" title="${running?'Stop to delete':'Delete'}">🗑</button>
    </div>
    <h3>${esc(log.task)}</h3>
    <div class="sub">${esc(log.doctype || '')}</div>
    <dl class="meta">
      <div><dt>Start</dt><dd>${start}</dd></div>
      <div><dt>End</dt><dd>${end}</dd></div>
      <div><dt>Duration</dt><dd>${dur}</dd></div>
      <div class="meta-note"><dt>Note</dt><dd class="note-val">${esc(excerpt(log.note, 50))}</dd></div>
    </dl>`;

  const delBtn = card.querySelector('.icon-btn.delete');
  if (running){
    delBtn.disabled = true;
    delBtn.style.opacity = '.45';
    delBtn.style.pointerEvents = 'none';
  } else {
    delBtn.addEventListener('click', (e)=>{ e.stopPropagation(); deleteLog(card.dataset.id); });
  }
  card.addEventListener('click', (e)=>{ if (e.target.closest('.icon-btn')) return; openModalFromCard(card); });

  return card;
}

function ensureSectionForDate(ymd){
  if (!groupsWrap) return null;
  let sec = groupsWrap.querySelector(`section.task-section[data-date="${ymd}"]`);
  if (sec) return sec;

  sec=document.createElement('section');
  sec.className='task-section';
  sec.dataset.date = ymd;
  sec.innerHTML=`<header class="section-header"><h2>${labelForYMD(ymd)}</h2><div class="scroll-hint">— Scroll inside —</div></header><div class="task-row"></div>`;
  groupsWrap.prepend(sec);
  return sec;
}

function renderGrouped(rows){
  if(!groupsWrap) return;
  groupsWrap.innerHTML='';

  const byDay=new Map();
  rows.forEach(r=>{
    const day = r.pst_date || r.date_ymd || ymdPST(r.started_at_iso || new Date());
    if(!byDay.has(day)) byDay.set(day,[]);
    byDay.get(day).push(r);
  });
  const ordered=[...byDay.keys()].sort((a,b)=>a>b?-1:1);

  if(!ordered.length){
    const ymd = ymdPST(new Date());
    const sec=document.createElement('section');
    sec.className='task-section';
    sec.dataset.date = ymd;
    sec.innerHTML=`
      <header class="section-header">
        <h2>${labelForYMD(ymd)}</h2>
        <div class="scroll-hint">Start a task to see it here</div>
      </header>
      <div class="task-row"></div>
      <div class="empty"><h3>No tasks</h3>
        <div>Try another range or click <strong>Start</strong>.</div>
      </div>`;
    groupsWrap.appendChild(sec);
    return;
  }

  for(const ymd of ordered){
    const list=byDay.get(ymd);
    const sec=ensureSectionForDate(ymd);
    const row=sec.querySelector('.task-row');
    row.innerHTML = '';

    list.forEach(log=>{ row.appendChild(createCardEl(log)); });
  }
}

/* =============== Filtering helpers & state =============== */
let lastRangeRows = [];
function getActiveFilters(){
  return {
    team: (fltTeam && fltTeam.value) || '',
    task: (fltTask && fltTask.value) || ''
  };
}
function rowPassesFilters(r, f=getActiveFilters()){
  if (f.team && r.doctype !== f.team) return false;
  if (f.task && r.task !== f.task)   return false;
  return true;
}
function applyFilters(rows){
  const f = getActiveFilters();
  if (!f.team && !f.task) return rows;
  return rows.filter(r => rowPassesFilters(r, f));
}
function recomputeSummaryFromRows(){
  const rows = applyFilters(lastRangeRows);
  const total_minutes = rows.reduce((sum,r)=> sum + (r.ended_at_iso ? (r.duration_min||0) : 0), 0);
  const logs_count    = rows.length;
  renderSummary({ total: { total_minutes, logs_count } });
}
function rerenderWithActiveFilters(){
  const filtered = applyFilters(lastRangeRows);
  renderGrouped(filtered);
  recomputeSummaryFromRows();
}

/* ===========================
   Loaders & Export
   =========================== */
async function loadRange(s,endYmd){
  try{
    const r=await fetch(`api/time-logs.php?action=range&start=${s}&end=${endYmd}`, {credentials:'same-origin'});
    if(!r.ok) throw new Error('range fail');
    const j=await r.json();
    lastRangeRows = j.rows || [];
    const filtered = applyFilters(lastRangeRows);
    renderGrouped(filtered);
    recomputeSummaryFromRows();
  }catch(err){
    const days=Math.max(1, Math.ceil((new Date(endYmd)-new Date(s))/86400000)+1);
    const r=await fetch(`api/time-logs.php?action=recent&days=${days}`, {credentials:'same-origin'});
    const j=await r.json();
    lastRangeRows = j.rows || [];
    const filtered = applyFilters(lastRangeRows);
    renderGrouped(filtered);
    recomputeSummaryFromRows();
  }
}
async function loadSummary(_s,_e){ recomputeSummaryFromRows(); }

btnExport?.addEventListener('click', ()=>{
  const s=fStart?.value || ymdPST(new Date()), e=fEnd?.value || ymdPST(new Date());
  window.location = `api/time-logs.php?action=export_csv&start=${s}&end=${e}`;
});

/* ===========================
   Realtime insert helper
   =========================== */
function insertRunningCardRealtime(log){
  if (!rowPassesFilters(log)) return;
  if (!groupsWrap) return;

  const ymd = ymdPST(new Date());
  const sec = ensureSectionForDate(ymd);
  if (!sec) return;

  let row = sec.querySelector('.task-row');
  if (!row) {
    row = document.createElement('div');
    row.className = 'task-row';
    sec.appendChild(row);
  }
  sec.querySelector('.empty')?.remove();

  const card = createCardEl(log);
  row.prepend(card);
  lastRangeRows.unshift({ ...log, pst_date: ymd });
  recomputeSummaryFromRows();
}

/* ===========================
   Start / Stop
   =========================== */
const btnStartEl = btnStart;
btnStartEl?.addEventListener("click", async ()=>{
  if(!taskSel?.value || !docSel?.value){
    toast("Please select TEAM and TASK first.", "error");
    return;
  }

  const res = await confirmDialog({
    title: "Start tracking?",
    kv: { TEAM: docSel.value, TASK: taskSel.value },
    noteInput: true,
    noteMax: 500,
    yesText: "Start",
    noText: "Cancel"
  });
  if (!res || !res.ok) return;
  const noteText = (res.note || '').trim();

  await ensureCSRF();
  const now=new Date();
  const strongs=document.querySelectorAll(".task-controls .small-label strong");
  const startedTimeEl=strongs[0]||null;

  try{
    const r=await fetch('api/time-logs.php',{
      method:'POST', headers:{'Content-Type':'application/json'}, credentials:'same-origin',
      body:JSON.stringify({
        action:'start',
        csrf:CSRF,
        task:taskSel.value,
        doctype:docSel.value,
        note: noteText || null
      })
    });
    if(r.status===409){ const j=await r.json(); resumeUIFromRunning(j.running); return; }
    if(!r.ok) throw new Error(await r.text());
    const j=await r.json();

    if(startedTimeEl){ startedTimeEl.textContent=hhmm12PST(now); startedTimeEl.dataset.startIso=now.toISOString(); }

    currentLog={id:j.id, task:taskSel.value, doctype:docSel.value, started_at:now.toISOString()};
    if(btnStart) btnStart.disabled=true;
    if(btnStop)  btnStop.disabled=false;
    if(taskSel)  taskSel.disabled=true;
    if(docSel)   docSel.disabled=true;

    try {
      insertRunningCardRealtime({
        id: j.id,
        task: taskSel.value,
        doctype: docSel.value,
        started_at_iso: now.toISOString(),
        ended_at_iso: null,
        duration_min: null,
        note: noteText || ''
      });
    } catch (e) {
      const s = fStart?.value || ymdPST(new Date());
      const eVal = fEnd?.value || ymdPST(new Date());
      await loadRange(s, eVal);
    }

    toast("Timer started");
  }catch(err){
    toast('Could not start log: '+(err.message||'Failed'), 'error');
  }
});

btnStop?.addEventListener("click", async ()=>{
  await ensureCSRF();

  if (!currentLog) {
    try {
      const r0 = await fetch('api/time-logs.php?action=running', { credentials:'same-origin' });
      if (r0.ok) {
        const j0 = await r0.json();
        if (j0?.running) resumeUIFromRunning(j0.running);
      }
    } catch {}
  }

  if (!currentLog) {
    toast({ type:'info', title:'No active timer', message:'There is no running task to stop.', ms:3500 });
    return;
  }

  try {
    const r = await fetch('api/time-logs.php', {
      method:'POST',
      headers:{ 'Content-Type':'application/json' },
      credentials:'same-origin',
      body: JSON.stringify({ action:'stop', csrf:CSRF, id: currentLog.id })
    });
    if (!r.ok) throw new Error(await r.text());

    // refresh range after a successful stop
    const s = fStart?.value || ymdPST(new Date());
    const e = fEnd?.value   || ymdPST(new Date());
    await loadRange(s, e);

    // ✅ success toast
    toast({ type:'ok', title:'Stopped', message:'Timer stopped.', ms:2600 });
  } catch (err) {
    toast({ type:'error', title:'Could not stop', message:(err?.message || 'Please try again.'), ms:5000 });
  } finally {
    if (btnStart) btnStart.disabled = false;
    if (btnStop)  btnStop.disabled  = true;
    if (taskSel)  taskSel.disabled  = false;
    if (docSel)   docSel.disabled   = false;
    currentLog = null;
  }
});


/* ===========================
   Delete (with confirm)
   =========================== */
async function deleteLog(id){
  const ok = await confirmDialog({
    title: "Delete time log?",
    message: "This action is permanent and cannot be undone.",
    yesText: "Delete",
    noText: "Cancel"
  }).then(r => r.ok);

  if (!ok) return;

  await ensureCSRF();
  try{
    const r=await fetch('api/time-logs.php',{
      method:'POST', headers:{'Content-Type':'application/json'}, credentials:'same-origin',
      body:JSON.stringify({ action:'delete', csrf:CSRF, id })
    });
    if(!r.ok) throw new Error(await r.text());
    const s=fStart?.value || ymdPST(new Date()), e=fEnd?.value || ymdPST(new Date());
    await loadRange(s,e);
    toast({ type:'ok', title:'Deleted', message:'The time log was removed.' });
  }catch(err){
    toast({ type:'error', title:'Delete failed', message: err.message || 'Please try again.', modal:true });
  }
}

/* ===========================
   View-only modal (log details)
   =========================== */
const modal=document.getElementById("modal");
const mTitle=document.getElementById("modalTitle");
const mSub=document.querySelector(".modal-sub");
const mDate=document.getElementById("modalDate");
const mStart=document.getElementById("modalStart");
const mEnd=document.getElementById("modalEnd");
const mDuration=document.getElementById("modalDuration");
const mClose=document.querySelector(".modal-close");

function minutesBetween(a,b){
  const [ah,am]=(a||"").split(":").map(Number), [bh,bm]=(b||"").split(":").map(Number);
  if([ah,am,bh,bm].some(Number.isNaN)) return 0;
  let diff=(bh*60+bm)-(ah*60+am); if(diff<0) diff+=24*60; return diff;
}
function openModalFromCard(card){
  if(!modal) return;
  const title=card.querySelector("h3")?.textContent.trim()||"";
  const sub  =card.querySelector(".sub")?.textContent.trim()||"";
  const dds  =card.querySelectorAll(".meta dd");
  const start=dds[0]?.textContent.trim()||"00:00";
  const end  =dds[1]?.textContent.trim()||"00:00";
  const note = card.dataset.note || '';

  if(mTitle) mTitle.textContent=title;
  if(mSub)   mSub.textContent=sub;
  if(mDate)  mDate.textContent=fullDatePST(new Date());
  if(mStart) mStart.textContent=start;
  if(mEnd)   mEnd.textContent=end;
  if(mDuration) mDuration.textContent=`${minutesBetween(start,end)} minutes`;

  const meta = modal.querySelector('.modal-meta');
  if (meta){
    let noteDd = document.getElementById('modalNote');
    if (!noteDd){
      const wrap = document.createElement('div');
      wrap.innerHTML = `<dt>Note</dt><dd id="modalNote"></dd>`;
      meta.appendChild(wrap);
      noteDd = wrap.querySelector('#modalNote');
    }
    noteDd.textContent = note ? note : '—';
    noteDd.style.whiteSpace = 'pre-wrap';
    noteDd.style.fontWeight = '400';
  }

  modal.hidden=false;
}
function closeModal(){ if(modal) modal.hidden=true; }
if(modal){
  if(mClose) mClose.addEventListener("click", closeModal);
  modal.addEventListener("click", e=>{ if(e.target.classList.contains("modal-backdrop")) closeModal(); });
  window.addEventListener("keydown", e=>{ if(e.key==="Escape") closeModal(); });
}

/* ===========================
   Logout helpers
   =========================== */
async function getRunningLog(){
  if (currentLog) return currentLog;
  try{
    const r=await fetch('api/time-logs.php?action=running',{credentials:'same-origin'});
    if(!r.ok) return null;
    const j=await r.json();
    return j?.running||null;
  }catch{ return null; }
}
async function stopLogById(id){
  await ensureCSRF();
  const r = await fetch('api/time-logs.php', {
    method:'POST', headers:{'Content-Type':'application/json'}, credentials:'same-origin',
    body: JSON.stringify({ action:'stop', csrf:CSRF, id })
  });
  if(!r.ok) throw new Error(await r.text());
}
async function doLogout(){
  try{ await fetch('auth/logout.php',{method:'POST',credentials:'same-origin'}); }catch{}
  localStorage.removeItem('sp_user');
  location.href="index.html";
}

/* ===========================
   Nav highlight + Boot
   =========================== */
const here=(location.pathname.split("/").pop()||"dashboard.html");
document.querySelectorAll(".nav a").forEach(a=>{
  const li=a.closest(".nav-item"); if(!li) return;
  if(a.getAttribute("href")===here){ li.classList.add("active"); a.setAttribute("aria-current","page"); }
  else { li.classList.remove("active"); a.removeAttribute("aria-current"); }
});

fetchRunning().then(()=>{
  if (quick) setQuickRange(quick.value || 'today'); // keep UI in sync with default
  const s=fStart?.value || ymdPST(new Date());
  const e=fEnd  ?.value || ymdPST(new Date());
  loadRange(s,e);
});

/* ===========================
   Settings page wiring
   =========================== */
(function () {
  const btn = document.getElementById('profileAction');
  if (!btn) return;

  const nameEl  = document.getElementById('setName');
  const emailEl = document.getElementById('setEmail');
  const currEl  = document.getElementById('currPass');
  const nextEl  = document.getElementById('newPass');
  const fmtEl   = document.getElementById('timeFmt');
  const msgEl   = document.getElementById('msgProfile');

  const flash = (text, bad = false) => {
    if (!msgEl) return;
    msgEl.textContent = text || '';
    msgEl.classList.toggle('error', !!bad);
    if (text) setTimeout(() => (msgEl.textContent = ''), 2500);
  };

  const setMode = (mode) => {
    const view = mode === 'view';
    nameEl.disabled  = view;
    emailEl.disabled = true;
    currEl.disabled  = view;
    nextEl.disabled  = view;
    fmtEl.disabled   = view;
    btn.dataset.mode = mode;
    btn.textContent  = view ? 'Edit Profile' : 'Save Profile';
  };

  let initial = { name: '', email: '', time_format: 24 };

  (async () => {
    try {
      const r = await fetch('api/settings.php?action=me', { credentials: 'same-origin' });
      if (r.ok) {
        const j = await r.json();
        const u = j?.user ?? j ?? {};
        nameEl.value  = u.name  || '';
        emailEl.value = u.email || '';
        fmtEl.value   = String(u.time_format ?? '24');

        initial = {
          name: nameEl.value,
          email: emailEl.value,
          time_format: parseInt(fmtEl.value || '24', 10)
        };

        try {
          const cached = JSON.parse(localStorage.getItem('sp_user') || '{}');
          localStorage.setItem('sp_user', JSON.stringify({
            ...cached, name: initial.name, email: initial.email, time_format: initial.time_format
          }));
        } catch {}
      }
    } catch {}
    setMode('view');
  })();

  btn.addEventListener('click', async () => {
    const mode = btn.dataset.mode || 'view';
    if (mode === 'view') {
      setMode('edit');
      nameEl.focus();
      return;
    }

    if (typeof ensureCSRF === 'function') await ensureCSRF();
    btn.disabled = true;

    try {
      const ops = [];

      const newName = (nameEl.value || '').trim();
      if (newName && newName !== initial.name) {
        ops.push(
          fetch('api/settings.php?action=profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ csrf: window.CSRF, name: newName })
          }).then(r => r.json().then(j => ({ ok: r.ok && j?.ok !== false, err: j?.error })))
        );
      }

      const newFmt = parseInt(fmtEl.value || '24', 10);
      if ((newFmt === 12 || newFmt === 24) && newFmt !== initial.time_format) {
        ops.push(
          fetch('api/settings.php?action=prefs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ csrf: window.CSRF, time_format: newFmt })
          }).then(r => r.json().then(j => ({ ok: r.ok && j?.ok !== false, err: j?.error })))
        );
      }

      const current_password = currEl.value || '';
      const new_password     = nextEl.value || '';
      if (current_password || new_password) {
        if (!current_password || !new_password) {
          throw new Error('Enter both current and new password to change it.');
        }
        ops.push(
          fetch('api/settings.php?action=password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ csrf: window.CSRF, current_password, new_password })
          }).then(r => r.json().then(j => ({ ok: r.ok && j?.ok !== false, err: j?.error })))
        );
      }

      if (!ops.length) {
        flash('No changes to save');
        setMode('view');
        return;
      }

      const results = await Promise.all(ops);
      const failed  = results.find(x => !x.ok);
      if (failed) throw new Error(failed.err || 'Save failed');

      if (newName && newName !== initial.name) {
        document.querySelectorAll('.profile-name').forEach(el => (el.textContent = newName));
        try {
          const cached = JSON.parse(localStorage.getItem('sp_user') || '{}');
          localStorage.setItem('sp_user', JSON.stringify({ ...cached, name: newName }));
        } catch {}
        initial.name = newName;
      }
      if (newFmt !== initial.time_format) initial.time_format = newFmt;

      currEl.value = ''; nextEl.value = '';

      flash('Saved');
      setMode('view');
    } catch (e) {
      flash(e.message || 'Something went wrong', true);
    } finally {
      btn.disabled = false;
    }
  });
})();

/* =====================================================================
   FORCE LOGOUT GUARD (runs last)
   ===================================================================== */
(function(){
  async function onLogoutClick(e){
    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();

    let run = null;
    try{ run = await getRunningLog(); }catch{}

    if (run){
      const ok = await confirmDialog({
        title: "Active task running",
        message: "You currently have an active task. Do you want to stop it and log out?",
        yesText: "Yes, stop & log out",
        noText: "No, keep working"
      }).then(r => r.ok);
      if (!ok) return;

      try{
        await stopLogById(run.id);
        toast("Stopped active task");
      }catch{ toast("Could not stop the active task", "error"); return; }
    }

    await doLogout();
  }

  function rewire(btn){
    const clone = btn.cloneNode(true);
    btn.replaceWith(clone);
    clone.__logoutGuardBound = true;
    clone.addEventListener('click', onLogoutClick, { capture: true });
  }

  document.querySelectorAll('.btn-logout').forEach(rewire);

  const mo = new MutationObserver(() => {
    document.querySelectorAll('.btn-logout').forEach(b => {
      if (!b.__logoutGuardBound) rewire(b);
    });
  });
  mo.observe(document.body, { childList: true, subtree: true });
})();
