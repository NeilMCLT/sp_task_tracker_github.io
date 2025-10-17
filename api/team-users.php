<?php
// api/team-users.php
declare(strict_types=1);

// If you want to restrict this API to Managers/Admins only, UNCOMMENT the next 2 lines.
// require __DIR__ . '/_auth.php';
// require_manager_or_admin();

require __DIR__ . '/../config.php';
if (session_status() === PHP_SESSION_NONE) { session_start(); }

// Always return JSON
header('Content-Type: application/json');

// helper for error responses
function jerr(int $code, string $msg) {
  http_response_code($code);
  echo json_encode(['ok' => false, 'error' => $msg], JSON_UNESCAPED_SLASHES);
  exit;
}

try {
  $action = $_GET['action'] ?? 'list';
  if ($action !== 'list') jerr(400, 'Unsupported action');

  $limit  = isset($_GET['limit'])  ? max(1, min(500, (int)$_GET['limit'])) : 500;
  $offset = isset($_GET['offset']) ? max(0, (int)$_GET['offset']) : 0;

  $q    = trim((string)($_GET['q']    ?? ''));
  $from = trim((string)($_GET['from'] ?? ''));
  $to   = trim((string)($_GET['to']   ?? ''));
  $team = trim((string)($_GET['team'] ?? ''));
  $task = trim((string)($_GET['task'] ?? ''));

  // ---------- 1) base users (with optional search) ----------
  $whereUsers  = [];
  $paramsUsers = [];

  if ($q !== '') {
    $whereUsers[] = '(u.name LIKE :uq1 OR u.email LIKE :uq2)';
    $paramsUsers[':uq1'] = "%$q%";
    $paramsUsers[':uq2'] = "%$q%";
  }

  // pull presence columns too
  $userSql = "
    SELECT
      u.id, u.name, u.email, u.role,
      u.is_logged_in, u.has_active_task, u.last_seen_utc
    FROM users u
    ".($whereUsers ? " WHERE ".implode(' AND ', $whereUsers) : '')."
    ORDER BY u.name ASC
    LIMIT $limit OFFSET $offset";

  $stmtUsers = $pdo->prepare($userSql);
  foreach ($paramsUsers as $k => $v) { $stmtUsers->bindValue($k, $v, PDO::PARAM_STR); }
  $stmtUsers->execute();
  $users = $stmtUsers->fetchAll(PDO::FETCH_ASSOC) ?: [];

  // total count for pagination
  $countSql = "SELECT COUNT(*) FROM users u".($whereUsers ? " WHERE ".implode(' AND ', $whereUsers) : "");
  $stmtCount = $pdo->prepare($countSql);
  foreach ($paramsUsers as $k => $v) { $stmtCount->bindValue($k, $v, PDO::PARAM_STR); }
  $stmtCount->execute();
  $total = (int)$stmtCount->fetchColumn();

  if (!$users) {
    echo json_encode(['ok' => true, 'total' => $total, 'items' => []]);
    exit;
  }

  // ---------- 2) aggregates for those users (respecting filters) ----------
  $ids     = array_column($users, 'id');
  $ph      = [];
  $phMap   = [];
  foreach ($ids as $i => $uid) { $ph[] = ":u$i"; $phMap[":u$i"] = (int)$uid; }
  $inClause = implode(',', $ph);

  $whereAgg  = ["tl.user_id IN ($inClause)"];
  $paramsAgg = $phMap;

  if ($from !== '') { $whereAgg[] = 'tl.started_at >= :from'; $paramsAgg[':from'] = $from; }
  if ($to   !== '') { $whereAgg[] = 'tl.started_at <= :to';   $paramsAgg[':to']   = $to; }
  if ($team !== '') { $whereAgg[] = 't.doctype = :team';       $paramsAgg[':team'] = $team; }
  if ($task !== '') { $whereAgg[] = "COALESCE(t.name,'') = :task"; $paramsAgg[':task'] = $task; }

  $aggSql = "
    SELECT
      tl.user_id,
      COUNT(*) AS log_count,
      SUM(
        CASE
          WHEN tl.ended_at IS NULL
            THEN TIMESTAMPDIFF(MINUTE, tl.started_at, UTC_TIMESTAMP())
          ELSE COALESCE(tl.duration_min, TIMESTAMPDIFF(MINUTE, tl.started_at, tl.ended_at))
        END
      ) AS minutes_total,
      COUNT(DISTINCT tl.task_id) AS tasks_count,
      SUM(tl.ended_at IS NULL) AS active_count,
      MAX(COALESCE(tl.ended_at, tl.started_at)) AS last_activity
    FROM time_logs tl
    LEFT JOIN tasks t ON t.id = tl.task_id
    WHERE ".implode(' AND ', $whereAgg)."
    GROUP BY tl.user_id";

  $stmtAgg = $pdo->prepare($aggSql);
  foreach ($paramsAgg as $k => $v) {
    $stmtAgg->bindValue($k, $v, is_int($v) ? PDO::PARAM_INT : PDO::PARAM_STR);
  }
  $stmtAgg->execute();
  $rows = $stmtAgg->fetchAll(PDO::FETCH_ASSOC) ?: [];

  // Map & merge
  $aggByUser = [];
  foreach ($rows as $r) { $aggByUser[(int)$r['user_id']] = $r; }

  // presence threshold for Idle (minutes)
  $IDLE_MINUTES = 5;

  foreach ($users as &$u) {
    $m = $aggByUser[(int)$u['id']] ?? null;

    $u['log_count']     = (int)($m['log_count']     ?? 0);
    $u['minutes_total'] = (int)($m['minutes_total'] ?? 0);
    $u['tasks_count']   = (int)($m['tasks_count']   ?? 0);
    $u['active_count']  = (int)($m['active_count']  ?? 0);
    $u['last_activity'] = $m['last_activity'] ?? null;

    // ---- Presence derivation ----
    $isLoggedIn   = (int)($u['is_logged_in']   ?? 0) === 1;
    $hasOpenTask  = ((int)($u['active_count'] ?? 0) > 0) || (int)($u['has_active_task'] ?? 0) === 1;

    // minutes since last_seen_utc (null-safe)
    $minutesSinceSeen = null;
    if (!empty($u['last_seen_utc'])) {
      $seenTs = strtotime($u['last_seen_utc'].' UTC');
      if ($seenTs !== false) {
        $minutesSinceSeen = max(0, (int) floor((time() - $seenTs) / 60));
      }
    }
    $u['minutes_since_seen'] = $minutesSinceSeen;

    // status logic
    if ($hasOpenTask) {
      $u['status_code']  = 'working';
      $u['status_label'] = 'Working';
    } elseif ($isLoggedIn) {
      if ($minutesSinceSeen !== null && $minutesSinceSeen >= $IDLE_MINUTES) {
        $u['status_code']  = 'idle';
        $u['status_label'] = 'Idle';
      } else {
        $u['status_code']  = 'active';
        $u['status_label'] = 'Active';
      }
    } else {
      $u['status_code']  = 'offline';
      $u['status_label'] = 'Offline';
    }
  }
  unset($u);

  // Default sort: minutes desc, tasks desc, then name
  usort($users, function ($a, $b) {
    $ma = (int)($a['minutes_total'] ?? 0);
    $mb = (int)($b['minutes_total'] ?? 0);
    if ($ma !== $mb) return $mb <=> $ma;
    $ta = (int)($a['tasks_count'] ?? 0);
    $tb = (int)($b['tasks_count'] ?? 0);
    if ($ta !== $tb) return $tb <=> $ta;
    return strcasecmp($a['name'] ?? '', $b['name'] ?? '');
  });

  echo json_encode(['ok' => true, 'total' => $total, 'items' => $users]);
} catch (Throwable $e) {
  jerr(500, 'Server error: '.$e->getMessage());
}
