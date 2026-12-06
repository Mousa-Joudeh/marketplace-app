import { Navigate } from "react-router";
import { ProviderAuthLayout } from "@/layouts/provider/provider-auth-layout.jsx";

function ProviderRoutePending() {
	return (
		<p
			role="status"
			className="text-muted-foreground p-6 text-sm"
		>
			Loading Provider workspace…
		</p>
	);
}

export const providerRoutes = [
	{
		path: "/provider",
		Component: ProviderAuthLayout,
		HydrateFallback: ProviderRoutePending,
		children: [
			{
				index: true,
				element: (
					<Navigate
						replace
						to="/provider/onboarding"
					/>
				),
			},
			{ path: "sign-in", lazy: () => import("@/pages/provider/provider-sign-in-page.jsx") },
			{ path: "register", lazy: () => import("@/pages/provider/provider-register-page.jsx") },
			{ path: "mfa", lazy: () => import("@/pages/provider/provider-mfa-page.jsx") },
			{ path: "forgot-password", lazy: () => import("@/pages/provider/provider-forgot-password-page.jsx") },
			{ path: "reset-password", lazy: () => import("@/pages/provider/provider-reset-password-page.jsx") },
			{ path: "verify-email", lazy: () => import("@/pages/provider/provider-verification-page.jsx") },
			{ path: "onboarding", lazy: () => import("@/pages/provider/provider-onboarding-page.jsx") },
		],
	},
	{
		path: "/email/verify/:id/:hash",
		element: (
			<Navigate
				replace
				to="/provider/verify-email"
			/>
		),
	},
];
