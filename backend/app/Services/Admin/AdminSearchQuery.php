<?php

namespace App\Services\Admin;

use App\Models\Booking;
use App\Models\Category;
use App\Models\Package;
use App\Models\Payment;
use App\Models\ProviderProfile;
use App\Models\Service;
use App\Models\Space;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

final class AdminSearchQuery
{
    private const RECORDS = [
        'users' => [User::class, 'name', 'status', null],
        'providers' => [ProviderProfile::class, 'display_name', 'approval_status', 'slug'],
        'bookings' => [Booking::class, 'reference', 'status', 'reference'],
        'categories' => [Category::class, 'name', 'is_active', 'slug'],
        'spaces' => [Space::class, 'title', 'status', 'slug'],
        'services' => [Service::class, 'title', 'status', 'slug'],
        'packages' => [Package::class, 'title', 'status', 'slug'],
        'payments' => [Payment::class, 'reference', 'status', 'reference'],
    ];

    public const TYPES = ['users', 'providers', 'bookings', 'categories', 'spaces', 'services', 'packages', 'pages', 'payments'];

    public function search(string $term, ?array $types, int $limit): array
    {
        $id = $this->numericId($term);
        $types ??= array_diff(self::TYPES, ['payments']);
        $groups = [];
        foreach ($types as $type) {
            $items = $type === 'pages'
                ? $this->pages($term, $limit)
                : $this->records($type, $term, $id, $limit);
            $groups[$type] = ['items' => array_slice($items, 0, $limit), 'has_more' => count($items) > $limit];
        }

        return $groups;
    }

    private function records(string $type, string $term, ?string $id, int $limit): array
    {
        [$model, $label, $status, $identifier] = self::RECORDS[$type];
        $query = $model::query()->select(['id', $label, $status]);
        $escaped = strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']);
        $matches = [];
        if ($id !== null) {
            $matches[] = ['id = CAST(? AS UNSIGNED)', $id];
        }
        if ($identifier !== null) {
            $matches[] = ["{$identifier} = ?", $term];
        }
        $conditions = $matches;
        if ($type !== 'payments' && mb_strlen($term) > 1) {
            if ($identifier !== $label) {
                $matches[] = ["{$label} = ?", $term];
            }
            $matches[] = ["{$label} LIKE ? ESCAPE '!'", $escaped.'%'];
            $contains = ["{$label} LIKE ? ESCAPE '!'", '%'.$escaped.'%'];
            $conditions[] = $contains;
            $matches[] = $contains;
        }
        $query->where(function (Builder $records) use ($conditions): void {
            foreach ($conditions as [$sql, $value]) {
                $records->orWhereRaw($sql, [$value]);
            }
        });

        $when = [];
        foreach ($matches as $rank => [$sql]) {
            $when[] = "WHEN {$sql} THEN {$rank}";
        }
        $results = $query->orderByRaw('CASE '.implode(' ', $when).' END', array_column($matches, 1))
            ->orderBy('id')->limit($limit + 1)->get();

        return $results->map(function ($record) use ($type, $label, $status): array {
            $id = (string) $record->getRawOriginal('id');

            return [
                'id' => $id,
                'label' => $record->{$label},
                'status' => $type === 'categories' ? ($record->{$status} ? 'active' : 'inactive') : $record->{$status},
                'destination' => AdminNavigation::record($type, $id),
            ];
        })->all();
    }

    private function pages(string $term, int $limit): array
    {
        if (mb_strlen($term) < 2) {
            return [];
        }

        $results = [];
        foreach (AdminNavigation::PAGES as $id => [$label]) {
            $position = mb_stripos($label, $term);
            if ($position !== false) {
                $results[$id] = [$position === 0 ? (mb_strlen($label) === mb_strlen($term) ? 0 : 1) : 2, $label];
            }
        }
        ksort($results);
        uasort($results, fn (array $a, array $b): int => $a[0] <=> $b[0]);
        $items = [];
        foreach (array_slice($results, 0, $limit + 1, true) as $id => [, $label]) {
            $items[] = ['id' => $id, 'label' => $label, 'destination' => AdminNavigation::page($id)];
        }

        return $items;
    }

    private function numericId(string $term): ?string
    {
        $max = '18446744073709551615';

        return preg_match('/^[1-9][0-9]{0,19}$/D', $term)
            && (strlen($term) < strlen($max) || strcmp($term, $max) <= 0)
            ? $term : null;
    }
}
