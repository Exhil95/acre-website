<?php
declare(strict_types=1);

ini_set('display_errors', '0');
date_default_timezone_set('Europe/Warsaw');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
header('X-Content-Type-Options: nosniff');

function reply(int $status, string $message, array $extra = []): void {
    http_response_code($status);
    echo json_encode(['ok' => $status < 400, 'message' => $message] + $extra, JSON_UNESCAPED_UNICODE);
    exit;
}

function field(string $key): string {
    $value = $_POST[$key] ?? '';
    return is_string($value) ? trim($value) : '';
}

function database(): PDO {
    // The deployed document root is www. Never put the database in the website.
    $dir = dirname(__DIR__) . '/acre-private';
    if (!is_dir($dir) && !@mkdir($dir, 0700) && !is_dir($dir)) {
        throw new RuntimeException('Private directory unavailable');
    }
    $db = new PDO('sqlite:' . $dir . '/reviews.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT => 5
    ]);
    $db->exec('CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT UNIQUE NOT NULL,
        author TEXT NOT NULL, rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
        comment TEXT NOT NULL, created INTEGER NOT NULL, published INTEGER UNIQUE
    )');
    $db->exec('CREATE TABLE IF NOT EXISTS attempts (client TEXT NOT NULL, created INTEGER NOT NULL)');
    $db->prepare('DELETE FROM attempts WHERE created <= ?')->execute([time() - 3600]);
    $db->prepare('DELETE FROM reviews WHERE published IS NULL AND created <= ?')->execute([time() - 30 * 86400]);
    return $db;
}

function visibleFields(array $row): array {
    return [
        'author' => $row['author'], 'rating' => (int)$row['rating'],
        'comment' => $row['comment'], 'date' => date('Y-m-d', (int)$row['created'])
    ];
}

function listing(PDO $db): void {
    $before = filter_var($_GET['before'] ?? PHP_INT_MAX, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if (!$before) reply(400, 'Nieprawidłowy numer strony.');
    $db->beginTransaction();
    $stats = $db->query('SELECT COUNT(*) AS total, AVG(rating) AS average FROM reviews WHERE published IS NOT NULL')->fetch();
    $query = $db->prepare('SELECT author, rating, comment, created, published FROM reviews
        WHERE published IS NOT NULL AND published < ? ORDER BY published DESC LIMIT 4');
    $query->bindValue(1, $before, PDO::PARAM_INT);
    $query->execute();
    $rows = $query->fetchAll();
    $db->commit();
    reply(200, '', [
        'reviews' => array_map('visibleFields', array_slice($rows, 0, 3)),
        'next' => count($rows) > 3 ? (int)$rows[2]['published'] : null,
        'count' => (int)$stats['total'], 'average' => round((float)$stats['average'], 1)
    ]);
}

function moderate(PDO $db, string $action): void {
    $token = field('token');
    if (!preg_match('/^[a-f0-9]{64}$/D', $token)) reply(403, 'Nieprawidłowy link.');
    $hash = hash('sha256', $token);
    if ($action === 'approve') {
        $query = $db->prepare('UPDATE reviews SET published = (SELECT COALESCE(MAX(published), 0) + 1 FROM reviews)
            WHERE token_hash = ? AND published IS NULL');
        $query->execute([$hash]);
        if ($query->rowCount()) reply(200, 'Opinia została opublikowana. Zachowaj wiadomość, aby móc ją później usunąć.');
    } elseif ($action === 'remove') {
        $query = $db->prepare('DELETE FROM reviews WHERE token_hash = ?');
        $query->execute([$hash]);
        if ($query->rowCount()) reply(200, 'Opinia została usunięta.');
    } elseif ($action === 'preview') {
        $query = $db->prepare('SELECT author, rating, comment, created, published FROM reviews WHERE token_hash = ?');
        $query->execute([$hash]);
        $row = $query->fetch();
        if ($row) {
            $published = $row['published'] !== null;
            reply(200, $published ? 'Opinia jest już na stronie.' : 'Opinia czeka na Twoją decyzję.', [
                'published' => $published, 'review' => visibleFields($row)
            ]);
        }
    }
    reply(404, 'Link wygasł lub decyzja została już podjęta.');
}

function submitReview(PDO $db): void {
    $author = field('author');
    $comment = str_replace(["\r\n", "\r"], "\n", field('comment'));
    $rating = field('rating');
    if (field('website') !== '' || field('consent') !== 'yes' || !preg_match('/^[1-5]$/D', $rating)) {
        reply(422, 'Wybierz ocenę i zaznacz zgodę na publikację.');
    }
    if (!preg_match('/\A[^\p{C}\p{Zl}\p{Zp}]{1,48}\z/u', $author) || !preg_match('/[\p{L}\p{N}]/u', $author)) {
        reply(422, 'Podaj imię lub pseudonim do 48 znaków.');
    }
    if (!preg_match('/\A.{10,1000}\z/us', $comment) || !preg_match('/[\p{L}\p{N}]/u', $comment)
        || preg_match('/[\x00-\x08\x0B-\x1F\x7F]/', $comment)) {
        reply(422, 'Opinia powinna zawierać od 10 do 1000 znaków.');
    }

    $client = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $db->beginTransaction();
    $db->prepare('INSERT INTO attempts (client, created) VALUES (?, ?)')->execute([$client, time()]);
    $count = $db->prepare('SELECT COUNT(*) FROM attempts WHERE client = ?');
    $count->execute([$client]);
    if ((int)$count->fetchColumn() > 3 || (int)$db->query('SELECT COUNT(*) FROM attempts')->fetchColumn() > 60) {
        $db->rollBack();
        reply(429, 'Osiągnięto limit zgłoszeń. Spróbuj ponownie za godzinę.');
    }
    $token = bin2hex(random_bytes(32));
    $hash = hash('sha256', $token);
    $insert = $db->prepare('INSERT INTO reviews (token_hash, author, rating, comment, created) VALUES (?, ?, ?, ?, ?)');
    $insert->execute([$hash, $author, (int)$rating, $comment, time()]);
    $db->commit();

    // Only the owner receives the link. The fragment stays out of HTTP request URLs.
    $link = 'https://acreworks.pl/moderacja.html#' . $token;
    $body = "Nowa opinia czeka na decyzję. Otwórz prywatny podgląd w ciągu 30 dni.\r\n\r\n"
          . $link . "\r\n\r\nSamo otwarcie linku niczego nie publikuje. Nie udostępniaj go innym osobom."
          . "\r\nZachowaj tę wiadomość, aby po publikacji móc usunąć wpis.";
    $headers = "From: ACRE <kontakt@acreworks.pl>\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit";
    $sent = function_exists('mail') && @mail('kontakt@acreworks.pl', 'ACRE | Nowa opinia do moderacji', $body, $headers);
    if (!$sent) {
        $db->prepare('DELETE FROM reviews WHERE token_hash = ? AND published IS NULL')->execute([$hash]);
        reply(503, 'Nie udało się przekazać opinii do moderacji. Spróbuj później.');
    }
    reply(201, 'Dziękujemy! Opinia trafiła do moderacji. Pojawi się tutaj po zatwierdzeniu.');
}

try {
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') listing(database());
    if ($method !== 'POST') {
        header('Allow: GET, POST');
        reply(405, 'Niedozwolona metoda.');
    }
    if (isset($_SERVER['HTTP_ORIGIN']) && !in_array($_SERVER['HTTP_ORIGIN'], ['https://acreworks.pl', 'https://www.acreworks.pl'], true)) {
        reply(403, 'Nieprawidłowe źródło żądania.');
    }
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 16384) reply(413, 'Zbyt duże zgłoszenie.');
    $action = field('action');
    if ($action === '') submitReview(database());
    if (!in_array($action, ['preview', 'approve', 'remove'], true)) reply(400, 'Nieprawidłowa operacja.');
    moderate(database(), $action);
} catch (Throwable $e) {
    error_log('ACRE reviews: ' . get_class($e) . ' at line ' . $e->getLine());
    reply(503, 'Opinie są chwilowo niedostępne. Spróbuj ponownie później.');
}
