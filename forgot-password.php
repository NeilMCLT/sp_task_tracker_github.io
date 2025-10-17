<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Forgot Password</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    /* === Same design tokens and component styles as index.html === */
    :root{
      --bg:#ffffff; --card-bg:#ffffff; --text:#043064; --muted:#6b7280; --primary:#043064; --primary-press:#03234a;
      --ring:0 0 0 4px rgba(4,48,100,.25); --radius:16px; --shadow:0 10px 25px rgba(2,6,23,.06), 0 2px 10px rgba(2,6,23,.04); --line:#e5e7eb;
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
    .row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:4px 0 14px}
    .link{color:var(--primary);text-decoration:none;font-size:14px}
    .link:hover{text-decoration:underline}
    .btn{width:100%;height:44px;border:none;border-radius:10px;background:var(--primary);color:#fff;font-weight:600;font-size:15px;cursor:pointer;transition:transform .02s,background .15s,box-shadow .15s;box-shadow:0 6px 16px rgba(4,48,100,.3)}
    .btn:active{transform:translateY(1px);background:var(--primary-press)}
    .footnote{margin:14px 0 0;text-align:center;color:#4b5563;font-size:14px}
    .msg{display:none;margin-top:8px;padding:10px 12px;border-radius:10px;font-size:14px;border:1px solid transparent}
    .msg.ok{display:block;background:#ecfdf5;color:#065f46;border-color:#a7f3d0}
    .msg.err{display:block;background:#fef2f2;color:#991b1b;border-color:#fecaca}
    @media (max-width:480px){ .card{padding:26px 22px}.card__title{font-size:24px} }
  </style>
</head>
<body>
  <main class="page">
    <section class="card" aria-labelledby="reset-title">
      <h1 id="reset-title" class="card__title">Sierra Pacific</h1>
      <p class="card__subtitle">Enter your email to receive a password reset link</p>

      <div id="msg" class="msg" role="status" aria-live="polite"></div>

      <!-- Progressive enhancement: will POST normally if JS is off -->
      <form id="fp-form" class="form" action="auth/forgot_request.php" method="POST" novalidate>
        <input type="hidden" name="csrf" id="csrf">
        <div class="field">
          <label for="email" class="label">Email Address</label>
          <input id="email" name="email" type="email" class="input" placeholder="you@sierrapacificagency.com" required>
        </div>

        <div class="row">
          <button class="btn" type="submit" id="btnSend">Send reset link</button>
        </div>
      </form>

      <p class="footnote">Didn’t mean to reset? <a class="link" href="index.html">Return to sign in</a></p>
    </section>
  </main>

  <script>
  const RESET_ENDPOINT = 'auth/forgot_request.php';

  // Prefill from localStorage (set on sign in)
  try {
    const cached = JSON.parse(localStorage.getItem('sp_user') || 'null');
    if (cached?.email) document.getElementById('email').value = cached.email;
  } catch {}

  // Fetch CSRF for both progressive form and fetch()
  (async ()=>{
    try {
      const r = await fetch('csrf_token.php', {credentials:'same-origin'});
      const {csrf} = await r.json();
      document.getElementById('csrf').value = csrf;
    } catch {}
  })();

  const form = document.getElementById('fp-form');
  const msg  = document.getElementById('msg');
  const btn  = document.getElementById('btnSend');

  form.addEventListener('submit', async (e)=>{
    e.preventDefault();
    if (!form.reportValidity()) return;

    btn.disabled = true;
    msg.className = 'msg';
    msg.textContent = '';

    try {
      const fd = new FormData(form);
      const r  = await fetch(RESET_ENDPOINT, { method:'POST', body: fd, credentials:'same-origin' });

      // Read ONCE
      const bodyText = await r.text();
      let data = null;
      try { data = JSON.parse(bodyText); } catch {}

      if (!r.ok) {
        const errMsg = (data && data.message) || bodyText || 'Request failed';
        throw new Error(errMsg);
      }

      const out = (data && data.message) || 'If the email exists, a reset link has been sent.';
      msg.className = 'msg ok';
      msg.textContent = out;
      form.reset();
    } catch (err) {
      msg.className = 'msg err';
      msg.textContent = err?.message || 'Something went wrong. Please try again.';
    } finally {
      btn.disabled = false;
    }
  });
</script>

</body>
</html>
