import { createElement } from "react";
import { useTranslation } from "react-i18next";
import { providerRoute, catalogKinds, catalogPaths, providerDirectoryPaths } from "../../config/customer-catalog.js";
import { customerResetPath } from "../../features/auth/customer-reset-link.js";
import { customerLoginPath, loadCustomerAccess, RequireCustomer } from "./guards/require-customer.jsx";

function customerScopeMessage(role, english, arabic) {
	return createElement(
		"main",
		null,
		createElement(
			"p",
			{ role },
			createElement("span", { lang: "en", dir: "ltr" }, english),
			" / ",
			createElement("span", { lang: "ar", dir: "rtl" }, arabic),
		),
	);
}

function CustomerScopePending() {
	return customerScopeMessage("status", "Loading customer area…", "جارٍ تحميل منطقة العملاء…");
}

function CustomerScopeError() {
	return customerScopeMessage("alert", "The customer area could not be loaded.", "تعذّر تحميل منطقة العملاء.");
}

function CustomerRouteError() {
	const { t } = useTranslation();
	return createElement("p", { role: "alert" }, t("customerRoute.error"));
}

export const customerRoutes = {
	id: "customer",
	HydrateFallback: CustomerScopePending,
	ErrorBoundary: CustomerScopeError,
	lazy: async () => ({ Component: (await import("../../layouts/customer/customer-layout.jsx")).CustomerLayout }),
	children: [
		{
			ErrorBoundary: CustomerRouteError,
			children: [
				{ index: true, lazy: () => import("../../pages/customer/customer-home.jsx") },
				...["/about", "/how-it-works", "/help", "/terms", "/privacy"].map((path) => ({
					path,
					lazy: () => import("../../pages/customer/customer-info.jsx"),
				})),
				{ path: "/favorites", lazy: () => import("../../features/customer/favorites/favorites-page.jsx") },
				{ path: "/explore", lazy: () => import("../../features/customer/explore/explore-page.jsx") },
				{
					path: providerRoute,
					lazy: () => import("../../features/customer/provider-profile/provider-profile-page.jsx"),
				},
				...catalogKinds.map((kind) => ({
					path: catalogPaths[kind] + "/:slug",
					lazy: () => import("../../features/customer/listing-details/listing-details-page.jsx"),
				})),
				...catalogKinds.map((kind) => ({
					path: catalogPaths[kind],
					lazy: () => import("../../pages/customer/customer-catalog.jsx"),
				})),
				...Object.values(providerDirectoryPaths).map((path) => ({
					path,
					lazy: () => import("../../features/customer/directories/provider-directory-page.jsx"),
				})),
				{
					path: customerLoginPath,
					lazy: async () => ({
						Component: (await import("../../pages/customer/customer-route-status.jsx")).CustomerLoginEntry,
					}),
				},
				{
					path: customerResetPath,
					lazy: async () => ({
						Component: (await import("../../pages/customer/customer-route-status.jsx")).CustomerResetEntry,
					}),
				},
				{
					path: "/account",
					loader: loadCustomerAccess,
					Component: RequireCustomer,
					children: [
						{
							path: "settings",
							lazy: () => import("../../pages/customer/settings.jsx"),
						},
						{ path: "projects/:project?", lazy: () => import("../../pages/customer/projects.jsx") },
						{ path: "bookings/:booking?", lazy: () => import("../../pages/customer/bookings.jsx") },
						{
							index: true,
							lazy: async () => ({
								Component: (await import("../../pages/customer/customer-route-status.jsx"))
									.CustomerAccountEntry,
							}),
						},
					],
				},
			],
		},
	],
};
