<?php

namespace App\Services\Admin;

use App\Models\Booking;
use DateTimeZone;

final class BookingCreationHeatmapQuery
{
    /**
     * @return array{daily: array<string, int>, points: list<array{key: string, weekday: int, hour: int, observed_seconds: int, value: ?int, drill_down: null}>}
     */
    public function aggregate(BookingCreationWindow $window): array
    {
        $from = $window->from->timestamp;
        $until = $window->until->timestamp;
        $segments = $this->offsetSegments($from, $until);
        $coverage = $this->coverage($segments);
        $daily = [];
        $counts = [];

        if ($segments !== []) {
            $bookings = $window->apply(Booking::query())->toBase();
            $offset = 'CASE';
            $bindings = [];
            foreach (array_slice($segments, 0, -1) as [, $end, $seconds]) {
                $offset .= ' WHEN bookings.created_at < ? THEN ?';
                array_push($bindings, gmdate('Y-m-d H:i:s', $end), $seconds);
            }

            $offset = $bindings === [] ? '?' : $offset.' ELSE ? END';
            $bindings[] = $segments[array_key_last($segments)][2];
            $bookings->selectRaw("TIMESTAMPADD(SECOND, {$offset}, bookings.created_at) AS local_time", $bindings);

            $hours = $bookings->getConnection()->query()->fromSub($bookings, 'booking_times')
                ->selectRaw('DATE(local_time) AS local_date, WEEKDAY(local_time) + 1 AS weekday, HOUR(local_time) AS hour, COUNT(*) AS total')
                ->groupBy('local_date', 'weekday', 'hour')->get();

            foreach ($hours as $row) {
                $key = $this->key((int) $row->weekday, (int) $row->hour);
                $daily[$row->local_date] = ($daily[$row->local_date] ?? 0) + (int) $row->total;
                $counts[$key] = ($counts[$key] ?? 0) + (int) $row->total;
            }
        }

        $points = [];
        for ($weekday = 1; $weekday <= 7; $weekday++) {
            for ($hour = 0; $hour < 24; $hour++) {
                $key = $this->key($weekday, $hour);
                $observed = $coverage[$key] ?? 0;
                $points[] = [
                    'key' => $key,
                    'weekday' => $weekday,
                    'hour' => $hour,
                    'observed_seconds' => $observed,
                    'value' => $observed === 0 ? null : ($counts[$key] ?? 0),
                    'drill_down' => null,
                ];
            }
        }

        return ['daily' => $daily, 'points' => $points];
    }

    /** @return list<array{int, int, int}> UTC start, exclusive end, and local offset in seconds. */
    private function offsetSegments(int $from, int $until): array
    {
        if ($from >= $until) {
            return [];
        }

        $timezone = new DateTimeZone(BookingCreationWindow::TIMEZONE);
        $transitions = $timezone->getTransitions($from, $until);
        $segments = [];
        foreach ($transitions as $index => $transition) {
            $segments[] = [
                $transition['ts'],
                $transitions[$index + 1]['ts'] ?? $until,
                $transition['offset'],
            ];
        }

        return $segments;
    }

    /** @param list<array{int, int, int}> $segments */
    private function coverage(array $segments): array
    {
        $coverage = [];
        foreach ($segments as [$start, $end, $offset]) {
            for ($time = $start; $time < $end; $time = $next) {
                $local = $time + $offset;
                $secondsIntoHour = (int) gmdate('i', $local) * 60 + (int) gmdate('s', $local);
                $next = min($end, $time + 3600 - $secondsIntoHour);
                $key = $this->key((int) gmdate('N', $local), (int) gmdate('G', $local));
                $coverage[$key] = ($coverage[$key] ?? 0) + $next - $time;
            }
        }

        return $coverage;
    }

    private function key(int $weekday, int $hour): string
    {
        return sprintf('%d-%02d', $weekday, $hour);
    }
}
