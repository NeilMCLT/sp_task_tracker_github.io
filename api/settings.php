<?php
// api/settings.php
require __DIR__ . '/../config.php';
if (session_status() === PHP_SESSION_NONE) { session_start(); }

$stmt = $pdo->prepare('SELECT name, email, role, time_format FROM users WHERE id = ? LIMIT 1');
header('Content-Type: application/json');

if (empty($_SESSION['user_id'])) {
  http_response_code(401);
  echo json_encode(['ok' => false, 'error' => 'Unauthorized']);
  exit;
}

$uid    = (int) $_SESSION['user_id'];
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? ($_POST['action'] ?? '');

function jbad(int $code, string $msg) {
  http_response_code($code);
  echo json_encode(['ok' => false, 'error' => $msg]);
  exit;
}
function check_csrf() {
  $raw = file_get_contents('php://input');
  $in  = json_decode($raw, true);
  if (!is_array($in)) $in = $_POST;
  $csrf = $in['csrf'] ?? '';
  if (!$csrf || !hash_equals($_SESSION['csrf'] ?? '', $csrf)) {
    jbad(419, 'Bad CSRF');
  }
  return $in;
}

/** GET: profile ("me") */
if ($method === 'GET' && $action === 'me') {
  $stmt = $pdo->prepare('SELECT name, email, role, time_format FROM users WHERE id = ? LIMIT 1');
$stmt->execute([$uid]);
$user = $stmt->fetch(PDO::FETCH_ASSOC);
if (!$user) { http_response_code(404); echo json_encode(['ok'=>false,'error'=>'User not found']); exit; }

echo json_encode(['user'=>[
  'name' => $user['name'],
  'email'=> $user['email'],
  'role' => trim((string)$user['role']),   // <-- normalize for the client
  'time_format'=>(int)($user['time_format'] ?? 24)
]]);
  exit;
}

/** POST: update profile (name only) */
if ($method === 'POST' && $action === 'profile') {
  $in = check_csrf();
  $name = trim((string)($in['name'] ?? ''));
  if ($name === '') jbad(422, 'Name is required');
  $stmt = $pdo->prepare('UPDATE users SET name = ? WHERE id = ?');
  $stmt->execute([$name, $uid]);
  echo json_encode(['ok' => true]); exit;
}

/** POST: update password */
if ($method === 'POST' && $action === 'password') {
  $in = check_csrf();
  $current = (string)($in['current_password'] ?? '');
  $next    = (string)($in['new_password'] ?? '');
  if ($current === '' || $next === '') jbad(422, 'Both current and new passwords are required');

  $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1');
  $stmt->execute([$uid]);
  $row = $stmt->fetch(PDO::FETCH_ASSOC);
  if (!$row || !password_verify($current, $row['password_hash'])) {
    jbad(400, 'Current password is incorrect');
  }
  $newHash = password_hash($next, PASSWORD_DEFAULT);
  $upd = $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
  $upd->execute([$newHash, $uid]);

  echo json_encode(['ok' => true]); exit;
}

/** POST: update preferences (time format) */
if ($method === 'POST' && $action === 'prefs') {
  $in = check_csrf();
  $fmt = (int)($in['time_format'] ?? 24);
  if ($fmt !== 12 && $fmt !== 24) jbad(422, 'Invalid time format');
  $upd = $pdo->prepare('UPDATE users SET time_format = ? WHERE id = ?');
  $upd->execute([$fmt, $uid]);
  echo json_encode(['ok' => true]); exit;
}

jbad(400, 'Unknown action');
