<?php
// /api/_auth.php
if (session_status() === PHP_SESSION_NONE) { session_start(); }

function _json_fail(int $code, string $msg) {
  http_response_code($code);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode(['ok' => false, 'error' => $msg], JSON_UNESCAPED_SLASHES);
  exit;
}

function require_login_json() {
  if (empty($_SESSION['user_id'])) {
    _json_fail(401, 'Unauthorized');
  }
}

function require_manager_or_admin_json() {
  require_login_json();
  $role = strtolower($_SESSION['role'] ?? '');
  if (!in_array($role, ['manager', 'admin'], true)) {
    _json_fail(403, 'Forbidden');
  }
}

/**
 * CSRF: validate X-CSRF-Token header matches $_SESSION['csrf'].
 * IMPORTANT: Do NOT read php://input here (avoid “body stream already read”).
 */
function require_csrf_json() {
  $hdr = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_SERVER['HTTP_X_CSRF'] ?? '';
  $sess = $_SESSION['csrf'] ?? '';
  if (!$hdr || !$sess || !hash_equals($sess, $hdr)) {
    _json_fail(419, 'Bad CSRF');
  }
}
