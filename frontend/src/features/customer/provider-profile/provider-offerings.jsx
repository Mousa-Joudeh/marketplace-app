import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { catalogKinds, listingPath } from "../../../config/customer-catalog.js";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { CatalogCard } from "../catalog/catalog-card.jsx";
import { catalogApiQuery } from "../catalog/catalog-query.js";
import { loadCatalog } from "../catalog/catalog-api.js";
import { useCatalogFavorites } from "../catalog/use-catalog-favorites.js";
import { recordViewed } from "../catalog/recently-viewed.js";
import catalog from "../catalog/catalog.module.css";
import styles from "./provider-profile.module.css";

export function ProviderOfferings({ profile, t, language }) {
	const counts = profile.listing_counts;
	const [kind, setKind] = useState(() => catalogKinds.find((key) => counts[key]));
	return (
		<section
			id="offerings"
			className={styles.offers}
		>
			<div className={styles.bar}>
				<h2>{t("canvas.offers")}</h2>
				<div className={styles.row}>
					{catalogKinds.map((key) => (
						<button
							key={key}
							disabled={!counts[key]}
							aria-pressed={kind === key}
							onClick={() => setKind(key)}
						>
							{t("customerSearch.categories." + key)} ({counts[key].toLocaleString(language)})
						</button>
					))}
				</div>
			</div>
			<Listings
				key={kind}
				kind={kind}
				slug={profile.slug}
				t={t}
				language={language}
			/>
		</section>
	);
}
function Listings({ kind, slug, t, language }) {
	const navigate = useNavigate();
	const favorites = useCatalogFavorites(kind);
	const [search, setSearch] = useState("");
	const [rating, setRating] = useState("");
	const [sort, setSort] = useState("newest");
	const query = useInfiniteQuery({
		queryKey: ["provider-offers", slug, kind, language, search, rating, sort],
		initialPageParam: 1,
		queryFn: ({ pageParam, signal }) =>
			loadCatalog(
				kind,
				catalogApiQuery({ provider: slug, search, min_rating: rating, sort, page: pageParam }, language),
				signal,
			),
		getNextPageParam: ({ meta }) =>
			meta.current_page < Math.min(1000, meta.last_page) ? meta.current_page + 1 : undefined,
		retry: false,
	});
	const items = query.data?.pages.flatMap((page) => page.listings) ?? [];
	function open(event, item) {
		recordViewed(kind, item.slug);
		navigate(listingPath(kind, item.slug));
	}
	return (
		<>
			<form
				className={styles.row}
				role="search"
				onSubmit={(event) => {
					event.preventDefault();
					setSearch(event.currentTarget.elements.search.value.trim());
				}}
			>
				<input
					type="search"
					name="search"
					maxLength={100}
					aria-label={t("customerCatalog.fields.search")}
					placeholder={t("customerCatalog." + kind + ".search")}
					onChange={(event) => {
						if (!event.target.value) setSearch("");
					}}
				/>
				<select
					aria-label={t("canvas.rating")}
					value={rating}
					onChange={(event) => setRating(event.target.value)}
				>
					<option value="">{t("canvas.rating")}</option>
					{[4, 3, 2, 1].map((value) => (
						<option
							key={value}
							value={value}
						>
							{value} ★ +
						</option>
					))}
				</select>
				<select
					aria-label={t("canvas.sort")}
					value={sort}
					onChange={(event) => setSort(event.target.value)}
				>
					{["newest", "-rating", "title"].map((value) => (
						<option
							key={value}
							value={value}
						>
							{t("canvas." + value)}
						</option>
					))}
				</select>
				<CustomerButton type="submit">{t("customerCatalog.fields.search")}</CustomerButton>
			</form>
			{favorites.error && <p role="alert">{t("customerCatalog.favoriteError")}</p>}
			<div className={catalog.grid + " " + styles.offeringGrid}>
				{items.map((item) => (
					<CatalogCard
						key={item.id}
						kind={kind}
						item={item}
						language={language}
						favorites={favorites}
						onPreview={open}
						mediaClassName={styles.offeringMedia}
						t={t}
					/>
				))}
			</div>
			<div role="status">
				{query.isFetching ? (
					t("customerCatalog.loading")
				) : query.isError ? (
					<CustomerButton
						onClick={() => (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
					>
						{t("customerCatalog.retry")}
					</CustomerButton>
				) : query.hasNextPage ? (
					<CustomerButton onClick={() => query.fetchNextPage()}>{t("canvas.more")}</CustomerButton>
				) : !items.length ? (
					t("canvas.none")
				) : null}
			</div>
		</>
	);
}
