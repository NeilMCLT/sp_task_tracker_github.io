<?php
// api/time-log-update.php
require __DIR__ . '/../config.php';
require __DIR__ . '/_auth.php';
require __DIR__ . '/_logger.php';

require_login_json();
require_manager_or_admin_json();   // keep if you want it restricted
require_csrf_json();               // header-based CSRF check

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  http_response_code(405);
  echo json_encode(['ok' => false, 'error' => 'Method not allowed']);
  exit;
}

// Read JSON body ONCE
$in = json_decode(file_get_contents('php://input'), true) ?? [];

$id         = (int)($in['id'] ?? 0);
$task_name  = trim($in['task_name'] ?? '');
$team       = trim($in['team'] ?? '');           // maps to tasks.doctype
$started_at = trim($in['started_at'] ?? '');
$ended_at   = trim($in['ended_at'] ?? '');
$note       = trim($in['note'] ?? '');

if (!$id || $task_name === '' || $team === '' || $started_at === '') {
  http_response_code(422);
  echo json_encode(['ok' => false, 'error' => 'Missing required fields']);
  exit;
}

if ($ended_at === '') {
  http_response_code(422);
  echo json_encode(['ok' => false, 'error' => 'End time required']);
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

  // ---- BEFORE snapshot (include user_id + task name/team via LEFT JOIN)
  $getBefore = $pdo->prepare("
    SELECT tl.id, tl.user_id, tl.task_id, t.name AS task_name, t.doctype AS team,
           tl.started_at, tl.ended_at, tl.duration_min, tl.note
      FROM time_logs tl
 LEFT JOIN tasks t ON t.id = tl.task_id
     WHERE tl.id = ?
     LIMIT 1
  ");
  $getBefore->execute([$id]);
  $before = $getBefore->fetch(PDO::FETCH_ASSOC) ?: [];

  if (!$before) {
    $pdo->rollBack();
    http_response_code(404);
    echo json_encode(['ok' => false, 'error' => 'Log not found']);
    exit;
  }

  $affectedUserId = (int)$before['user_id'];

  // ---- Ensure we have a task row for (task_name, team)
  $q = $pdo->prepare("SELECT id FROM tasks WHERE name=? AND doctype=? LIMIT 1");
  $q->execute([$task_name, $team]);
  $taskId = (int)$q->fetchColumn();

  if (!$taskId) {
    $ins = $pdo->prepare("INSERT INTO tasks (name, doctype, is_active) VALUES (?, ?, 1)");
    $ins->execute([$task_name, $team]);
    $taskId = (int)$pdo->lastInsertId();
  }

  // ---- Update and recompute duration
  $u = $pdo->prepare("
    UPDATE time_logs
       SET task_id      = ?,
           started_at   = ?,
           ended_at     = ?,
           duration_min = GREATEST(0, TIMESTAMPDIFF(MINUTE, ?, ?)),
           note         = ?
     WHERE id = ?
     LIMIT 1
  ");
  $u->execute([$taskId, $started_at, $ended_at, $started_at, $ended_at, $note, $id]);

  // ---- AFTER snapshot
  $getAfter = $pdo->prepare("
    SELECT tl.id, tl.user_id, tl.task_id, t.name AS task_name, t.doctype AS team,
           tl.started_at, tl.ended_at, tl.duration_min, tl.note
      FROM time_logs tl
 LEFT JOIN tasks t ON t.id = tl.task_id
     WHERE tl.id = ?
     LIMIT 1
  ");
  $getAfter->execute([$id]);
  $after = $getAfter->fetch(PDO::FETCH_ASSOC) ?: [];

  // Presence: recompute for the owner and stamp last_seen_utc
  recompute_presence($pdo, $affectedUserId);

  // ---- Optional: only log if something actually changed
  if ($u->rowCount() > 0) {
    log_activity($pdo, [
      'action'        => 'update',
      'entity_type'   => 'time_log',
      'entity_id'     => $id,
      'actor_user_id' => (int)($_SESSION['user_id'] ?? 0),
      'before'        => $before,
      'after'         => $after,
      'ip'            => $_SERVER['REMOTE_ADDR']      ?? '',
      'ua'            => $_SERVER['HTTP_USER_AGENT']  ?? '',
    ]);
  }

  $pdo->commit();
  echo json_encode(['ok' => true, 'updated' => $u->rowCount()]);
} catch (Throwable $e) {
  if ($pdo->inTransaction()) $pdo->rollBack();
  http_response_code(500);
  echo json_encode([
    'ok'     => false,
    'error'  => 'DB error',
    'detail' => $e->getMessage() // remove in production
  ]);
}
