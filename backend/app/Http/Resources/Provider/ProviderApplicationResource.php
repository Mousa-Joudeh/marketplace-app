<?php

namespace App\Http\Resources\Provider;

use App\Services\Provider\ProviderEvidence;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class ProviderApplicationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $admin = $request->routeIs('admin.providers.application.show');
        $files = $this->resource->evidenceFiles();
        $missing = $this->resource->missingApplicationFields();
        $required = $this->resource->requiredDocuments();
        $verified = $this->resource->user?->hasVerifiedEmail() ?? false;
        $evidence = app(ProviderEvidence::class);
        $documents = [];
        foreach ($files as $type => $file) {
            $documents[] = $evidence->documentSummary($type, $file);
        }

        $data = [
            'provider_type' => $this->provider_type,
            'legal_name' => $this->legal_name,
            'business_legal_name' => $this->business_legal_name,
            'business_registration_number' => $this->business_registration_number,
            'business_authority_basis' => $this->resource->businessAuthorityBasis(),
            'approval_status' => $this->approval_status,
            'email_verified' => $verified,
            'application_revision' => $this->application_revision,
            'submitted_at' => $this->submitted_at?->toISOString(),
            'reviewed_at' => $this->reviewed_at?->toISOString(),
            'required_documents' => $required,
            'documents' => $documents,
            'missing_fields' => $missing,
        ];

        if ($admin) {
            return $data + ['decision_reason' => $this->resource->applicationDecisionReason()];
        }

        $actions = $verified ? [] : ['resend_verification'];
        if ($verified && $this->resource->applicationIsEditable()) {
            $actions = ['edit', 'upload_document'];
            if ($files !== []) {
                $actions[] = 'delete_document';
            }
            if ($missing === [] && array_diff($required, array_keys($files)) === []) {
                $actions[] = 'submit';
            }
        }

        return $data + [
            'rejection_reason' => $this->approval_status === 'rejected' ? $this->resource->applicationDecisionReason() : null,
            'allowed_actions' => $actions,
        ];
    }
}
