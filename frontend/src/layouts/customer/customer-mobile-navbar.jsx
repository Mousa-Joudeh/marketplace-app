import { CustomerButton } from "../../components/customer/customer-button.jsx";
import { CustomerThemeToggle } from "../../components/customer/customer-theme-toggle.jsx";
import { useCustomerSearch } from "../../features/customer/search/customer-search-provider.jsx";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { customerLoginPath } from "../../app/router/guards/require-customer.jsx";
import logo from "../../assets/brand/capture-navbar.png";
import companies from "../../assets/images/customer-mobile-navbar/companies.webp";
import creatives from "../../assets/images/customer-mobile-navbar/creatives.webp";
import packages from "../../assets/images/customer-mobile-navbar/packages.webp";
import services from "../../assets/images/customer-mobile-navbar/services.webp";
import spaces from "../../assets/images/customer-mobile-navbar/spaces.webp";
import { changeCustomerLanguage } from "../../lib/i18n/i18n.js";
import { catalogPaths } from "../../config/customer-catalog.js";
import styles from "./customer-mobile-navbar.module.css";

const previews = [
	["spaces", spaces],
	["services", services],
	["packages", packages],
	["creatives", creatives],
	["companies", companies],
];

function MobileBrand({ link = false }) {
	const mark = (
		<img
			src={logo}
			alt="Capture"
			width="694"
			height="212"
		/>
	);
	return link ? (
		<Link
			to="/"
			className={styles.logo}
		>
			{mark}
		</Link>
	) : (
		<span className={styles.logo}>{mark}</span>
	);
}

function MobileLanguageButton() {
	const { t, i18n } = useTranslation();
	const isArabic = i18n.resolvedLanguage === "ar";
	return (
		<button
			className={styles.language}
			type="button"
			aria-label={t("customerNavbar.switchLanguage")}
			onClick={() => changeCustomerLanguage(isArabic ? "en" : "ar")}
		>
			<span
				lang="en"
				data-current={!isArabic}
			>
				EN
			</span>
			<span aria-hidden="true">/</span>
			<span
				lang="ar"
				data-current={isArabic}
			>
				AR
			</span>
		</button>
	);
}

export function CustomerMobileNavbar({ catalogSearch, theme, onToggleTheme } = {}) {
	const globalSearch = useCustomerSearch();
	const openSearch = catalogSearch ?? globalSearch.openSearch;
	const { t } = useTranslation();
	const [menuOpen, setMenuOpen] = useState(false);
	const [solid, setSolid] = useState(() => typeof window !== "undefined" && window.scrollY > 40);
	const [active, setActive] = useState(null);
	const close = useRef(null);
	const previewHint = useId();

	useEffect(() => {
		const updateScroll = () => setSolid(window.scrollY > 40);
		window.addEventListener("scroll", updateScroll, { passive: true });
		return () => window.removeEventListener("scroll", updateScroll);
	}, []);

	function sectionLabel(section) {
		const group = section === "creatives" || section === "companies" ? "customerNavbar" : "customerMobileNavbar";
		return t(group + "." + section);
	}

	return (
		<Dialog.Root
			open={menuOpen}
			onOpenChange={(open) => {
				setMenuOpen(open);
				if (open) setActive(null);
			}}
		>
			<header className={styles.header}>
				<nav
					className={styles.bar}
					data-solid={solid}
					aria-label={t("customerNavbar.label")}
				>
					<MobileBrand link />
					<div className={styles.tools}>
						{onToggleTheme && (
							<CustomerThemeToggle
								theme={theme}
								onToggle={onToggleTheme}
								className={styles.themeToggle}
							/>
						)}
						<button
							className={styles.search}
							type="button"
							data-customer-search-trigger
							onClick={openSearch}
							aria-haspopup="dialog"
							aria-label={t("customerNavbar.search")}
						>
							<svg
								aria-hidden="true"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.8"
								strokeLinecap="round"
							>
								<circle
									cx="11"
									cy="11"
									r="7"
								/>
								<path d="m20 20-4-4" />
							</svg>
						</button>
						<MobileLanguageButton />
						<Dialog.Trigger
							className={styles.toggle}
							aria-label={t("customerMobileNavbar.open")}
						>
							<span className={styles.openText}>{t("customerMobileNavbar.title")}</span>
						</Dialog.Trigger>
					</div>
				</nav>
			</header>

			<Dialog.Portal>
				<Dialog.Popup
					className={styles.panel}
					initialFocus={close}
				>
					<Dialog.Title className="sr-only">{t("customerMobileNavbar.title")}</Dialog.Title>
					<div className={styles.scroll}>
						<div className={styles.top}>
							<MobileBrand />
							<div className={styles.tools}>
								{onToggleTheme && (
									<CustomerThemeToggle
										theme={theme}
										onToggle={onToggleTheme}
										className={styles.themeToggle}
									/>
								)}
								<MobileLanguageButton />
								<Dialog.Close
									ref={close}
									className={styles.toggle}
								>
									<span className={styles.closeText}>{t("customerMobileNavbar.close")}</span>
								</Dialog.Close>
							</div>
						</div>

						<div className={styles.scene}>
							<div className={styles.menu}>
								<p
									className="sr-only"
									id={previewHint}
								>
									{t("customerMobileNavbar.previewHint")}
								</p>
								<ul className={styles.rows}>
									{previews.map(([section], index) => (
										<li
											key={section}
											className={styles.mask}
										>
											{Object.hasOwn(catalogPaths, section) ? (
												<Link
													to={catalogPaths[section]}
													className={styles.row + " " + styles.reveal}
													style={{ "--order": index }}
													aria-describedby={previewHint}
													onPointerEnter={(event) => {
														if (event.pointerType === "mouse") setActive(section);
													}}
													onFocus={() => setActive(section)}
													onClick={() => setMenuOpen(false)}
												>
													{sectionLabel(section)}
												</Link>
											) : (
												<button
													type="button"
													className={styles.row + " " + styles.reveal}
													style={{ "--order": index }}
													aria-describedby={previewHint}
													aria-pressed={active === section}
													onPointerEnter={(event) => {
														if (event.pointerType === "mouse") setActive(section);
													}}
													onFocus={(event) => {
														if (event.currentTarget.matches(":focus-visible"))
															setActive(section);
													}}
													onClick={() => setActive(section)}
												>
													{sectionLabel(section)}
												</button>
											)}
										</li>
									))}
								</ul>

								<div className={styles.secondary}>
									<ul className={styles.links}>
										<li className={styles.mask}>
											<button
												className={styles.reveal}
												style={{ "--order": 5 }}
												type="button"
												onClick={(event) => {
													setMenuOpen(false);
													openSearch(event, { category: "all", query: "" });
												}}
											>
												{t("customerMobileNavbar.exploreAll")}
											</button>
										</li>
										<li className={styles.mask}>
											<button
												className={styles.reveal}
												style={{ "--order": 6 }}
												type="button"
												onClick={(event) => {
													setMenuOpen(false);
													openSearch(event);
												}}
											>
												{t("customerNavbar.search")}
											</button>
										</li>
									</ul>
									<div
										className={styles.preview}
										aria-hidden="true"
										data-visible={active !== null}
									>
										{previews.map(([section, image]) => (
											<img
												key={section}
												src={image}
												alt=""
												width="256"
												height="152"
												data-active={active === section}
											/>
										))}
									</div>
								</div>
							</div>

							<div className={styles.footer}>
								<CustomerButton to={customerLoginPath}>{t("customerNavbar.login")}</CustomerButton>
								<CustomerButton
									type="button"
									disabled
								>
									{t("customerNavbar.signup")}
								</CustomerButton>
							</div>
						</div>
					</div>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
