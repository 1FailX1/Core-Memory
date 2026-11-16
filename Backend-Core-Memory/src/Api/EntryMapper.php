<?php

namespace App\Api;

use App\Entity\MemoryEntry;
use App\Entity\MemoryType;
use App\Repository\MemoryTypeRepository;

/**
 * Translates between MemoryEntry entities and the JSON shape of the API,
 * validating incoming data on the way in.
 */
final class EntryMapper
{
    public const DATE_FORMAT = 'Y-m-d';

    public function __construct(
        private readonly MemoryTypeRepository $types,
        private readonly ImageStore $images,
    ) {
    }

    /** @return array<string, mixed> */
    public function toArray(MemoryEntry $entry): array
    {
        return [
            'id' => $entry->getId(),
            'title' => $entry->getTitle(),
            'description' => $entry->getDescription(),
            'typeId' => $entry->getType()?->getId(),
            'dateStart' => $entry->getDateStart()?->format(self::DATE_FORMAT),
            'dateEnd' => $entry->getDateEnd()?->format(self::DATE_FORMAT),
            'datePrecision' => $entry->getDatePrecision(),
            'color' => $entry->getColor(),
            'tags' => $entry->getTags(),
            'people' => $entry->getPeople(),
            'place' => $entry->getPlace(),
            'images' => $entry->getImages(),
            'createdAt' => $entry->getCreatedAt()->format(\DATE_ATOM),
            'updatedAt' => $entry->getUpdatedAt()->format(\DATE_ATOM),
        ];
    }

    /**
     * Applies the given fields to the entry. Only keys present in $data are touched,
     * so the same method serves both create and partial update.
     *
     * @param array<string, mixed> $data
     *
     * @return array<string, string> validation errors keyed by field; empty when valid
     */
    public function apply(MemoryEntry $entry, array $data): array
    {
        $errors = [];

        if (\array_key_exists('title', $data)) {
            $title = \is_string($data['title']) ? trim($data['title']) : '';
            if (mb_strlen($title) > 255) {
                $errors['title'] = 'Title must be 255 characters or fewer.';
            } else {
                $entry->setTitle($title);
            }
        }

        if (\array_key_exists('description', $data)) {
            $description = \is_string($data['description']) ? trim($data['description']) : '';
            $entry->setDescription('' === $description ? null : $description);
        }

        if (\array_key_exists('typeId', $data)) {
            $type = is_numeric($data['typeId']) ? $this->types->find((int) $data['typeId']) : null;
            if (null === $type) {
                $errors['typeId'] = 'Choose an existing entry type.';
            } else {
                $entry->setType($type);
            }
        }

        if (\array_key_exists('datePrecision', $data)) {
            if (!\in_array($data['datePrecision'], MemoryEntry::PRECISIONS, true)) {
                $errors['datePrecision'] = 'Unknown date precision.';
            } else {
                $entry->setDatePrecision($data['datePrecision']);
            }
        }

        foreach (['dateStart' => 'setDateStart', 'dateEnd' => 'setDateEnd'] as $field => $setter) {
            if (!\array_key_exists($field, $data)) {
                continue;
            }
            if (null === $data[$field] || '' === $data[$field]) {
                $entry->$setter(null);
                continue;
            }
            $date = self::parseDate($data[$field]);
            if (null === $date) {
                $errors[$field] = 'Use the date format YYYY-MM-DD.';
            } else {
                $entry->$setter($date);
            }
        }

        if (\array_key_exists('color', $data)) {
            $color = \is_string($data['color']) ? trim($data['color']) : '';
            if (mb_strlen($color) > 64) {
                $errors['color'] = 'Colour value is too long.';
            } else {
                $entry->setColor('' === $color ? null : $color);
            }
        }

        foreach (['tags' => 'setTags', 'people' => 'setPeople'] as $field => $setter) {
            if (!\array_key_exists($field, $data)) {
                continue;
            }
            $list = self::cleanStringList($data[$field]);
            if (null === $list) {
                $errors[$field] = 'Expected a list of up to 50 short text values.';
            } else {
                $entry->$setter($list);
            }
        }

        if (\array_key_exists('place', $data)) {
            $place = \is_string($data['place']) ? trim($data['place']) : '';
            if (mb_strlen($place) > 255) {
                $errors['place'] = 'Place must be 255 characters or fewer.';
            } else {
                $entry->setPlace('' === $place ? null : $place);
            }
        }

        if (\array_key_exists('images', $data)) {
            $images = \is_array($data['images']) ? array_values(array_unique($data['images'])) : null;
            if (null === $images || \count($images) > 30) {
                $errors['images'] = 'Expected a list of up to 30 uploaded images.';
            } else {
                foreach ($images as $image) {
                    if (!\is_string($image) || !$this->images->exists($image)) {
                        $errors['images'] = 'One of the images has not been uploaded.';
                        break;
                    }
                }
                if (!isset($errors['images'])) {
                    $entry->setImages($images);
                }
            }
        }

        return $errors + $this->validateState($entry);
    }

    /** @return array<string, string> */
    private function validateState(MemoryEntry $entry): array
    {
        $errors = [];

        if ('' === $entry->getTitle()) {
            $errors['title'] = 'Give this memory a title.';
        }
        if (null === $entry->getType()) {
            $errors['typeId'] = 'Choose an entry type.';
        }
        if (null === $entry->getDateStart()) {
            $errors['dateStart'] = 'A date is required.';
        }

        // An end date only means something for spans; drop leftovers on moments.
        if ($entry->getType() instanceof MemoryType && !$entry->getType()->isSpan()) {
            $entry->setDateEnd(null);
        }
        if (null !== $entry->getDateEnd() && null !== $entry->getDateStart() && $entry->getDateEnd() < $entry->getDateStart()) {
            $errors['dateEnd'] = 'The end date cannot be before the start date.';
        }

        return $errors;
    }

    public static function parseDate(mixed $value): ?\DateTimeImmutable
    {
        if (!\is_string($value)) {
            return null;
        }
        // Accept full ISO timestamps too, but only ever keep the calendar date.
        $value = substr(trim($value), 0, 10);
        $date = \DateTimeImmutable::createFromFormat('!'.self::DATE_FORMAT, $value);

        return ($date && $date->format(self::DATE_FORMAT) === $value) ? $date : null;
    }

    /** @return list<string>|null */
    private static function cleanStringList(mixed $value): ?array
    {
        if (!\is_array($value) || \count($value) > 50) {
            return null;
        }
        $seen = [];
        foreach ($value as $item) {
            if (!\is_string($item)) {
                return null;
            }
            $item = trim($item);
            if ('' === $item) {
                continue;
            }
            if (mb_strlen($item) > 60) {
                return null;
            }
            $seen[mb_strtolower($item)] ??= $item;
        }

        return array_values($seen);
    }
}
