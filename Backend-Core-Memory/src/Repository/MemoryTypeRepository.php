<?php

namespace App\Repository;

use App\Entity\MemoryType;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/**
 * @extends ServiceEntityRepository<MemoryType>
 */
class MemoryTypeRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, MemoryType::class);
    }

    /** @return list<MemoryType> */
    public function findOrdered(): array
    {
        return $this->findBy([], ['position' => 'ASC', 'id' => 'ASC']);
    }

    public function findOneByNameInsensitive(string $name): ?MemoryType
    {
        return $this->createQueryBuilder('t')
            ->andWhere('LOWER(t.name) = :name')
            ->setParameter('name', mb_strtolower(trim($name)))
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    public function nextPosition(): int
    {
        $max = $this->createQueryBuilder('t')->select('MAX(t.position)')->getQuery()->getSingleScalarResult();

        return null === $max ? 0 : ((int) $max) + 1;
    }
}
