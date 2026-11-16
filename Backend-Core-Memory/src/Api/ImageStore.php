<?php

namespace App\Api;

use Symfony\Component\HttpFoundation\File\UploadedFile;

/** Stores uploaded pictures as flat files with random names inside the public upload directory. */
final class ImageStore
{
    private const MIME_EXTENSIONS = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
    ];
    private const NAME_PATTERN = '/^[a-f0-9]{32}\.(jpg|png|webp|gif)$/';
    public const MAX_BYTES = 12 * 1024 * 1024;

    public function __construct(private readonly string $uploadDir)
    {
    }

    /** @throws \InvalidArgumentException when the file is not an acceptable image */
    public function store(UploadedFile $file): string
    {
        if (!$file->isValid()) {
            throw new \InvalidArgumentException('The upload failed: '.$file->getErrorMessage());
        }
        if ($file->getSize() > self::MAX_BYTES) {
            throw new \InvalidArgumentException('Images must be 12 MB or smaller.');
        }
        $extension = self::MIME_EXTENSIONS[(string) $file->getMimeType()] ?? null;
        if (null === $extension) {
            throw new \InvalidArgumentException('Only JPEG, PNG, WebP and GIF images are supported.');
        }

        $name = bin2hex(random_bytes(16)).'.'.$extension;
        $file->move($this->uploadDir, $name);

        return $name;
    }

    public function exists(string $name): bool
    {
        return 1 === preg_match(self::NAME_PATTERN, $name) && is_file($this->uploadDir.'/'.$name);
    }

    /** @param iterable<string> $names */
    public function delete(iterable $names): void
    {
        foreach ($names as $name) {
            if ($this->exists($name)) {
                @unlink($this->uploadDir.'/'.$name);
            }
        }
    }
}
