<?php

namespace App\Services\Provider;

use Closure;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ProviderCsvExport
{
    public function download(HasMany $bookings, string $filename, array $columns, Closure $row): StreamedResponse
    {
        $records = $bookings->limit(10001)->get(array_keys($columns));
        abort_if($records->count() > 10000, 422, 'The export exceeds 10,000 rows. Narrow the date range.');

        return response()->streamDownload(function () use ($records, $columns, $row): void {
            $stream = fopen('php://output', 'wb');
            try {
                fputcsv($stream, array_values($columns), escape: '');
                foreach ($records as $record) {
                    fputcsv($stream, array_map($this->safeCell(...), $row($record)), escape: '');
                }
            } finally {
                fclose($stream);
            }
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store']);
    }

    private function safeCell(mixed $value): mixed
    {
        if (is_string($value) && preg_match('/^(?:[\x00-\x20]*[=+@-]|[\t\r\n])/u', $value) === 1) {
            return "'".$value;
        }

        return $value;
    }
}
