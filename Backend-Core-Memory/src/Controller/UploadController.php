<?php

namespace App\Controller;

use App\Api\ImageStore;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

final class UploadController extends ApiController
{
    /** Accepts one image as multipart field "file"; the returned name is then attached to an entry's "images". */
    #[Route('/api/uploads', name: 'api_uploads_create', methods: ['POST'])]
    public function create(Request $request, ImageStore $images): JsonResponse
    {
        $file = $request->files->get('file');
        if (!$file instanceof UploadedFile) {
            return $this->json(['error' => 'No image was received. It may exceed the server upload limit.'], 400);
        }

        try {
            $name = $images->store($file);
        } catch (\InvalidArgumentException $e) {
            return $this->json(['error' => $e->getMessage()], 422);
        }

        return $this->json(['file' => $name], 201);
    }
}
