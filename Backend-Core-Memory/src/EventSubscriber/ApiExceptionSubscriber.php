<?php

namespace App\EventSubscriber;

use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\KernelEvents;

/** Makes every failure under /api answer with JSON ({"error": "..."}) instead of an HTML error page. */
final class ApiExceptionSubscriber implements EventSubscriberInterface
{
    public function __construct(
        private readonly LoggerInterface $logger,
        private readonly bool $debug,
    ) {
    }

    public static function getSubscribedEvents(): array
    {
        return [KernelEvents::EXCEPTION => 'onException'];
    }

    public function onException(ExceptionEvent $event): void
    {
        if (!str_starts_with($event->getRequest()->getPathInfo(), '/api')) {
            return;
        }

        $exception = $event->getThrowable();
        if ($exception instanceof HttpExceptionInterface) {
            $status = $exception->getStatusCode();
            $message = $exception->getMessage() ?: 'Request failed.';
            $headers = $exception->getHeaders();
        } else {
            $this->logger->error('Unhandled API exception: '.$exception->getMessage(), ['exception' => $exception]);
            $status = 500;
            $message = $this->debug ? $exception->getMessage() : 'Something went wrong on the server.';
            $headers = [];
        }

        $event->setResponse(new JsonResponse(['error' => $message], $status, $headers));
    }
}
