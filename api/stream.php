<?php
// api/stream.php
header('Content-Type: text/event-stream');
header('Cache-Control: no-cache, no-transform');   // avoid proxy buffering/mangling
header('X-Accel-Buffering: no');                   // nginx: disable buffering
header('Connection: keep-alive');

ignore_user_abort(true);
set_time_limit(0);

require_once __DIR__ . '/_auth.php'; // must set $db (PDO)

// ---- Range (UTC) from querystring (matches frontend). If missing, default to UTC "today".
$from = isset($_GET['from']) ? $_GET['from'] : null; // "YYYY-MM-DD HH:MM:SS" UTC
$to   = isset($_GET['to'])   ? $_GET['to']   : null;

if (!$from && !$to) {
  // Default to "today" in UTC (00:00:00 .. now)
  $from = gmdate('Y-m-d') . ' 00:00:00';
  $to   = gmdate('Y-m-d H:i:s');
} else {
  // If only one bound is provided, widen the other so overlap math still works
  if (!$from) $from = '1970-01-01 00:00:00';
  if (!$to)   $to   = '9999-12-31 23:59:59';
}

// Helper: overlap WHERE and clamped minutes expression
$overlapWhere = " (tl.started_at <= :to AND COALESCE(tl.ended_at, UTC_TIMESTAMP()) >= :from) ";
$clampedMinutes = "
  SUM(
    GREATEST(
      0,
      TIMESTAMPDIFF(
        MINUTE,
        GREATEST(tl.started_at, :from),
        LEAST(COALESCE(tl.ended_at, UTC_TIMESTAMP()), :to)
      )
    )
  )";

// Small helper to flush consistently
function sse_send($event, $data, $id = null) {
  if ($id !== null) echo "id: {$id}\n";
  echo "event: {$event}\n";
  echo "data: " . json_encode($data, JSON_UNESCAPED_UNICODE) . "\n\n";
  @ob_flush(); @flush();
}

echo "retry: 2000\n\n"; // ask browser to reconnect after ~2s if dropped
@ob_flush(); @flush();

$lastTick = 0;

while (!connection_aborted()) {

  // --- Watermark: latest change in presence (users.last_seen_utc)
  //     or logs (created_at / ended_at / updated_at). Make sure updated_at exists & is indexed.
  $row = $db->query("
    SELECT GREATEST(
      UNIX_TIMESTAMP(IFNULL((SELECT MAX(u.last_seen_utc) FROM users u), '1970-01-01')),
      UNIX_TIMESTAMP(
        IFNULL(
          (SELECT GREATEST(MAX(tl.created_at), MAX(tl.ended_at), MAX(tl.updated_at)) FROM time_logs tl),
          '1970-01-01'
        )
      )
    ) AS w
  ")->fetch(PDO::FETCH_ASSOC);

  $w = (int)($row['w'] ?? 0);

  if ($w > $lastTick) {
    $lastTick = $w;

    // ---- Presence snapshot (very light)
    $presence = $db->query("
      SELECT id, is_logged_in, has_active_task, last_seen_utc
      FROM users
    ")->fetchAll(PDO::FETCH_ASSOC);

    sse_send('presence', $presence, $lastTick);

    // ---- Range summary (PST-correct range already converted to UTC by the frontend)
    // Only include logs that OVERLAP the range, and clamp minutes to the overlap window.
    $summarySQL = "
      SELECT
        tl.user_id AS id,
        {$clampedMinutes} AS minutes_total,
        COUNT(*) AS tasks_count
      FROM time_logs tl
      WHERE {$overlapWhere}
      GROUP BY tl.user_id
    ";

    $stmt = $db->prepare($summarySQL);
    $stmt->bindValue(':from', $from);
    $stmt->bindValue(':to',   $to);
    $stmt->execute();
    $summary = $stmt->fetchAll(PDO::FETCH_ASSOC);

    // Normalize numeric types (optional but nice)
    foreach ($summary as &$r) {
      $r['id'] = (int)$r['id'];
      $r['minutes_total'] = (int)$r['minutes_total'];
      $r['tasks_count'] = (int)$r['tasks_count'];
    }

    sse_send('summary', $summary, $lastTick);
  }

  // Keep-alive comment so proxies don’t close idle connections
  echo ": keepalive\n\n";
  @ob_flush(); @flush();

  // A 2–3s cadence feels snappy without thrashing
  sleep(2);
}
