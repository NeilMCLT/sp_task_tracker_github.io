<?php
// api/time-log-delete.php
require __DIR__ . '/../config.php';
require __DIR__ . '/_auth.php';
require __DIR__ . '/_logger.php';

if (session_status() === PHP_SESSION_NONE) { session_start(); }

// Fallback so we don't crash if this helper isn't declared elsewhere
if (!function_exists('current_user_id_for_log')) {
  function current_user_id_for_log(): int {
    if (function_exists('current_user_id')) return (int) current_user_id();
    return (int) ($_SESSION['user_id'] ?? 0);
  }
}

require_login_json();
require_manager_or_admin_json();
require_csrf_json();

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  http_response_code(405);
  echo json_encode(['ok'=>false,'error'=>'Method not allowed']);
  exit;
}

$in = json_decode(file_get_contents('php://input'), true) ?? [];
$id = (int)($in['id'] ?? 0);
if ($id <= 0) {
  http_response_code(422);
  echo json_encode(['ok'=>false,'error'=>'Missing or invalid id']);
  exit;
}

// --- helper: recompute presence for a user and stamp last_seen_utc
function recompute_presence(PDO $pdo, int $uid): void {
  if ($uid <= 0) return;
  $q = $pdo->prepare("SELECT COUNT(*) FROM time_logs WHERE user_id = ? AND ended_at IS NULL");
  $q->execute([$uid]);
  $activeOpen = ((int)$q->fetchColumn()) > 0 ? 1 : 0;

  $u = $pdo->prepare("UPDATE users
                         SET has_active_task = ?,
                             last_seen_utc   = UTC_TIMESTAMP()
                       WHERE id = ?");
  $u->execute([$activeOpen, $uid]);
}

try {
  $pdo->beginTransaction();

  // BEFORE snapshot (with joined task info for readability)
  $sel = $pdo->prepare("
    SELECT tl.id, tl.user_id, tl.task_id, t.name AS task_name, t.doctype AS team,
           tl.started_at, tl.ended_at, tl.duration_min, tl.note
      FROM time_logs tl
      LEFT JOIN tasks t ON t.id = tl.task_id
     WHERE tl.id = ?
     LIMIT 1
  ");
  $sel->execute([$id]);
  $before = $sel->fetch(PDO::FETCH_ASSOC);

  if (!$before) {
    $pdo->rollBack();
    http_response_code(404);
    echo json_encode(['ok'=>false,'error'=>'Log not found']);
    exit;
  }

  $affectedUserId = (int)$before['user_id'];

  // Delete
  $del = $pdo->prepare("DELETE FROM time_logs WHERE id = ? LIMIT 1");
  $del->execute([$id]);

  // Activity log — use the ARRAY signature that your logger expects
  // If your activity_logs.after_json is NOT NULL, use [] instead of null.
  log_activity($pdo, [
    'action'        => 'delete',
    'entity_type'   => 'time_log',
    'entity_id'     => $id,
    'actor_user_id' => current_user_id_for_log(),
    'before'        => $before,
    'after'         => null, // or [] if your DB column is NOT NULL
  ]);

  // Presence: recompute for the owner and stamp last_seen_utc
  recompute_presence($pdo, $affectedUserId);

  $pdo->commit();
  echo json_encode(['ok'=>true, 'deleted'=>$del->rowCount()]);
} catch (Throwable $e) {
  if ($pdo->inTransaction()) $pdo->rollBack();
  http_response_code(500);
  echo json_encode([
    'ok'=>false,
    'error'=>'DB error',
    'detail'=>$e->getMessage() // remove in production
  ]);
}
