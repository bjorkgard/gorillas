<?php

namespace Tests\Feature;

use Illuminate\Testing\TestResponse;
use Tests\TestCase;

// Needs a built game: npm run build.
class PageTest extends TestCase
{
    private function content(TestResponse $response): string
    {
        return $response->baseResponse->getFile()->getContent();
    }

    private function page(): string
    {
        return $this->content($this->get('/')->assertOk());
    }

    private function meta(string $key): ?string
    {
        preg_match('/<meta (?:name|property)="'.$key.'" content="([^"]*)"/', $this->page(), $found);

        return $found[1] ?? null;
    }

    private function link(string $rel): ?string
    {
        preg_match('/<link rel="'.$rel.'"[^>]*? href="([^"]*)"/', $this->page(), $found);

        return $found[1] ?? null;
    }

    private function assertPng(string $path, string $size): void
    {
        $image = getimagesize(public_path($path));
        $this->assertSame('image/png', $image['mime'], $path);
        $this->assertSame($size, "$image[0]x$image[1]", $path);
    }

    public function test_it_serves_the_built_game(): void
    {
        $response = $this->get('/')->assertOk();

        $this->assertStringStartsWith('text/html', $response->headers->get('Content-Type'));
        $this->assertTrue($response->headers->hasCacheControlDirective('no-cache'));
        $page = $this->content($response);
        $this->assertStringEqualsFile(base_path('dist/index.html'), $page);
        $this->assertStringContainsString('<title>Gorillas</title>', $page);
        $version = trim(file_get_contents(base_path('VERSION')));
        $this->assertStringContainsString("Version $version · Created by natcraft.studio<", $page);
        // Outside #menu, which is hidden on every other page.
        $this->assertMatchesRegularExpression('/<\/div>\s*(<!--.*?-->\s*)?<p id="version">/', $page);
    }

    public function test_it_sets_no_cookie(): void
    {
        $this->get('/')->assertOk()->assertHeaderMissing('Set-Cookie');
    }

    public function test_a_repeat_visit_gets_not_modified(): void
    {
        $tag = $this->get('/')->headers->get('ETag');
        $this->assertNotNull($tag);

        $this->get('/', ['If-None-Match' => $tag])->assertStatus(304)->assertHeaderMissing('Set-Cookie');
        // nginx marks the tag as weak when it compresses the page.
        $this->get('/', ['If-None-Match' => "W/$tag"])->assertStatus(304);
        $this->get('/', ['If-None-Match' => '"another build"'])->assertOk();
    }

    public function test_an_invite_link_gives_the_same_page(): void
    {
        $this->assertSame($this->page(), $this->content($this->get('/?join=ABC29')->assertOk()));
    }

    public function test_a_game_that_is_not_built_gives_a_clear_error(): void
    {
        $this->app->setBasePath(sys_get_temp_dir().'/no-gorillas-here');

        $this->get('/')->assertStatus(503)->assertSee('npm run build')->assertHeaderMissing('Set-Cookie');
    }

    public function test_a_shared_link_has_a_picture(): void
    {
        // No og:url: it would send an invite link to the home page, without its code.
        $this->assertNull($this->meta('og:url'));
        $this->assertSame('https://gorillas.natcraft.studio/og.png', $this->meta('og:image'));
        $this->assertSame('Gorillas', $this->meta('og:title'));
        $this->assertNotEmpty($this->meta('description'));
        $this->assertSame($this->meta('description'), $this->meta('og:description'));
        $this->assertPng('og.png', $this->meta('og:image:width').'x'.$this->meta('og:image:height'));
    }

    public function test_the_page_has_icons(): void
    {
        $this->assertStringStartsWith('data:image/svg+xml,', $this->link('icon'));
        $this->assertPng($this->link('apple-touch-icon'), '180x180');

        $manifest = json_decode(file_get_contents(public_path($this->link('manifest'))), true, flags: JSON_THROW_ON_ERROR);
        foreach (['name', 'start_url', 'display'] as $key) {
            $this->assertNotEmpty($manifest[$key] ?? null, $key);
        }
        $icons = collect($manifest['icons']);
        $this->assertEqualsCanonicalizing(['192x192', '512x512'], $icons->whereNull('purpose')->pluck('sizes')->all());
        $this->assertTrue($icons->contains('purpose', 'maskable'));
        foreach ($icons as $icon) {
            $this->assertSame('image/png', $icon['type']);
            $this->assertPng($icon['src'], $icon['sizes']);
        }
    }
}
