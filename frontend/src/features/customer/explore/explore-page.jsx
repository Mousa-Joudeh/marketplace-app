import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { catalogKinds } from "../../../config/customer-catalog.js";
import { CatalogCard } from "../catalog/catalog-card.jsx";
import { CatalogFilterChips, CatalogFilters } from "../catalog/catalog-filters.jsx";
import { isPriceSort, parseCatalogQuery, updateCatalogQuery } from "../catalog/catalog-query.js";
import { CatalogSortSelect } from "../catalog/catalog-select.jsx";
import { catalogDefinitions, catalogSorts } from "../catalog/catalog-types.js";
import { useCatalogFavorites } from "../catalog/use-catalog-favorites.js";
import { ProviderDirectoryCard } from "../directories/provider-directory-card.jsx";
import { DirectoryFilters } from "../directories/provider-directory-page.jsx";
import directoryStyles from "../directories/provider-directory.module.css";
import { categories, searchTerm } from "../search/marketplace-search.js";
import {
	exploreParams,
	parseExploreParams,
	useExploreCategory,
	useExploreGroups,
	useExploreScroll,
} from "./use-explore-results.js";
import styles from "./explore.module.css";

function ExploreSearch({ query, type, filters, setParams, t }) {
	const [input, setInput] = useState({ query, value: query });
	if (input.query !== query) setInput({ query, value: query });
	const term = searchTerm(input.value);
	const filterKey = filters.toString();

	useEffect(() => {
		if (term === query) return;
		const timer = setTimeout(() => {
			setParams(exploreParams(term, type, new URLSearchParams(filterKey)), { replace: true });
		}, 275);
		return () => clearTimeout(timer);
	}, [filterKey, query, setParams, term, type]);

	return (
		<form
			className={styles.search}
			role="search"
			onSubmit={(event) => {
				event.preventDefault();
				if (term !== query) setParams(exploreParams(term, type, filters), { replace: true });
			}}
		>
			<Search
				size={20}
				aria-hidden="true"
			/>
			<input
				type="search"
				dir="auto"
				maxLength={100}
				aria-label={t("customerSearch.title")}
				placeholder={t("customerSearch.placeholder")}
				value={input.value}
				onChange={(event) => setInput({ query, value: event.target.value })}
			/>
			<CustomerButton
				type="submit"
				variant="primary"
			>
				{t("customerSearch.title")}
			</CustomerButton>
		</form>
	);
}

function ListingGrid({ type, rows, language, t }) {
	const favorites = useCatalogFavorites(type);
	return (
		<>
			{favorites.error && <p role="alert">{t("customerCatalog.favoriteError")}</p>}
			<div className={styles.grid}>
				{rows.map((row) => (
					<CatalogCard
						key={row.id}
						kind={type}
						item={row}
						language={language}
						favorites={favorites}
						t={t}
						mediaClassName={styles.image}
						detailLink
					/>
				))}
			</div>
		</>
	);
}

function ResultsGrid({ type, rows, language, t }) {
	if (catalogKinds.includes(type))
		return (
			<ListingGrid
				type={type}
				rows={rows}
				language={language}
				t={t}
			/>
		);
	return (
		<div className={styles.grid}>
			{rows.map((row) => (
				<ProviderDirectoryCard
					key={row.slug}
					provider={row}
					language={language}
					t={(key, options) => t("providerDirectory." + key, options)}
				/>
			))}
		</div>
	);
}

function ResultError({ retry, t }) {
	return (
		<div className={styles.state}>
			<p role="alert">{t("customerExplore.loadError")}</p>
			<CustomerButton onClick={retry}>{t("customerCatalog.retry")}</CustomerButton>
		</div>
	);
}

function GroupResults({ query, language, t, count }) {
	const groups = useExploreGroups(query, language);
	const loading = groups.some((group) => group.pending);
	const failure = groups.some((group) => group.error);
	const total = groups.reduce((sum, group) => sum + (group.data?.total ?? 0), 0);
	useExploreScroll(!loading);
	return (
		<div className={styles.results}>
			<p
				role="status"
				className={styles.count}
			>
				{loading ? t("customerExplore.loading") : failure ? t("customerExplore.partial") : count(total)}
			</p>
			{!loading && !failure && total === 0 && <p className={styles.state}>{t("customerSearch.empty")}</p>}
			{groups.map(({ type, data, error, retry }) => {
				if (!error && !data?.total) return null;
				const label = t("customerSearch.categories." + type);
				return (
					<section
						key={type}
						aria-label={label}
					>
						<div className={styles.groupHeader}>
							<div>
								<h2>{label}</h2>
								{data && <p className={styles.count}>{count(data.total)}</p>}
							</div>
							{data && (
								<Link to={{ search: exploreParams(query, type).toString() }}>
									{t("customerExplore.viewCategory", { category: label })}
								</Link>
							)}
						</div>
						{error ? (
							<ResultError
								retry={() => void retry()}
								t={t}
							/>
						) : (
							<ResultsGrid
								type={type}
								rows={data.rows}
								language={language}
								t={t}
							/>
						)}
					</section>
				);
			})}
		</div>
	);
}

function ListingFilters({ type, filters, rows, language, t, onApply }) {
	const value = parseCatalogQuery(type, filters);
	const definition = catalogDefinitions[type];
	const amenityOptions =
		type === "spaces"
			? [
					...new Set(
						rows
							.flatMap((row) => row.details?.amenities ?? [])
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
	function change(patch) {
		onApply(updateCatalogQuery(type, filters, patch));
	}
	const uiKey = JSON.stringify(definition.filters.map((key) => value[key]));
	return (
		<>
			<div className={styles.controls}>
				<CatalogFilters
					mobile
					kind={type}
					value={value}
					uiKey={uiKey}
					language={language}
					amenityOptions={amenityOptions}
					onApply={change}
					onClear={() => change(Object.fromEntries(definition.filters.map((key) => [key, null])))}
				/>
				<CatalogSortSelect
					value={value.sort ?? "newest"}
					onChange={(sort) => sort && change({ sort })}
					label={t("customerCatalog.sort")}
					options={catalogSorts.map((sort) => ({
						value: sort,
						label: t("customerCatalog.sorts." + sort),
						disabled: isPriceSort(sort) && Boolean(definition.unit && !value[definition.unit]),
					}))}
				/>
			</div>
			<CatalogFilterChips
				kind={type}
				value={value}
				listings={rows}
				onRemove={(field) => change({ [field]: null })}
				t={t}
			/>
		</>
	);
}

function CategoryResults({ query, type, filters, language, setParams, t, count }) {
	const results = useExploreCategory(type, filters.toString(), query, language);
	function apply(next) {
		if (next.toString() !== filters.toString()) setParams(exploreParams(query, type, next));
	}
	return (
		<div className={styles.results}>
			{catalogKinds.includes(type) ? (
				<ListingFilters
					type={type}
					filters={filters}
					rows={results.rows}
					language={language}
					t={t}
					onApply={apply}
				/>
			) : (
				<DirectoryFilters
					key={filters.toString()}
					filters={filters}
					onApply={apply}
					language={language}
					showSearch={false}
					translate={t}
					t={(key, options) => t("providerDirectory." + key, options)}
				/>
			)}
			<p
				className={styles.count}
				role="status"
			>
				{results.isPending ? t("customerExplore.loading") : results.total != null && count(results.total)}
			</p>
			{results.isError && !results.data && (
				<ResultError
					retry={() => void results.refetch()}
					t={t}
				/>
			)}
			{results.data && results.rows.length === 0 && <p className={styles.state}>{t("customerSearch.empty")}</p>}
			{results.rows.length > 0 && (
				<ResultsGrid
					type={type}
					rows={results.rows}
					language={language}
					t={t}
				/>
			)}
			{results.autoLoad && (
				<div
					ref={results.sentinel}
					aria-hidden="true"
				/>
			)}
			{results.isFetchingNextPage && (
				<p
					role="status"
					className={styles.state}
				>
					{t("customerExplore.loading")}
				</p>
			)}
			{results.isFetchNextPageError && (
				<ResultError
					retry={results.loadMore}
					t={t}
				/>
			)}
			{results.hasNextPage &&
				!results.autoLoad &&
				!results.isFetchingNextPage &&
				!results.isFetchNextPageError && (
					<div className={styles.state}>
						<CustomerButton onClick={results.loadMore}>{t("providerDirectory.loadMore")}</CustomerButton>
					</div>
				)}
			{results.rows.length > 0 && !results.hasNextPage && (
				<p className={styles.state}>{t("providerDirectory.end")}</p>
			)}
		</div>
	);
}

export function Component() {
	const { t, i18n } = useTranslation();
	const language = i18n.resolvedLanguage === "ar" ? "ar" : "en";
	const [params, setParams] = useSearchParams();
	const model = parseExploreParams(params);
	const { type, query } = model;
	const heading = t("customerExplore.title");
	const number = new Intl.NumberFormat(language);
	const count = (total) => t("customerExplore.count", { count: total, number: number.format(total) });

	useEffect(() => {
		const previous = document.title;
		document.title = heading + " | Capture";
		return () => {
			document.title = previous;
		};
	}, [heading]);

	return (
		<div className={styles.explore + " " + directoryStyles.directory}>
			<header className={styles.heading}>
				<h1>{heading}</h1>
			</header>
			<ExploreSearch
				{...model}
				t={t}
				setParams={setParams}
			/>
			<nav
				className={styles.tabs}
				aria-label={t("customerSearch.filter")}
			>
				{categories.map((category) => (
					<Link
						key={category}
						to={{ search: exploreParams(query, category, model.filters).toString() }}
						aria-current={category === type ? "page" : undefined}
					>
						{t("customerSearch.categories." + category)}
					</Link>
				))}
			</nav>
			{type === "all" ? (
				<GroupResults
					query={query}
					language={language}
					t={t}
					count={count}
				/>
			) : (
				<CategoryResults
					key={type}
					{...model}
					setParams={setParams}
					language={language}
					t={t}
					count={count}
				/>
			)}
		</div>
	);
}
