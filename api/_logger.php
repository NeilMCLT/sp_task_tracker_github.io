<?php
// api/_logger.php
function log_activity(PDO $pdo, array $opts) {
  $sql = "INSERT INTO activity_logs
            (actor_user_id, action, entity_type, entity_id,
             before_json, after_json, ip_address, user_agent, created_at)
          VALUES (?,?,?,?,?,?,?, ?, NOW())";
  $stmt = $pdo->prepare($sql);
  $stmt->execute([
    (int)($opts['actor_user_id'] ?? 0),
    (string)($opts['action'] ?? 'update'),
    (string)($opts['entity_type'] ?? ''),
    (int)($opts['entity_id'] ?? 0),
    json_encode($opts['before'] ?? [], JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),
    json_encode($opts['after']  ?? [], JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES),
    substr((string)($opts['ip'] ?? ''), 0, 64),
    substr((string)($opts['ua'] ?? ''), 0, 255),
  ]);
}
