<?php
require __DIR__ . '/../config.php';
require __DIR__ . '/_auth.php';
require_login_json();
require_manager_or_admin_json();

header('Content-Type: application/json; charset=utf-8');

$entity_type = trim($_GET['entity_type'] ?? '');              // e.g. 'time_log'
$entity_id   = (int)($_GET['entity_id'] ?? 0);                // optional for global
$from        = trim($_GET['from'] ?? '');                     // optional UTC datetime
$to          = trim($_GET['to'] ?? '');                       // optional UTC datetime
$limit       = max(1, min( (int)($_GET['limit'] ?? 200), 500));
$order       = (strtolower($_GET['order'] ?? 'desc') === 'asc') ? 'ASC' : 'DESC';

if ($entity_type === '') {
  http_response_code(422);
  echo json_encode(['ok'=>false,'error'=>'Missing type']);
  exit;
}

try {
  $sql = "
    SELECT a.id, a.actor_user_id, u.name AS actor_name, u.email AS actor_email,
           a.action, a.entity_type, a.entity_id,
           a.before_json, a.after_json, a.ip_address AS ip, a.user_agent,
           a.created_at
      FROM activity_logs a
      LEFT JOIN users u ON u.id = a.actor_user_id
     WHERE a.entity_type = ?
  ";
  $params = [$entity_type];

  if ($entity_id > 0) {
    $sql .= " AND a.entity_id = ? ";
    $params[] = $entity_id;
  }

  if ($from !== '') { $sql .= " AND a.created_at >= ? "; $params[] = $from; }
  if ($to   !== '') { $sql .= " AND a.created_at <= ? "; $params[] = $to;   }

  $sql .= " ORDER BY a.id $order LIMIT $limit ";

  $stmt = $pdo->prepare($sql);
  $stmt->execute($params);
  $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

  echo json_encode(['ok'=>true, 'items'=>$rows]);
} catch (Throwable $e) {
  http_response_code(500);
  echo json_encode(['ok'=>false, 'error'=>'DB error', 'detail'=>$e->getMessage()]);
}
