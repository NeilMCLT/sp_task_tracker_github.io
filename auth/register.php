<?php
require __DIR__.'/../config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit('Method Not Allowed'); }

$in    = $_POST ?: json_decode(file_get_contents('php://input'), true);
$name  = trim($in['fullname'] ?? $in['name'] ?? '');
$email = trim($in['email'] ?? '');
$pass  = (string)($in['password'] ?? '');
$csrf  = (string)($in['csrf'] ?? '');

/* ---- CSRF ---- */
if (!$csrf || !hash_equals($_SESSION['csrf'] ?? '', $csrf)) {
  http_response_code(419); exit('Bad CSRF');
}

/* ---- Basic field presence ---- */
if ($name === '' || $email === '' || $pass === '') {
  http_response_code(422); exit('Missing fields');
}

/* ---- Email: must be a valid address on the Sierra Pacific domain ---- */
$email_lc = strtolower($email);
if (!filter_var($email_lc, FILTER_VALIDATE_EMAIL)) {
  http_response_code(422); exit('Invalid email');
}
$requiredDomain = '@sierrapacificagency.com';
if (substr($email_lc, -strlen($requiredDomain)) !== $requiredDomain) {
  http_response_code(422); exit('Email must be @sierrapacificagency.com');
}

/* ---- Password policy ----
   - 10 to 72 characters (bcrypt safe upper bound)
   - at least 1 lowercase, 1 uppercase, 1 digit, 1 special char
   - no spaces
*/
$len = strlen($pass); // bytes; good enough for policy + bcrypt limit
$hasLower = preg_match('/[a-z]/', $pass);
$hasUpper = preg_match('/[A-Z]/', $pass);
$hasDigit = preg_match('/\d/',   $pass);
$hasSpec  = preg_match('/[^A-Za-z0-9]/', $pass);
$noSpace  = !preg_match('/\s/', $pass);

if (!($len >= 10 && $len <= 72 && $hasLower && $hasUpper && $hasDigit && $hasSpec && $noSpace)) {
  http_response_code(422);
  exit('Weak password: must be 10–72 chars with upper, lower, number, special, and no spaces');
}

/* ---- Uniqueness ---- */
$exists = $pdo->prepare("SELECT 1 FROM users WHERE email = ? LIMIT 1");
$exists->execute([$email_lc]);
if ($exists->fetch()) { http_response_code(409); exit('Email already in use'); }

/* ---- Create user ---- */
$hash = password_hash($pass, PASSWORD_DEFAULT);
$ins  = $pdo->prepare("INSERT INTO users (email, name, role, password_hash) VALUES (?,?, 'user', ?)");
$ins->execute([$email_lc, $name, $hash]);

$userId = (int)$pdo->lastInsertId();

/* ---- Session bootstrap ---- */
session_regenerate_id(true);
$_SESSION['user_id'] = $userId;
$_SESSION['name']    = $name;
$_SESSION['email']   = $email_lc;
$_SESSION['role']    = 'user';
$_SESSION['csrf']    = bin2hex(random_bytes(32));

header('Content-Type: application/json');
echo json_encode(['ok' => true]);
