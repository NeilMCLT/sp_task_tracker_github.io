<?php
// api/team-tasks.php — unified list + CSV export for team logs
require __DIR__ . '/_auth.php';   // starts session + $pdo, enforces login
header('X-Endpoint: team-tasks');

if (session_status() === PHP_SESSION_NONE) { session_start(); }
if (empty($_SESSION['user_id'])) {
  http_response_code(401);
  header('Content-Type: application/json');
  echo json_encode(['ok'=>false,'error'=>'Unauthorized']);
  exit;
}

$uid = (int)$_SESSION['user_id'];
$role = strtolower((string)($_SESSION['role'] ?? ''));

// Managers/Admins can see everyone; normal users should not be here, but we can still gate
$can_view_all = ($role === 'admin' || $role === 'manager');

// read params (accept both GET and POST)
$src = $_SERVER['REQUEST_METHOD'] === 'POST' ? $_POST : $_GET;
$action = $src['action'] ?? 'list';

// date filters — accept several shapes
$from = trim($src['from'] ?? '');
$to   = trim($src['to']   ?? '');
$start = trim($src['start'] ?? '');
$end   = trim($src['end']   ?? '');
$from_date = trim($src['from_date'] ?? '');
$to_date   = trim($src['to_date']   ?? '');
$start_date= trim($src['start_date']?? '');
$end_date  = trim($src['end_date']  ?? '');

// normalize into $startDT and $endDT MySQL DATETIME (or '')
function dt_or_empty($s){ $s=trim((string)$s); return $s !== '' ? $s : ''; }
$startDT = dt_or_empty($from) ?: dt_or_empty($start) ?: dt_or_empty($from_date) ?: dt_or_empty($start_date) ?: '';
$endDT   = dt_or_empty($to)   ?: dt_or_empty($end)   ?: dt_or_empty($to_date)   ?: dt_or_empty($end_date)   ?: '';

$team = trim((string)($src['team'] ?? ''));
$task = trim((string)($src['task'] ?? ''));
$q    = trim((string)($src['q'] ?? ''));

$limit  = max(1, (int)($src['limit']  ?? 1000));
$offset = max(0, (int)($src['offset'] ?? 0));

$completed_only = (int)($src['completed_only'] ?? 0) === 1;

// ----- Build SQL (compatible with your front-end expectations) -----
// Expected tables/columns (based on your dump):
//   time_logs(id,user_id,task_name,team,started_at,ended_at,duration_min,note)
//   users(id,name,email)
//
// If your column names differ slightly, adjust here.
$where = [];
$args  = [];

// visibility: if non-admin/manager, only own logs
if (!$can_view_all) {
  $where[] = 'tl.user_id = ?';
  $args[]  = $uid;
}

// filter: date range
if ($startDT !== '') { $where[] = 'tl.started_at >= ?'; $args[] = $startDT; }
if ($endDT   !== '') { $where[] = 'tl.started_at <= ?'; $args[] = $endDT; }

// filter: team and task
if ($team !== '') { $where[] = 'tl.team = ?'; $args[] = $team; }
if ($task !== '') { $where[] = 'tl.task_name = ?'; $args[] = $task; }

// filter: completed only
if ($completed_only) { $where[] = 'tl.ended_at IS NOT NULL AND tl.duration_min IS NOT NULL'; }

// optional free text (search user name/email or task)
if ($q !== '') {
  $where[] = '(u.name LIKE ? OR u.email LIKE ? OR tl.task_name LIKE ? OR tl.team LIKE ? OR tl.note LIKE ?)';
  $like = '%' . $q . '%';
  array_push($args, $like, $like, $like, $like, $like);
}

$whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';

$baseSql =
  "SELECT
      tl.id,
      tl.user_id,
      u.name AS user_name,
      tl.task_name,
      tl.team,
      tl.started_at,
      tl.ended_at,
      tl.duration_min,
      tl.note
   FROM time_logs tl
   JOIN users u ON u.id = tl.user_id
   $whereSql
   ORDER BY tl.started_at DESC
   LIMIT $limit OFFSET $offset";

// helper to fetch rows
function fetch_rows(PDO $pdo, $sql, $args) {
  $stmt = $pdo->prepare($sql);
  $stmt->execute($args);
  return $stmt->fetchAll(PDO::FETCH_ASSOC);
}

// ====== ACTIONS ======
if ($action === 'list') {
  header('Content-Type: application/json');
  try {
    $rows = fetch_rows($pdo, $baseSql, $args);

    // shape rows to match front-end keys
    $items = array_map(function($r){
      return [
        'id'           => (int)$r['id'],
        'user_id'      => (int)$r['user_id'],
        'user_name'    => (string)$r['user_name'],
        'task_name'    => (string)($r['task_name'] ?? ''),
        'team'         => (string)($r['team'] ?? ''),
        'started_at'   => (string)($r['started_at'] ?? ''),
        'ended_at'     => $r['ended_at'] ? (string)$r['ended_at'] : null,
        'duration_min' => isset($r['duration_min']) ? (int)$r['duration_min'] : null,
        'note'         => (string)($r['note'] ?? '')
      ];
    }, $rows);

    echo json_encode(['ok'=>true,'items'=>$items]);
  } catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['ok'=>false,'error'=>'Query failed: '.$e->getMessage()]);
  }
  exit;
}

if ($action === 'export_csv') {
  // stream CSV with same filters
  $filename = 'time_logs_' . date('Ymd_His') . '.csv';

  header('Content-Type: text/csv; charset=utf-8');
  header('Content-Disposition: attachment; filename="'.$filename.'"');

  $out = fopen('php://output', 'w');
  // header row
  fputcsv($out, ['Date','Name','Task','Doctype','Start','End','Duration','Note']);

  // we want *completed* logs by default for CSV (if not explicitly asked)
  $csvWhere = $where;
  $csvArgs  = $args;
  if (!$completed_only) {
    $csvWhere[] = 'tl.ended_at IS NOT NULL AND tl.duration_min IS NOT NULL';
  }
  $csvWhereSql = $csvWhere ? ('WHERE ' . implode(' AND ', $csvWhere)) : '';

  $csvSql =
    "SELECT
        tl.user_id, u.name AS user_name, tl.task_name, tl.team,
        tl.started_at, tl.ended_at, tl.duration_min, tl.note
     FROM time_logs tl
     JOIN users u ON u.id = tl.user_id
     $csvWhereSql
     ORDER BY tl.started_at DESC";

  try {
    $stmt = $pdo->prepare($csvSql);
    $stmt->execute($csvArgs);
    while ($r = $stmt->fetch(PDO::FETCH_ASSOC)) {
      $date  = substr((string)$r['started_at'], 0, 10);
      $start = (string)$r['started_at'];
      $end   = (string)$r['ended_at'];
      $dur   = isset($r['duration_min']) ? (int)$r['duration_min'] : 0;

      // hh:mm (assume stored as UTC "YYYY-MM-DD HH:MM:SS")
      $hhmm = function($ts) {
        if (!$ts) return '';
        $d = DateTime::createFromFormat('Y-m-d H:i:s', $ts, new DateTimeZone('UTC'));
        if (!$d) return '';
        return $d->format('H:i');
      };

      fputcsv($out, [
        $date,
        (string)($r['user_name'] ?? ''),
        (string)($r['task_name'] ?? ''),
        (string)($r['team'] ?? ''),
        $hhmm($start),
        $hhmm($end),
        $dur,
        (string)($r['note'] ?? '')
      ]);
    }
  } catch (Throwable $e) {
    // Emit a single row with the error so users see something useful
    fputcsv($out, ['ERROR', $e->getMessage()]);
  }
  fclose($out);
  exit;
}

// Unknown action
header('Content-Type: application/json');
http_response_code(400);
echo json_encode(['ok'=>false,'error'=>'Unknown action']);
