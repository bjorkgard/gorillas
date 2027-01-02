<?php

namespace App\Relay;

use Amp\Http\Server\Request;
use Amp\Http\Server\Response;
use Amp\Websocket\Server\WebsocketClientHandler;
use Amp\Websocket\WebsocketClient;
use Amp\Websocket\WebsocketClosedException;
use Revolt\EventLoop;

use function Amp\async;

/** Passes text between the two players who share a code. Stores nothing. */
final class Rooms implements WebsocketClientHandler
{
    public const string PATH = '~^/room/([ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5})\z~';

    /** The longest allowed message in bytes: UTF-8 takes at most three for one UTF-16 unit. */
    public const int MAX_BYTES = 3 * self::MAX_LENGTH;

    private const int MAX_LENGTH = 16_384; // in UTF-16 units, as in JavaScript

    private const int MAX_WAITING = 100; // messages to one player not sent yet: a second of the most that amphp reads from one sender

    private const int CONNECTIONS_PER_MINUTE = 30; // from one address

    /** @var array<string, array<string, WebsocketClient>> by code and role */
    private array $rooms = [];

    /** @var array<string, int> connections by address, each kept for a minute */
    private array $connections = [];

    /** @var \WeakMap<WebsocketClient, int> messages not sent yet */
    private \WeakMap $waiting;

    public function __construct()
    {
        $this->waiting = new \WeakMap;
    }

    public function handleClient(WebsocketClient $client, Request $request, Response $response): void
    {
        preg_match(self::PATH, $request->getUri()->getPath(), $match);
        $code = $match[1];
        $role = $request->getQueryParameter('role');

        // Nothing from here to the taken place may suspend, or two players could take the same one.
        $room = $this->rooms[$code] ?? [];
        $refusal = match (true) {
            ! $this->countConnection($request->getHeader('X-Real-IP') ?? '') => 4029,
            $role === 'host' => isset($room['host']) ? 4001 : null,
            ! isset($room['host']) => 4004,
            default => isset($room['guest']) ? 4003 : null,
        };
        if ($refusal) {
            // Accepted first: a browser cannot read why an upgrade was refused.
            $client->close($refusal);

            return;
        }
        $this->rooms[$code][$role] = $client;
        if ($role === 'guest') {
            foreach ($this->rooms[$code] as $player) {
                $this->send($player, '{"relay":"ready"}');
            }
        }

        try {
            while ($message = $client->receive()) {
                $text = $message->buffer();
                // The place may be gone, or someone else's, after the wait.
                if (($this->rooms[$code][$role] ?? null) !== $client) {
                    return;
                }
                if ($text === 'ping' && $message->isText()) {
                    $this->send($client, 'pong');

                    continue;
                }
                if ($message->isBinary() || $this->isTooLong($text) || $this->fakesRelay($text)) {
                    $this->leave($code, $role, $client);
                    $client->close(1008);

                    return;
                }
                foreach ($this->rooms[$code] as $player) {
                    if ($player !== $client) {
                        $this->send($player, $text);
                    }
                }
            }
        } finally {
            $this->leave($code, $role, $client);
        }
    }

    private function leave(string $code, string $role, WebsocketClient $client): void
    {
        if (($this->rooms[$code][$role] ?? null) !== $client) {
            return;
        }
        unset($this->rooms[$code][$role]);
        $others = $this->rooms[$code];
        if ($role === 'host') {
            unset($this->rooms[$code]);
        }
        foreach ($others as $other) {
            $this->send($other, '{"relay":"left"}');
            if ($role === 'host') {
                async($other->close(...), 1000)->ignore();
            }
        }
    }

    // Does not wait, so a player who reads slowly or not at all holds up nobody.
    private function send(WebsocketClient $player, string $text): void
    {
        $this->waiting[$player] ??= 0;
        if ($this->waiting[$player] >= self::MAX_WAITING) {
            async($player->close(...), 1008)->ignore();

            return;
        }
        $this->waiting[$player]++;
        async(function () use ($player, $text): void {
            try {
                if (! $player->isClosed()) {
                    $player->sendText($text);
                }
            } catch (WebsocketClosedException) {
                // The player's own fiber notices and leaves the room.
            } finally {
                $this->waiting[$player]--;
            }
        });
    }

    private function isTooLong(string $text): bool
    {
        return strlen(mb_convert_encoding($text, 'UTF-16LE', 'UTF-8')) > 2 * self::MAX_LENGTH;
    }

    private function fakesRelay(string $text): bool
    {
        // JavaScript accepts half a surrogate pair, PHP does not.
        $text = preg_replace('/\\\\(?:[^u]|u(?!d[89a-f]))(*SKIP)(*FAIL)|\\\\ud[89a-f][0-9a-f]{2}/i', '?', $text);
        // shortcut: PHP gives up somewhere over 4,000 levels deep and the text passes; fine while the game obeys only the relay's exact texts.
        $value = json_decode($text, true, self::MAX_LENGTH);

        return is_array($value) && array_key_exists('relay', $value);
    }

    // False when the address has used up its minute; that connection is not counted.
    private function countConnection(string $address): bool
    {
        $key = $this->addressKey($address);
        if (! isset($this->connections[$key])) {
            $this->connections[$key] = 0;
            EventLoop::delay(60, function () use ($key): void {
                unset($this->connections[$key]);
            });
        }
        if ($this->connections[$key] >= self::CONNECTIONS_PER_MINUTE) {
            return false;
        }
        $this->connections[$key]++;

        return true;
    }

    // One IPv6 visitor holds a whole /64, so only those 64 bits count.
    private function addressKey(string $address): string
    {
        $bytes = @inet_pton($address);
        if ($bytes === false || strlen($bytes) === 4) {
            return $address;
        }
        if (str_starts_with($bytes, str_repeat("\0", 10)."\xff\xff")) {
            return inet_ntop(substr($bytes, 12));
        }

        return bin2hex(substr($bytes, 0, 8));
    }
}
