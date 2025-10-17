<?php
require __DIR__.'/../config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }

$email = trim($_POST['email'] ?? '');
$csrf  = (string)($_POST['csrf'] ?? '');
if (!$csrf || !hash_equals($_SESSION['csrf'] ?? '', $csrf)) { http_response_code(419); exit('Bad CSRF'); }
if (!$email) { http_response_code(422); exit('Email required'); }

$u = $pdo->prepare("SELECT id FROM users WHERE email = ? LIMIT 1");
$u->execute([$email]);
$user = $u->fetch();

/* Always pretend success to avoid user enumeration */
header('Content-Type: application/json');
if (!$user) { echo json_encode(['ok'=>true, 'message'=>'If the email exists, a reset link has been sent.']); exit; }

/* --- Selector + Verifier (split token) --- */
$selector = bin2hex(random_bytes(9));          // short, indexable
$verifier = bin2hex(random_bytes(32));         // long secret sent to user
$hash     = hash('sha256', $verifier);         // store only hash
$exp      = (new DateTime('now', new DateTimeZone('UTC')))
              ->modify('+20 minutes')->format('Y-m-d H:i:s');

/* Store reset row */
$pdo->prepare("INSERT INTO password_resets (user_id, selector, token_hash, expires_at) VALUES (?,?,?,?)")
    ->execute([$user['id'], $selector, $hash, $exp]);

/* Build absolute URL (works in localhost subfolders and prod) */
/* Build absolute URL (works in localhost subfolders and prod) */
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$host   = $_SERVER['HTTP_HOST'];
$dir    = rtrim(dirname($_SERVER['SCRIPT_NAME']), '/');
$link   = $scheme.'://'.$host.$dir.'/reset.php?selector='.urlencode($selector).'&token='.urlencode($verifier);

/* Decide if we're on localhost (dev) */
$isLocal = in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1','::1']) 
        || preg_match('/^localhost(:\d+)?$/i', $host);

/* DEV: on localhost, log the FULL link so you can click it; never do this in prod */
if ($isLocal) {
  @file_put_contents(
    __DIR__.'/../reset_links.log',
    sprintf("%s DEV email=%s selector=%s LINK=%s\n", date('c'), $email, $selector, $link),
    FILE_APPEND
  );
} else {
  // In prod, never log the full link or token
  $masked = preg_replace('/(^.).*(@.*$)/', '$1***$2', $email);
  @file_put_contents(
    __DIR__.'/../reset_links.log',
    sprintf("%s email=%s selector=%s\n", date('c'), $masked, $selector),
    FILE_APPEND
  );
}


