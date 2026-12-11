<?php

namespace App\Http\Controllers\Customer;

use App\Http\Requests\Customer\ProjectRequest;
use App\Http\Resources\Customer\ProjectResource;
use App\Models\Project;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

final class ProjectController
{
    public function index(Request $request): JsonResponse
    {
        $filters = BookingController::filters($request, [
            'status' => ['sometimes', Rule::in(ProjectRequest::STATUSES)],
            'search' => ['sometimes', 'string', 'min:1', 'max:100'],
        ]);
        $query = $request->user()->projects();
        if (isset($filters['status'])) {
            $query->where('status', $filters['status']);
        }
        if (isset($filters['search'])) {
            $query->whereLike('title', '%'.addcslashes($filters['search'], '\\%_').'%');
        }

        return ProjectResource::collection($query->orderByDesc('updated_at')->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 20)->withQueryString())
            ->response()->header('Cache-Control', 'private, no-store');
    }

    public function templates(): JsonResponse
    {
        $templates = [];
        foreach (ProjectRequest::TEMPLATES as $id => $template) {
            $templates[] = ['id' => $id] + $template;
        }

        return BookingController::privateJson(['data' => $templates]);
    }

    public function show(Request $request, string $project): JsonResponse
    {
        return $this->response($this->owned($request, $project));
    }

    public function store(ProjectRequest $request): JsonResponse
    {
        $data = $request->safe()->except('template');
        if (($template = $request->validated('template')) !== null) {
            $defaults = ProjectRequest::TEMPLATES[$template];
            unset($defaults['name']);
            $data += $defaults;
        }
        $project = DB::transaction(fn () => BookingController::lockCustomer($request)->projects()
            ->forceCreate($data + ['status' => 'draft', 'planning_revision' => 0]), 3);

        return $this->response($project, 201);
    }

    public function update(ProjectRequest $request, string $project): JsonResponse
    {
        $updated = DB::transaction(function () use ($request, $project): Project {
            BookingController::lockCustomer($request);
            $record = $this->owned($request, $project, true);
            $fields = $request->validated();
            abort_if($record->status === 'archived' && $fields !== ['status' => 'archived'], 409, 'This project is archived.');
            $record->forceFill($fields)->saveOrFail();

            return $record;
        }, 3);

        return $this->response($updated);
    }

    public function planning(ProjectRequest $request, string $project): JsonResponse
    {
        $record = DB::transaction(function () use ($request, $project): Project {
            BookingController::lockCustomer($request);
            $record = $this->owned($request, $project, true);
            abort_if($record->status === 'archived' || $record->planning_revision !== (int) $request->validated('revision'),
                409, 'The project plan is archived or has changed.');
            $record->forceFill([
                'planning' => $request->safe()->only(['requirements', 'milestones']),
                'planning_revision' => $record->planning_revision + 1,
            ])->saveOrFail();

            return $record;
        }, 3);

        return $this->response($record);
    }

    public function duplicate(Request $request, string $project): JsonResponse
    {
        $fields = BookingController::validateFields($request->all(), [
            'title' => ['sometimes', 'required', 'string', 'max:255'],
        ]);
        $copy = DB::transaction(function () use ($request, $project, $fields): Project {
            $customer = BookingController::lockCustomer($request);
            $original = $this->owned($request, $project, true);
            $brief = $original->only($original->getFillable());

            return $customer->projects()->forceCreate($fields + $brief + ['status' => 'draft', 'planning_revision' => 0]);
        }, 3);

        return $this->response($copy, 201);
    }

    public function destroy(Request $request, string $project): Response
    {
        BookingController::validateFields($request->all(), []);
        DB::transaction(function () use ($request, $project): void {
            BookingController::lockCustomer($request);
            $record = $this->owned($request, $project, true);
            abort_unless($record->status === 'draft' && ! $record->bookings()->exists()
                && ! $record->assets()->withTrashed()->exists() && ! $record->aiSessions()->exists(),
                409, 'Only an unused draft can be deleted. Archive this project to retain its history.');
            $record->deleteOrFail();
        }, 3);

        return response()->noContent();
    }

    public function linkBooking(Request $request, string $project, string $booking): Response
    {
        return $this->changeBookingLink($request, $project, $booking, true);
    }

    public function unlinkBooking(Request $request, string $project, string $booking): Response
    {
        return $this->changeBookingLink($request, $project, $booking, false);
    }

    private function changeBookingLink(Request $request, string $project, string $booking, bool $link): Response
    {
        BookingController::validateFields($request->all(), []);
        DB::transaction(function () use ($request, $project, $booking, $link): void {
            BookingController::lockCustomer($request);
            $record = $this->owned($request, $project, true);
            $reservation = BookingController::owned($request, $booking, true);
            if ($link && (string) $reservation->project_id === (string) $record->id) {
                return;
            }
            if (! $link && $reservation->project_id === null) {
                return;
            }
            abort_if($record->status === 'archived', 409, 'This project is archived.');
            if ($link) {
                abort_unless($reservation->project_id === null, 409, 'This booking already belongs to a project.');
            } else {
                abort_unless((string) $reservation->project_id === (string) $record->id, 404);
                abort_if($reservation->sharedAssets()->withTrashed()->exists(), 409, 'This booking has linked project assets.');
            }
            $reservation->forceFill(['project_id' => $link ? $record->id : null])->saveOrFail();
        }, 3);

        return response()->noContent();
    }

    private function owned(Request $request, string $id, bool $lock = false): Project
    {
        $query = $request->user()->projects();
        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->findOrFail($id);
    }

    private function response(Project $project, int $status = 200): JsonResponse
    {
        return (new ProjectResource($project))->response()->setStatusCode($status)->header('Cache-Control', 'private, no-store');
    }
}
