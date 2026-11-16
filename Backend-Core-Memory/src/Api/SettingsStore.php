<?php

namespace App\Api;

use App\Entity\AppSetting;
use Doctrine\ORM\EntityManagerInterface;

final class SettingsStore
{
    /** Every known setting with its default. */
    private const DEFAULTS = ['birthDate' => null];

    public function __construct(private readonly EntityManagerInterface $em)
    {
    }

    /** @return array<string, ?string> */
    public function all(): array
    {
        $values = self::DEFAULTS;
        foreach ($this->em->getRepository(AppSetting::class)->findAll() as $setting) {
            if (\array_key_exists($setting->getKey(), $values)) {
                $values[$setting->getKey()] = $setting->getValue();
            }
        }

        return $values;
    }

    public function set(string $key, ?string $value, bool $flush = true): void
    {
        if (!\array_key_exists($key, self::DEFAULTS)) {
            return;
        }
        $setting = $this->em->find(AppSetting::class, $key);
        if (null === $setting) {
            $setting = new AppSetting($key, $value);
            $this->em->persist($setting);
        } else {
            $setting->setValue($value);
        }
        if ($flush) {
            $this->em->flush();
        }
    }
}
