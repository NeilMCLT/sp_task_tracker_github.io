<?php
// api/team-user-tasks.php
require __DIR__ . '/../config.php';
if (session_status() === PHP_SESSION_NONE) { session_start(); }
header('Content-Type: application/json; charset=utf-8');

// --- Guard: only managers/admins may query other users
$role = strtolower(trim($_SESSION['role'] ?? ''));
if ($role !== 'manager' && $role !== 'admin') {
  http_response_code(403);
  echo json_encode(['ok' => false, 'error' => 'Forbidden']);
  exit;
}

// --- Inputs
$uid   = (int)($_GET['user_id'] ?? 0);
$from  = trim($_GET['from']  ?? '');
$to    = trim($_GET['to']    ?? '');
$team  = trim($_GET['team']  ?? '');      // tasks.doctype
$task  = (int)($_GET['task'] ?? 0);       // time_logs.task_id
$q     = trim($_GET['q']     ?? '');      // <-- NEW: note/task search

if ($uid <= 0) {
  http_response_code(422);
  echo json_encode(['ok' => false, 'error' => 'Missing user_id']);
  exit;
}

// Defaults: today
$today = (new DateTime('now', new DateTimeZone('UTC')))->format('Y-m-d');
if ($from === '') { $from = $today . ' 00:00:00'; }
if ($to   === '') { $to   = $today . ' 23:59:59'; }

// --- Summary (counts + minutes + active)
$where = ['tl.user_id = ?','tl.started_at BETWEEN ? AND ?'];
$args  = [$uid, $from, $to];

if ($team !== '') { $where[] = 't.doctype = ?'; $args[] = $team; }
if ($task > 0)    { $where[] = 'tl.task_id = ?'; $args[] = $task; }
if ($q !== '') {
  $where[] = '(tl.note LIKE ? OR t.name LIKE ? OR tl.started_at LIKE ? OR tl.ended_at LIKE ?)';
  $like = '%'.$q.'%';
  array_push($args, $like, $like, $like, $like);
}

$sqlWhere = 'WHERE ' . implode(' AND ', $where);

$sumSql = "
  SELECT
    COUNT(*)                          AS tasks_count,
    COALESCE(SUM(tl.duration_min),0)  AS minutes_total,
    SUM(CASE WHEN tl.ended_at IS NULL THEN 1 ELSE 0 END) AS active_count
  FROM time_logs tl
  LEFT JOIN tasks t ON t.id = tl.task_id
  $sqlWhere
";
$sumStmt = $pdo->prepare($sumSql);
$sumStmt->execute($args);
$summary = $sumStmt->fetch(PDO::FETCH_ASSOC) ?: ['tasks_count'=>0,'minutes_total'=>0,'active_count'=>0];

// --- Items (the actual tasks)
$itemSql = "
  SELECT
    tl.id,
    tl.started_at,
    tl.ended_at,
    tl.duration_min,
    tl.note,
    tl.task_id,
    t.name      AS task_name,
    t.doctype   AS team
  FROM time_logs tl
  LEFT JOIN tasks t ON t.id = tl.task_id
  $sqlWhere
  ORDER BY tl.started_at DESC
  LIMIT 1000
";
$itemStmt = $pdo->prepare($itemSql);
$itemStmt->execute($args);
$items = $itemStmt->fetchAll(PDO::FETCH_ASSOC);

// --- Basic user record (header)
$uStmt = $pdo->prepare("SELECT id, email, name FROM users WHERE id = ? LIMIT 1");
$uStmt->execute([$uid]);
$user = $uStmt->fetch(PDO::FETCH_ASSOC);
if (!$user) {
  http_response_code(404);
  echo json_encode(['ok' => false, 'error' => 'User not found']);
  exit;
}

echo json_encode([
  'ok'      => true,
  'user'    => $user,
  'range'   => ['from'=>$from, 'to'=>$to],
  'summary' => [
    'tasks_count'   => (int)$summary['tasks_count'],
    'minutes_total' => (int)$summary['minutes_total'],
    'active_count'  => (int)$summary['active_count'],
  ],
  'items'   => $items
], JSON_UNESCAPED_UNICODE);
