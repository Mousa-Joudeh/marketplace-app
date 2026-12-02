<?php

namespace App\Services\Admin;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

final readonly class BookingCreationWindow
{
    public const TIMEZONE = 'Asia/Amman';

    public const FILTER_FORMAT = 'Y-m-d\TH:i:s\Z';

    public function __construct(
        public CarbonImmutable $from,
        public CarbonImmutable $until,
    ) {}

    public function apply(Builder $bookings): Builder
    {
        return $bookings
            ->where('bookings.created_at', '>=', $this->from->utc())
            ->where('bookings.created_at', '<', $this->until->utc());
    }

    public function filters(): array
    {
        return [
            'created_from' => $this->from->utc()->format(self::FILTER_FORMAT),
            'created_before' => $this->until->utc()->format(self::FILTER_FORMAT),
        ];
    }
}
