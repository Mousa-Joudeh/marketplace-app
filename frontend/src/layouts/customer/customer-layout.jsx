import { createElement, Fragment, Suspense, useEffect, useRef } from "react";
import { Outlet, useLocation, useNavigation } from "react-router";
import { useTranslation } from "react-i18next";
import { CustomerLocaleProvider } from "../../app/providers/customer-locale-provider.jsx";
import { CustomerDesktopNavbar } from "./customer-desktop-navbar.jsx";

function CustomerPagePending() {
	const { t } = useTranslation();
	return createElement("p", { role: "status" }, t("customerRoute.loading"));
}

function CustomerRouteFocus({ main, previousPath }) {
	const { pathname, hash } = useLocation();

	useEffect(() => {
		const changed = previousPath.current !== pathname;
		previousPath.current = pathname;
		if (changed && !hash) {
			main.current?.focus({ preventScroll: true });
		}
	}, [hash, main, pathname, previousPath]);

	return null;
}

function CustomerContent({ main, previousPath }) {
	const { pathname } = useLocation();
	const navigation = useNavigation();
	const pending = navigation.state !== "idle";

	return createElement(
		Suspense,
		{ fallback: createElement(CustomerPagePending) },
		pending && navigation.location?.pathname !== pathname && createElement(CustomerPagePending),
		createElement(Outlet),
		!pending && createElement(CustomerRouteFocus, { main, previousPath }),
	);
}

export function CustomerLayout() {
	const { pathname } = useLocation();
	const main = useRef(null);
	const previousPath = useRef(pathname);

	return createElement(
		CustomerLocaleProvider,
		null,
		createElement(
			Fragment,
			null,
			pathname === "/" && createElement(CustomerDesktopNavbar),
			createElement(
				"main",
				{ id: "customer-main", ref: main, tabIndex: -1 },
				createElement(CustomerContent, { main, previousPath }),
			),
		),
	);
}
