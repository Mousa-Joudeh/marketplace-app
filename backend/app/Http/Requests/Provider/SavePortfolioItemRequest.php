<?php

namespace App\Http\Requests\Provider;

use App\Services\Provider\ProviderImageStorage;
use App\Services\Provider\ProviderPortfolio;
use App\Services\Provider\ProviderProfileSummary;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

final class SavePortfolioItemRequest extends FormRequest
{
    public function rules(): array
    {
        $create = $this->routeIs('provider.profile.portfolio.store');

        return [
            'title' => [...($create ? [] : ['sometimes']), 'required', 'string', 'max:255'],
            'media_type' => [...($create ? [] : ['sometimes']), 'required', 'string', 'in:image,video'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'sort_order' => ['sometimes', 'required', 'integer', 'between:0,10000'],
            'is_featured' => ['sometimes', 'required', 'boolean'],
            'image' => ['sometimes', 'required', 'file', 'max:'.ProviderImageStorage::MAX_KIB],
            'video_url' => ['sometimes', 'required', 'string', 'max:512'],
            '_method' => ['sometimes', 'required', 'in:PATCH'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator): void {
            $data = $validator->getData();
            if (array_diff_key($data, $this->rules()) !== []) {
                $validator->errors()->add('request', 'The request contains unsupported fields.');
            }
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            foreach (['title', 'description'] as $field) {
                if (isset($data[$field]) && ProviderProfileSummary::publicText($data[$field]) === null) {
                    $validator->errors()->add($field, 'Remove direct contact details from this public field.');
                }
            }

            $type = $data['media_type'] ?? null;
            $image = isset($data['image']);
            $video = isset($data['video_url']);
            if (($image && $video) || ($type === 'image' && $video) || ($type === 'video' && $image)) {
                $validator->errors()->add('media_type', 'Supply only media matching the portfolio item type.');
            } elseif ($this->routeIs('provider.profile.portfolio.store') && ! ($image || $video)) {
                $validator->errors()->add($type === 'image' ? 'image' : 'video_url', 'Media is required for a new portfolio item.');
            }

            if ($video && ProviderPortfolio::canonicalVideo($data['video_url']) === null) {
                $validator->errors()->add('video_url', 'Use a supported YouTube or Vimeo video URL.');
            }
        }];
    }
}
