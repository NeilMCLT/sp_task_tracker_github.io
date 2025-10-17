<?php
// auth/login.php
require __DIR__ . '/../config.php';
if (session_status() === PHP_SESSION_NONE) { session_start(); }
header('Content-Type: application/json');

$email    = trim($_POST['email'] ?? '');
$password = (string)($_POST['password'] ?? '');
$remember = !empty($_POST['remember']); // checkbox

try {
  $stmt = $pdo->prepare('SELECT id, email, name, role, password_hash FROM users WHERE email = ? LIMIT 1');
  $stmt->execute([$email]);
  $user = $stmt->fetch(PDO::FETCH_ASSOC);

  if (!$user || !password_verify($password, $user['password_hash'])) {
    http_response_code(401);
    echo json_encode(['ok' => false, 'error' => 'Invalid email or password']);
    exit;
  }

  // Create authenticated session
  session_regenerate_id(true);
  $_SESSION['user_id'] = (int)$user['id'];
  $_SESSION['role']    = trim((string)$user['role']);
  $_SESSION['csrf']    = bin2hex(random_bytes(32));

  // Presence: mark logged-in + set last_seen_utc
  $upd = $pdo->prepare('UPDATE users SET is_logged_in = 1, last_seen_utc = UTC_TIMESTAMP() WHERE id = ?');
  $upd->execute([$user['id']]);

  // Remember-me: store ONLY the email for 30 days (no auto-login)
  $cookieParams = [
    'expires'  => time() + 60 * 60 * 24 * 30,        // 30 days
    'path'     => '/',
    'secure'   => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'httponly' => false,                              // JS must read it for prefill
    'samesite' => 'Lax',
  ];

  if ($remember) {
    // store plain email (no urlencode) so "@" doesn't become "%40"
    setcookie('sp_email', $user['email'], $cookieParams);
  } else {
    // clear if previously set
    setcookie('sp_email', '', ['expires' => time() - 3600, 'path' => '/', 'samesite' => 'Lax']);
  }

  echo json_encode(['ok' => true]);
} catch (Throwable $e) {
  http_response_code(500);
  echo json_encode(['ok' => false, 'error' => 'Server error']);
}
