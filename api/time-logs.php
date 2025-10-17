<?php
// api/time-logs.php — PST business time, UTC storage
require __DIR__ . '/../config.php';

if (session_status() === PHP_SESSION_NONE) { session_start(); }

if (empty($_SESSION['user_id'])) {
  http_response_code(401);
  header('Content-Type: application/json');
  echo json_encode(['ok'=>false,'error'=>'Unauthorized']);
  exit;
}

$pdo = $pdo ?? $db ?? null; // support either $pdo or $db from config.php

// ------------- helpers -------------
function jok($payload = []) {
  header('Content-Type: application/json');
  echo json_encode(['ok'=>true] + $payload);
  exit;
}
function jbad($code, $msg, $extra = []) {
  http_response_code($code);
  header('Content-Type: application/json');
  echo json_encode(['ok'=>false,'error'=>$msg] + $extra);
  exit;
}

// PST↔UTC conversions for day windows
function now_utc_from_pst(): string {
  $pst = new DateTime('now', new DateTimeZone('America/Los_Angeles'));
  $pst->setTimezone(new DateTimeZone('UTC'));
  return $pst->format('Y-m-d H:i:s');
}
function pst_day_bounds_to_utc(string $ymd): array {
  $tzPST = new DateTimeZone('America/Los_Angeles');
  $tzUTC = new DateTimeZone('UTC');
  $start = DateTime::createFromFormat('Y-m-d H:i:s', $ymd.' 00:00:00', $tzPST);
  $end   = DateTime::createFromFormat('Y-m-d H:i:s', $ymd.' 23:59:59', $tzPST);
  $start->setTimezone($tzUTC);
  $end->setTimezone($tzUTC);
  return [$start->format('Y-m-d H:i:s'), $end->format('Y-m-d H:i:s')];
}
function pst_range_to_utc(string $fromYmd, string $toYmd): array {
  [$fromUtc] = pst_day_bounds_to_utc($fromYmd);
  [, $toUtc] = pst_day_bounds_to_utc($toYmd);
  return [$fromUtc, $toUtc];
}
function ymd_today_pst(): string {
  $pst = new DateTime('now', new DateTimeZone('America/Los_Angeles'));
  return $pst->format('Y-m-d');
}

// ------------- route -------------
$method = $_SERVER['REQUEST_METHOD'];
$userId = (int)$_SESSION['user_id'];

if ($method === 'GET') {
  $action = $_GET['action'] ?? '';

  // currently running timer (unchanged semantics)
  if ($action === 'running') {
    $q = $pdo->prepare("
      SELECT tl.id,
             DATE_FORMAT(tl.started_at, '%Y-%m-%dT%H:%i:%sZ') AS started_at_iso,
             t.name AS task,
             t.doctype,
             tl.note AS note
        FROM time_logs tl
        LEFT JOIN tasks t ON t.id = tl.task_id
       WHERE tl.user_id=? AND tl.ended_at IS NULL
       LIMIT 1
    ");
    $q->execute([$userId]);
    $row = $q->fetch(PDO::FETCH_ASSOC);
    jok(['running'=>$row ?: null]);
  }

  // today in PST
  if ($action === 'today') {
    $ymd = ymd_today_pst();
    [$fromUtc, $toUtc] = pst_range_to_utc($ymd, $ymd);
    $q = $pdo->prepare("
      SELECT
        DATE(CONVERT_TZ(tl.started_at, '+00:00', 'America/Los_Angeles')) AS pst_date,
        tl.id,
        t.name AS task,
        t.doctype,
        DATE_FORMAT(tl.started_at, '%Y-%m-%dT%H:%i:%sZ') AS started_at_iso,
        CASE WHEN tl.ended_at IS NULL THEN NULL
             ELSE DATE_FORMAT(tl.ended_at, '%Y-%m-%dT%H:%i:%sZ') END AS ended_at_iso,
        tl.duration_min,
        tl.note
      FROM time_logs tl
      LEFT JOIN tasks t ON t.id = tl.task_id
      WHERE tl.user_id = ?
        AND tl.started_at BETWEEN ? AND ?
      ORDER BY tl.started_at DESC
    ");
    $q->execute([$userId, $fromUtc, $toUtc]);
    jok(['rows'=>$q->fetchAll(), 'start'=>$ymd, 'end'=>$ymd]);
  }

  // recent N days in PST
  if ($action === 'recent') {
    $days  = (int)($_GET['days'] ?? 7);
    $days = max(1, min(30, $days));
    $pstNow = new DateTime('now', new DateTimeZone('America/Los_Angeles'));
    $endYmd = $pstNow->format('Y-m-d');
    $start  = clone $pstNow; $start->modify('-'.($days-1).' days');
    $startYmd = $start->format('Y-m-d');
    [$fromUtc, $toUtc] = pst_range_to_utc($startYmd, $endYmd);

    $q = $pdo->prepare("
      SELECT
        DATE(CONVERT_TZ(tl.started_at, '+00:00', 'America/Los_Angeles')) AS pst_date,
        tl.id,
        t.name AS task,
        t.doctype,
        DATE_FORMAT(tl.started_at, '%Y-%m-%dT%H:%i:%sZ') AS started_at_iso,
        CASE WHEN tl.ended_at IS NULL THEN NULL
             ELSE DATE_FORMAT(tl.ended_at, '%Y-%m-%dT%H:%i:%sZ') END AS ended_at_iso,
        tl.duration_min,
        tl.note
      FROM time_logs tl
      LEFT JOIN tasks t ON t.id = tl.task_id
      WHERE tl.user_id = ?
        AND tl.started_at BETWEEN ? AND ?
      ORDER BY tl.started_at DESC
    ");
    $q->execute([$userId, $fromUtc, $toUtc]);
    jok(['rows'=>$q->fetchAll(), 'start'=>$startYmd, 'end'=>$endYmd]);
  }

  // range (YYYY-MM-DD, PST)
  if ($action === 'range') {
    $start = $_GET['start'] ?? '';
    $end   = $_GET['end'] ?? '';
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $start) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $end)) {
      jbad(422, 'Invalid start or end (YYYY-MM-DD)');
    }
    [$fromUtc, $toUtc] = pst_range_to_utc($start, $end);

    $limit  = max(1, min(500, (int)($_GET['limit'] ?? 200)));
    $offset = max(0, (int)($_GET['offset'] ?? 0));

    $q = $pdo->prepare("
      SELECT
        DATE(CONVERT_TZ(tl.started_at, '+00:00', 'America/Los_Angeles')) AS pst_date,
        tl.id,
        t.name AS task,
        t.doctype,
        DATE_FORMAT(tl.started_at, '%Y-%m-%dT%H:%i:%sZ') AS started_at_iso,
        CASE WHEN tl.ended_at IS NULL THEN NULL
             ELSE DATE_FORMAT(tl.ended_at, '%Y-%m-%dT%H:%i:%sZ') END AS ended_at_iso,
        tl.duration_min,
        tl.note
      FROM time_logs tl
      LEFT JOIN tasks t ON t.id = tl.task_id
      WHERE tl.user_id = ?
        AND tl.started_at BETWEEN ? AND ?
      ORDER BY tl.started_at DESC
      LIMIT ? OFFSET ?
    ");
    $q->execute([$userId, $fromUtc, $toUtc, $limit, $offset]);
    jok(['rows'=>$q->fetchAll(), 'start'=>$start, 'end'=>$end]);
  }

// EXPORT CSV (PST)
// EXPORT CSV (PST) — PHP-side TZ conversion (no MySQL CONVERT_TZ needed)
if ($action === 'export_csv') {
  $start = $_GET['start'] ?? '';
  $end   = $_GET['end'] ?? '';
  if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $start) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $end)) {
    jbad(422, 'Invalid start or end (YYYY-MM-DD)');
  }

  // Use your existing helpers declared earlier
  [$fromUtc, $toUtc] = pst_range_to_utc($start, $end);

  // Pull UTC timestamps only; format in PHP
  $stmt = $pdo->prepare("
    SELECT
      tl.started_at,      -- UTC DATETIME
      tl.ended_at,        -- UTC DATETIME (nullable)
      tl.duration_min,
      t.name   AS task,
      t.doctype AS team,
      tl.note
    FROM time_logs tl
    LEFT JOIN tasks t ON t.id = tl.task_id
    WHERE tl.user_id = ?
      AND tl.started_at BETWEEN ? AND ?
    ORDER BY tl.started_at ASC
  ");
  $stmt->execute([(int)$_SESSION['user_id'], $fromUtc, $toUtc]);

  $fname = 'my_logs_PST_'.$start.'_to_'.$end.'.csv';
  header('Content-Type: text/csv; charset=utf-8');
  header('Content-Disposition: attachment; filename="'.$fname.'"');

  $out = fopen('php://output', 'w');
  // If your Excel shows weird characters, uncomment the BOM:
  // fwrite($out, "\xEF\xBB\xBF");
  fputcsv($out, ['Date (PST)', 'Task', 'Team', 'Start (PST)', 'End (PST)', 'Duration (min)', 'Note']);

  $tzUTC = new DateTimeZone('UTC');
  $tzPST = new DateTimeZone('America/Los_Angeles');

  while ($r = $stmt->fetch(PDO::FETCH_ASSOC)) {
    $date_pst  = '';
    $start_pst = '';
    $end_pst   = '';

    if (!empty($r['started_at'])) {
      $sa = DateTime::createFromFormat('Y-m-d H:i:s', $r['started_at'], $tzUTC);
      if ($sa) {
        $sa->setTimezone($tzPST);
        $date_pst  = $sa->format('Y-m-d');
        $start_pst = $sa->format('H:i');
      }
    }
    if (!empty($r['ended_at'])) {
      $ea = DateTime::createFromFormat('Y-m-d H:i:s', $r['ended_at'], $tzUTC);
      if ($ea) {
        $ea->setTimezone($tzPST);
        $end_pst = $ea->format('H:i');
      }
    }

    fputcsv($out, [
      $date_pst,
      (string)$r['task'],
      (string)$r['team'],
      $start_pst,
      $end_pst,
      (int)$r['duration_min'],
      (string)($r['note'] ?? '')
    ]);
  }
  fclose($out);
  exit;
}



  jbad(400,'Unknown action');
}

if ($method === 'POST') {
  $in = json_decode(file_get_contents('php://input'), true) ?: [];
  $action = $in['action'] ?? '';

  // start timer (server stamps PST->UTC)
  if ($action === 'start') {
    $task    = trim($in['task'] ?? '');
    $doctype = trim($in['doctype'] ?? '');
    $note    = isset($in['note']) ? trim($in['note']) : null;
    if ($note === '') { $note = null; }
    if (!$task || !$doctype) jbad(422,'Missing task/doctype');

    // prevent parallel timer
    $chk = $pdo->prepare("
      SELECT tl.id FROM time_logs tl
      WHERE tl.user_id=? AND tl.ended_at IS NULL
      LIMIT 1
    ");
    $chk->execute([$userId]);
    if ($chk->fetch()) jbad(409, 'Already running');

    $pdo->beginTransaction();

    // ensure task exists (name+doctype)
    $sel = $pdo->prepare("SELECT id FROM tasks WHERE name=? AND doctype=? LIMIT 1");
    $sel->execute([$task, $doctype]);
    $row = $sel->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
      $insT = $pdo->prepare("INSERT INTO tasks (name, doctype, active) VALUES (?,?,1)");
      try { $insT->execute([$task, $doctype]); } catch (Throwable $e) {}
      $sel->execute([$task, $doctype]);
      $row = $sel->fetch(PDO::FETCH_ASSOC);
    }
    $taskId = (int)$row['id'];

    $startedUTC = now_utc_from_pst();
    $ins = $pdo->prepare("
      INSERT INTO time_logs (user_id, task_id, started_at, tz_offset_min, note)
      VALUES (?, ?, ?, NULL, ?)
    ");
    $ins->execute([$userId, $taskId, $startedUTC, $note]);
    $id = (int)$pdo->lastInsertId();

    $pdo->commit();
    jok(['id'=>$id]);
  }

  // stop timer (server stamps PST->UTC)
  if ($action === 'stop') {
    $id = (int)($in['id'] ?? 0);
    if (!$id) jbad(422,'Missing id');

    $endedUTC = now_utc_from_pst();
    $upd = $pdo->prepare("
      UPDATE time_logs
         SET ended_at = ?,
             duration_min = TIMESTAMPDIFF(MINUTE, started_at, ?)
       WHERE id=? AND user_id=? AND ended_at IS NULL
       LIMIT 1
    ");
    $upd->execute([$endedUTC, $endedUTC, $id, $userId]);
    jok();
  }

  // delete entry
  if ($action === 'delete') {
    $id = (int)($in['id'] ?? 0);
    if (!$id) jbad(422,'Missing id');
    $del = $pdo->prepare("DELETE FROM time_logs WHERE id=? AND user_id=? LIMIT 1");
    $del->execute([$id, $userId]);
    jok();
  }

  jbad(400,'Unknown action');
}

jbad(405,'Method not allowed');
