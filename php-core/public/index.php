<?php
declare(strict_types=1);

/**
 * KRR GLOBAL — Portable PHP 8.2+ REST & SPA Front Controller
 * Compatible with cPanel (.htaccess), GoDaddy/Namecheap/Hostinger/Bluehost/DirectAdmin,
 * InfinityFree (open_basedir htdocs/), and Linux VPS (Nginx + PHP-FPM).
 * Never serves private_storage/ directly and honors CORS_ALLOWED_ORIGINS for Netlify/Vercel/WordPress frontends.
 */

$candidateRoots = [
    __DIR__ . '/krr_core',
    dirname(__DIR__),
    __DIR__,
];
$phpCoreRoot = dirname(__DIR__);
foreach ($candidateRoots as $cand) {
    if (is_dir($cand . '/src/Core')) {
        $phpCoreRoot = $cand;
        break;
    }
}

$composerAutoload = $phpCoreRoot . '/vendor/autoload.php';
if (is_file($composerAutoload)) {
    require_once $composerAutoload;
} else {
    // Fallback PSR-4 autoloader for shared hosting without Composer CLI (e.g. InfinityFree / basic cPanel)
    spl_autoload_register(static function (string $class) use ($phpCoreRoot): void {
        $prefix = 'KrrGlobal\\';
        if (!str_starts_with($class, $prefix)) {
            return;
        }
        $relative = substr($class, strlen($prefix));
        $file = $phpCoreRoot . '/src/' . str_replace('\\', '/', $relative) . '.php';
        if (is_file($file)) {
            require_once $file;
        }
    });
}

use KrrGlobal\Core\Database;
use KrrGlobal\Core\Env;

// Load .env from resolved core root or parent project root without overriding host env vars
Env::load($phpCoreRoot . '/.env');
Env::load(dirname($phpCoreRoot) . '/.env');
Env::load(__DIR__ . '/.env');

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

// Serve built SPA entry point for non-API browser routes when dist/* is co-hosted in public_html/ or htdocs/
if (!str_starts_with($uriPath, '/api/') && $uriPath !== '/api') {
    $spaIndex = __DIR__ . '/index.html';
    if (is_file($spaIndex)) {
        header('Content-Type: text/html; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        readfile($spaIndex);
        exit;
    }
}

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Robots-Tag: noindex, nofollow');

// Strict origin allowlist for decoupled Netlify / Vercel / WordPress frontends (never wildcard *)
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowedRaw = Env::get('CORS_ALLOWED_ORIGINS', '');
$allowedOrigins = array_values(array_filter(array_map('trim', explode(',', $allowedRaw))));
if ($origin !== '' && in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Authorization, Content-Type, X-School-Id, X-API-Key, X-Requested-With, Accept');
}

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Helper for extracting Authorization header across Apache/cPanel FastCGI/CGI setups
$extractBearerToken = static function (): string {
    $candidates = [
        $_SERVER['HTTP_AUTHORIZATION'] ?? '',
        $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '',
    ];
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strcasecmp((string) $k, 'Authorization') === 0) {
                    $candidates[] = (string) $v;
                }
            }
        }
    }
    foreach ($candidates as $raw) {
        if (is_string($raw) && stripos($raw, 'Bearer ') === 0) {
            return trim(substr($raw, 7));
        }
    }
    return '';
};

$dbConfig = [
    'driver' => Env::get('DB_CONNECTION', 'mysql'),
    'host' => Env::get('DB_HOST', '127.0.0.1'),
    'port' => Env::get('DB_PORT', Env::get('DB_CONNECTION', 'mysql') === 'pgsql' ? '5432' : '3306'),
    'database' => Env::get('DB_DATABASE', 'krr_global'),
    'username' => Env::get('DB_USERNAME', ''),
    'password' => Env::get('DB_PASSWORD', ''),
];

$router = new \KrrGlobal\Http\ApiRouter($dbConfig, $phpCoreRoot);
$router->dispatch($method, $uriPath, $extractBearerToken());

