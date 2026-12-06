import { Navigate } from "react-router";
import { ProviderAuthLayout } from "@/layouts/provider/provider-auth-layout.jsx";
import { RequireOperationalProvider } from "./guards/require-operational-provider.jsx";

const catalogSections = [
	["spaces", "Spaces", "Space"],
	["services", "Services", "Service"],
	["equipment", "Equipment", "Equipment"],
	["packages", "Packages", "Package"],
];

const catalogRoutes = catalogSections.flatMap(([catalogType, label, singular]) => {
	const path = "catalog/" + catalogType;
	return [
		{
			path,
			handle: { providerLabel: label, catalogType },
			lazy: () => import("@/pages/provider/provider-catalog-list-page.jsx"),
		},
		...[
			["new", "/new", "New " + singular],
			["detail", "/:id", singular + " details"],
			["edit", "/:id/edit", "Edit " + singular],
		].map(([catalogMode, suffix, providerLabel]) => ({
			path: path + suffix,
			handle: { providerLabel, catalogType, catalogMode },
			lazy: () => import("@/pages/provider/provider-catalog-item-page.jsx"),
		})),
	];
});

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
						to="/provider/overview"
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
			{ path: "onboarding/security", lazy: () => import("@/pages/provider/provider-security-page.jsx") },
		],
	},
	{
		path: "/provider",
		HydrateFallback: ProviderRoutePending,
		Component: RequireOperationalProvider,
		children: [
			{
				lazy: () => import("@/layouts/provider/provider-layout.jsx"),
				children: [
					{
						path: "overview",
						handle: { providerLabel: "Overview" },
						lazy: () => import("@/pages/provider/provider-overview-page.jsx"),
					},
					{
						path: "analytics",
						handle: { providerLabel: "Analytics" },
						lazy: () => import("@/pages/provider/provider-analytics-page.jsx"),
					},
					{
						path: "finance",
						handle: { providerLabel: "Finance" },
						lazy: () => import("@/pages/provider/provider-finance-page.jsx"),
					},
					{
						path: "reviews",
						handle: { providerLabel: "Reviews" },
						lazy: () => import("@/pages/provider/provider-reviews-page.jsx"),
					},
					{
						path: "ai",
						handle: { providerLabel: "AI Assistant" },
						lazy: () => import("@/pages/provider/provider-ai-page.jsx"),
					},
					{
						path: "activity",
						handle: { providerLabel: "Activity" },
						lazy: () => import("@/pages/provider/provider-activity-page.jsx"),
					},
					{
						path: "profile",
						handle: { providerLabel: "Business Profile" },
						lazy: () => import("@/pages/provider/provider-profile-page.jsx"),
					},
					{
						path: "portfolio",
						handle: { providerLabel: "Portfolio" },
						lazy: () => import("@/pages/provider/provider-portfolio-page.jsx"),
					},
					...catalogRoutes,
					{
						path: "bookings",
						handle: { providerLabel: "Bookings" },
						lazy: () => import("@/pages/provider/provider-bookings-page.jsx"),
					},
					...[
						["", "Booking", "details"],
						["/messages", "Booking messages", "messages"],
						["/deliveries", "Booking deliveries", "deliveries"],
					].map(([suffix, providerLabel, bookingTab]) => ({
						path: "bookings/:bookingId" + suffix,
						handle: { providerLabel, bookingTab },
						lazy: () => import("@/pages/provider/provider-booking-detail-page.jsx"),
					})),
					{
						path: "availability",
						handle: { providerLabel: "Availability" },
						lazy: () => import("@/pages/provider/provider-availability-page.jsx"),
					},
					{
						path: "account/security",
						handle: { providerLabel: "Account Security" },
						lazy: () => import("@/pages/provider/provider-security-page.jsx"),
					},
				],
			},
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
