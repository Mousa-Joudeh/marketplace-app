<?php

return [
    'verification' => [
        'origin' => env('PROVIDER_VERIFICATION_ORIGIN', env('APP_URL', 'http://localhost')),
        'customer_origin' => env('CUSTOMER_VERIFICATION_ORIGIN', env('APP_URL', 'http://localhost')),
        'expires' => 60,
    ],
    'password_reset' => [
        'destinations' => [
            'admin' => env('AUTH_RESET_ADMIN_URL'),
            'provider' => env('AUTH_RESET_PROVIDER_URL'),
            'customer' => env('AUTH_RESET_CUSTOMER_URL'),
        ],
    ],
    'evidence' => [
        'orphan_grace_seconds' => 86400,
    ],
];
