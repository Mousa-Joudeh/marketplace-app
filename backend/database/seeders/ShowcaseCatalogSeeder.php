<?php

namespace Database\Seeders;

use App\Models\Availability;
use App\Models\Category;
use App\Models\Equipment;
use App\Models\Package;
use App\Models\PackageItem;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\ServiceEquipment;
use App\Models\Space;
use App\Models\SpaceEquipment;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use RuntimeException;

final class ShowcaseCatalogSeeder extends ShowcaseSeeder
{
    private const TYPES = [
        'equipment' => [Equipment::class, 350, ['Continuous Light Kit', 'Dialogue Recorder', 'Camera Support Kit'], ['طقم إضاءة مستمرة', 'مسجل حوار', 'طقم حامل كاميرا']],
        'spaces' => [Space::class, 180, ['Daylight Studio', 'Podcast Room', 'Cyclorama Stage'], ['استوديو ضوء النهار', 'غرفة بودكاست', 'استوديو خلفية منحنية']],
        'services' => [Service::class, 500, ['Product Photography', 'Location Sound', 'Motion Graphics'], ['تصوير المنتجات', 'تسجيل ميداني', 'موشن جرافيك']],
        'packages' => [Package::class, 200, ['Product Launch', 'Portrait Session', 'Podcast Production'], ['إطلاق منتج', 'جلسة بورتريه', 'إنتاج بودكاست']],
    ];

    public static function inventory(CarbonImmutable $anchor): iterable
    {
        foreach (self::TYPES as $type => [$model, $count, $english, $arabic]) {
            foreach (range(1, $count) as $number) {
                // One common set per owner allows compositions to stay within ownership boundaries.
                $owner = $number <= 165 ? $number : ($number <= 180 ? 1 : (($number - 181) % 208) + 1);
                $choice = ($number - 1) % 3;
                $status = match (true) {
                    $number % 29 === 0 => 'archived',
                    $number % 17 === 0 => 'hidden',
                    $number % 11 === 0 => 'draft',
                    default => 'published',
                };
                $created = $anchor->subDays(($number * 19) % 720);
                $key = sprintf('showcase-%s-%04d', $type, $number);
                $title = $english[$choice].' · '.sprintf('%03d', $number);
                $description = match ($type) {
                    'spaces' => 'A quiet production space with a clear load-in path and enough room to set up between takes.',
                    'services' => 'Confirm the brief and shot list in advance. Delivery includes an initial review and agreed final files.',
                    'packages' => 'A coordinated session with an agreed brief, supervised setup, and edited deliverables.',
                    default => 'Reserved for scheduled production. Check the kit with the studio before use.',
                };
                $translation = [
                    'en' => ['title' => $title, 'description' => $description],
                    'ar' => ['title' => $arabic[$choice].' · '.sprintf('%03d', $number),
                        'description' => 'تُراجع تفاصيل المشروع مسبقًا لتحديد التجهيزات ووقت العمل والتسليم.'],
                ];
                yield [
                    'type' => $type, 'model' => $model, 'owner' => $owner, 'key' => $key,
                    'number' => $number, 'desired_status' => $status,
                    'attributes' => [
                        'title' => $title, 'description' => $description, 'status' => 'draft',
                        'created_at' => $created, 'updated_at' => $created,
                        'deleted_at' => $status === 'archived' ? $anchor->subDay() : null,
                    ] + ($type === 'equipment' ? [] : ['translations' => $translation, 'provider_managed' => true]),
                ];
            }
        }
    }

    protected function populate(Connection $connection, CarbonImmutable $anchor): void
    {
        $name = $connection->getName();
        $owners = ProviderProfile::on($name)->operational()->where('slug', 'like', 'showcase-provider-%')->get()->keyBy('slug');
        foreach (range(1, 210) as $number) {
            if (! $owners->has(ShowcaseAccountsSeeder::providerSlug($number))) {
                throw new RuntimeException('Showcase catalog requires the operational showcase account fixtures.');
            }
        }

        $categories = $this->categories($name, $anchor);
        $resources = [];
        foreach (self::inventory($anchor) as $row) {
            $owner = $owners->get(ShowcaseAccountsSeeder::providerSlug($row['owner']));
            $type = $row['type'];
            $number = $row['number'];
            $attributes = $row['attributes'];
            $attributes['created_at'] = max($owner->created_at->toImmutable(), $attributes['created_at']);
            $attributes['updated_at'] = $attributes['created_at'];
            if ($attributes['deleted_at'] !== null) {
                $attributes['deleted_at'] = max($attributes['created_at'], $attributes['deleted_at']);
            }
            $identity = $type === 'equipment' ? ['inventory_code' => $row['key'], 'provider_profile_id' => $owner->id] : ['slug' => $row['key']];
            $resource = $row['model']::on($name)->withTrashed()->updateOrCreate($identity, $attributes + [
                'provider_profile_id' => $owner->id,
                'category_id' => $categories[$type][($number - 1) % 3],
            ] + $this->details($type, $number, $owner, $resources[$owner->id]['spaces'] ?? null));
            if (! $resource->trashed() && ($type !== 'equipment' || $resource->stock_quantity > $resource->out_of_service_quantity)) {
                $resources[$owner->id][$type] ??= $resource;
            }

            if (! $resource->trashed()) {
                $this->attach($name, $type, $resource, $resources[$owner->id] ?? [], $number, $attributes['created_at']);
            }
        }

        foreach ($resources as $ownerId => $group) {
            $this->availability($name, $ownerId, $group, $anchor);
        }
    }

    private function categories(string $connection, CarbonImmutable $anchor): array
    {
        $categories = [];
        foreach (self::TYPES as $type => [, , $english, $arabic]) {
            foreach ($english as $index => $title) {
                $category = Category::on($connection)->withTrashed()->updateOrCreate(
                    ['slug' => "showcase-$type-".($index + 1)],
                    ['name' => $title, 'translations' => ['en' => ['name' => $title], 'ar' => ['name' => $arabic[$index]]],
                        'is_active' => true, 'sort_order' => $index, 'created_at' => $anchor->subYears(8),
                        'updated_at' => $anchor->subYears(8), 'deleted_at' => null],
                );
                $categories[$type][] = $category->id;
            }
        }
        Category::on($connection)->withTrashed()->updateOrCreate(
            ['slug' => 'showcase-retired-craft'],
            ['name' => 'Legacy production formats', 'is_active' => false, 'sort_order' => 100,
                'created_at' => $anchor->subYears(8), 'updated_at' => $anchor->subYear(), 'deleted_at' => null],
        );

        return $categories;
    }

    private function details(string $type, int $number, ProviderProfile $owner, ?Space $space): array
    {
        return match ($type) {
            'spaces' => [
                'address' => $owner->city.' · Production district',
                'city' => $owner->city,
                'hourly_rate' => $number % 4 === 0 ? null : 18 + ($number % 13) * 4,
                'daily_rate' => $number % 4 === 1 ? null : 95 + ($number % 17) * 15,
                'capacity' => 2 + $number % 28,
                'amenities' => ['Wi-Fi', 'Power outlets', 'Equipment staging'],
                'min_booking_minutes' => 60, 'max_booking_minutes' => 480,
            ],
            'services' => [
                'service_kind' => ['photography', 'audio', 'motion graphics'][($number - 1) % 3],
                'location_mode' => ['onsite', 'remote', 'customer_location'][($number - 1) % 3],
                'space_id' => $number % 3 === 1 ? $space?->id : null,
                'pricing_unit' => $number % 2 === 0 ? 'fixed' : 'hourly',
                'price' => 25 + ($number % 23) * 9,
                'estimated_duration_minutes' => 60 + ($number % 6) * 30,
                'is_addon_only' => $number % 7 === 0,
                'deliverables' => 'Agreed master files and one review round.',
            ],
            'packages' => [
                'price' => 120 + ($number % 37) * 20,
                'deliverables' => 'A planned production session and edited files for the agreed channels.',
                'session_duration_minutes' => 90 + ($number % 8) * 30,
                'max_participants' => 2 + $number % 12,
                'client_requirements' => 'Share the brief and reference material before the session.',
            ],
            'equipment' => [
                'stock_quantity' => $number % 19 === 0 ? 0 : 2 + $number % 4,
                'out_of_service_quantity' => $number % 19 !== 0 && $number % 9 === 0 ? 1 : 0,
                'addon_price' => $number % 4 === 0 ? 0 : 5 + $number % 15,
            ],
        };
    }

    private function attach(string $name, string $type, mixed $listing, array $resources, int $number, CarbonImmutable $created): void
    {
        if ($type === 'packages') {
            foreach (['spaces' => 'space_id', 'services' => 'service_id', 'equipment' => 'equipment_id'] as $key => $field) {
                if (! isset($resources[$key])) {
                    continue;
                }
                $optional = $key === 'equipment' && (isset($resources['spaces']) || isset($resources['services']));
                PackageItem::on($name)->updateOrCreate(
                    ['package_id' => $listing->id, $field => $resources[$key]->id, 'is_optional' => $optional],
                    $this->composition($optional, $number, max($created, $resources[$key]->created_at->toImmutable())) + ['duration_minutes' => $key === 'spaces' ? 90 : null],
                );
            }
        } elseif (in_array($type, ['spaces', 'services'], true) && isset($resources['equipment'])) {
            [$model, $field] = $type === 'spaces' ? [SpaceEquipment::class, 'space_id'] : [ServiceEquipment::class, 'service_id'];
            $optional = $number % 2 === 0;
            $model::on($name)->updateOrCreate(
                [$field => $listing->id, 'equipment_id' => $resources['equipment']->id, 'is_optional' => $optional],
                $this->composition($optional, $number, max($created, $resources['equipment']->created_at->toImmutable())),
            );
        }
    }

    private function composition(bool $optional, int $number, CarbonImmutable $created): array
    {
        $paid = $optional && $number % 3 !== 0;

        return [
            'quantity' => 1, 'addon_price' => $paid ? 10 : null,
            'addon_pricing_unit' => $paid ? ($number % 4 === 0 ? 'per_hour' : 'per_booking') : null,
            'created_at' => $created, 'updated_at' => $created,
        ];
    }

    private function availability(string $name, int $ownerId, array $group, CarbonImmutable $anchor): void
    {
        $base = ['provider_profile_id' => $ownerId, 'space_id' => null, 'service_id' => null, 'package_id' => null];
        $dates = ['created_at' => $anchor, 'updated_at' => $anchor];
        Availability::on($name)->updateOrCreate($base + ['kind' => 'weekly_open', 'day_of_week' => 2, 'start_time' => '09:00:00'],
            $dates + ['end_time' => '17:00:00', 'effective_from' => $anchor->toDateString(), 'effective_until' => $anchor->addMonths(3)->toDateString(), 'is_active' => true]);

        foreach (['spaces' => 'space_id', 'services' => 'service_id', 'packages' => 'package_id'] as $type => $field) {
            if (! isset($group[$type])) {
                continue;
            }
            foreach (['extra_open' => 2, 'blocked' => 3] as $kind => $days) {
                $start = $anchor->addDays($days)->setTime(9, 0);
                Availability::on($name)->updateOrCreate(
                    array_replace($base, [$field => $group[$type]->id]) + ['kind' => $kind, 'starts_at' => $start],
                    $dates + ['ends_at' => $start->addHours(2), 'is_active' => true,
                        'reason' => $kind === 'blocked' ? 'Production hold' : 'Additional studio hours'],
                );
            }
        }
    }
}
