import { createElement, Fragment } from "react";
import { Outlet, replace, useLoaderData, useLocation, useNavigation, useRevalidator } from "react-router";
import { useTranslation } from "react-i18next";
import { request as apiRequest } from "../../../services/api/client.js";

export const customerLoginPath = "/auth/login";

export async function loadCustomerAccess({ request }) {
	try {
		const identity = await apiRequest("/api/user", { signal: request.signal });
		if (!Number.isSafeInteger(identity?.id) || identity.id < 1 || !identity.role || !identity.status) {
			return { access: "unavailable" };
		}
		return { access: identity.role === "customer" && identity.status === "active" ? "allowed" : "denied" };
	} catch (error) {
		if (request.signal.aborted) {
			throw error;
		}
		if (error.status === 401) {
			return replace(customerLoginPath);
		}
		return { access: error.status === 403 ? "denied" : "unavailable" };
	}
}

export function RequireCustomer() {
	const { access } = useLoaderData();
	const { revalidate, state } = useRevalidator();
	const { pathname } = useLocation();
	const navigation = useNavigation();
	const { t } = useTranslation();

	if (state !== "idle" || navigation.location?.pathname === pathname) {
		return createElement("p", { role: "status" }, t("customerRoute.checkingSession"));
	}
	if (access === "allowed") {
		return createElement(Outlet);
	}
	if (access === "denied") {
		return createElement("p", { role: "alert" }, t("customerRoute.accessDenied"));
	}
	return createElement(
		Fragment,
		null,
		createElement("p", { role: "alert" }, t("customerRoute.sessionUnavailable")),
		createElement("button", { type: "button", onClick: revalidate }, t("customerRoute.retry")),
	);
}
