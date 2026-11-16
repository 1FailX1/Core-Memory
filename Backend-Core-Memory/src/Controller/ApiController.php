<?php

namespace App\Controller;

use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

abstract class ApiController extends AbstractController
{
    /** @return array<string, mixed> */
    protected function body(Request $request): array
    {
        try {
            $data = json_decode($request->getContent(), true, 512, \JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw new BadRequestHttpException('The request body is not valid JSON.');
        }
        if (!\is_array($data)) {
            throw new BadRequestHttpException('The request body must be a JSON object.');
        }

        return $data;
    }

    /** @param array<string, string> $errors */
    protected function invalid(array $errors): JsonResponse
    {
        return $this->json(['error' => 'Some fields need attention.', 'fields' => $errors], 422);
    }
}
