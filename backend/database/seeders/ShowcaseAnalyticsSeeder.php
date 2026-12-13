<?php

namespace Database\Seeders;

use App\Models\AiSession;
use App\Models\AiSubscription;
use App\Models\Booking;
use App\Models\BookingDelivery;
use App\Models\BookingMessage;
use App\Models\Category;
use App\Models\MarketplaceActivityEvent;
use App\Models\PageVisit;
use App\Models\Project;
use App\Models\ProjectAsset;
use App\Models\ProviderProfile;
use App\Models\Review;
use App\Models\User;
use App\Services\Provider\ProviderAi;
use App\Services\Provider\ProviderAiRegistry;
use Carbon\CarbonImmutable;
use Illuminate\Database\Connection;
use RuntimeException;

final class ShowcaseAnalyticsSeeder extends ShowcaseSeeder
{
    public const AI_SESSIONS = 3000;

    public const VISITS = 100000;

    protected function populate(Connection $connection, CarbonImmutable $anchor): void
    {
        $name = $connection->getName();
        if (! Booking::on($name)->where('reference', 'like', 'SC-BK-%')->exists()) {
            throw new RuntimeException('Showcase analytics requires the showcase booking history.');
        }

        $customers = self::showcaseCustomers($connection);
        $providers = ProviderProfile::on($name)->operational()->where('slug', 'like', 'showcase-provider-%')->get();
        $providerUsers = User::on($name)->whereIn('id', $providers->pluck('user_id'))->orderBy('id')->get();
        if ($providerUsers->isEmpty() || $customers->isEmpty()) {
            throw new RuntimeException('Showcase analytics requires verified showcase participants.');
        }

        $tools = ProviderAiRegistry::keys();
        $projects = Project::on($name)->where('title', 'like', '[Showcase %')->orderBy('id')->get()->groupBy('customer_id');
        $conversationRoots = [];
        for ($number = 1; $number <= self::AI_SESSIONS; $number++) {
            $provider = $number % 4 !== 0;
            $followUp = ! $provider && $number % 20 === 8 && isset($conversationRoots[$number - 4]);
            $root = $followUp ? $conversationRoots[$number - 4] : null;
            $people = $provider ? $providerUsers : $customers;
            $user = $people[(($followUp ? $number - 4 : $number) * 11) % $people->count()];
            $at = $root
                ? $root->finished_at->toImmutable()->addMinute()
                : max(self::visitDate($anchor, $number, self::AI_SESSIONS), $user->created_at->toImmutable());
            if ($root && ($at >= $anchor || $at->format('Ym') !== $root->created_at->format('Ym'))) {
                $root = null;
                $at = max(self::visitDate($anchor, $number, self::AI_SESSIONS), $user->created_at->toImmutable());
            }
            $period = $at->startOfMonth();
            $plan = $provider ? ProviderAi::TRIAL_PLAN : 'customer_trial';
            $from = max($period, $user->created_at->toImmutable());
            $until = $period->addMonth();
            $subscription = AiSubscription::on($name)->updateOrCreate(
                ['user_id' => $user->id, 'provisioning_key' => 'showcase-'.$plan.'-'.$period->format('Ym')],
                ['plan_code' => $plan, 'status' => $until <= $anchor ? 'expired' : 'active',
                    'starts_at' => $from, 'ends_at' => $until, 'usage_limit' => 30,
                    'price_amount' => '0.000', 'currency' => 'JOD', 'billing_interval' => null,
                    'auto_renew' => false, 'created_at' => $from, 'updated_at' => $from],
            );
            $failed = $number % 17 === 0;
            $feedback = ! $failed && ! $provider && $number % 3 === 0;
            $finished = min($anchor, $at->addSeconds(4 + $number % 20));
            $project = $provider ? null : $projects->get($user->id)?->first(fn ($row) => $row->created_at <= $at && $row->status !== 'archived');
            $session = AiSession::on($name)->updateOrCreate(['user_id' => $user->id, 'invocation_key' => 'showcase-ai-'.$number], [
                'project_id' => $root ? $root->project_id : $project?->id,
                'source_ai_session_id' => $root?->id, 'conversation_root_id' => $root?->id,
                'turn_index' => $root ? 1 : 0,
                'ai_subscription_id' => $subscription->id, 'tool_key' => $provider ? $tools[$number % count($tools)] : ['customer_creative_assistant', 'customer_project_planner', 'customer_smart_discovery'][intdiv($number, 4) % 3],
                'status' => $failed ? 'failed' : 'completed', 'title' => $user->locale === 'ar' ? 'مراجعة خطة الإنتاج' : 'Production plan review',
                'inputs' => ['brief' => 'Summarize the production preparation for a small shoot.'],
                'output' => $failed ? null : ['summary' => 'Confirm the shot list, lighting plan, and delivery format.'],
                'model_key' => 'showcase-offline', 'input_tokens' => 120 + $number % 500,
                'output_tokens' => $failed ? 0 : 45 + $number % 250, 'cost_amount' => '0.000', 'cost_currency' => 'JOD',
                'started_at' => $at, 'finished_at' => $finished, 'failure_code' => $failed ? 'provider_unavailable' : null,
                'feedback_rating' => $feedback ? 3 + $number % 3 : null, 'feedback_at' => $feedback ? $finished : null,
                'created_at' => $at, 'updated_at' => $finished,
            ]);
            if (! $failed && ! $provider && $number % 20 === 4) {
                $conversationRoots[$number] = $session;
            }
        }

        $this->paidCohorts($name, $anchor, $providerUsers);
        $this->auditEvents($name, $anchor, $providers, $customers);
        $this->visits($connection, $anchor, $customers);
    }

    private function paidCohorts(string $name, CarbonImmutable $anchor, $providerUsers): void
    {
        for ($index = 0; $index < min(108, $providerUsers->count()); $index++) {
            $user = $providerUsers[$index];
            AiSubscription::on($name)->updateOrCreate(
                ['user_id' => $user->id, 'provisioning_key' => 'showcase-offline-paid'],
                self::paidSnapshot($anchor, $user->created_at->toImmutable(), $index),
            );
        }
    }

    public static function paidSnapshot(CarbonImmutable $anchor, CarbonImmutable $registered, int $index): array
    {
        $plan = $index % 3 === 0 ? 'studio' : 'creator';
        $yearly = $index % 4 === 0;
        $from = max($registered, $anchor->subDays(4 + ($index * 13) % 180));
        $until = $yearly ? $from->addYear() : $from->addMonthNoOverflow();
        $cancelled = $index % 7 === 0 && $from->addDays(2) < min($until, $anchor);
        $status = $cancelled ? 'cancelled' : ($until > $anchor ? 'active' : 'expired');

        return [
            'plan_code' => $plan, 'status' => $status, 'starts_at' => $from, 'ends_at' => $until,
            'usage_limit' => $plan === 'studio' ? 200 : 70,
            'price_amount' => ($plan === 'studio' ? 30 : 12) * ($yearly ? 12 : 1),
            'currency' => 'JOD', 'billing_interval' => $yearly ? 'yearly' : 'monthly',
            'auto_renew' => ! $cancelled && $status === 'active',
            'renewal_cancelled_at' => $cancelled ? $from->addDays(2) : null,
            'created_at' => $from, 'updated_at' => $cancelled ? $from->addDays(2) : $from,
        ];
    }

    private function auditEvents(string $name, CarbonImmutable $anchor, $providers, $customers): void
    {
        $connection = User::on($name)->getConnection();
        $admin = self::showcaseAdmin($connection);
        foreach ($customers->take(120) as $customer) {
            $this->audit($name, 'user.registered', 'users', $customer->id, $customer->id, $customer->created_at, []);
        }
        $eligible = $customers->filter(fn ($customer) => $customer->created_at < $anchor->subDays(100))->values();
        foreach ($eligible->take(8) as $index => $customer) {
            $suspension = $anchor->subDays(96 - $index);
            $this->audit($name, 'account.suspended', 'users', $customer->id, $admin->id, $suspension,
                ['before' => 'active', 'after' => 'suspended']);
            $this->audit($name, 'account.reactivated', 'users', $customer->id, $admin->id, $suspension->addDay(),
                ['before' => 'suspended', 'after' => 'active']);
        }
        foreach (User::on($name)->where('email', 'like', 'customer-%@capture-showcase.invalid')
            ->where('status', 'suspended')->orderBy('id')->get() as $customer) {
            $suspension = $customer->created_at->toImmutable()->addDay()->min($anchor);
            $this->audit($name, 'account.suspended', 'users', $customer->id, $admin->id, $suspension,
                ['before' => 'active', 'after' => 'suspended']);
        }
        foreach ($eligible->skip(8)->take(8) as $customer) {
            $verified = $customer->created_at->toImmutable()->addDays(2);
            $customer->forceFill(['email_verified_at' => $verified,
                'updated_at' => max($customer->updated_at->toImmutable(), $verified)])->save();
            $this->audit($name, 'customer.email.changed', 'users', $customer->id, $customer->id, $verified, []);
        }
        $this->privacyRequests($name, $anchor, $admin->id, $customers);
        foreach ($providers as $profile) {
            $this->audit($name, 'provider.approved', 'providers', $profile->id, $admin->id, $profile->reviewed_at,
                ['before' => 'pending', 'after' => 'approved']);
        }
        foreach (ProviderProfile::on($name)->where('slug', 'like', 'showcase-provider-%')->where('approval_status', 'rejected')->get() as $profile) {
            $this->audit($name, 'provider.rejected', 'providers', $profile->id, $admin->id, $profile->reviewed_at,
                ['before' => 'pending', 'after' => 'rejected']);
        }
        foreach (Category::on($name)->where('slug', 'like', 'showcase-%')->get() as $category) {
            $this->audit($name, 'category.created', 'categories', $category->id, $admin->id, $category->created_at, []);
            if (! $category->is_active) {
                $this->audit($name, 'category.status_changed', 'categories', $category->id, $admin->id, $category->updated_at,
                    ['before' => 'active', 'after' => 'inactive']);
            }
        }

        $removedAt = $anchor->subDays(30);
        $retired = Category::on($name)->withTrashed()->updateOrCreate(['slug' => 'showcase-retired-equipment-trial'], [
            'name' => 'Showcase retired equipment trial', 'is_active' => false,
            'created_at' => $removedAt->subDays(7), 'updated_at' => $removedAt, 'deleted_at' => $removedAt,
        ]);
        $this->audit($name, 'category.created', 'categories', $retired->id, $admin->id, $retired->created_at, []);
        $this->audit($name, 'category.deleted', 'categories', $retired->id, $admin->id, $removedAt, []);

        Booking::on($name)->where('reference', 'like', 'SC-BK-%')->orderBy('id')->chunkById(400, function ($bookings) use ($name, $admin): void {
            foreach ($bookings as $booking) {
                $request = $booking->cancellation_request;
                if ($request && isset($request['requested_at'])) {
                    $this->audit($name, 'customer.booking.request_cancellation', 'bookings', $booking->id,
                        $booking->customer_id, $request['requested_at'], []);
                    if (($request['state'] ?? null) === 'rejected') {
                        $this->audit($name, 'admin.booking.cancellation_rejected', 'bookings', $booking->id,
                            $admin->id, $request['decided_at'], ['before' => 'pending', 'after' => 'rejected']);
                    }
                }
                if ($booking->cancelled_at !== null) {
                    $isAdmin = (int) $booking->cancelled_by_user_id === (int) $admin->id;
                    $this->audit($name, $isAdmin ? 'admin.booking.cancelled' : 'customer.booking.withdraw',
                        'bookings', $booking->id, $booking->cancelled_by_user_id, $booking->cancelled_at,
                        $isAdmin ? ['before' => 'confirmed', 'after' => 'cancelled'] : []);
                }
                if ($booking->completed_at !== null) {
                    MarketplaceActivityEvent::on($name)->updateOrCreate(
                        ['creation_key' => $booking->reference.'-completed'],
                        ['event_type' => 'customer.booking.complete', 'actor_id' => $booking->customer_id,
                            'subject_type' => 'bookings', 'subject_id' => $booking->id,
                            'occurred_at' => $booking->completed_at, 'metadata' => ['status' => 'completed']],
                    );
                }
            }
        });

        $bookingIds = fn () => Booking::on($name)->where('reference', 'like', 'SC-BK-%')->select('id');
        Review::on($name)->whereIn('booking_id', $bookingIds())->with('booking')->chunkById(400, function ($reviews) use ($name): void {
            foreach ($reviews as $review) {
                $this->audit($name, 'customer.review.submitted', 'reviews', $review->id,
                    $review->booking->customer_id, $review->created_at, []);
                if ($review->moderated_at !== null) {
                    $this->audit($name, 'review.status_changed', 'reviews', $review->id, $review->moderated_by_user_id,
                        $review->moderated_at, ['before' => $review->status === 'published' ? 'hidden' : 'published', 'after' => $review->status]);
                }
            }
        });
        BookingDelivery::on($name)->whereIn('booking_id', $bookingIds())->whereNotNull('reviewed_at')
            ->chunkById(400, function ($deliveries) use ($name): void {
                foreach ($deliveries as $delivery) {
                    $this->audit($name, 'customer.delivery.reviewed', 'bookings', $delivery->booking_id,
                        $delivery->reviewed_by_user_id, $delivery->reviewed_at,
                        ['delivery_id' => $delivery->id, 'decision' => $delivery->review_state], (string) $delivery->id);
                }
            });
        ProjectAsset::on($name)->whereIn('shared_booking_id', $bookingIds())->with(['project', 'sharedBooking.providerProfile'])
            ->chunkById(400, function ($assets) use ($name, $anchor): void {
                foreach ($assets as $asset) {
                    $this->audit($name, 'customer.project_asset.shared', 'project_assets', $asset->id,
                        $asset->project->customer_id, $asset->shared_at, []);
                    $at = $asset->shared_at->toImmutable()->addHour();
                    if ($at <= $anchor) {
                        $this->audit($name, 'customer.project_asset.downloaded', 'project_assets', $asset->id, $asset->project->customer_id, $at, []);
                        $this->audit($name, 'provider.project_asset.downloaded', 'project_assets', $asset->id, $asset->sharedBooking->providerProfile->user_id, $at, []);
                        $unsharedAt = $at->addHour();
                        if ($unsharedAt <= $anchor && crc32($asset->sharedBooking->reference) % 7 === 0) {
                            $this->audit($name, 'customer.project_asset.unshared', 'project_assets', $asset->id,
                                $asset->project->customer_id, $unsharedAt, []);
                            $asset->forceFill(['shared_booking_id' => null, 'shared_at' => null, 'updated_at' => $unsharedAt])->save();
                        }
                    }
                }
            });
        BookingMessage::on($name)->whereIn('booking_id', $bookingIds())->whereNotNull('attachment_storage_key')
            ->with('booking')->chunkById(400, function ($messages) use ($name, $anchor): void {
                foreach ($messages as $message) {
                    $at = $message->created_at->toImmutable()->addMinutes(40);
                    if ($at <= $anchor) {
                        $this->audit($name, 'customer.booking_message.attachment_accessed', 'booking_messages',
                            $message->id, $message->booking->customer_id, $at, []);
                    }
                }
            });
        BookingDelivery::on($name)->whereIn('booking_id', $bookingIds())->where('source_type', 'upload')
            ->with('booking')->chunkById(400, function ($deliveries) use ($name, $anchor): void {
                foreach ($deliveries as $delivery) {
                    $at = $delivery->delivered_at->toImmutable()->addHours(2);
                    if ($at <= $anchor) {
                        $this->audit($name, 'customer.booking_delivery.file_accessed', 'booking_deliveries',
                            $delivery->id, $delivery->booking->customer_id, $at, []);
                    }
                }
            });
    }

    private function privacyRequests(string $name, CarbonImmutable $anchor, int $admin, $customers): void
    {
        $eligible = $customers->filter(fn ($customer) => $customer->created_at < $anchor->subDays(10))->take(24);
        foreach ($eligible->values() as $index => $customer) {
            $kind = $index % 2 === 0 ? 'export' : 'deletion';
            $requested = $anchor->subDays(2 + $index % 6);
            $state = match ($index % 5) {
                0 => 'pending',
                1, 2 => 'rejected',
                default => $kind === 'export' ? 'approved' : 'acknowledged',
            };
            $decided = $requested->addHours(6);
            $id = '01'.strtoupper(substr(hash('sha256', $customer->email.'|'.$kind), 0, 24));
            $requests = $customer->privacy_requests ?? [];
            $requests[$kind] = ['id' => $id, 'status' => $state, 'requested_at' => $requested->toIso8601String()];
            if ($state !== 'pending') {
                $requests[$kind]['decided_at'] = $decided->toIso8601String();
            }
            if ($state === 'approved') {
                $requests[$kind]['expires_at'] = $decided->addDay()->toIso8601String();
            }
            $customer->forceFill(['privacy_requests' => $requests, 'updated_at' => $state === 'pending' ? $requested : $decided])->save();
            $this->audit($name, 'customer.privacy.'.$kind.'.requested', 'users', $customer->id, $customer->id, $requested, []);
            if ($state !== 'pending') {
                $this->audit($name, 'admin.customer_privacy.'.$kind.'.decided', 'users', $customer->id, $admin, $decided,
                    ['request_id' => $id, 'status' => $state]);
            }
            if ($state === 'approved') {
                $this->audit($name, 'customer.privacy.export.accessed', 'users', $customer->id, $customer->id, $decided->addHour(), []);
            }
        }
    }

    private function audit(string $name, string $event, string $entity, int $id, int $actor, mixed $at, array $metadata, string $suffix = ''): void
    {
        MarketplaceActivityEvent::on($name)->updateOrCreate(
            ['creation_key' => 'sc-audit-'.substr(hash('sha256', "$event|$entity|$id|$suffix"), 0, 40)],
            ['event_type' => $event, 'actor_id' => $actor, 'subject_type' => $entity, 'subject_id' => $id,
                'occurred_at' => $at, 'metadata' => $metadata],
        );
    }

    public static function visitDate(CarbonImmutable $anchor, int $number, int $count): CarbonImmutable
    {
        $percent = intdiv(($number - 1) * 100, $count);
        $days = match (true) {
            $percent < 10 => 1 + $number % 7,
            $percent < 30 => 8 + $number % 23,
            $percent < 51 => 31 + $number % 60,
            $percent < 70 => 91 + $number % 90,
            default => 181 + ($number * 41) % 2740,
        };

        return $anchor->subDays($days)->setTime(6 + $number % 17, ($number * 11) % 60, $number % 60);
    }

    private function visits(Connection $connection, CarbonImmutable $anchor, $customers): void
    {
        $name = $connection->getName();
        $catalog = self::publishedCatalog($connection);
        $typeMap = ['spaces' => 'space_id', 'services' => 'service_id', 'packages' => 'package_id'];

        for ($offset = 1; $offset <= self::VISITS; $offset += 500) {
            $end = min(self::VISITS, $offset + 499);
            $key = fn (int $number) => sprintf('sc-showcase-visit-%06d', $number);
            $existing = PageVisit::on($name)->whereBetween('analytics_session_id', [$key($offset), $key($end)])
                ->pluck('analytics_session_id')->flip();
            $rows = [];
            for ($number = $offset; $number <= $end; $number++) {
                if ($existing->has($key($number))) {
                    continue;
                }
                $date = self::visitDate($anchor, $number, self::VISITS);
                $customer = $number % 3 === 0 ? $customers[$number % $customers->count()] : null;
                $type = array_keys($typeMap)[$number % 3];
                $listings = $catalog->get($type);
                $listing = $listings->isNotEmpty() ? $listings[($number * 13) % $listings->count()] : null;
                $listing = $listing && $listing->created_at <= $date && $number % 5 !== 0 ? $listing : null;
                $row = [
                    'analytics_session_id' => $key($number), 'visited_at' => $date,
                    'user_id' => $customer && $customer->created_at <= $date ? $customer->id : null,
                    'page_path' => $listing ? '/?'.http_build_query(['type' => $type, 'q' => $listing->title]) : '/',
                    'route_name' => $listing ? 'customer.search' : 'customer.home',
                    'provider_profile_id' => $listing?->provider_profile_id,
                    'space_id' => null, 'service_id' => null, 'package_id' => null,
                    'device_type' => ['mobile', 'mobile', 'desktop', 'tablet'][$number % 4],
                    'utm_source' => $number % 5 === 0 ? 'showcase-newsletter' : null,
                    'utm_medium' => $number % 5 === 0 ? 'email' : null,
                ];
                if ($listing) {
                    $row[$typeMap[$type]] = $listing->id;
                }
                $rows[] = $row;
            }
            if ($rows !== []) {
                PageVisit::on($name)->insert($rows);
            }
        }
    }
}
