<?php

namespace App\Http\Controllers\Auth;

use App\Http\Responses\PasswordResetLinkRequestResponse;
use App\Jobs\IssuePasswordReset;
use Illuminate\Http\Request;
use Illuminate\Queue\DatabaseQueue;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

final class PasswordResetLinkController
{
    public function __invoke(Request $request, PasswordResetLinkRequestResponse $response): Response
    {
        $input = $request->validate(['email' => ['bail', 'required', 'string', 'max:255', 'email']]);
        try {
            $queue = Queue::connection('database');
            abort_unless($queue instanceof DatabaseQueue, 503, 'Password recovery is temporarily unavailable.');
            $job = new IssuePasswordReset(Str::lower($input['email']));
            $queue->getDatabase()->transaction(fn () => $queue->push($job->beforeCommit()));
        } catch (Throwable $error) {
            Log::warning('Password reset request could not be queued.', ['exception_type' => $error::class]);
            abort(503, 'Password recovery is temporarily unavailable.');
        }

        return $response->toResponse($request)->header('Cache-Control', 'no-store');
    }
}
