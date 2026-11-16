<?php

namespace App\Repository;

use App\Entity\MemoryEntry;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<MemoryEntry>
 */
class MemoryEntryRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, MemoryEntry::class);
    }

    /**
     * Chronological list, optionally narrowed by free text, type and date range.
     *
     * @param array{q?: ?string, type?: ?int, from?: ?\DateTimeImmutable, to?: ?\DateTimeImmutable} $filters
     *
     * @return list<MemoryEntry>
     */
    public function search(array $filters = []): array
    {
        $qb = $this->createQueryBuilder('e')
            ->leftJoin('e.type', 't')
            ->addSelect('t')
            ->orderBy('e.dateStart', 'ASC')
            ->addOrderBy('e.id', 'ASC');

        if (!empty($filters['type'])) {
            $qb->andWhere('t.id = :type')->setParameter('type', $filters['type']);
        }
        if (!empty($filters['from'])) {
            $qb->andWhere('COALESCE(e.dateEnd, e.dateStart) >= :from')->setParameter('from', $filters['from']);
        }
        if (!empty($filters['to'])) {
            $qb->andWhere('e.dateStart <= :to')->setParameter('to', $filters['to']);
        }

        $entries = $qb->getQuery()->getResult();

        // Text search runs in PHP: it has to look inside the JSON tag and people lists and be
        // Unicode case-insensitive, neither of which is portable across databases.
        $q = mb_strtolower(trim((string) ($filters['q'] ?? '')));
        if ('' === $q) {
            return $entries;
        }

        return array_values(array_filter($entries, static function (MemoryEntry $e) use ($q): bool {
            $haystack = implode("\n", [
                $e->getTitle(), (string) $e->getDescription(), (string) $e->getPlace(),
                ...$e->getTags(), ...$e->getPeople(),
            ]);

            return str_contains(mb_strtolower($haystack), $q);
        }));
    }
}
