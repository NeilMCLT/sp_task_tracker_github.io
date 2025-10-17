<?php
require __DIR__.'/../config.php';

/* ---------- Small helpers to render cards with your existing auth styles ---------- */
function render_page(string $title, string $bodyHtml){
  echo <<<HTML
  <!doctype html>
  <html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>{$title}</title>
    <link rel="stylesheet" href="../styles.css" />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
      :root{
        --bg:#ffffff; --card-bg:#ffffff; --text:#043064; --muted:#6b7280; --primary:#043064; --primary-press:#03234a;
        --ring:0 0 0 4px rgba(4,48,100,.25); --radius:16px;
        --shadow:0 10px 25px rgba(2,6,23,.06), 0 2px 10px rgba(2,6,23,.04); --line:#e5e7eb;
      }
      *{box-sizing:border-box} html,body{height:100%}
      body{margin:0;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:var(--text);background:var(--bg)}
      .page{min-height:100%;display:grid;place-items:center;padding:24px}
      .card{width:100%;max-width:420px;background:var(--card-bg);border-radius:var(--radius);box-shadow:var(--shadow);padding:32px 34px}
      .card__title{margin:0 0 6px;font-size:28px;line-height:1.2;font-weight:700;text-align:center;color:var(--text)}
      .card__subtitle{margin:0 0 20px;color:var(--muted);font-size:14px;text-align:center}
      .field{margin:14px 0 16px}
      .label{display:block;font-size:13px;margin-bottom:6px;color:var(--muted)}
      .input{width:100%;height:44px;border:1px solid var(--line);border-radius:10px;padding:0 12px;font-size:14px;outline:none;background:#fff;transition:border-color .15s,box-shadow .15s}
      .input:focus{border-color:var(--primary);box-shadow:var(--ring)}
      .input-group{position:relative;display:flex;align-items:stretch}
      .input--with-btn{padding-right:44px}
      .ghost-btn{
        position:absolute;right:4px;top:4px;height:36px;min-width:36px;border:none;border-radius:8px;background:#f3f4f6;cursor:pointer;
        display:inline-grid;place-items:center
      }
      .ghost-btn:active{transform:translateY(1px)}
      .icon{width:18px;height:18px;color:#374151}
      .btn{
        width:100%;height:44px;border:none;border-radius:10px;background:var(--primary);font-weight:600;font-size:15px;cursor:pointer;
        transition:transform .02s,background .15s,box-shadow .15s;box-shadow:0 6px 16px rgba(4,48,100,.3);
        color:#fff; /* ensure white text on anchors too */
        display:inline-grid;place-items:center;text-decoration:none;
      }
      .btn:active{transform:translateY(1px);background:var(--primary-press)}
      .actions{display:grid;gap:10px;margin-top:14px}
      .btn-link{color:var(--primary);text-decoration:none;display:inline-block;text-align:center}
      .btn-link:hover{text-decoration:underline}
      .footnote{margin:14px 0 0;text-align:center;color:#4b5563;font-size:14px}
      .center{text-align:center}
      .big-icon{width:56px;height:56px;margin:6px auto 10px;color:#16a34a}
      .big-icon.error{color:#dc2626}
      @media (max-width:480px){ .card{padding:26px 22px}.card__title{font-size:24px} }
    </style>
  </head>
  <body>
    <main class="page">
      <section class="card">
        {$bodyHtml}
      </section>
    </main>
  </body>
  </html>
  HTML;
  exit;
}
function render_success(string $headline, string $sub = '', string $ctaHref = '../index.html', string $ctaText = 'Go to Sign In'){
  $subHtml = $sub ? "<p class=\"card__subtitle center\">{$sub}</p>" : "";
  render_page($headline, <<<HTML
    <div class="center" aria-live="polite">
      <svg class="big-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.8" fill="none"/>
        <path d="M7 12.5l3.2 3.2L17 8.9" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <h1 class="card__title">{$headline}</h1>
      {$subHtml}
      <div class="actions">
        <!-- use only .btn so text stays white -->
        <a href="{$ctaHref}" class="btn" role="button">{$ctaText}</a>
      </div>
      <p class="footnote">For security, this reset link can’t be reused.</p>
    </div>
  HTML);
}
function render_error(string $headline, string $detail = 'Please request a new reset link.'){
  render_page($headline, <<<HTML
    <div class="center" aria-live="assertive">
      <svg class="big-icon error" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.8" fill="none"/>
        <path d="M8 8l8 8M16 8l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <h1 class="card__title">{$headline}</h1>
      <p class="card__subtitle">{$detail}</p>
      <div class="actions">
        <!-- use only .btn so text stays white -->
        <a href="../forgot-password.php" class="btn">Back to Forgot Password</a>
      </div>
      <p class="footnote"><a class="btn-link" href="../index.html">Back to Login</a></p>
    </div>
  HTML);
}
function bad($msg){ render_error('Something went wrong', htmlspecialchars($msg)); }

/* ---------- GET: show the "set new password" form ---------- */
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
  $selector = $_GET['selector'] ?? '';
  $token    = $_GET['token'] ?? '';
  if (!$selector || !$token) render_error('Invalid or expired link');

  $_SESSION['reset_selector'] = $selector;
  $_SESSION['reset_token']    = $token;

  render_page('Set a new password', <<<HTML
    <h1 class="card__title">Set a new password</h1>
    <p class="card__subtitle">Enter your new password below.</p>

    <form method="POST" class="form" novalidate>
      <input type="hidden" name="csrf" id="csrf">

      <div class="field">
        <label class="label" for="password">New Password</label>
        <div class="input-group">
          <input class="input input--with-btn" id="password" name="password" type="password" placeholder="••••••••••••"
                 minlength="12" autocomplete="new-password" required>
          <button class="ghost-btn" type="button" id="togglePwd" aria-label="Show password" title="Show/Hide password">
            <svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" stroke="currentColor" stroke-width="1.6"/>
              <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/>
            </svg>
          </button>
        </div>
      </div>

      <button class="btn" type="submit">Update password</button>
      <p class="footnote"><a class="btn-link" href="../index.html">Back to Login</a></p>
    </form>

    <script>
      (async ()=>{
        try {
          const r = await fetch('../csrf_token.php', {credentials:'same-origin'});
          const {csrf} = await r.json();
          document.getElementById('csrf').value = csrf;
        } catch {}
      })();
      const toggle = document.getElementById('togglePwd');
      const pwd = document.getElementById('password');
      toggle?.addEventListener('click', ()=>{
        const showing = pwd.type === 'text';
        pwd.type = showing ? 'password' : 'text';
        toggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      });
    </script>
  HTML);
}

/* ---------- POST: validate selector+token, update password, show designed success ---------- */
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $csrf = $_POST['csrf'] ?? '';
  $pass = (string)($_POST['password'] ?? '');

  if (!$csrf || !hash_equals($_SESSION['csrf'] ?? '', $csrf)) bad('Bad CSRF');
  if (!$pass) bad('Password required');
  if (strlen($pass) < 12) bad('Password must be at least 12 characters long');

  $selector = $_SESSION['reset_selector'] ?? '';
  $token    = $_SESSION['reset_token'] ?? '';
  unset($_SESSION['reset_selector'], $_SESSION['reset_token']);
  if (!$selector || !$token) bad('Reset link missing');

  $q = $pdo->prepare("SELECT pr.id, pr.user_id, pr.token_hash, pr.expires_at, pr.used_at
                      FROM password_resets pr
                      WHERE pr.selector = ?
                      LIMIT 1");
  $q->execute([$selector]);
  $row = $q->fetch();
  if (!$row || $row['used_at'] !== null) bad('Reset link is invalid or expired.');
  if (new DateTime('now', new DateTimeZone('UTC')) > new DateTime($row['expires_at'], new DateTimeZone('UTC'))) {
    bad('Reset link is invalid or expired.');
  }

  $calc = hash('sha256', $token);
  if (!hash_equals($row['token_hash'], $calc)) bad('Reset link is invalid or expired.');

  $newHash = password_hash($pass, PASSWORD_DEFAULT);

  $pdo->beginTransaction();
  $pdo->prepare("UPDATE users SET password_hash=? WHERE id=?")->execute([$newHash, $row['user_id']]);
  $pdo->prepare("UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE id=?")->execute([$row['id']]);
  $pdo->prepare("DELETE FROM password_resets WHERE user_id=? AND used_at IS NULL")->execute([$row['user_id']]);
  $pdo->commit();

  render_success('Password updated', 'You can now sign in with your new password.');
}

/* ---------- Fallback ---------- */
bad('Method not allowed');
