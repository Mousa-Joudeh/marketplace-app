import { DiscoveryCard } from "./discovery-card.jsx";
import { DiscoveryGallery } from "./discovery-gallery.jsx";
import { DiscoveryDetails, DiscoveryPreview } from "./discovery-preview.jsx";
import { CustomerButton } from "../../../../components/customer/customer-button.jsx";
import { useEffect, useRef, useState } from "react";
import { useNearby } from "../use-nearby.js";
import { ArrowUpRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { catalogPaths } from "../../../../config/customer-catalog.js";
import styles from "./discovery.module.css";

function noFavorites() {
	return {};
}

export function DiscoverySection({
	category,
	loadListings,
	loadDetail,
	cardFields,
	detailFields,
	previewFields = detailFields,
	useFavorites = noFavorites,
	labelOverrides = {},
}) {
	const { t, i18n } = useTranslation();
	const language = i18n.resolvedLanguage;
	const [state, setState] = useState(null);
	const [attempt, setAttempt] = useState(0);
	const section = useRef(null);
	const nearby = useNearby(section);
	const [preview, setPreview] = useState(null);
	const current = state?.language === language && state.attempt === attempt ? state : null;
	const listing = current?.listing;
	const favorites = useFavorites(Boolean(listing?.items.length));
	const labels = Object.fromEntries(
		[
			"eyebrow",
			"viewAll",
			"loading",
			"error",
			"retry",
			"empty",
			"favoriteError",
			"gallery",
			"position",
			"previous",
			"next",
			"save",
			"unsave",
			"saved",
			"close",
			"view",
		].map((key) => [key, t(labelOverrides[key] ?? "spacesDiscovery." + (key === "view" ? "viewSpace" : key))]),
	);
	const fieldsFor = (fields, item) => fields(item, t, language);

	useEffect(() => {
		if (!nearby) return;
		const controller = new AbortController();
		loadListings(language, controller.signal).then(
			(listing) => {
				if (!controller.signal.aborted) setState({ language, attempt, listing });
			},
			() => {
				if (!controller.signal.aborted) setState({ language, attempt, error: true });
			},
		);
		return () => controller.abort();
	}, [nearby, language, attempt, loadListings]);

	function openPreview(event, item) {
		setPreview({ item, trigger: event.currentTarget });
	}

	return (
		<section
			ref={section}
			className={styles.section}
			aria-labelledby={"discovery-" + category + "-title"}
		>
			<header className={styles.header}>
				<div>
					<p>{labels.eyebrow}</p>
					<h3 id={"discovery-" + category + "-title"}>
						{t("customerSearch.categories." + category)}{" "}
						{listing && <span>{String(listing.total).padStart(2, "0")}</span>}
					</h3>
				</div>
				<CustomerButton
					icon={ArrowUpRight}
					directional
					to={catalogPaths[category]}
				>
					{labels.viewAll}
				</CustomerButton>
			</header>
			{!current && (
				<div
					role="status"
					aria-label={labels.loading}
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
					{labels.error}{" "}
					<CustomerButton
						type="button"
						onClick={() => setAttempt((value) => value + 1)}
					>
						{labels.retry}
					</CustomerButton>
				</div>
			)}
			{listing && !listing.items.length && (
				<p
					role="status"
					className={styles.state}
				>
					{labels.empty}
				</p>
			)}
			{listing?.items.length > 0 && (
				<DiscoveryGallery
					key={language}
					items={listing.items}
					labels={labels}
					renderCard={(item, selection) => (
						<DiscoveryCard
							listing={item}
							{...selection}
							onPreview={openPreview}
							fields={fieldsFor(cardFields, item)}
							labels={labels}
							favorite={
								favorites.ids
									? {
											saved: favorites.ids.has(item.id),
											busy: favorites.busy !== null,
											toggle: favorites.toggle,
										}
									: null
							}
						/>
					)}
					renderDetails={(item) => (
						<DiscoveryDetails
							listing={item}
							fields={fieldsFor(detailFields, item)}
							labels={labels}
							onPreview={openPreview}
						/>
					)}
				/>
			)}
			{favorites.error && (
				<p
					role="status"
					className={styles.state}
				>
					{labels.favoriteError}
				</p>
			)}
			<DiscoveryPreview
				kind={category}
				preview={preview}
				language={language}
				loadDetail={loadDetail}
				labels={labels}
				detailFields={(item) => fieldsFor(previewFields, item)}
				onClose={() => setPreview(null)}
			/>
		</section>
	);
}
