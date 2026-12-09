import { createElement, Suspense } from "react";
import { Outlet, useNavigation } from "react-router";
import { useTranslation } from "react-i18next";
import { customerResetPath } from "../../features/auth/customer-reset-link.js";
import { customerLoginPath, loadCustomerAccess, RequireCustomer } from "./guards/require-customer.jsx";

function customerScopeMessage(role, english, arabic) {
	return createElement(
		"p",
		{ role },
		createElement("span", { lang: "en", dir: "ltr" }, english),
		" / ",
		createElement("span", { lang: "ar", dir: "rtl" }, arabic),
	);
}

function CustomerScopePending() {
	return customerScopeMessage("status", "Loading customer area…", "جارٍ تحميل منطقة العملاء…");
}

function CustomerScopeError() {
	return customerScopeMessage("alert", "The customer area could not be loaded.", "تعذّر تحميل منطقة العملاء.");
}

function CustomerPagePending() {
	const { t } = useTranslation();
	return createElement("p", { role: "status" }, t("customerRoute.loading"));
}

function CustomerContent() {
	const navigation = useNavigation();
	if (navigation.state !== "idle") {
		return createElement(CustomerPagePending);
	}
	return createElement(Suspense, { fallback: createElement(CustomerPagePending) }, createElement(Outlet));
}

function CustomerRouteError() {
	const { t } = useTranslation();
	return createElement("p", { role: "alert" }, t("customerRoute.error"));
}

export const customerRoutes = {
	id: "customer",
	HydrateFallback: CustomerScopePending,
	ErrorBoundary: CustomerScopeError,
	lazy: async () => {
		const { CustomerLocaleProvider } = await import("../providers/customer-locale-provider.jsx");
		return {
			Component: function CustomerScope() {
				return createElement(CustomerLocaleProvider, null, createElement(Outlet));
			},
		};
	},
	children: [
		{
			Component: CustomerContent,
			HydrateFallback: CustomerPagePending,
			ErrorBoundary: CustomerRouteError,
			children: [
				{ index: true, lazy: () => import("../../pages/customer/customer-home.jsx") },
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
