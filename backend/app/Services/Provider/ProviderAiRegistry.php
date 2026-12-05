<?php

namespace App\Services\Provider;

use App\Http\Requests\Provider\ProviderBookingRequest;
use Illuminate\Validation\Rule;

final class ProviderAiRegistry
{
    private const DEFINITIONS = [
        'listing-description' => ['Draft a listing description.', 'listing'],
        'package-creation' => ['Suggest a package from selected catalog components. Explain that compatibility requires separate validation.', 'components'],
        'business-performance' => ['Explain business trends and evidence gaps.', 'period'],
        'scheduling' => ['Suggest options using only the supplied available slots. Availability can change.', 'slots'],
        'demand-forecast' => ['Discuss the supplied projection of recorded bookings and its limitations. Do not forecast unmet market demand.', 'forecast'],
        'review-sentiment' => ['Describe the direction of rating-based sentiment and its sample limitations. Do not infer themes or quote review text.', 'reviews'],
        'customer-communication' => ['Draft a customer message using booking facts and the non-identifying brief. Use placeholders for names.', 'booking'],
        'marketing' => ['Draft marketing copy grounded in supplied catalog or profile facts.', 'marketing'],
        'business-recommendations' => ['Suggest practical actions for manual review using the supplied metrics and operational counts.', 'period'],
        'provider-profile' => ['Suggest profile improvements and draft relevant copy.', 'profile'],
        'business-data-question' => ['Answer the question from the supplied facts. Clearly indicate evidence gaps.', 'question'],
    ];

    public static function keys(): array
    {
        return array_keys(self::DEFINITIONS);
    }

    public function tools(): array
    {
        $tools = [];
        foreach (self::DEFINITIONS as $key => [$instruction]) {
            $rules = $this->rules($key);
            $tools[] = [
                'id' => $key,
                'description' => $instruction,
                'inputs' => array_values(array_filter(array_keys($rules), fn (string $field): bool => ! str_contains($field, '.'))),
                'max_text_length' => 2000,
            ];
        }

        return $tools;
    }

    public function instruction(string $tool): string
    {
        return self::DEFINITIONS[$tool][0];
    }

    public function evidenceType(string $tool): string
    {
        return self::DEFINITIONS[$tool][1];
    }

    public function rules(string $tool): array
    {
        $type = $this->evidenceType($tool);
        $listing = [
            'resource_type' => [$type === 'marketing' ? 'required_with:resource_id' : 'required', Rule::in(['spaces', 'services', 'packages'])],
            'resource_id' => [$type === 'marketing' ? 'required_with:resource_type' : 'required', 'integer', 'min:1'],
        ];
        $fields = match ($type) {
            'listing', 'marketing' => $listing,
            'components' => [
                'components' => ['required', 'array', 'list', 'min:1', 'max:8'],
                'components.*' => ['required', 'array:type,id'],
                'components.*.type' => ['required', Rule::in(['spaces', 'services', 'equipment'])],
                'components.*.id' => ['required', 'integer', 'min:1'],
            ],
            'period', 'reviews', 'question' => ProviderBookingRequest::dateRules(false),
            'slots' => [
                ...$listing,
                ...ProviderBookingRequest::dateRules(true),
                'unit' => ['required', Rule::in(['hourly', 'daily', 'fixed'])],
                'duration_minutes' => ['required_if:unit,hourly', 'prohibited_if:unit,daily', 'integer', 'between:30,1440', 'multiple_of:30'],
            ],
            'booking' => ['booking_id' => ['required', 'integer', 'min:1']],
            default => [],
        };

        return ['text' => [in_array($type, ['question', 'booking'], true) ? 'required' : 'sometimes', 'required', 'string', 'max:2000'], ...$fields];
    }
}
