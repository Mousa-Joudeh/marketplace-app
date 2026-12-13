import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { DiscoveryPreview } from "../home/discovery/discovery-preview.jsx";
import { CatalogCard } from "./catalog-card.jsx";
import { CatalogFilterChips, CatalogFilters } from "./catalog-filters.jsx";
import { CatalogSortSelect } from "./catalog-select.jsx";
import { catalogApiQuery, isPriceSort, parseCatalogQuery, updateCatalogQuery } from "./catalog-query.js";
import { catalogCardFields, catalogDefinitions, catalogSorts } from "./catalog-types.js";
import { loadCatalog, loadCatalogDetail } from "./catalog-api.js";
import { recentlyViewed, recordViewed } from "./recently-viewed.js";
import { useCatalogFavorites } from "./use-catalog-favorites.js";
import spacesArtwork from "../../../assets/images/customer-production-packages/product-launch/product-studio.webp";
import servicesArtwork from "../../../assets/images/customer-services/photography.webp";
import packagesArtwork from "../../../assets/images/customer-one-frame/studio-production.webp";
import styles from "./catalog.module.css";

const artwork = { spaces: spacesArtwork, services: servicesArtwork, packages: packagesArtwork };

function CatalogSearch({ search, onSearch, t, kind }) {
	const [draft, setDraft] = useState(search);
	const [previous, setPrevious] = useState(search);
	if (previous !== search) {
		setPrevious(search);
		setDraft(search);
	}
	const next = draft.trim();
	useEffect(() => {
		if (next === search) return;
		const timer = setTimeout(() => onSearch(next), 300);
		return () => clearTimeout(timer);
	}, [next, search, onSearch]);
	return (
		<form
			className={styles.search}
			role="search"
			onSubmit={(event) => {
				event.preventDefault();
				if (next !== search) onSearch(next);
			}}
		>
			<Search
				size={21}
				aria-hidden="true"
			/>
			<input
				type="search"
				aria-label={t("customerCatalog.fields.search")}
				placeholder={t("customerCatalog." + kind + ".search")}
				value={draft}
				maxLength={100}
				onChange={(event) => setDraft(event.target.value)}
			/>
			<CustomerButton
				type="submit"
				variant="primary"
			>
				{t("customerCatalog.fields.search")}
			</CustomerButton>
		</form>
	);
}

function CatalogPagination({ current, last, onPage, t, language }) {
	const limit = Math.min(last, 1000);
	if (limit <= 1) return null;
	const number = new Intl.NumberFormat(language);
	const targets = [
		...new Set([1, current - 1, current, current + 1, limit].filter((page) => page >= 1 && page <= limit)),
	].sort((a, b) => a - b);
	return (
		<nav
			className={styles.pagination}
			aria-label={t("customerCatalog.pagination")}
		>
			<button
				type="button"
				disabled={current <= 1}
				onClick={() => onPage(current - 1)}
			>
				<ChevronLeft
					size={17}
					strokeWidth={1.8}
					aria-hidden="true"
				/>
				{t("customerCatalog.previous")}
			</button>
			{targets.map((page, index) => (
				<span key={page}>
					{index > 0 && page > targets[index - 1] + 1 && <span aria-hidden="true">…</span>}
					<button
						type="button"
						aria-label={t("customerCatalog.page", { page: number.format(page) })}
						aria-current={current === page ? "page" : undefined}
						onClick={() => onPage(page)}
					>
						{number.format(page)}
					</button>
				</span>
			))}
			<button
				type="button"
				disabled={current >= limit}
				onClick={() => onPage(current + 1)}
			>
				{t("customerCatalog.next")}
				<ChevronRight
					size={17}
					strokeWidth={1.8}
					aria-hidden="true"
				/>
			</button>
		</nav>
	);
}

function RecentlyViewed({ kind, slugs, onPreview, t, language }) {
	const [open, setOpen] = useState(false);
	const items = useQuery({
		queryKey: ["catalog-recent", kind, slugs, language],
		enabled: open && slugs.length > 0,
		queryFn: async ({ signal }) =>
			(await Promise.allSettled(slugs.map((slug) => loadCatalogDetail(kind, slug, language, signal)))).flatMap(
				(result) => (result.status === "fulfilled" ? [result.value] : []),
			),
		staleTime: 0,
		gcTime: 0,
		refetchOnWindowFocus: false,
	});
	if (!slugs.length) return null;
	return (
		<details
			className={styles.recent}
			onToggle={(event) => setOpen(event.currentTarget.open)}
		>
			<summary>{t("customerCatalog.recent")}</summary>
			{open &&
				(items.isFetching ? (
					<p role="status">{t("customerCatalog.loading")}</p>
				) : items.data?.length ? (
					<ul>
						{items.data.map((item) => (
							<li key={item.id}>
								<button
									type="button"
									onClick={(event) => onPreview(event, item)}
								>
									{item.title}
								</button>
							</li>
						))}
					</ul>
				) : (
					<p>{t("customerCatalog.noRecent")}</p>
				))}
		</details>
	);
}

function asPreview(item) {
	return { ...item, category: item.category?.name, image: item.images[0] };
}

export function CatalogPage({ kind }) {
	const { t, i18n } = useTranslation();
	const language = i18n.resolvedLanguage === "ar" ? "ar" : "en";
	const [params, setParams] = useSearchParams();
	const filters = parseCatalogQuery(kind, params);
	const definition = catalogDefinitions[kind];
	const apiQuery = catalogApiQuery(filters, language);
	const data = useQuery({
		queryKey: ["customer-catalog", kind, apiQuery],
		queryFn: ({ signal }) => loadCatalog(kind, apiQuery, signal),
		refetchOnWindowFocus: false,
	});
	const favorites = useCatalogFavorites(kind);
	const [preview, setPreview] = useState(null);
	const [recent, setRecent] = useState(() => recentlyViewed(kind));
	const resultCount = useRef(null);
	const change = useCallback(
		(patch) => {
			const next = updateCatalogQuery(kind, params, patch);
			if (next.toString() !== params.toString()) setParams(next, { preventScrollReset: true });
		},
		[kind, params, setParams],
	);
	const onSearch = useCallback((search) => change({ search }), [change]);
	const loadDetail = useCallback(
		async (slug, locale, signal) => asPreview(await loadCatalogDetail(kind, slug, locale, signal)),
		[kind],
	);
	const clear = () => change(Object.fromEntries(definition.filters.map((field) => [field, null])));
	const entries = data.data?.listings ?? [];
	const meta = data.data?.meta;
	const canSortPrice = !definition.unit || !!filters[definition.unit];
	const title = t("customerSearch.categories." + kind);
	const uiKey = JSON.stringify(definition.filters.map((key) => filters[key]));
	const amenityOptions =
		kind === "spaces"
			? [
					...new Set(
						entries
							.flatMap((item) => item.details?.amenities ?? [])
							.filter(
								(item) =>
									typeof item === "string" &&
									item.length > 0 &&
									item.length <= 120 &&
									!/[,،]/.test(item),
							),
					),
				].slice(0, 8)
			: [];
	const filterProps = { kind, value: filters, uiKey, language, amenityOptions, onApply: change, onClear: clear };

	useEffect(() => {
		const previousTitle = document.title;
		document.title = title + " | Capture";
		return () => {
			document.title = previousTitle;
		};
	}, [title]);

	function openPreview(event, item) {
		recordViewed(kind, item.slug);
		setRecent(recentlyViewed(kind));
		setPreview({ trigger: event.currentTarget, item: asPreview(item) });
	}

	return (
		<div className={styles.catalog}>
			<header
				className={styles.heading}
				data-kind={kind}
			>
				<div className={styles.headingText}>
					<h1>{title}</h1>
					<p>{t("customerCatalog." + kind + ".description")}</p>
				</div>
				<img
					src={artwork[kind]}
					alt=""
					className={styles.headerArtwork}
				/>
			</header>
			<div className={styles.layout}>
				<CatalogFilters {...filterProps} />
				<section
					className={styles.results}
					aria-label={t("customerCatalog.resultsLabel")}
					aria-busy={data.isPending}
				>
					<CatalogSearch
						search={filters.search ?? ""}
						onSearch={onSearch}
						kind={kind}
						t={t}
					/>
					<div className={styles.toolbar}>
						<p
							role="status"
							tabIndex={-1}
							ref={resultCount}
						>
							{meta
								? t("customerCatalog.results", {
										count: meta.total,
										total: new Intl.NumberFormat(language).format(meta.total),
									})
								: t("customerCatalog.resultsLabel")}
						</p>
						<CatalogFilters
							{...filterProps}
							mobile
						/>
						<CatalogSortSelect
							label={t("customerCatalog.sort")}
							value={filters.sort ?? "newest"}
							onChange={(sort) => {
								if (sort) change({ sort });
							}}
							options={catalogSorts.map((sort) => ({
								value: sort,
								label: t("customerCatalog.sorts." + sort),
								disabled: isPriceSort(sort) && !canSortPrice,
							}))}
						/>
					</div>
					<CatalogFilterChips
						kind={kind}
						value={filters}
						listings={entries}
						onRemove={(field) => change({ [field]: null })}
						t={t}
					/>
					{data.isPending && (
						<div
							className={styles.state}
							role="status"
						>
							{t("customerCatalog.loading")}
						</div>
					)}
					{data.isError && (
						<div
							className={styles.state}
							role="alert"
						>
							<p>{t("customerCatalog.loadError")}</p>
							<CustomerButton onClick={() => void data.refetch()}>
								{t("customerCatalog.retry")}
							</CustomerButton>
						</div>
					)}
					{data.isSuccess && !entries.length && (
						<div className={styles.state}>
							<p>{t("customerCatalog.empty")}</p>
							{meta.current_page > 1 && meta.total > 0 ? (
								<CustomerButton onClick={() => change({ page: 1 })}>
									{t("customerCatalog.firstPage")}
								</CustomerButton>
							) : null}
						</div>
					)}
					{entries.length > 0 && (
						<>
							{favorites.error && (
								<p
									role="alert"
									className={styles.favoriteNotice}
								>
									{t("customerCatalog.favoriteError")}
								</p>
							)}
							<div className={styles.grid}>
								{entries.map((item) => (
									<CatalogCard
										key={item.id}
										kind={kind}
										item={item}
										language={language}
										favorites={favorites}
										onPreview={openPreview}
										t={t}
									/>
								))}
							</div>
							<CatalogPagination
								current={meta.current_page}
								last={meta.last_page}
								onPage={(page) => {
									change({ page });
									resultCount.current?.focus();
								}}
								t={t}
								language={language}
							/>
						</>
					)}
					<RecentlyViewed
						kind={kind}
						slugs={recent}
						onPreview={openPreview}
						t={t}
						language={language}
					/>
				</section>
			</div>
			<DiscoveryPreview
				kind={kind}
				preview={preview}
				language={language}
				loadDetail={loadDetail}
				onClose={() => setPreview(null)}
				detailFields={(item) => catalogCardFields(kind, item, t, language)}
				labels={Object.fromEntries(
					["view", "close", "loading", "error", "retry"].map((name) => [
						name,
						t("customerCatalog." + (name === "error" ? "loadError" : name)),
					]),
				)}
			/>
		</div>
	);
}
