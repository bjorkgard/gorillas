<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Without the web middleware, which would start a session and set a cookie.
Route::get('/', function (Request $request) {
    $page = base_path('dist/index.html');
    if (! is_file($page)) {
        return response('The game is not built. Run: npm run build', 503, ['Content-Type' => 'text/plain']);
    }
    $response = response()->file($page, ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-cache'])->setAutoEtag();
    $response->isNotModified($request);

    return $response;
})->withoutMiddleware('web');
