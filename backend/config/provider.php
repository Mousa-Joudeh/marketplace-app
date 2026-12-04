<?php

return [
    'verification' => [
        'origin' => env('PROVIDER_VERIFICATION_ORIGIN', env('APP_URL', 'http://localhost')),
        'expires' => 60,
    ],
];
