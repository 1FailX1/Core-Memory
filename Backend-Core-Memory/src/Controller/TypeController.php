<?php

namespace App\Controller;

use App\Entity\MemoryType;
use App\Repository\MemoryEntryRepository;
use App\Repository\MemoryTypeRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

#[Route('/api/types')]
final class TypeController extends ApiController
{
    public function __construct(
        private readonly MemoryTypeRepository $types,
        private readonly MemoryEntryRepository $entries,
        private readonly EntityManagerInterface $em,
    ) {
    }

    #[Route('', name: 'api_types_list', methods: ['GET'])]
    public function list(): JsonResponse
    {
        return $this->json(array_map(static fn (MemoryType $t) => $t->toArray(), $this->types->findOrdered()));
    }

    #[Route('', name: 'api_types_create', methods: ['POST'])]
    public function create(Request $request): JsonResponse
    {
        $type = (new MemoryType())->setPosition($this->types->nextPosition());
        $errors = $this->apply($type, $this->body($request));
        if ($errors) {
            return $this->invalid($errors);
        }

        $this->em->persist($type);
        $this->em->flush();

        return $this->json($type->toArray(), 201);
    }

    /** Sets the display order from a list of type ids. */
    #[Route('/order', name: 'api_types_order', methods: ['PUT'])]
    public function order(Request $request): JsonResponse
    {
        $ids = $this->body($request)['ids'] ?? null;
        if (!\is_array($ids)) {
            return $this->invalid(['ids' => 'Expected a list of type ids.']);
        }

        $position = 0;
        $byId = [];
        foreach ($this->types->findOrdered() as $type) {
            $byId[$type->getId()] = $type;
        }
        foreach ($ids as $id) {
            if (isset($byId[$id])) {
                $byId[$id]->setPosition($position++);
                unset($byId[$id]);
            }
        }
        foreach ($byId as $type) {
            $type->setPosition($position++);
        }
        $this->em->flush();

        return $this->list();
    }

    #[Route('/{id}', name: 'api_types_update', requirements: ['id' => '\d+'], methods: ['PATCH', 'PUT'])]
    public function update(int $id, Request $request): JsonResponse
    {
        $type = $this->find($id);
        $errors = $this->apply($type, $this->body($request));
        if ($errors) {
            $this->em->refresh($type);

            return $this->invalid($errors);
        }
        $this->em->flush();

        return $this->json($type->toArray());
    }

    /**
     * Deletes a type. If memories still use it, pass ?reassignTo=<id> to move them first;
     * otherwise the request is refused with 409 so nothing is orphaned by accident.
     */
    #[Route('/{id}', name: 'api_types_delete', requirements: ['id' => '\d+'], methods: ['DELETE'])]
    public function delete(int $id, Request $request): Response
    {
        $type = $this->find($id);
        $inUse = $this->entries->count(['type' => $type]);

        if ($inUse > 0) {
            $target = $request->query->getInt('reassignTo') ?: null;
            $replacement = $target && $target !== $id ? $this->types->find($target) : null;
            if (null === $replacement) {
                return $this->json([
                    'error' => \sprintf('%d memories still use this type. Choose a type to move them to.', $inUse),
                    'entryCount' => $inUse,
                ], 409);
            }
            $this->em->createQuery('UPDATE App\Entity\MemoryEntry e SET e.type = :to WHERE e.type = :from')
                ->execute(['to' => $replacement, 'from' => $type]);
        }

        $this->em->remove($type);
        $this->em->flush();

        return new Response(null, 204);
    }

    /**
     * @param array<string, mixed> $data
     *
     * @return array<string, string>
     */
    private function apply(MemoryType $type, array $data): array
    {
        $errors = [];

        if (\array_key_exists('name', $data)) {
            $name = \is_string($data['name']) ? trim($data['name']) : '';
            $existing = '' === $name ? null : $this->types->findOneByNameInsensitive($name);
            if (mb_strlen($name) > 100) {
                $errors['name'] = 'Name must be 100 characters or fewer.';
            } elseif (null !== $existing && $existing !== $type) {
                $errors['name'] = 'Another type already has this name.';
            } else {
                $type->setName($name);
            }
        }
        if ('' === $type->getName() && !isset($errors['name'])) {
            $errors['name'] = 'Give this type a name.';
        }

        if (\array_key_exists('color', $data)) {
            $color = \is_string($data['color']) ? trim($data['color']) : '';
            if (mb_strlen($color) > 64) {
                $errors['color'] = 'Colour value is too long.';
            } else {
                $type->setColor('' === $color ? null : $color);
            }
        }

        if (\array_key_exists('shape', $data)) {
            if (!\in_array($data['shape'], MemoryType::SHAPES, true)) {
                $errors['shape'] = 'Unknown marker shape.';
            } else {
                $type->setShape($data['shape']);
            }
        }

        if (\array_key_exists('kind', $data)) {
            if (!\in_array($data['kind'], MemoryType::KINDS, true)) {
                $errors['kind'] = 'Unknown kind.';
            } else {
                $type->setKind($data['kind']);
            }
        }

        return $errors;
    }

    private function find(int $id): MemoryType
    {
        return $this->types->find($id) ?? throw $this->createNotFoundException('This type no longer exists.');
    }
}
