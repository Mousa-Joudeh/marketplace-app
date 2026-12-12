import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCustomerSearch } from "../../search/customer-search-provider.jsx";
import { loadSpaces } from "../../spaces/marketplace-spaces.js";
import { SpacePreview } from "../../spaces/space-details.jsx";
import { useSpaceFavorites } from "../../spaces/use-space-favorites.js";
import { SpacesGallery } from "./spaces-gallery.jsx";
import styles from "./spaces-discovery.module.css";

export function SpacesDiscovery() {
	const { t, i18n } = useTranslation();
	const { openSearch } = useCustomerSearch();
	const language = i18n.resolvedLanguage;
	const [state, setState] = useState(null);
	const [attempt, setAttempt] = useState(0);
	const [preview, setPreview] = useState(null);
	const current = state?.language === language && state.attempt === attempt ? state : null;
	const listing = current?.listing;
	const favorites = useSpaceFavorites(Boolean(listing?.spaces.length));

	useEffect(() => {
		const controller = new AbortController();
		loadSpaces(language, controller.signal).then(
			(listing) => {
				if (!controller.signal.aborted) setState({ language, attempt, listing });
			},
			() => {
				if (!controller.signal.aborted) setState({ language, attempt, error: true });
			},
		);
		return () => controller.abort();
	}, [language, attempt]);

	function openPreview(event, space) {
		setPreview({ space, trigger: event.currentTarget });
	}

	return (
		<section
			className={styles.section}
			aria-labelledby="discovery-spaces-title"
		>
			<header className={styles.header}>
				<div>
					<p>{t("spacesDiscovery.eyebrow")}</p>
					<h3 id="discovery-spaces-title">
						{t("customerSearch.categories.spaces")}{" "}
						{listing && <span>{String(listing.total).padStart(2, "0")}</span>}
					</h3>
				</div>
				<button
					type="button"
					aria-haspopup="dialog"
					data-customer-search-trigger
					onClick={(event) => openSearch(event, { category: "spaces", query: "" })}
				>
					{t("spacesDiscovery.viewAll")}
					<ArrowUpRight
						size={16}
						aria-hidden="true"
					/>
				</button>
			</header>
			{!current && (
				<div
					role="status"
					aria-label={t("spacesDiscovery.loading")}
					className={styles.skeleton}
				>
					<span />
					<span />
					<span />
				</div>
			)}
			{current?.error && (
				<div
					role="status"
					className={styles.state}
				>
					{t("spacesDiscovery.error")}{" "}
					<button
						type="button"
						onClick={() => setAttempt((value) => value + 1)}
					>
						{t("spacesDiscovery.retry")}
					</button>
				</div>
			)}
			{listing && !listing.spaces.length && (
				<p
					role="status"
					className={styles.state}
				>
					{t("spacesDiscovery.empty")}
				</p>
			)}
			{listing?.spaces.length > 0 && (
				<SpacesGallery
					key={language}
					spaces={listing.spaces}
					onPreview={openPreview}
					favorites={favorites}
				/>
			)}
			{favorites.error && (
				<p
					role="status"
					className={styles.state}
				>
					{t("spacesDiscovery.favoriteError")}
				</p>
			)}
			<SpacePreview
				preview={preview}
				onClose={() => setPreview(null)}
			/>
		</section>
	);
}
