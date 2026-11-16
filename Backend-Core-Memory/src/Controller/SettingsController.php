<?php

namespace App\Controller;

use App\Api\EntryMapper;
use App\Api\SettingsStore;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

#[Route('/api/settings')]
final class SettingsController extends ApiController
{
    public function __construct(private readonly SettingsStore $settings)
    {
    }

    #[Route('', name: 'api_settings_show', methods: ['GET'])]
    public function show(): JsonResponse
    {
        return $this->json($this->settings->all());
    }

    #[Route('', name: 'api_settings_update', methods: ['PUT', 'PATCH'])]
    public function update(Request $request): JsonResponse
    {
        $data = $this->body($request);

        if (\array_key_exists('birthDate', $data)) {
            $raw = $data['birthDate'];
            if (null === $raw || '' === $raw) {
                $this->settings->set('birthDate', null);
            } elseif (null === ($date = EntryMapper::parseDate($raw)) || $date > new \DateTimeImmutable()) {
                return $this->invalid(['birthDate' => 'Enter a past date as YYYY-MM-DD.']);
            } else {
                $this->settings->set('birthDate', $date->format(EntryMapper::DATE_FORMAT));
            }
        }

        return $this->json($this->settings->all());
    }
}
