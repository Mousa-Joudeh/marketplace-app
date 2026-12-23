<?php

namespace App\Http\Controllers\Admin;

use App\Actions\Booking\TransitionBooking;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\CancelBookingRequest;
use App\Http\Requests\Admin\ListBookingsRequest;
use App\Http\Requests\Admin\ShowAdminRecordRequest;
use App\Models\Booking;
use App\Services\Admin\AdminNavigation;
use App\Services\Admin\BookingCreationWindow;
use App\Services\Admin\BookingPerformanceQuery;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Arr;

class BookingController extends Controller
{
    private const LIST_FIELDS = [
        'id', 'reference', 'status', 'customer_id', 'provider_profile_id',
        'starts_at', 'ends_at', 'total_amount', 'currency', 'created_at', 'cancellation_request',
    ];

    private const PARTICIPANTS = ['customer:id,name', 'providerProfile:id,display_name'];

    public function cancellation(CancelBookingRequest $request, TransitionBooking $action, string $booking): JsonResponse
    {
        $record = $action->decideCancellation($request->user(), $booking,
            $request->validated('decision') === 'approve', $request->validated('reason'), $request->validated('request_id'));

        return response()->json(['data' => $this->projectCancellation($record)->only(['id', 'status', 'cancelled_at', 'cancellation_request'])]);
    }

    public function index(ListBookingsRequest $request, BookingPerformanceQuery $performance): JsonResponse
    {
        $filters = $request->validated();
        $query = Booking::query()->with(self::PARTICIPANTS);

        if (isset($filters['search'])) {
            $pattern = '%'.strtr($filters['search'], ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->whereRaw("reference LIKE ? ESCAPE '!'", [$pattern]);
        }

        if (isset($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (isset($filters['cancellation_state'])) {
            $query->where('cancellation_request->state', $filters['cancellation_state']);
        }

        if (isset($filters['provider_id'])) {
            $query->where('provider_profile_id', $filters['provider_id']);
        }

        if (isset($filters['date_from'])) {
            $start = CarbonImmutable::parse($filters['date_from'], 'Asia/Amman')->utc();
            $query->where('starts_at', '>=', $start);
        }

        if (isset($filters['date_to'])) {
            $end = CarbonImmutable::parse($filters['date_to'], 'Asia/Amman')->addDay()->utc();
            $query->where('starts_at', '<', $end);
        }

        if (isset($filters['created_from'], $filters['created_before'])) {
            (new BookingCreationWindow(
                CarbonImmutable::parse($filters['created_from']),
                CarbonImmutable::parse($filters['created_before']),
            ))->apply($query);
        }

        if (isset($filters['pending_scope'], $filters['pending_as_of'])) {
            $performance->pendingInScope($query, $filters['pending_scope'], CarbonImmutable::parse($filters['pending_as_of']));
        }

        $bookings = $query->orderByDesc('created_at')->orderByDesc('id')
            ->paginate(15, self::LIST_FIELDS)
            ->appends($filters)->through($this->projectCancellation(...));

        return response()->json($bookings);
    }

    public function show(ShowAdminRecordRequest $request, string $booking): JsonResponse
    {
        if ($request->isPreview()) {
            $record = Booking::query()->with(['customer:id', 'providerProfile:id,display_name'])->findOrFail($booking, [
                'id', 'reference', 'status', 'starts_at', 'ends_at', 'customer_id', 'provider_profile_id',
            ]);
            $provider = $record->providerProfile;
            $customer = $record->customer;

            return response()->json(['data' => [
                ...AdminNavigation::related('bookings', $record, $record->reference),
                ...$record->only(['status', 'starts_at', 'ends_at']),
                'related' => [
                    'customer' => $customer ? AdminNavigation::related('users', $customer, 'Customer account') : null,
                    'provider' => $provider ? AdminNavigation::related('providers', $provider, $provider->display_name) : null,
                ],
            ]])->header('Cache-Control', 'private, no-store');
        }

        $record = Booking::query()->with([
            ...self::PARTICIPANTS,
            'items' => fn (HasMany $items) => $items->select([
                'id', 'booking_id', 'space_id', 'service_id', 'package_id', 'equipment_id', 'parent_booking_item_id',
                'item_role', 'title_snapshot', 'quantity', 'unit_price', 'pricing_unit_snapshot',
                'billable_minutes', 'line_total_amount', 'starts_at', 'ends_at',
            ])->orderBy('id'),
            'payments' => fn (HasMany $payments) => $payments->select([
                'id', 'booking_id', 'reference', 'method', 'status', 'transaction_type',
                'parent_payment_id', 'amount', 'currency', 'paid_at', 'processed_at', 'created_at',
            ])->orderBy('id'),
        ])->findOrFail($booking, [
            ...self::LIST_FIELDS,
            'agreed_scope', 'address', 'participant_count', 'subtotal_amount', 'discount_amount',
            'delivery_due_at', 'payment_due_at', 'confirmed_at', 'completed_at', 'cancelled_at',
            'rejected_at', 'updated_at',
        ]);

        return response()->json(['data' => $this->projectCancellation($record)]);
    }

    private function projectCancellation(Booking $booking): Booking
    {
        if ($booking->cancellation_request !== null) {
            $booking->cancellation_request = Arr::only($booking->cancellation_request, [
                'id', 'state', 'source', 'requested_at', 'decided_at',
            ]);
        }

        return $booking;
    }
}
