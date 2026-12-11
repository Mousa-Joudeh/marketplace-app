<?php

namespace App\Http\Controllers\Customer;

use App\Http\Resources\Customer\BookingResource;
use App\Models\Booking;
use App\Models\MarketplaceActivityEvent;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class BookingController
{
    private const STATUSES = ['pending', 'confirmed', 'cancelled', 'rejected', 'completed'];

    public function index(Request $request): JsonResponse
    {
        $filters = self::filters($request, [
            'status' => ['sometimes', Rule::in(self::STATUSES)],
            'search' => ['sometimes', 'string', 'min:1', 'max:64'],
            'project_id' => ['sometimes', 'integer', 'min:1'],
            'sort' => ['sometimes', Rule::in(['newest', 'oldest'])],
        ]);
        $customer = $request->user();
        $query = $customer->bookings()->with([
            'providerProfile:id,slug,display_name',
            'project' => fn ($project) => $project->where('customer_id', $customer->id)->select('id'),
        ]);
        if (isset($filters['status'])) {
            $query->where('status', $filters['status']);
        }
        if (isset($filters['search'])) {
            $query->whereLike('reference', '%'.addcslashes($filters['search'], '\\%_').'%');
        }
        if (isset($filters['project_id'])) {
            $project = $customer->projects()->findOrFail($filters['project_id'], ['id']);
            $query->where('project_id', $project->id);
        }
        $direction = ($filters['sort'] ?? 'newest') === 'oldest' ? 'asc' : 'desc';
        $page = $query->orderBy('created_at', $direction)->orderBy('id', $direction)
            ->paginate($filters['per_page'] ?? 20)->withQueryString();

        return BookingResource::collection($page)->response()->header('Cache-Control', 'private, no-store');
    }

    public function show(Request $request, string $booking): JsonResponse
    {
        $record = self::owned($request, $booking)->load([
            'providerProfile:id,slug,display_name',
            'project' => fn ($project) => $project->where('customer_id', $request->user()->id)->select('id'),
        ]);

        return (new BookingResource($record))->response()->header('Cache-Control', 'private, no-store');
    }

    public function items(Request $request, string $booking): JsonResponse
    {
        $filters = self::filters($request);
        $items = self::owned($request, $booking)->items()->orderBy('id')
            ->paginate($filters['per_page'] ?? 20)->withQueryString()
            ->through(fn ($item) => $item->only([
                'id', 'parent_booking_item_id', 'item_role', 'title_snapshot', 'quantity', 'unit_price',
                'pricing_unit_snapshot', 'billable_minutes', 'line_total_amount', 'starts_at', 'ends_at',
            ]));

        return self::privateJson($items);
    }

    public function payments(Request $request, string $booking): JsonResponse
    {
        $filters = self::filters($request, [
            'type' => ['sometimes', Rule::in(['charge', 'refund'])],
        ]);
        $query = self::owned($request, $booking)->payments();
        if (isset($filters['type'])) {
            $query->where('transaction_type', $filters['type']);
        }
        $page = $query->orderByDesc('created_at')->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 20)->withQueryString()
            ->through(fn ($payment) => $payment->only([
                'id', 'reference', 'method', 'status', 'currency', 'amount',
                'transaction_type', 'parent_payment_id', 'paid_at', 'processed_at', 'created_at',
            ]));

        return self::privateJson($page);
    }

    public static function lockCustomer(Request $request): User
    {
        return User::query()->where('role', 'customer')->where('status', 'active')
            ->lockForUpdate()->findOrFail($request->user()->id);
    }

    public static function owned(Request $request, string $id, bool $lock = false): Booking
    {
        $query = $request->user()->bookings();
        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->findOrFail($id);
    }

    public static function filters(Request $request, array $rules = []): array
    {
        $rules += [
            'page' => ['sometimes', 'integer', 'between:1,1000'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
        ];

        return self::validateFields($request->query(), $rules);
    }

    public static function validateFields(array $input, array $rules): array
    {
        if (array_diff(array_keys($input), array_keys($rules))) {
            throw ValidationException::withMessages(['request' => 'The request contains unsupported fields.']);
        }

        return validator($input, $rules)->validate();
    }

    public static function privateJson(mixed $data, int $status = 200): JsonResponse
    {
        return response()->json($data, $status, ['Cache-Control' => 'private, no-store']);
    }

    public static function auditDownload(string $event, Model $subject, Request $request): void
    {
        (new MarketplaceActivityEvent)->forceFill([
            'event_type' => $event,
            'actor_id' => $request->user()->id,
            'subject_type' => $subject->getTable(),
            'subject_id' => $subject->getKey(),
            'occurred_at' => CarbonImmutable::now('UTC')->format('Y-m-d H:i:s.u'),
            'metadata' => [],
        ])->saveOrFail();
    }
}
