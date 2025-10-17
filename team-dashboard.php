<?php
//team-dashboard.php
require __DIR__ . '/config.php';
if (session_status() === PHP_SESSION_NONE) { session_start(); }

$role = strtolower(trim($_SESSION['role'] ?? ''));
if ($role !== 'admin' && $role !== 'manager') {
  header('Location: dashboard.html');
  exit;
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Team Dashboard</title>
  <link rel="stylesheet" href="styles.css" />
  <script>
  // Lightweight client guard to avoid a flash on misrouted sessions
  (async () => {
    try {
      const r = await fetch('api/settings.php?action=me', { credentials:'same-origin' });
      if (!r.ok) { location.href = 'index.html'; return; }
      const j = await r.json();
      const role = (j?.user?.role || '').toLowerCase();
      if (role !== 'manager' && role !== 'admin') {
        location.href = 'dashboard.html';
      }
      // add a body role class so CSS can gate links if needed
      document.body.classList.remove('role-admin','role-manager');
      if (role === 'admin' || role === 'manager') {
        document.body.classList.add('role-' + role);
      }
    } catch {
      location.href = 'index.html';
    }
  })();
  </script>
</head>
<body data-page="team-dashboard">
  <div class="app">
    <aside class="sidebar">
      <div class="profile-card">
        <div class="avatar" aria-hidden="true"></div>
        <div class="profile-name"></div>
        <div class="profile-email" title="sample@sierrapacificagency.com"></div>
        <button class="btn btn-logout" type="button">Logout</button>
      </div>

      <nav class="nav" aria-label="Primary">
        <ul>
          <li class="nav-item">
            <a class="nav-link" href="dashboard.html">
              <span class="icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 11l3 3L22 4l-2-2-8 8-3-3-2 2zm-5 9h16v-2H4v2zm0-6h10v-2H4v2zm0-6h6V6H4v2z"/></svg>
              </span><span>Task Manager</span>
            </a>
          </li>

          <li class="nav-item team-link" style="display:none">
            <a class="nav-link" href="team-dashboard.php" data-nav="team-dashboard" aria-hidden="true">
              <span class="icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20">
                  <path d="M16 11c1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 3-1.34 3-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2C5.67 13 1 14.17 1 16.5V19h14v-2.5C15 14.17 10.33 13 8 13zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.96 1.96 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>
                </svg>
              </span>
              <span>Team Dashboard</span>
            </a>
          </li>

          <li class="nav-item">
            <a class="nav-link" href="settings.html">
              <span class="icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94a7.97 7.97 0 000-1.88l2.03-1.58-1.92-3.32-2.39.97a7.96 7.96 0 00-1.63-.95l-.36-2.54h-3.84l-.36-2.54a7.96 7.96 0 00-1.63.95l-2.39-.97-1.92 3.32 2.03 1.58a7.97 7.97 0 000 1.88l-2.03 1.58 1.92 3.32 2.39-.97 1.63.95.36 2.54h3.84l.36-2.54c.58-.24 1.13-.56 1.63-.95l2.39.97 1.92-3.32-2.03-1.58zM12 15.5A3.5 3.5 0 1112 8a3.5 3.5 0 010 7.5z"/></svg>
              </span><span>Settings</span>
            </a>
          </li>
        </ul>
      </nav>

      <!-- Sticky Task Controls -->
      <div class="task-controls">
        <div class="small-label">Started time: <strong>00:00am</strong></div>
        <div class="small-label">Date: <strong>MM/DD/YYYY</strong></div>

        <!-- TEAM (formerly Doctype) -->
        <div class="select-wrap">
          <select id="doctypeSelect" class="select-native">
            <option value="">TEAM</option>
            <option value="Ops Admin">OA / OBA</option>
            <option value="Ops Service">Ops Service</option>
            <option value="Accounting">Accounting</option>
            <option value="Media">Media</option>
          </select>
        </div>

        <!-- TASK (depends on TEAM) -->
        <div class="select-wrap">
          <select id="taskSelect" class="select-native" disabled>
            <option value="">TASK</option>
          </select>
        </div>

        <button class="btn btn-start" type="button">Start</button>
        <button class="btn btn-stop" type="button" disabled>Stop</button>
      </div>

    </aside>

    <main class="content">
      <div class="container">
        <section class="task-section compact">
          <header class="section-header">
            <h2>Filters</h2>
            <div class="scroll-hint">Pick a range, export, or view summaries</div>
          </header>
          <div class="toolbar">
            <input id="fStart" class="input" type="date" />
            <span>–</span>
            <input id="fEnd" class="input" type="date" />
            <select id="quickRange" class="select-native" style="max-width:160px">
              <option value="today">Today</option>
              <option value="this_week">This week</option>
              <option value="this_month">This month</option>
              <option value="last_month">Last month</option>
            </select>
            <select id="fltTeam" class="select-native" style="max-width:200px">
              <option value="">All teams</option>
              <option>Ops Admin</option>
              <option>Ops Service</option>
              <option>Accounting</option>
              <option>Media</option>
            </select>
            <select id="fltTask" class="select-native" style="max-width:220px" disabled>
              <option value="">All tasks</option>
            </select>
            <button id="btnExport" class="btn btn-secondary" type="button">Export CSV</button>
          </div>
        </section>

        <section class="task-section" id="usersSection">
          <header class="section-header">
            <h2>Users</h2>
            <div class="toolbar" role="search">
              <input id="q" class="input" type="text" placeholder="Search user or email" autocomplete="off" />
              <button id="btnSearch" class="btn" type="button">Search</button>
              <button id="btnClearQ" class="btn btn-secondary" type="button">Clear</button>
              <!-- NEW: History button to the right of Clear -->
              <button id="btnGlobalHistory" class="btn" type="button" style="margin-left:8px">History</button>
            </div>
          </header>
          <div class="task-row stack" id="usersGrid"></div>
        </section>
      </div>
    </main>

    <!-- User Details Modal -->
    <div id="userModal" class="modal" hidden>
      <div class="modal-backdrop" data-close></div>
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="umTitle">
        <button class="modal-close" aria-label="Close" data-close>×</button>

        <h3 id="umTitle">User</h3>
        <div class="modal-sub" id="umSub">—</div>

        <!-- Top stats -->
        <div class="summary-row" id="umStats">
          <div class="stat"><span class="k">Tasks</span><span class="v" id="umTasksCount">0</span></div>
          <div class="stat"><span class="k">Minutes</span><span class="v" id="umMinutes">0m</span></div>
          <div class="stat" id="umStatus"><span class="k">Status</span><span class="v">Idle</span></div>
        </div>

        <!-- Modal filters (prefilled from page filters) -->
        <div class="toolbar" style="margin-top:10px">
          <input id="mStart" class="input" type="date" />
          <span>–</span>
          <input id="mEnd" class="input" type="date" />
          <select id="mQuick" class="select-native" style="max-width:160px">
            <option value="today">Today</option>
            <option value="this_week">This week</option>
            <option value="this_month">This month</option>
            <option value="last_month">Last month</option>
          </select>

          <select id="mTeam" class="select-native" style="max-width:200px">
            <option value="">All teams</option>
            <option>Ops Admin</option>
            <option>Ops Service</option>
            <option>Accounting</option>
            <option>Media</option>
          </select>

          <select id="mTask" class="select-native" style="max-width:220px" disabled>
            <option value="">All tasks</option>
          </select>

          <input id="mQ" class="input" type="text" placeholder="Search notes/task…" autocomplete="off" style="max-width:260px" />
          <button id="mApply" class="btn" type="button">Apply</button>
          <button id="mExport" class="btn btn-secondary" type="button">Export CSV</button>
        </div>

        <!-- Tasks list -->
        <div class="card" style="margin-top:10px">
          <h3>Tasks</h3>
          <div id="umTasks" style="display:grid; gap:8px"></div>
        </div>
      </div>
    </div>
  </div>

<script src="app.js?v=106" defer></script>
<script src="team-dashboard.js?v=4" defer></script>

</body>
</html>
