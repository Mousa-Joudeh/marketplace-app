import { ArrowRight, Heart } from "lucide-react";
import { Menu } from "@base-ui/react/menu";
import { CustomerButton } from "../../components/customer/customer-button.jsx";
import { CustomerThemeToggle } from "../../components/customer/customer-theme-toggle.jsx";
import { useCustomerSearch } from "../../features/customer/search/customer-search-provider.jsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, useNavigate } from "react-router";
import logo from "../../assets/brand/capture-logo-dark-merged.svg";
import hoverLogo from "../../assets/brand/capture-logo-red-on-dark.svg";
import { customerLoginPath } from "../../app/router/guards/require-customer.jsx";
import { changeCustomerLanguage } from "../../lib/i18n/i18n.js";
import {
	catalogKinds,
	catalogPaths,
	homepageSearchPath,
	providerDirectoryPaths,
} from "../../config/customer-catalog.js";
import styles from "./customer-desktop-navbar.module.css";

const iconPaths = {
	search: (
		<>
			<circle
				cx="11"
				cy="11"
				r="7"
			/>
			<path d="m20 20-4-4" />
		</>
	),
	globe: (
		<>
			<circle
				cx="12"
				cy="12"
				r="9"
			/>
			<path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
		</>
	),
	arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
};

function NavbarIcon({ name }) {
	return (
		<svg
			className={name === "arrow" ? styles.arrow : undefined}
			aria-hidden="true"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			{iconPaths[name]}
		</svg>
	);
}

export function CustomerDesktopNavbar({ theme, onToggleTheme, signedIn } = {}) {
	const navigate = useNavigate();
	const globalSearch = useCustomerSearch();
	const openSearch = globalSearch.openSearch;
	const { t, i18n } = useTranslation();
	const isArabic = i18n.resolvedLanguage === "ar";
	const [solid, setSolid] = useState(() => typeof window !== "undefined" && window.scrollY > 40);
	const finder = useRef(null);
	const explore = useRef(null);
	const hovered = useRef(null);
	const focused = useRef(null);
	const links = useRef(null);

	useEffect(() => {
		function updateScroll() {
			setSolid(window.scrollY > 40);
		}
		window.addEventListener("scroll", updateScroll, { passive: true });
		return () => window.removeEventListener("scroll", updateScroll);
	}, []);

	function updateFinder() {
		const target = hovered.current ?? focused.current;
		const marker = finder.current;
		marker.dataset.visible = Boolean(target);
		if (target) {
			marker.style.left = target.offsetLeft + "px";
			marker.style.width = target.offsetWidth + "px";
		}
	}

	function markHovered(event) {
		if (event.pointerType !== "touch") {
			hovered.current = event.currentTarget;
			updateFinder();
		}
	}

	function markFocused(event) {
		focused.current = event.currentTarget;
		updateFinder();
	}

	useEffect(() => {
		const observer = new ResizeObserver(updateFinder);
		observer.observe(links.current);
		return () => observer.disconnect();
	}, []);

	return (
		<header className={styles.header}>
			<nav
				className={styles.nav}
				data-solid={solid}
				aria-label={t("customerNavbar.label")}
			>
				<Link
					to="/"
					className={styles.logo}
				>
					<img
						src={logo}
						alt="Capture"
						width="1132"
						height="281"
					/>
					<img
						className={styles.hoverLogo}
						src={hoverLogo}
						alt=""
						width="1132"
						height="281"
					/>
				</Link>
				<div
					ref={links}
					className={styles.links}
					onPointerLeave={() => {
						hovered.current = null;
						updateFinder();
					}}
					onBlur={(event) => {
						if (!event.currentTarget.contains(event.relatedTarget)) {
							focused.current = null;
							updateFinder();
						}
					}}
				>
					<Menu.Root>
						<Menu.Trigger
							ref={explore}
							onPointerEnter={markHovered}
							onFocus={markFocused}
						>
							{t("customerNavbar.explore")} <span aria-hidden="true">+</span>
						</Menu.Trigger>
						<Menu.Portal>
							<Menu.Positioner
								className={styles.explorePositioner}
								align="start"
								sideOffset={8}
							>
								<Menu.Popup className={styles.exploreMenu}>
									<Menu.Item onClick={() => navigate(homepageSearchPath())}>
										{t("customerMobileNavbar.exploreAll")}
									</Menu.Item>
									{catalogKinds.map((kind) => (
										<Menu.Item
											key={kind}
											render={<Link to={catalogPaths[kind]} />}
										>
											{t("customerSearch.categories." + kind)}
										</Menu.Item>
									))}
								</Menu.Popup>
							</Menu.Positioner>
						</Menu.Portal>
					</Menu.Root>
					{Object.entries(providerDirectoryPaths).map(([section, path]) => (
						<NavLink
							key={section}
							to={path}
							end
							onPointerEnter={markHovered}
							onFocus={markFocused}
						>
							{t("customerNavbar." + section)}
						</NavLink>
					))}
					<span
						ref={finder}
						className={styles.finder}
						aria-hidden="true"
					/>
				</div>
				<div className={styles.tools}>
					<Link
						to="/favorites"
						className={styles.control}
						aria-label={t("customerSaved.nav")}
						title={t("customerSaved.nav")}
					>
						<Heart
							size={19}
							aria-hidden="true"
						/>
					</Link>
					{onToggleTheme && (
						<CustomerThemeToggle
							theme={theme}
							onToggle={onToggleTheme}
							className={styles.themeToggle}
						/>
					)}
					<button
						className={styles.control + " " + styles.search}
						type="button"
						data-customer-search-trigger
						onClick={openSearch}
						aria-haspopup="dialog"
						aria-label={t("customerNavbar.search")}
					>
						<NavbarIcon name="search" />
						<span>{t("customerNavbar.search")}</span>
					</button>
					<button
						className={styles.control + " " + styles.language}
						type="button"
						aria-label={t("customerNavbar.switchLanguage")}
						onClick={() => changeCustomerLanguage(isArabic ? "en" : "ar")}
					>
						<NavbarIcon name="globe" />
						<span
							className={styles.languageCode}
							lang="en"
							data-current={!isArabic}
						>
							EN
						</span>
						<span
							className={styles.divider}
							aria-hidden="true"
						/>
						<span
							className={styles.languageCode}
							lang="ar"
							data-current={isArabic}
						>
							AR
						</span>
					</button>
					<CustomerButton
						className={styles.login}
						to={signedIn ? "/account" : customerLoginPath}
					>
						{t(signedIn ? "customerRoute.account" : "customerNavbar.login")}
					</CustomerButton>
					<CustomerButton
						variant="primary"
						icon={ArrowRight}
						directional
						className={styles.signup}
						to={signedIn ? "/account/bookings" : "/auth/login?signup=1"}
					>
						{t(signedIn ? "customerRoute.bookings" : "customerNavbar.signup")}
					</CustomerButton>
				</div>
			</nav>
		</header>
	);
}
