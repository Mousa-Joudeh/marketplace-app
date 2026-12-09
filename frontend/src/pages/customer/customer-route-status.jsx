import { createElement, Fragment } from "react";
import { useTranslation } from "react-i18next";

function CustomerRouteStatus({ title, message }) {
	const { t } = useTranslation();
	return createElement(Fragment, null, createElement("h1", null, t(title)), createElement("p", null, t(message)));
}

export function CustomerLoginEntry() {
	return createElement(CustomerRouteStatus, {
		title: "customerRoute.login",
		message: "customerRoute.loginUnavailable",
	});
}

export function CustomerResetEntry() {
	return createElement(CustomerRouteStatus, {
		title: "customerRoute.reset",
		message: "customerRoute.resetUnavailable",
	});
}

export function CustomerAccountEntry() {
	return createElement(CustomerRouteStatus, {
		title: "customerRoute.account",
		message: "customerRoute.accountUnavailable",
	});
}
