<?php

namespace App\Services\Admin;

use Carbon\CarbonImmutable;

final readonly class ReportingPeriod
{
    public CarbonImmutable $asOf;

    public CarbonImmutable $start;

    public CarbonImmutable $end;

    public bool $isPartial;

    public function __construct(array $filters, bool $cutOffToday = true)
    {
        $this->asOf = CarbonImmutable::now(BookingCreationWindow::TIMEZONE)->setMicrosecond(0);
        // Keep calendar labels in UTC. Resolve each label independently in the reporting timezone.
        $today = CarbonImmutable::parse($this->asOf->toDateString(), 'UTC');
        $this->start = isset($filters['date_from']) ? CarbonImmutable::parse($filters['date_from'], 'UTC') : $today->subDays(29);
        $this->end = isset($filters['date_to']) ? CarbonImmutable::parse($filters['date_to'], 'UTC') : $today;
        $this->isPartial = $cutOffToday && $this->end->equalTo($today);
    }

    /** @return list<CarbonImmutable> */
    public function days(): array
    {
        $days = [];
        for ($day = $this->start; $day->lessThanOrEqualTo($this->end); $day = $day->addDay()) {
            $days[] = $day;
        }

        return $days;
    }

    public function currentWindow(): BookingCreationWindow
    {
        return new BookingCreationWindow(
            self::localBoundary($this->start),
            $this->isPartial ? $this->asOf : self::localBoundary($this->end->addDay()),
        );
    }

    public function previousWindow(): BookingCreationWindow
    {
        $length = (int) $this->start->diffInDays($this->end) + 1;

        return new BookingCreationWindow(
            self::localBoundary($this->start->subDays($length)),
            $this->isPartial
                ? self::localBoundary($this->start->subDay(), $this->asOf->format('H:i:s'))
                : self::localBoundary($this->start),
        );
    }

    public function dayWindow(CarbonImmutable $day): BookingCreationWindow
    {
        return new BookingCreationWindow(
            self::localBoundary($day),
            $this->isPartial && $day->equalTo($this->end) ? $this->asOf : self::localBoundary($day->addDay()),
        );
    }

    public static function localBoundary(CarbonImmutable $date, string $time = '00:00:00'): CarbonImmutable
    {
        $timezone = BookingCreationWindow::TIMEZONE;
        $wallTime = $date->toDateString().' '.$time;
        $boundary = CarbonImmutable::parse($wallTime, $timezone);
        $previousOffset = $boundary->utc()->subDay()->setTimezone($timezone)->offset;

        if ($previousOffset > $boundary->offset) {
            // During a fall-back overlap, the first occurrence starts the reporting window.
            $earlier = $boundary->utc()->subSeconds($previousOffset - $boundary->offset)->setTimezone($timezone);
            if ($earlier->toDateTimeString() === $wallTime) {
                return $earlier;
            }
        }

        return $boundary;
    }
}
