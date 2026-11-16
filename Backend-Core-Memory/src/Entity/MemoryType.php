<?php

namespace App\Entity;

use App\Repository\MemoryTypeRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity(repositoryClass: MemoryTypeRepository::class)]
class MemoryType
{
    /** A single moment in time. */
    public const KIND_EVENT = 'event';
    /** A span of time, drawn as a stacked bar under the axis. */
    public const KIND_PERIOD = 'period';
    /** A life chapter, drawn as a band on the axis itself. */
    public const KIND_ERA = 'era';

    public const KINDS = [self::KIND_EVENT, self::KIND_PERIOD, self::KIND_ERA];
    public const SHAPES = ['circle', 'ring', 'diamond', 'square', 'star', 'triangle'];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(name: 'type', length: 255)]
    private string $name = '';

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $color = null;

    #[ORM\Column(length: 20, options: ['default' => 'circle'])]
    private string $shape = 'circle';

    #[ORM\Column(length: 10, options: ['default' => self::KIND_EVENT])]
    private string $kind = self::KIND_EVENT;

    /** Display order; lower positions win label space on a crowded timeline. */
    #[ORM\Column(options: ['default' => 0])]
    private int $position = 0;

    /**
     * @var Collection<int, MemoryEntry>
     */
    #[ORM\OneToMany(targetEntity: MemoryEntry::class, mappedBy: 'type')]
    private Collection $memoryEntries;

    public function __construct()
    {
        $this->memoryEntries = new ArrayCollection();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function setName(string $name): static
    {
        $this->name = $name;

        return $this;
    }

    public function getColor(): ?string
    {
        return $this->color;
    }

    public function setColor(?string $color): static
    {
        $this->color = $color;

        return $this;
    }

    public function getShape(): string
    {
        return $this->shape;
    }

    public function setShape(string $shape): static
    {
        $this->shape = $shape;

        return $this;
    }

    public function getKind(): string
    {
        return $this->kind;
    }

    public function setKind(string $kind): static
    {
        $this->kind = $kind;

        return $this;
    }

    public function isSpan(): bool
    {
        return self::KIND_EVENT !== $this->kind;
    }

    public function getPosition(): int
    {
        return $this->position;
    }

    public function setPosition(int $position): static
    {
        $this->position = $position;

        return $this;
    }

    /**
     * @return Collection<int, MemoryEntry>
     */
    public function getMemoryEntries(): Collection
    {
        return $this->memoryEntries;
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'color' => $this->color,
            'shape' => $this->shape,
            'kind' => $this->kind,
            'position' => $this->position,
        ];
    }
}
