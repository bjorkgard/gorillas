<?php

namespace App\Relay;

use Amp\Http\Server\Driver\Client;
use Amp\Http\Server\Driver\ClientFactory;
use Amp\Socket\Socket;

/** Refuses a connection over the limit at once; amphp's own total limit leaves it waiting. */
final class ConnectionLimit implements ClientFactory
{
    private int $open = 0;

    public function __construct(private readonly ClientFactory $clients, private readonly int $limit)
    {
    }

    public function createClient(Socket $socket): ?Client
    {
        if ($this->open >= $this->limit) {
            return null; // the server closes the socket
        }
        $this->open++;
        $socket->onClose(fn () => $this->open--);

        return $this->clients->createClient($socket);
    }
}
