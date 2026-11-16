<?php

namespace App\Controller;

use App\Api\DatabaseBackup;
use App\Api\EntryMapper;
use App\Api\ImageStore;
use App\Api\SettingsStore;
use App\Entity\MemoryEntry;
use App\Entity\MemoryType;
use App\Repository\MemoryEntryRepository;
use App\Repository\MemoryTypeRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Whole-archive export and import, so the data is never locked into this app. */
final class DataController extends ApiController
{
    private const FORMAT_VERSION = 1;

    public function __construct(
        private readonly MemoryEntryRepository $entries,
        private readonly MemoryTypeRepository $types,
        private readonly EntryMapper $mapper,
        private readonly SettingsStore $settings,
        private readonly ImageStore $images,
        private readonly DatabaseBackup $backup,
        private readonly EntityManagerInterface $em,
    ) {
    }

    #[Route('/api/export', name: 'api_export', methods: ['GET'])]
    public function export(): JsonResponse
    {
        $types = $this->types->findOrdered();
        $entries = array_map(function (MemoryEntry $entry): array {
            $row = $this->mapper->toArray($entry);
            // Type names travel with the entries so an import does not depend on ids.
            $row['type'] = $entry->getType()?->getName();
            unset($row['id'], $row['typeId']);

            return $row;
        }, $this->entries->search());

        return $this->json([
            'app' => 'core-memory',
            'version' => self::FORMAT_VERSION,
            'exportedAt' => (new \DateTimeImmutable())->format(\DATE_ATOM),
            'settings' => $this->settings->all(),
            'types' => array_map(static function (MemoryType $t): array {
                $row = $t->toArray();
                unset($row['id']);

                return $row;
            }, $types),
            'entries' => $entries,
        ]);
    }

    /**
     * Imports an export file. Mode "merge" (default) adds what is missing and skips entries that
     * already exist; mode "replace" wipes all memories and types first. The database file is
     * copied to var/backups before anything changes.
     */
    #[Route('/api/import', name: 'api_import', methods: ['POST'])]
    public function import(Request $request): JsonResponse
    {
        $data = $this->body($request);
        $mode = $request->query->get('mode', 'merge');

        if (!\in_array($mode, ['merge', 'replace'], true)) {
            return $this->json(['error' => 'Mode must be "merge" or "replace".'], 400);
        }
        if (!\is_array($data['entries'] ?? null) || !\is_array($data['types'] ?? null)) {
            return $this->json(['error' => 'This does not look like a Core Memory export file.'], 422);
        }

        $backupFile = $this->backup->create('pre-import');

        $result = $this->em->wrapInTransaction(function () use ($data, $mode): array {
            $orphanedImages = [];
            if ('replace' === $mode) {
                foreach ($this->entries->findAll() as $entry) {
                    $orphanedImages = [...$orphanedImages, ...$entry->getImages()];
                    $this->em->remove($entry);
                }
                $this->em->flush();
                foreach ($this->types->findAll() as $type) {
                    $this->em->remove($type);
                }
                $this->em->flush();
            }

            /** @var array<string, MemoryType> $typesByName */
            $typesByName = [];
            foreach ($this->types->findAll() as $type) {
                $typesByName[mb_strtolower($type->getName())] = $type;
            }
            $createdTypes = 0;
            $position = $this->types->nextPosition();
            $ensureType = function (string $name, array $row = []) use (&$typesByName, &$createdTypes, &$position): MemoryType {
                $key = mb_strtolower(trim($name));
                if (!isset($typesByName[$key])) {
                    $type = (new MemoryType())
                        ->setName(trim($name))
                        ->setColor(\is_string($row['color'] ?? null) ? $row['color'] : null)
                        ->setShape(\in_array($row['shape'] ?? null, MemoryType::SHAPES, true) ? $row['shape'] : 'circle')
                        ->setKind(\in_array($row['kind'] ?? null, MemoryType::KINDS, true) ? $row['kind'] : MemoryType::KIND_EVENT)
                        ->setPosition($position++);
                    $this->em->persist($type);
                    $typesByName[$key] = $type;
                    ++$createdTypes;
                }

                return $typesByName[$key];
            };

            foreach ($data['types'] as $row) {
                if (\is_array($row) && \is_string($row['name'] ?? null) && '' !== trim($row['name'])) {
                    $ensureType($row['name'], $row);
                }
            }
            $this->em->flush();

            $existing = [];
            foreach ($this->entries->findAll() as $entry) {
                $existing[self::fingerprint($entry)] = true;
            }

            $created = 0;
            $skipped = 0;
            $failed = [];
            foreach ($data['entries'] as $index => $row) {
                if (!\is_array($row)) {
                    $failed[] = ['index' => $index, 'reason' => 'Not an object.'];
                    continue;
                }
                $typeName = \is_string($row['type'] ?? null) && '' !== trim($row['type']) ? $row['type'] : 'Imported';
                $type = $ensureType($typeName);
                $this->em->flush();

                // Pictures are not part of an export; keep only references that still resolve here.
                $row['images'] = array_values(array_filter(
                    \is_array($row['images'] ?? null) ? $row['images'] : [],
                    fn ($name) => \is_string($name) && $this->images->exists($name),
                ));
                $row['typeId'] = $type->getId();

                $entry = new MemoryEntry();
                $errors = $this->mapper->apply($entry, $row);
                if ($errors) {
                    $failed[] = ['index' => $index, 'title' => $row['title'] ?? null, 'reason' => implode(' ', $errors)];
                    continue;
                }
                if (isset($existing[self::fingerprint($entry)])) {
                    ++$skipped;
                    continue;
                }
                $existing[self::fingerprint($entry)] = true;
                $this->em->persist($entry);
                ++$created;
            }

            $birthDate = $data['settings']['birthDate'] ?? null;
            if (\is_string($birthDate) && null !== EntryMapper::parseDate($birthDate)
                && ('replace' === $mode || null === $this->settings->all()['birthDate'])) {
                $this->settings->set('birthDate', $birthDate, false);
            }

            $this->em->flush();

            return [
                'createdEntries' => $created,
                'skippedDuplicates' => $skipped,
                'createdTypes' => $createdTypes,
                'failed' => $failed,
                'orphanedImages' => $orphanedImages,
            ];
        });

        // Only remove picture files once the replace has definitely been committed, and never
        // ones the freshly imported entries point at again.
        $stillUsed = [];
        foreach ($this->entries->findAll() as $entry) {
            $stillUsed = [...$stillUsed, ...$entry->getImages()];
        }
        $this->images->delete(array_diff($result['orphanedImages'], $stillUsed));
        unset($result['orphanedImages']);

        return $this->json($result + ['backup' => $backupFile]);
    }

    private static function fingerprint(MemoryEntry $entry): string
    {
        return implode('|', [
            mb_strtolower($entry->getTitle()),
            $entry->getDateStart()?->format('Y-m-d'),
            mb_strtolower((string) $entry->getType()?->getName()),
        ]);
    }
}
