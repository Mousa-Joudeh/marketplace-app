import { useEffect, useRef, useState } from "react";
import { LayoutGrid, List, Search } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { customerLoginPath } from "../../../app/router/guards/require-customer.jsx";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { homepageSearchPath } from "../../../config/customer-catalog.js";
import { mutateCustomerFavorite, useFavoriteCustomer } from "../catalog/use-catalog-favorites.js";
import { FavoriteItem } from "./favorite-item.jsx";
import { favoriteParams, favoriteSearch, favoriteSorts, favoriteTypes, readFavoriteFilters } from "./favorites-api.js";
import { useFavoritesResults } from "./use-favorites-results.js";
import styles from "./favorites.module.css";

const viewKey = "capture.customer.favorites-view.v1";

function preferredView() {
	try {
		return window.localStorage.getItem(viewKey) === "list" ? "list" : "grid";
	} catch {
		return "grid";
	}
}

function SavedSearch({ query, onSearch, t }) {
	const [input, setInput] = useState({ query, text: query });
	if (input.query !== query) setInput({ query, text: query });
	const term = favoriteSearch(input.text);
	useEffect(() => {
		if (term === query) return;
		const timer = setTimeout(() => onSearch(term), 275);
		return () => clearTimeout(timer);
	}, [onSearch, query, term]);
	return (
		<form
			className={styles.search}
			role="search"
			onSubmit={(event) => {
				event.preventDefault();
				if (term !== query) onSearch(term);
			}}
		>
			<Search
				size={19}
				aria-hidden="true"
			/>
			<input
				type="search"
				aria-label={t("search")}
				placeholder={t("search")}
				dir="auto"
				value={input.text}
				onChange={(event) => setInput({ query, text: Array.from(event.target.value).slice(0, 120).join("") })}
			/>
		</form>
	);
}

function ResultsError({ retry, t }) {
	return (
		<div className={styles.state}>
			<p role="alert">{t("loadError")}</p>
			<CustomerButton onClick={retry}>{t("retry")}</CustomerButton>
		</div>
	);
}

function SavedEmpty({ filters, change, t }) {
	return (
		<div className={styles.state}>
			{filters.query ? (
				<>
					<p>{t("noMatches")}</p>
					<CustomerButton onClick={() => change({ query: "" }, true)}>{t("clearSearch")}</CustomerButton>
				</>
			) : filters.type !== "all" ? (
				<>
					<p>{t("emptyCategory")}</p>
					<CustomerButton onClick={() => change({ type: "all" })}>{t("viewAllSaved")}</CustomerButton>
				</>
			) : (
				<>
					<p>{t("empty")}</p>
					<CustomerButton
						to={homepageSearchPath()}
						variant="primary"
					>
						{t("explore")}
					</CustomerButton>
				</>
			)}
		</div>
	);
}

function SavedCollection({ customer, language, translate }) {
	const t = (key, options) => translate("customerSaved." + key, options);
	const [searchParams, setParams] = useSearchParams();
	const filters = readFavoriteFilters(searchParams);
	const [view, setView] = useState(preferredView);
	const client = useQueryClient();
	const results = useFavoritesResults(customer, filters);
	const status = useRef(null);
	const number = new Intl.NumberFormat(language);
	const { items, total } = results;

	function change(patch, replace = false) {
		const next = favoriteParams({ ...filters, ...patch });
		if (next.toString() !== searchParams.toString()) setParams(next, { replace });
	}

	function chooseView(next) {
		setView(next);
		try {
			window.localStorage.setItem(viewKey, next);
		} catch {
			// The selected view can still be used for the current visit.
		}
	}

	return (
		<>
			<SavedSearch
				query={filters.query}
				t={t}
				onSearch={(query) => change({ query }, true)}
			/>
			<nav
				className={styles.tabs}
				aria-label={t("categories")}
			>
				{favoriteTypes.map((type) => (
					<Link
						key={type}
						aria-current={filters.type === type ? "page" : undefined}
						to={{ search: favoriteParams({ ...filters, type }).toString() }}
					>
						{translate("customerSearch.categories." + type)}
					</Link>
				))}
			</nav>
			<div className={styles.options}>
				<p
					className={styles.muted}
					role="status"
					tabIndex={-1}
					ref={status}
				>
					{results.isPending
						? t("loading")
						: total !== undefined && t("count", { count: total, number: number.format(total) })}
				</p>
				<div className={styles.actions}>
					<label className={styles.sort}>
						<span>{t("sort")}</span>
						<select
							value={filters.sort}
							onChange={(event) => change({ sort: event.target.value })}
						>
							{favoriteSorts.map((sort) => (
								<option
									key={sort}
									value={sort}
								>
									{t("sorts." + sort)}
								</option>
							))}
						</select>
					</label>
					<div
						className={styles.views}
						role="group"
						aria-label={t("view")}
					>
						{[
							["grid", LayoutGrid],
							["list", List],
						].map(([mode, Icon]) => (
							<button
								key={mode}
								type="button"
								aria-pressed={view === mode}
								aria-label={t(mode)}
								title={t(mode)}
								onClick={() => chooseView(mode)}
							>
								<Icon
									size={19}
									aria-hidden="true"
								/>
							</button>
						))}
					</div>
				</div>
			</div>
			{results.isError && !results.data && (
				<ResultsError
					t={t}
					retry={() => void results.refetch()}
				/>
			)}
			{results.isSuccess && total === 0 && (
				<SavedEmpty
					filters={filters}
					change={change}
					t={t}
				/>
			)}
			{items.length > 0 && (
				<ul
					className={view === "grid" ? styles.grid : styles.list}
					aria-label={t("results")}
				>
					{items.map((item) => (
						<FavoriteItem
							key={item.type + ":" + item.listingId}
							item={item}
							view={view}
							t={translate}
							language={language}
							onRemoved={() => status.current?.focus({ preventScroll: true })}
							mutate={(patch) =>
								mutateCustomerFavorite(client, {
									customer,
									kind: item.type,
									listing: item.listingId,
									origin: results.origin,
									...patch,
								})
							}
						/>
					))}
				</ul>
			)}
			{results.autoLoad && (
				<div
					ref={results.sentinel}
					aria-hidden="true"
				/>
			)}
			{results.isFetchingNextPage && (
				<p
					className={styles.state}
					role="status"
				>
					{t("loading")}
				</p>
			)}
			{results.isFetchNextPageError && (
				<ResultsError
					t={t}
					retry={results.loadMore}
				/>
			)}
			{results.isRefetchError && (
				<ResultsError
					t={t}
					retry={() => void results.refetch()}
				/>
			)}
			{results.hasNextPage &&
				!results.autoLoad &&
				!results.isFetchingNextPage &&
				!results.isFetchNextPageError && (
					<div className={styles.state}>
						<CustomerButton onClick={results.loadMore}>{t("loadMore")}</CustomerButton>
					</div>
				)}
			{items.length > 0 && !results.hasNextPage && <p className={styles.state}>{t("end")}</p>}
		</>
	);
}

export function Component() {
	const { t: translate, i18n } = useTranslation();
	const t = (key) => translate("customerSaved." + key);
	const identity = useFavoriteCustomer();
	const title = t("title");
	useEffect(() => {
		const previous = document.title;
		document.title = title + " | Capture";
		return () => {
			document.title = previous;
		};
	}, [title]);
	return (
		<div className={styles.saved}>
			<header>
				<h1>{title}</h1>
			</header>
			{identity.isFetching || identity.isPending ? (
				<p role="status">{t("checking")}</p>
			) : identity.isError ? (
				<ResultsError
					t={t}
					retry={() => void identity.refetch()}
				/>
			) : Number.isSafeInteger(identity.data) ? (
				<SavedCollection
					key={identity.data}
					customer={identity.data}
					language={i18n.resolvedLanguage === "ar" ? "ar" : "en"}
					translate={translate}
				/>
			) : (
				<div className={styles.state}>
					<p>{t(identity.data === "guest" ? "guest" : "denied")}</p>
					<CustomerButton
						to={customerLoginPath}
						variant="primary"
					>
						{t("signIn")}
					</CustomerButton>
				</div>
			)}
		</div>
	);
}
