<?php

namespace App\Controller;

use App\Api\EntryMapper;
use App\Api\ImageStore;
use App\Entity\MemoryEntry;
use App\Repository\MemoryEntryRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

#[Route('/api/entries')]
final class EntryController extends ApiController
{
    public function __construct(
        private readonly MemoryEntryRepository $entries,
        private readonly EntryMapper $mapper,
        private readonly ImageStore $images,
        private readonly EntityManagerInterface $em,
    ) {
    }

    /** Lists entries chronologically. Supports ?q= (text), ?type= (id), ?from= and ?to= (YYYY-MM-DD). */
    #[Route('', name: 'api_entries_list', methods: ['GET'])]
    public function list(Request $request): JsonResponse
    {
        $entries = $this->entries->search([
            'q' => $request->query->get('q'),
            'type' => $request->query->getInt('type') ?: null,
            'from' => EntryMapper::parseDate($request->query->get('from')),
            'to' => EntryMapper::parseDate($request->query->get('to')),
        ]);

        return $this->json(array_map($this->mapper->toArray(...), $entries));
    }

    #[Route('', name: 'api_entries_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $entry = new MemoryEntry();
        $errors = $this->mapper->apply($entry, $this->body($request));
        if ($errors) {
            return $this->invalid($errors);
        }

        $this->em->persist($entry);
        $this->em->flush();

        return $this->json($this->mapper->toArray($entry), 201);
    }

    #[Route('/{id}', name: 'api_entries_show', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function show(int $id): JsonResponse
    {
        return $this->json($this->mapper->toArray($this->find($id)));
    }

    #[Route('/{id}', name: 'api_entries_update', requirements: ['id' => '\d+'], methods: ['PATCH', 'PUT'])]
    public function update(int $id, Request $request): JsonResponse
    {
        $entry = $this->find($id);
        $previousImages = $entry->getImages();

        $errors = $this->mapper->apply($entry, $this->body($request));
        if ($errors) {
            // Discard the half-applied changes so nothing leaks into a later flush.
            $this->em->refresh($entry);

            return $this->invalid($errors);
        }

        $entry->touch();
        $this->em->flush();
        $this->images->delete(array_diff($previousImages, $entry->getImages()));

        return $this->json($this->mapper->toArray($entry));
    }

    #[Route('/{id}', name: 'api_entries_delete', requirements: ['id' => '\d+'], methods: ['DELETE'])]
    public function delete(int $id): Response
    {
        $entry = $this->find($id);
        $images = $entry->getImages();

        $this->em->remove($entry);
        $this->em->flush();
        $this->images->delete($images);

        return new Response(null, 204);
    }

    private function find(int $id): MemoryEntry
    {
        return $this->entries->find($id) ?? throw $this->createNotFoundException('This memory no longer exists.');
    }
}
