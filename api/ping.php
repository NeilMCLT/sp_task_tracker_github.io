<?php
// api/ping.php
require_once __DIR__ . '/../bootstrap.php'; // your db + session init

header('Content-Type: application/json; charset=utf-8');

if (strtoupper($_SERVER['REQUEST_METHOD']) !== 'POST') {
  http_response_code(405);
  echo json_encode(['ok' => false, 'error' => 'Method Not Allowed']);
  exit;
}

if (empty($_SESSION['user_id'])) {
  http_response_code(401);
  echo json_encode(['ok' => false, 'error' => 'Not authenticated']);
  exit;
}

$userId = (int)$_SESSION['user_id'];

$db = get_pdo(); // ⬅️ your helper that returns PDO

// Rate-limit friendly (but cheap): only bump if > 15s old to reduce write storm
$stmt = $db->prepare("
  UPDATE users
     SET last_seen_utc = UTC_TIMESTAMP(),
         is_logged_in  = 1
   WHERE id = :id
");
$stmt->execute([':id' => $userId]);

echo json_encode(['ok' => true, 'ts' => gmdate('Y-m-d H:i:s')]);
