import "../../styles/customer-typography.css";
import { QueryClientContext } from "@tanstack/react-query";
import { useFavoriteCustomer } from "../../features/customer/catalog/use-catalog-favorites.js";
import { CustomerFooter } from "./customer-footer.jsx";
import { CustomerPublicScroll } from "./customer-public-scroll.jsx";
import { createElement, Suspense, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { matchPath, Outlet, useLocation, useNavigation, useNavigationType } from "react-router";
import { useTranslation } from "react-i18next";
import { CustomerLocaleProvider } from "../../app/providers/customer-locale-provider.jsx";
import { CustomerSearchProvider, useCustomerSearch } from "../../features/customer/search/customer-search-provider.jsx";
import { CustomerDesktopNavbar } from "./customer-desktop-navbar.jsx";
import { CustomerMobileNavbar } from "./customer-mobile-navbar.jsx";
import {
	providerRoute,
	catalogKindForPath,
	listingKindForPath,
	providerDirectoryKindForPath,
} from "../../config/customer-catalog.js";

function catalogSurface(pathname) {
	return matchPath(providerRoute, pathname) || catalogKindForPath(pathname) || listingKindForPath(pathname);
}

const mobileNavQuery = "(width <= 820px)";
const themeKey = "capture.customer.theme.v1";

function initialTheme() {
	try {
		return globalThis.localStorage?.getItem(themeKey) === "light" ? "light" : "dark";
	} catch {
		return "dark";
	}
}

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

function CustomerNavigation({ theme, onToggleTheme, signedIn }) {
	const isMobile = useSyncExternalStore(subscribeToMobileNav, isMobileViewport, isMobileServerViewport);
	return createElement(isMobile ? CustomerMobileNavbar : CustomerDesktopNavbar, { theme, onToggleTheme, signedIn });
}

function CustomerPagePending({ screenReaderOnly = false }) {
	const { t } = useTranslation();
	return createElement(
		"p",
		{ role: "status", className: screenReaderOnly ? "sr-only" : undefined },
		t("customerRoute.loading"),
	);
}

function CustomerRouteFocus({ main, previousPath }) {
	const { pathname, hash } = useLocation();
	const navigationType = useNavigationType();

	useEffect(() => {
		const previous = previousPath.current;
		const changed = previous !== pathname;
		const catalogTransition = catalogSurface(pathname) || catalogSurface(previousPath.current);
		const leavingDirectory = providerDirectoryKindForPath(previousPath.current) && navigationType !== "POP";
		previousPath.current = pathname;
		if (changed && !hash) {
			if (
				pathname !== "/explore" &&
				pathname !== "/favorites" &&
				!providerDirectoryKindForPath(pathname) &&
				(catalogTransition || leavingDirectory || previous === "/explore" || previous === "/favorites")
			) {
				window.scrollTo({ top: 0, behavior: "instant" });
			}
			main.current?.focus({ preventScroll: true });
		}
	}, [hash, main, navigationType, pathname, previousPath]);

	return null;
}

function CustomerContent({ main, previousPath }) {
	const { pathname } = useLocation();
	const navigation = useNavigation();
	const pending = navigation.state !== "idle";

	return createElement(
		Suspense,
		{ fallback: createElement(CustomerPagePending) },
		pending &&
			navigation.location?.pathname !== pathname &&
			createElement(CustomerPagePending, {
				screenReaderOnly: Boolean(providerDirectoryKindForPath(pathname)),
			}),
		createElement(Outlet),
		!pending && createElement(CustomerRouteFocus, { main, previousPath }),
	);
}

function HomepageSearchHandoff() {
	const { key, pathname, search } = useLocation();
	const { openSearch } = useCustomerSearch();
	const handled = useRef(null);
	useEffect(() => {
		const params = new URLSearchParams(search);
		const category = params.get("browse");
		if (
			pathname !== "/" ||
			handled.current === key ||
			params.has("q") ||
			!["all", "creatives", "companies"].includes(category)
		)
			return;
		handled.current = key;
		const trigger = document.querySelector("header [data-customer-search-trigger]");
		openSearch({ currentTarget: trigger }, { category, query: "" });
	}, [key, openSearch, pathname, search]);
	return null;
}

function CustomerFavoriteSession({ publicShell, theme, onToggleTheme }) {
	const { refetch, data, isError } = useFavoriteCustomer();
	useEffect(() => {
		const verify = () => void refetch({ cancelRefetch: false });
		window.addEventListener("focus", verify);
		return () => window.removeEventListener("focus", verify);
	}, [refetch]);
	return publicShell
		? createElement(CustomerNavigation, { theme, onToggleTheme, signedIn: !isError && Number.isSafeInteger(data) })
		: null;
}

export function CustomerLayout() {
	const { pathname } = useLocation();
	const isCatalog = Boolean(
		catalogSurface(pathname) ||
		providerDirectoryKindForPath(pathname) ||
		pathname === "/explore" ||
		["/favorites", "/about", "/how-it-works", "/help", "/terms", "/privacy"].includes(pathname),
	);
	const publicShell = pathname === "/" || isCatalog;
	useEffect(() => {
		if (!publicShell) document.title = "Capture";
	}, [publicShell]);
	const queryClient = useContext(QueryClientContext);
	const [theme, setTheme] = useState(initialTheme);
	const main = useRef(null);
	const previousPath = useRef(pathname);

	function toggleTheme() {
		const next = theme === "dark" ? "light" : "dark";
		setTheme(next);
		try {
			window.localStorage.setItem(themeKey, next);
		} catch {
			// The current session can still use either theme.
		}
	}

	return createElement(
		CustomerLocaleProvider,
		null,
		createElement(
			CustomerSearchProvider,
			{ key: pathname },
			queryClient && createElement(CustomerFavoriteSession, { publicShell, theme, onToggleTheme: toggleTheme }),
			createElement(HomepageSearchHandoff),
			pathname === "/" && createElement(CustomerPublicScroll),
			!queryClient && publicShell && createElement(CustomerNavigation, { theme, onToggleTheme: toggleTheme }),
			createElement(
				"main",
				{
					id: "customer-main",
					ref: main,
					tabIndex: -1,
					"data-customer-theme": theme,
					"data-customer-surface": isCatalog ? "catalog" : undefined,
				},
				createElement(CustomerContent, { main, previousPath }),
			),
			publicShell && createElement(CustomerFooter),
		),
	);
}
