<?php

namespace App\Console\Commands;

use Amp\Http\HttpStatus;
use Amp\Http\Server\DefaultErrorHandler;
use Amp\Http\Server\Driver\SocketClientFactory;
use Amp\Http\Server\Request;
use Amp\Http\Server\RequestHandler\ClosureRequestHandler;
use Amp\Http\Server\Response;
use Amp\Http\Server\SocketHttpServer;
use Amp\Socket\ResourceServerSocketFactory;
use Amp\Websocket\Parser\Rfc6455ParserFactory;
use Amp\Websocket\Server\Rfc6455Acceptor;
use Amp\Websocket\Server\Rfc6455ClientFactory;
use Amp\Websocket\Server\Websocket;
use App\Relay\ConnectionLimit;
use App\Relay\Rooms;
use Illuminate\Console\Command;
use Monolog\Handler\StreamHandler;
use Monolog\Level;
use Monolog\Logger;

use function Amp\trapSignal;

class ServeRelay extends Command
{
    protected $signature = 'relay:serve
        {--port=8090 : Port on 127.0.0.1}
        {--max-connections=500 : Refuse more than this many at once; PHP\'s event loop fails at about 1000}';

    protected $description = 'Pass messages between the two players of each online game';

    public function handle(): int
    {
        $logger = new Logger('relay', [new StreamHandler('php://stderr', Level::Warning)]);

        // No limit per address here: behind nginx every connection comes from 127.0.0.1. Rooms counts the real ones.
        $server = new SocketHttpServer(
            $logger,
            new ResourceServerSocketFactory,
            new ConnectionLimit(new SocketClientFactory($logger), (int) $this->option('max-connections')),
        );
        $server->expose('127.0.0.1:'.$this->option('port'));

        $websocket = new Websocket($server, $logger, new Rfc6455Acceptor, new Rooms, clientFactory: new Rfc6455ClientFactory(
            parserFactory: new Rfc6455ParserFactory(messageSizeLimit: Rooms::MAX_BYTES, frameSizeLimit: Rooms::MAX_BYTES),
            frameSplitThreshold: Rooms::MAX_BYTES, // one frame per message, so that a close never cuts one in half
        ));

        $server->start(new ClosureRequestHandler(function (Request $request) use ($websocket): Response {
            if (! preg_match(Rooms::PATH, $request->getUri()->getPath())) {
                return new Response(HttpStatus::NOT_FOUND);
            }
            if (! in_array($request->getQueryParameter('role'), ['host', 'guest'], true)) {
                return new Response(HttpStatus::BAD_REQUEST);
            }

            return $websocket->handleRequest($request);
        }), new DefaultErrorHandler);
        $this->info('The relay listens on 127.0.0.1:'.$this->option('port'));

        trapSignal([SIGINT, SIGTERM]);
        $server->stop();

        return self::SUCCESS;
    }
}
