<?php
// api/team-export.php
// CSV export for Team Dashboard (completed logs only)

require __DIR__ . '/../config.php';
require __DIR__ . '/_auth.php'; // expects a valid session

if (session_status() === PHP_SESSION_NONE) { session_start(); }

// Only managers/admins can export
$role = strtolower(trim($_SESSION['role'] ?? ''));
if (!in_array($role, ['manager','admin'], true)) {
  http_response_code(403);
  header('Content-Type: application/json');
  echo json_encode(['ok' => false, 'error' => 'Forbidden']);
  exit;
}

/**
 * Read filters, accepting either:
 *  - start/end    (YYYY-MM-DD or "YYYY-MM-DD HH:MM:SS")
 *  - from/to      (YYYY-MM-DD or "YYYY-MM-DD HH:MM:SS")
 * If neither is provided, we export all time.
 */
$start = trim($_GET['start'] ?? $_POST['start'] ?? $_GET['from'] ?? $_POST['from'] ?? '');
$end   = trim($_GET['end']   ?? $_POST['end']   ?? $_GET['to']   ?? $_POST['to']   ?? '');
$team  = trim($_GET['team']  ?? $_POST['team']  ?? '');
$task  = trim($_GET['task']  ?? $_POST['task']  ?? '');

/**
 * Normalize dates:
 * - allow YYYY-MM-DD           -> expand to "YYYY-MM-DD 00:00:00" / "... 23:59:59"
 * - allow YYYY-MM-DD HH:MM:SS  -> pass-through
 * - allow empty (means no bound)
 */
$normDate = function(string $d, bool $isEnd = false): ?string {
  $d = trim($d);
  if ($d === '') return null;
  if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) {
    return $isEnd ? ($d . ' 23:59:59') : ($d . ' 00:00:00');
  }
  if (preg_match('/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/', $d)) {
    return $d;
  }
  // try very light dd/mm/YYYY -> YYYY-MM-DD (just in case UI hands that through)
  if (preg_match('/^(\d{2})\/(\d{2})\/(\d{4})$/', $d, $m)) {
    $ymd = "{$m[3]}-{$m[2]}-{$m[1]}";
    return $isEnd ? ($ymd.' 23:59:59') : ($ymd.' 00:00:00');
  }
  return null;
};

$fromDT = $normDate($start, false);
$toDT   = $normDate($end,   true);

// If one was provided but invalid, fail clearly
if (($start !== '' && $fromDT === null) || ($end !== '' && $toDT === null)) {
  http_response_code(422);
  header('Content-Type: application/json');
  echo json_encode(['ok' => false, 'error' => 'Invalid from/to (YYYY-MM-DD)']);
  exit;
}

// Build SQL
$sql = "
SELECT
  tl.started_at,
  tl.ended_at,
  tl.duration_min,
  tl.note,
  u.name AS user_name,
  u.id   AS user_id,
  t.name AS task_name,
  t.doctype AS team
FROM time_logs tl
JOIN users u ON u.id = tl.user_id
LEFT JOIN tasks t ON t.id = tl.task_id
WHERE tl.ended_at IS NOT NULL
";

$params = [];

// Date filter
if ($fromDT) { $sql .= " AND tl.started_at >= ?"; $params[] = $fromDT; }
if ($toDT)   { $sql .= " AND tl.started_at <= ?"; $params[] = $toDT; }

// Team (doctype) filter
if ($team !== '') {
  $sql .= " AND (t.doctype = ?)";
  $params[] = $team;
}

// Task filter (by name OR by id if numeric-looking)
if ($task !== '') {
  if (ctype_digit($task)) {
    $sql .= " AND (t.id = ?)";
    $params[] = (int)$task;
  } else {
    $sql .= " AND (t.name = ?)";
    $params[] = $task;
  }
}

$sql .= " ORDER BY tl.started_at ASC";

$stmt = $pdo->prepare($sql);
$stmt->execute($params);

// Stream CSV
$fname = 'time_logs_' . ($start ?: 'all') . '_to_' . ($end ?: 'all') . '.csv';

header('Content-Type: text/csv; charset=utf-8');
header('Content-Disposition: attachment; filename="'.$fname.'"');
header('Pragma: no-cache');
header('Expires: 0');

$out = fopen('php://output', 'w');

// Header row
fputcsv($out, ['Date','Name','Task','Doctype','Start','End','Duration','Note']);

function toHM($ts) {
  if (!$ts) return '';
  $d = DateTime::createFromFormat('Y-m-d H:i:s', $ts, new DateTimeZone('UTC'));
  if (!$d) return '';
  return $d->format('H:i');
}

while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
  $date  = substr((string)$row['started_at'], 0, 10);
  $start = toHM($row['started_at']);
  $end   = toHM($row['ended_at']);
  $dur   = is_null($row['duration_min']) ? '' : (string)$row['duration_min'];

  $csvRow = [
    $date,
    (string)$row['user_name'],
    (string)($row['task_name'] ?? ''),
    (string)($row['team']      ?? ''),
    $start,
    $end,
    $dur,
    (string)($row['note'] ?? '')
  ];
  fputcsv($out, $csvRow);
}

fclose($out);
exit;
