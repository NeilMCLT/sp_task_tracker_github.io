<?php
// auth/logout.php
require __DIR__ . '/../config.php'; // need $pdo to update presence
if (session_status() === PHP_SESSION_NONE) { session_start(); }
header('Content-Type: application/json');

try {
  // If we know the user, flip presence flags
  if (!empty($_SESSION['user_id'])) {
    $uid = (int)$_SESSION['user_id'];
    $upd = $pdo->prepare('UPDATE users
                          SET is_logged_in = 0,
                              has_active_task = 0,
                              last_seen_utc = UTC_TIMESTAMP()
                          WHERE id = ?');
    $upd->execute([$uid]);
  }

  // Destroy session
  $_SESSION = [];
  if (ini_get('session.use_cookies')) {
    $params = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
  }
  session_destroy();

  echo json_encode(['ok' => true]);
} catch (Throwable $e) {
  // Even if DB update fails, we still end the session
  $_SESSION = [];
  if (ini_get('session.use_cookies')) {
    $params = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
  }
  session_destroy();

  http_response_code(200);
  echo json_encode(['ok' => true]);
}
