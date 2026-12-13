<?php

namespace Database\Seeders;

use App\Models\Availability;
use App\Models\Booking;
use App\Models\BookingDelivery;
use App\Models\BookingItem;
use App\Models\BookingMessage;
use App\Models\Equipment;
use App\Models\MarketplaceActivityEvent;
use App\Models\Package;
use App\Models\Payment;
use App\Models\Project;
use App\Models\ProjectAsset;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\Service;
use App\Models\Space;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

final class ShowcaseBookingsSeeder extends ShowcaseSeeder
{
    public const COUNT = 10000;

    public const REVIEWS = 5000;

    protected function populate(Connection $connection, CarbonImmutable $anchor): void
    {
        $name = $connection->getName();
        $catalog = self::publishedCatalog($connection);
        $spaces = $catalog['spaces']->filter(fn ($space) => $space->hourly_rate > 0
            && $space->min_booking_minutes <= 180 && ($space->max_booking_minutes === null || $space->max_booking_minutes >= 60));
        if ($spaces->isEmpty()) {
            throw new RuntimeException('Showcase history requires published, media-ready showcase spaces.');
        }

        $providers = ProviderProfile::on($name)->operational()->where('slug', 'like', 'showcase-provider-%')->get()->keyBy('id');
        $customers = self::showcaseCustomers($connection);
        if ($customers->isEmpty()) {
            throw new RuntimeException('Showcase history requires verified and active showcase customers.');
        }

        $admin = self::showcaseAdmin($connection);
        (new ShowcaseWorkspaceSeeder)->populate($connection, $anchor);
        $projects = Project::on($name)->where('title', 'like', '[Showcase %')->get()->groupBy('customer_id');
        $roots = [
            'hourly' => $this->roots($spaces, 'hourly'),
            'daily' => $this->roots($catalog['spaces']->filter(fn ($space) => $space->daily_rate > 0), 'daily'),
            'service' => $this->roots($catalog['services']->reject(fn ($service) => $service->is_addon_only), 'service'),
            'package' => $this->roots($catalog['packages'], 'package'),
        ];
        foreach ($roots as $kind => $pool) {
            if ($pool->isEmpty()) {
                throw new RuntimeException('Showcase history is missing eligible roots for '.$kind.' bookings.');
            }
        }
        $this->historicalAvailability($name, $providers, $anchor);
        $providerDays = [];
        $customerDays = [];
        $reviewCount = 0;

        foreach (range(1, self::COUNT) as $number) {
            $scenario = self::scenario($anchor, $number);
            $variant = self::rootKind($number);
            [$root, $customer, $created, $start] = $this->allocate($roots[$variant], $customers, $scenario, $number, $anchor, $providerDays, $customerDays);
            $listing = $root->resource;
            $provider = $providers->get($root->provider_profile_id);
            $project = $projects->get($customer->id)?->first(fn ($candidate) => $candidate->status !== 'archived' && $candidate->created_at <= $created);
            $minutes = self::minutesFor($root, $scenario['upcoming']);
            $end = $start->addMinutes($minutes);
            $status = $scenario['status'];
            $completed = $end->addDays(2);
            $updated = $status === 'completed' ? $completed : $created->addHours(4);
            $components = $this->selectComponents($root->components, $number, $minutes);
            $base = self::hourlySubtotal($root->price, $root->unit === 'hourly' ? $minutes : 60);
            $subtotal = $base + array_sum(array_column($components, 'total'));
            $discount = $number % 9 === 0 ? intdiv($subtotal, 10) : 0;
            $reference = sprintf('SC-BK-%05d', $number);

            $booking = Booking::on($name)->updateOrCreate(['reference' => $reference], [
                'customer_id' => $customer->id, 'provider_profile_id' => $provider->id,
                'project_id' => $project?->id, 'status' => $status, 'currency' => 'JOD',
                'subtotal_amount' => self::money($subtotal), 'discount_amount' => self::money($discount),
                'total_amount' => self::money($subtotal - $discount),
                'agreed_scope' => $customer->locale === 'ar' ? 'جلسة تصوير قصيرة وفق قائمة اللقطات المتفق عليها.' : 'A studio session following the agreed shot list.',
                'address' => $listing instanceof Space ? $listing->address : null, 'participant_count' => 1,
                'starts_at' => $scenario['unscheduled'] ? null : $start, 'ends_at' => $scenario['unscheduled'] ? null : $end,
                'created_by' => $customer->id, 'updated_by' => match (true) {
                    $status === 'completed', $status === 'pending', $status === 'cancelled' && ! $scenario['refund'] => $customer->id,
                    $scenario['refund'] => $admin->id,
                    default => $provider->user_id,
                },
                'confirmed_at' => $status === 'completed' || $status === 'confirmed' || $scenario['refund'] ? $created->addHour() : null,
                'completed_at' => $status === 'completed' ? $completed : null,
                'cancelled_at' => $status === 'cancelled' ? $updated : null,
                'cancelled_by_user_id' => $status === 'cancelled' ? ($scenario['refund'] ? $admin->id : $customer->id) : null,
                'cancellation_reason' => $status === 'cancelled' ? 'The production date changed.' : null,
                'cancellation_request' => $this->cancellationRequest($scenario, $number, $created, $updated, (int) $admin->id),
                'rejected_at' => $status === 'rejected' ? $updated : null,
                'rejection_reason' => $status === 'rejected' ? 'The requested time could not be accepted.' : null,
                'created_at' => $created, 'updated_at' => $updated,
            ]);

            $primary = BookingItem::on($name)->updateOrCreate(
                ['booking_id' => $booking->id, 'item_role' => 'primary'],
                [$this->resourceField($listing) => $listing->id, 'title_snapshot' => $listing->title, 'quantity' => 1,
                    'unit_price' => $root->price, 'pricing_unit_snapshot' => $root->unit,
                    'billable_minutes' => $root->unit === 'hourly' ? $minutes : null,
                    'line_total_amount' => self::money($base), 'starts_at' => $booking->starts_at, 'ends_at' => $booking->ends_at,
                    'details_snapshot' => ['source' => 'showcase'], 'created_at' => $created, 'updated_at' => $updated],
            );
            $this->componentSnapshots($name, $booking, $primary, $components, $created, $updated);

            $this->payments($name, $booking, $scenario, $number, $created, $updated);
            if (in_array($status, ['confirmed', 'completed'], true) && $number % 4 === 0) {
                $this->messages($name, $booking, (int) $provider->user_id, $number, $created);
            }
            if ($project && $number % 41 === 0) {
                $this->attachProjectReference($name, $booking, $created->addMinutes(15));
            }
            if ($status !== 'completed') {
                if ($status === 'confirmed' && ! $scenario['upcoming'] && $number % 5 === 0) {
                    $this->uploadDelivery($name, $booking, $primary, (int) $provider->user_id, $end->addHours(2), $number);
                }

                continue;
            }

            $this->deliveries($name, $booking, (int) $provider->user_id, $end, $completed, $number);
            if ($reviewCount < self::REVIEWS) {
                $this->review($name, $booking, (int) $admin->id, $completed->addDay(), $number);
                $reviewCount++;
            }
        }

        if ($reviewCount !== self::REVIEWS) {
            throw new RuntimeException('Showcase history did not reach its review cohort.');
        }

        (new ShowcaseAnalyticsSeeder)->populate($connection, $anchor);
    }

    public static function scenario(CarbonImmutable $anchor, int $number): array
    {
        $bucket = $number % 100;
        $status = match (true) {
            $bucket < 64 => 'completed',
            $bucket < 77 => 'confirmed',
            $bucket < 88 => 'pending',
            $bucket < 96 => 'cancelled',
            default => 'rejected',
        };
        $days = match (true) {
            $number <= 800 => 1 + $number % 7,
            $number <= 2700 => 8 + $number % 23,
            $number <= 4600 => 31 + $number % 60,
            $number <= 6400 => 91 + $number % 90,
            default => 181 + ($number * 37) % 2740,
        };

        return [
            'requested_at' => $anchor->subDays($days)->setTime(7 + $number % 9, $number % 60),
            'status' => $status,
            'upcoming' => $status === 'confirmed' && $number % 5 !== 0,
            'refund' => $status === 'cancelled' && $number % 2 === 0,
            'unscheduled' => $status === 'pending' && $number % 4 === 0,
            'payment' => match (true) {
                $status === 'completed' || $status === 'confirmed' || ($status === 'cancelled' && $number % 2 === 0) => 'paid',
                $status === 'pending' && $number % 3 === 0 => 'failed',
                $status === 'pending' && $number % 3 === 1 => 'pending',
                default => null,
            },
        ];
    }

    public static function hourlySubtotal(string $price, int $minutes): int
    {
        [$whole, $fraction] = array_pad(explode('.', $price, 2), 2, '0');
        $fils = ((int) $whole * 1000) + (int) str_pad(substr($fraction, 0, 3), 3, '0');

        return intdiv($fils * $minutes + 30, 60);
    }

    private static function money(int $fils): string
    {
        return sprintf('%d.%03d', intdiv($fils, 1000), $fils % 1000);
    }

    private function allocate($roots, $customers, array $scenario, int $number, CarbonImmutable $anchor, array &$providerDays, array &$customerDays): array
    {
        $future = $scenario['upcoming'];
        $requested = $scenario['requested_at'];
        $offset = $number % $roots->count();
        foreach (range(0, $roots->count() - 1) as $step) {
            $space = $roots[($offset + $step) % $roots->count()];
            $release = $space->created_at->toImmutable();
            if ($requested->subHours(1) < $release) {
                $oldest = $release->addDay()->startOfDay();
                $latest = $anchor->subDays(181);
                if ($oldest >= $latest) {
                    continue;
                }
                $span = (int) $oldest->diffInDays($latest);
                $created = $oldest->addDays(($number * 41 + $step * 13) % $span)->setTime(6 + $number % 8, 0);
            } else {
                $created = $requested;
            }
            if ($created >= $anchor->subHours(8)) {
                continue;
            }
            $minutes = self::minutesFor($space, $future);
            if ($future) {
                // These slots fall in the owner-wide Tuesday opening provisioned by M2.
                $start = $anchor->setTimezone('Asia/Amman')->next(CarbonImmutable::TUESDAY)
                    ->addWeeks($number % 11)->setTime(($space->unit ?? null) === 'daily' ? 9 : 10 + ($number % 2) * 4, 0)->utc();
            } else {
                $day = $created->addDay()->startOfDay();
                if ($day > $anchor->subDays(4)) {
                    $day = $anchor->subDays(4 + (intdiv($number, 7) + $step) % 4);
                    $created = min($created, $day->subDay()->setTime(16, 0));
                }
                $openings = $providerDays[$space->provider_profile_id.'|'.$day->toDateString()] ?? [];
                $start = null;
                for ($slot = 0; $slot < 4; $slot++) {
                    $candidate = $day->setTime(($space->unit ?? null) === 'daily' ? 6 : 7 + (($number + $slot) % 4) * 3, 0);
                    $finish = $candidate->addMinutes($minutes);
                    if (! collect($openings)->contains(fn (array $window) => $window[0] < $finish && $candidate < $window[1])) {
                        $start = $candidate;
                        break;
                    }
                }
                if ($start === null) {
                    continue;
                }
                if ($created < $release || $start <= $created->addHours(4)) {
                    continue;
                }
            }
            $day = $start->toDateString();
            $occupied = $providerDays[$space->provider_profile_id.'|'.$day] ?? [];
            $end = $start->addMinutes($minutes);
            if (collect($occupied)->contains(fn (array $slot) => $slot[0] < $end && $start < $slot[1])) {
                continue;
            }

            for ($candidate = 0; $candidate < $customers->count(); $candidate++) {
                $customer = $customers[($number * 17 + $candidate) % $customers->count()];
                $customerKey = $customer->id.'|'.$day;
                if ($customer->created_at <= $created && ! isset($customerDays[$customerKey])) {
                    $providerDays[$space->provider_profile_id.'|'.$day][] = [$start, $end];
                    $customerDays[$customerKey] = true;

                    return [$space, $customer, $created, $start];
                }
            }
        }

        throw new RuntimeException('Showcase catalog does not have enough eligible owner/date slots for history fixture '.$number.'.');
    }

    public static function rootKind(int $number): string
    {
        return match ($number % 20) {
            4 => 'daily', 9 => 'service', 14 => 'package',
            default => 'hourly',
        };
    }

    public static function minutesFor(object $root, bool $future): int
    {
        return ($root->unit ?? null) === 'daily' ? ($future ? 480 : 780) : $root->duration ?? max(60, (int) $root->min_booking_minutes);
    }

    private function roots(Collection $listings, string $kind): Collection
    {
        $roots = [];
        foreach ($listings as $listing) {
            $unit = match ($kind) {
                'service' => $listing->pricing_unit,
                'package' => 'fixed',
                default => $kind,
            };
            $price = match ($kind) {
                'daily' => $listing->daily_rate,
                'hourly' => $listing->hourly_rate,
                default => $listing->price,
            };
            $duration = match (true) {
                $listing instanceof Service => (int) $listing->estimated_duration_minutes,
                $listing instanceof Package => (int) $listing->session_duration_minutes,
                default => max(60, (int) $listing->min_booking_minutes),
            };
            if ($price <= 0 || $duration < 30 || $duration > 180 || $duration % 30 !== 0
                || ($listing instanceof Package && ($listing->bookable_from !== null || $listing->bookable_until !== null))) {
                continue;
            }
            $seen = [$listing->getTable().':'.$listing->id => true];
            try {
                $components = [];
                $this->components($listing, $seen, $components, $unit === 'daily' ? 480 : $duration);
            } catch (RuntimeException) {
                continue;
            }
            $roots[] = (object) [
                'resource' => $listing, 'provider_profile_id' => $listing->provider_profile_id,
                'created_at' => max([$listing->created_at, ...array_column($components, 'release')]),
                'unit' => $unit, 'price' => (string) $price, 'duration' => $duration, 'components' => $components,
            ];
        }

        return collect($roots)->groupBy('provider_profile_id')->map(fn ($rows) => $rows->sortBy('created_at')->first())->values();
    }

    private function resourceField(Model $resource): string
    {
        return match (true) {
            $resource instanceof Space => 'space_id',
            $resource instanceof Service => 'service_id',
            $resource instanceof Package => 'package_id',
            default => 'equipment_id',
        };
    }

    private function components(Model $root, array &$seen, array &$components, int $duration, ?int $parent = null): void
    {
        $links = match (true) {
            $root instanceof Space => $root->spaceEquipment()->with('equipment')->get(),
            $root instanceof Service => $root->serviceEquipment()->with('equipment')->get(),
            $root instanceof Package => $root->items()->with(['space', 'service', 'equipment'])->get(),
            default => collect(),
        };
        $children = [];
        if ($root instanceof Service && $root->space_id !== null) {
            $children[] = [$root->space, 1, false, null, null, null];
        }
        foreach ($links as $link) {
            $children[] = [
                $link->equipment ?? $link->space ?? $link->service, $link->quantity, (bool) $link->is_optional,
                $link->addon_price, $link->addon_pricing_unit, $link->duration_minutes,
            ];
        }
        if ($root instanceof Package && ! collect($children)->contains(fn ($child) => ! $child[2])) {
            throw new RuntimeException('Showcase package needs an included component.');
        }
        foreach ($children as [$child, $quantity, $optional, $price, $unit, $minutes]) {
            if (! $child || (int) $child->provider_profile_id !== (int) $root->provider_profile_id
                || ! in_array($child->status, ['published', 'draft'], true) || $quantity < 1
                || ($child instanceof Equipment ? $quantity > $child->stock_quantity - $child->out_of_service_quantity : $quantity !== 1)
                || ($minutes !== null && ($minutes < 1 || $minutes > $duration))) {
                if ($optional) {
                    continue;
                }
                throw new RuntimeException('Showcase required component is unavailable.');
            }
            $key = $child->getTable().':'.$child->id;
            $used = $seen[$key] ?? 0;
            $capacity = $child instanceof Equipment ? $child->stock_quantity - $child->out_of_service_quantity : 1;
            if ($used + $quantity > $capacity) {
                if ($optional) {
                    continue;
                }
                throw new RuntimeException('Showcase composition exceeds resource capacity.');
            }
            $seen[$key] = $used + $quantity;
            $position = count($components);
            $components[] = ['resource' => $child, 'parent' => $parent, 'quantity' => $quantity,
                'optional' => $optional, 'price' => (string) ($price ?? '0.000'), 'unit' => $unit,
                'duration' => $minutes, 'release' => $child->created_at];
            $this->components($child, $seen, $components, $minutes ?? $duration, $position);
        }
    }

    private function selectComponents(array $components, int $number, int $minutes): array
    {
        $selection = [];
        foreach ($components as $position => $item) {
            if (($item['optional'] && $number % 2 !== 0) || ($item['parent'] !== null && ! isset($selection[$item['parent']]))) {
                continue;
            }
            $billable = $item['unit'] === 'per_hour' ? ($item['duration'] ?? $minutes) : 60;
            $item['billable'] = $item['unit'] === 'per_hour' ? $billable : null;
            $item['total'] = self::hourlySubtotal($item['price'], $billable) * $item['quantity'];
            $selection[$position] = $item;
        }

        return $selection;
    }

    private function componentSnapshots(string $name, Booking $booking, BookingItem $primary, array $items, CarbonImmutable $created, CarbonImmutable $updated): void
    {
        $saved = [];
        foreach ($items as $position => $item) {
            $child = $item['resource'];
            $parent = $item['parent'] === null ? $primary : $saved[$item['parent']];
            $saved[$position] = BookingItem::on($name)->updateOrCreate(
                ['booking_id' => $booking->id, 'parent_booking_item_id' => $parent->id,
                    $this->resourceField($child) => $child->id, 'item_role' => $item['optional'] ? 'addon' : 'component'],
                ['title_snapshot' => $child->title, 'quantity' => $item['quantity'], 'unit_price' => $item['price'],
                    'pricing_unit_snapshot' => $item['unit'] === 'per_hour' ? 'hourly' : 'fixed',
                    'line_total_amount' => self::money($item['total']), 'billable_minutes' => $item['billable'], 'starts_at' => $parent->starts_at,
                    'ends_at' => $item['duration'] === null ? $parent->ends_at : $parent->starts_at?->copy()->addMinutes($item['duration']),
                    'created_at' => $created, 'updated_at' => $updated],
            );
        }
    }

    private function historicalAvailability(string $connection, $providers, CarbonImmutable $anchor): void
    {
        foreach ($providers as $owner) {
            for ($day = 1; $day <= 7; $day++) {
                Availability::on($connection)->updateOrCreate([
                    'provider_profile_id' => $owner->id, 'space_id' => null, 'service_id' => null, 'package_id' => null,
                    'kind' => 'weekly_open', 'day_of_week' => $day, 'start_time' => '09:00:00',
                    'effective_from' => $owner->created_at->toDateString(),
                    'effective_until' => $anchor->subDay()->toDateString(),
                ], ['end_time' => '22:00:00', 'reason' => 'Showcase historical opening',
                    'is_active' => true, 'created_at' => $owner->created_at, 'updated_at' => $owner->created_at]);
            }
        }
    }

    private function cancellationRequest(array $scenario, int $number, CarbonImmutable $created, CarbonImmutable $updated, int $admin): ?array
    {
        if (! $scenario['refund'] && ($scenario['status'] !== 'confirmed' || $number % 3 !== 0)) {
            return null;
        }
        $request = ['state' => 'pending', 'requested_at' => $created->addHours(3)->toIso8601String(), 'source' => 'customer'];
        if ($scenario['refund'] || $number % 2 === 0) {
            $request['state'] = $scenario['refund'] ? 'approved' : 'rejected';
            $request['decided_at'] = $updated->toIso8601String();
            $request['decided_by_user_id'] = $admin;
        }

        return $request;
    }

    private function payments(string $connection, Booking $booking, array $scenario, int $number, CarbonImmutable $created, CarbonImmutable $updated): void
    {
        if ($scenario['payment'] === null) {
            return;
        }
        $paid = $scenario['payment'] === 'paid';
        $at = $created->addHours(2);
        $method = ['cash', 'cliq', 'stripe'][$number % 3];
        $charge = Payment::on($connection)->updateOrCreate(['idempotency_key' => $booking->reference.'-charge'], [
            'reference' => $booking->reference.'-charge', 'booking_id' => $booking->id, 'method' => $method,
            'status' => $scenario['payment'], 'amount' => $booking->total_amount, 'currency' => 'JOD',
            'transaction_type' => 'charge', 'paid_at' => $paid ? $at : null,
            'processed_at' => $scenario['payment'] === 'pending' ? null : $at,
            'failure_code' => $scenario['payment'] === 'failed' ? 'payment_declined' : null,
            'created_at' => $at, 'updated_at' => $at,
        ]);
        if ($scenario['refund']) {
            Payment::on($connection)->updateOrCreate(['idempotency_key' => $booking->reference.'-refund'], [
                'reference' => $booking->reference.'-refund', 'booking_id' => $booking->id, 'method' => $method,
                'status' => 'paid', 'amount' => $charge->amount, 'currency' => 'JOD', 'transaction_type' => 'refund',
                'parent_payment_id' => $charge->id, 'paid_at' => $updated, 'processed_at' => $updated,
                'refund_reason' => 'Production date cancelled.', 'created_at' => $updated, 'updated_at' => $updated,
            ]);
        }
    }

    private function messages(string $connection, Booking $booking, int $providerUser, int $number, CarbonImmutable $created): void
    {
        $sent = $created->addMinutes(90);
        $file = $number % 13 === 0 ? self::bookingFileKey($booking->reference, 'message') : null;
        $message = BookingMessage::on($connection)->updateOrCreate(
            ['booking_id' => $booking->id, 'sender_id' => $booking->customer_id, 'client_message_id' => 'showcase-brief'],
            ['body' => $number % 2 === 0 ? 'Please leave ten minutes for the lighting check.' : 'يرجى تخصيص عشر دقائق لاختبار الإضاءة.',
                'created_at' => $sent, 'read_at' => $number % 3 === 0 ? null : $sent->addMinutes(15),
                'attachment_storage_key' => $file, 'attachment_original_name' => $file ? 'showcase-lighting-reference.jpg' : null,
                'attachment_mime_type' => $file ? 'image/jpeg' : null, 'attachment_size_bytes' => $file ? $this->stageReference($file) : null,
                'edited_at' => $number % 7 === 0 ? $sent->addMinutes(5) : null],
        );
        if ($message->read_at !== null) {
            BookingMessage::on($connection)->updateOrCreate(
                ['booking_id' => $booking->id, 'sender_id' => $providerUser, 'client_message_id' => 'showcase-reply'],
                ['reply_to_message_id' => $message->id, 'body' => 'We will have the set ready before your arrival.',
                    'created_at' => $sent->addMinutes(20), 'read_at' => $number % 5 === 0 ? null : $sent->addMinutes(50)],
            );
        }
    }

    private function deliveries(string $connection, Booking $booking, int $providerUser, CarbonImmutable $end, CarbonImmutable $completed, int $number): void
    {
        $previous = null;
        $steps = $number % 12 === 0 ? ['draft', 'revision', 'final'] : ($number % 4 === 0 ? ['draft', 'final'] : ['final']);
        foreach ($steps as $position => $step) {
            $sent = $end->addHours(3 + $position * 5);
            $decision = match ($step) {
                'revision' => 'revision_requested',
                'final' => 'approved',
                default => null,
            };
            $previous = BookingDelivery::on($connection)->updateOrCreate(
                ['booking_id' => $booking->id, 'title' => 'Showcase '.ucfirst($step)],
                ['previous_delivery_id' => $previous?->id, 'delivered_by_user_id' => $providerUser,
                    'delivery_type' => $step === 'draft' ? 'draft' : 'final', 'source_type' => 'external_link',
                    'file_reference' => 'https://www.pexels.com/photo/professional-studio-lighting-setup-with-softbox-28772535/',
                    'notes' => 'Showcase delivery reference using an illustrative licensed photograph.',
                    'delivered_at' => $sent, 'review_due_at' => $decision === null ? null : $completed,
                    'review_state' => $decision, 'reviewed_at' => $decision === null ? null : $sent->addHours(2),
                    'reviewed_by_user_id' => $decision === null ? null : $booking->customer_id],
            );
        }
    }

    private function uploadDelivery(string $connection, Booking $booking, BookingItem $item, int $providerUser, CarbonImmutable $sent, int $number): void
    {
        $key = self::bookingFileKey($booking->reference, 'item-delivery');
        BookingDelivery::on($connection)->updateOrCreate(
            ['booking_id' => $booking->id, 'booking_item_id' => $item->id, 'title' => 'Showcase item preview'],
            ['delivered_by_user_id' => $providerUser, 'delivery_type' => 'draft', 'source_type' => 'upload',
                'file_reference' => $key, 'original_name' => 'showcase-reference.jpg', 'mime_type' => 'image/jpeg',
                'size_bytes' => $this->stageReference($key), 'delivered_at' => $sent,
                'notes' => $number % 2 === 0 ? 'Lighting reference for customer feedback.' : 'صورة مرجعية للإضاءة قبل التسليم.'],
        );
    }

    private function review(string $connection, Booking $booking, int $admin, CarbonImmutable $date, int $number): void
    {
        $rating = [5, 4, 5, 3, 4, 5, 2, 5, 4, 1][$number % 10];
        $hidden = $number % 31 === 0;
        $media = [];
        if ($number % 47 === 0) {
            $id = substr(hash('sha256', 'showcase-review|'.$booking->reference), 0, 26);
            $this->stageReference('customer-reviews/'.$booking->id.'/'.$id.'.jpg');
            $media[] = ['id' => $id, 'extension' => 'jpg'];
        }
        Review::on($connection)->withTrashed()->updateOrCreate(['booking_id' => $booking->id], [
            'rating' => $rating, 'quality_rating' => $rating, 'communication_rating' => min(5, $rating + 1),
            'value_rating' => $rating, 'title' => $rating >= 4 ? 'Good studio session' : 'Some adjustments needed',
            'comment' => $rating >= 4 ? 'The set was ready and there was plenty of time for the final shots.' : 'We needed more setup time than expected.',
            'review_media' => $media, 'is_anonymous' => $number % 9 === 0, 'status' => $hidden ? 'hidden' : 'published',
            'moderated_by_user_id' => $hidden ? $admin : null, 'moderated_at' => $hidden ? $date->addHour() : null,
            'moderation_reason' => $hidden ? 'Showcase moderation example.' : null,
            'provider_reply' => ! $hidden && $number % 5 === 0 ? 'Thank you for sharing your feedback.' : null,
            'provider_replied_at' => ! $hidden && $number % 5 === 0 ? $date->addHours(2) : null,
            'created_at' => $date, 'updated_at' => $date->addHours(2), 'deleted_at' => null,
        ]);
        if ($number % 25 === 0) {
            MarketplaceActivityEvent::on($connection)->updateOrCreate(
                ['creation_key' => $booking->reference.'-completed'],
                ['event_type' => 'customer.booking.complete', 'actor_id' => $booking->customer_id,
                    'subject_type' => 'bookings', 'subject_id' => $booking->id,
                    'occurred_at' => $booking->completed_at, 'metadata' => ['status' => 'completed']],
            );
        }
    }

    private function attachProjectReference(string $connection, Booking $booking, CarbonImmutable $shared): void
    {
        if ($booking->project_id === null || ! in_array($booking->status, ['pending', 'confirmed'], true)) {
            return;
        }
        $hash = substr(hash('sha256', 'showcase-project|'.$booking->reference), 0, 26);
        $key = 'customer-projects/'.$booking->project_id.'/'.$hash.'.jpg';
        $size = $this->stageReference($key);
        ProjectAsset::on($connection)->withTrashed()->updateOrCreate(['project_id' => $booking->project_id, 'storage_key' => $key], [
            'shared_booking_id' => $booking->id, 'shared_at' => $shared,
            'display_name' => 'Showcase lighting reference', 'original_name' => 'showcase-lighting-reference.jpg',
            'description' => 'Stock reference provided for this demonstration brief.',
            'asset_type' => 'image', 'mime_type' => 'image/jpeg', 'size_bytes' => $size,
            'created_at' => $shared, 'updated_at' => $shared, 'deleted_at' => null,
        ]);
    }

    private static function bookingFileKey(string $reference, string $use): string
    {
        $hash = substr(hash('sha256', $reference.'|'.$use), 0, 32);

        return 'provider-bookings/'.vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split($hash, 4)).'.jpg';
    }

    private function stageReference(string $key): int
    {
        $root = self::privateShowcaseDirectory('showcase-media/local');
        $disk = config('filesystems.disks.local');
        if (($disk['driver'] ?? null) !== 'local' || ! is_string($disk['root'] ?? null)
            || realpath($disk['root']) !== $root) {
            throw new RuntimeException('Showcase booking and workspace files require isolated private storage.');
        }
        $source = self::privateShowcaseDirectory('showcase-source').DIRECTORY_SEPARATOR.'pexels-28772535.webp';
        if (! is_file($source) || is_link($source) || filesize($source) > 2 * 1024 * 1024 || ! function_exists('imagecreatefromwebp')) {
            throw new RuntimeException('The sourced showcase lighting reference is unavailable.');
        }
        $image = imagecreatefromwebp($source);
        if (! $image) {
            throw new RuntimeException('The sourced showcase lighting reference is invalid.');
        }
        ob_start();
        try {
            $encoded = imagejpeg($image, null, 82);
            $bytes = ob_get_contents();
        } finally {
            ob_end_clean();
        }
        if (! $encoded || ! $bytes) {
            throw new RuntimeException('Showcase reference JPEG could not be encoded.');
        }
        $storage = Storage::build(['driver' => 'local', 'root' => $root, 'visibility' => 'private', 'throw' => true]);
        if ($storage->exists($key) && hash('sha256', $storage->get($key)) !== hash('sha256', $bytes)) {
            throw new RuntimeException('Showcase reference file differs from the existing fixture.');
        }
        if (! $storage->exists($key)) {
            $storage->put($key, $bytes);
        }

        return strlen($bytes);
    }
}
