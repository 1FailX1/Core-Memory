<?php

namespace App\Entity;

use App\Repository\MemoryEntryRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity(repositoryClass: MemoryEntryRepository::class)]
#[ORM\Index(name: 'idx_memory_entry_date_start', columns: ['date_start'])]
class MemoryEntry
{
    /** How exactly the start date is known. Fuzzy dates store the first day of their span. */
    public const PRECISIONS = ['day', 'month', 'season', 'year'];

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\Column(length: 255)]
    private string $title = '';

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $description = null;

    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateStart = null;

    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $dateEnd = null;

    #[ORM\Column(length: 10, options: ['default' => 'day'])]
    private string $datePrecision = 'day';

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $color = null;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['default' => '[]'])]
    private array $tags = [];

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['default' => '[]'])]
    private array $people = [];

    #[ORM\Column(length: 255, nullable: true)]
    private ?string $place = null;

    /** @var list<string> Stored file names inside the upload directory. */
    #[ORM\Column(type: Types::JSON, options: ['default' => '[]'])]
    private array $images = [];

    #[ORM\Column]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column]
    private \DateTimeImmutable $updatedAt;

    #[ORM\ManyToOne(inversedBy: 'memoryEntries')]
    #[ORM\JoinColumn(name: 'memory_type_id')]
    private ?MemoryType $type = null;

    public function __construct()
    {
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function setTitle(string $title): static
    {
        $this->title = $title;

        return $this;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function setDescription(?string $description): static
    {
        $this->description = $description;

        return $this;
    }

    public function getDateStart(): ?\DateTimeImmutable
    {
        return $this->dateStart;
    }

    public function setDateStart(?\DateTimeImmutable $dateStart): static
    {
        $this->dateStart = $dateStart;

        return $this;
    }

    public function getDateEnd(): ?\DateTimeImmutable
    {
        return $this->dateEnd;
    }

    public function setDateEnd(?\DateTimeImmutable $dateEnd): static
    {
        $this->dateEnd = $dateEnd;

        return $this;
    }

    public function getDatePrecision(): string
    {
        return $this->datePrecision;
    }

    public function setDatePrecision(string $datePrecision): static
    {
        $this->datePrecision = $datePrecision;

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

    /** @return list<string> */
    public function getTags(): array
    {
        return $this->tags;
    }

    /** @param list<string> $tags */
    public function setTags(array $tags): static
    {
        $this->tags = array_values($tags);

        return $this;
    }

    /** @return list<string> */
    public function getPeople(): array
    {
        return $this->people;
    }

    /** @param list<string> $people */
    public function setPeople(array $people): static
    {
        $this->people = array_values($people);

        return $this;
    }

    public function getPlace(): ?string
    {
        return $this->place;
    }

    public function setPlace(?string $place): static
    {
        $this->place = $place;

        return $this;
    }

    /** @return list<string> */
    public function getImages(): array
    {
        return $this->images;
    }

    /** @param list<string> $images */
    public function setImages(array $images): static
    {
        $this->images = array_values($images);

        return $this;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getUpdatedAt(): \DateTimeImmutable
    {
        return $this->updatedAt;
    }

    public function touch(): static
    {
        $this->updatedAt = new \DateTimeImmutable();

        return $this;
    }

    public function getType(): ?MemoryType
    {
        return $this->type;
    }

    public function setType(?MemoryType $type): static
    {
        $this->type = $type;

        return $this;
    }
}
