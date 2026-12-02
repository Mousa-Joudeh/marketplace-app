<?php

namespace App\Services\Admin;

use Illuminate\Database\Eloquent\Model;

final class AdminNavigation
{
    public const PAGES = [
        'overview' => ['Overview', '/'],
        'work_queue' => ['Work queue', '/work-queue'],
        'users' => ['Users', '/users'],
        'providers' => ['Providers', '/providers'],
        'categories' => ['Categories', '/categories'],
        'bookings' => ['Bookings', '/bookings'],
        'spaces' => ['Spaces', '/spaces'],
        'services' => ['Services', '/services'],
        'packages' => ['Packages', '/packages'],
        'payments' => ['Payments', '/payments'],
        'reviews' => ['Reviews', '/reviews'],
        'analytics' => ['Analytics', '/analytics'],
        'ai_insights' => ['AI insights', '/ai-insights'],
        'ai_operations' => ['AI operations', '/ai-operations'],
        'profile' => ['Admin profile', '/profile'],
        'settings' => ['Settings', '/settings'],
    ];

    public static function page(string $id, array $filters = []): array
    {
        return ['path' => self::PAGES[$id][1], 'filters' => (object) $filters];
    }

    public static function record(string $type, int|string $id): array
    {
        return ['path' => self::PAGES[$type][1].'/'.$id, 'filters' => (object) []];
    }

    public static function related(string $type, Model $record, string $label): array
    {
        $id = (string) $record->getRawOriginal('id');

        return [
            'type' => $type,
            'id' => $id,
            'label' => $label,
            'destination' => self::record($type, $id),
        ];
    }
}
