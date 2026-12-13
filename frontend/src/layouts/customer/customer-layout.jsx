import "../../styles/customer-typography.css";
import { CustomerFooter } from "./customer-footer.jsx";
import { CustomerPublicScroll } from "./customer-public-scroll.jsx";
import { createElement, Suspense, useEffect, useRef, useSyncExternalStore } from "react";
import { Outlet, useLocation, useNavigation } from "react-router";
import { useTranslation } from "react-i18next";
import { CustomerLocaleProvider } from "../../app/providers/customer-locale-provider.jsx";
import { CustomerSearchProvider } from "../../features/customer/search/customer-search-provider.jsx";
import { CustomerDesktopNavbar } from "./customer-desktop-navbar.jsx";
import { CustomerMobileNavbar } from "./customer-mobile-navbar.jsx";

const mobileNavQuery = "(width <= 820px)";

function subscribeToMobileNav(onChange) {
	const query = window.matchMedia(mobileNavQuery);
	query.addEventListener("change", onChange);
	return () => query.removeEventListener("change", onChange);
}

function isMobileViewport() {
	return window.matchMedia(mobileNavQuery).matches;
}

function isMobileServerViewport() {
	return false;
}

function CustomerNavigation() {
	const isMobile = useSyncExternalStore(subscribeToMobileNav, isMobileViewport, isMobileServerViewport);
	return createElement(isMobile ? CustomerMobileNavbar : CustomerDesktopNavbar);
}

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
			CustomerSearchProvider,
			{ key: pathname },
			pathname === "/" && createElement(CustomerPublicScroll),
			pathname === "/" && createElement(CustomerNavigation),
			createElement(
				"main",
				{ id: "customer-main", ref: main, tabIndex: -1 },
				createElement(CustomerContent, { main, previousPath }),
			),
			pathname === "/" && createElement(CustomerFooter),
		),
	);
}
