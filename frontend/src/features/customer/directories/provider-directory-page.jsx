import { useEffect, useId } from "react";
import { ArrowDown, Search } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import {
	catalogKinds,
	providerDirectoryKindForPath,
	providerDirectoryPaths,
} from "../../../config/customer-catalog.js";
import { CatalogLookup } from "../catalog/catalog-select.jsx";
import { directoryFilters, directoryPageSize, providerSorts } from "./provider-directory-api.js";
import { ProviderDirectoryCard } from "./provider-directory-card.jsx";
import { useProviderDirectory } from "./use-provider-directory.js";
import styles from "./provider-directory.module.css";

function FilterSelect({ name, label, value, options }) {
	const id = useId();
	return (
		<div className={styles.field}>
			<label htmlFor={id}>{label}</label>
			<select
				id={id}
				name={name}
				defaultValue={value}
			>
				{options.map(([option, text]) => (
					<option
						key={option}
						value={option}
					>
						{text}
					</option>
				))}
			</select>
		</div>
	);
}

export function DirectoryFilters({ filters, onApply, language, t, translate, showSearch = true }) {
	const number = new Intl.NumberFormat(language);
	const minimum = filters.get("min_rating") ?? "";
	const ratings = [...new Set(["1", "2", "3", "4", "5", ...(minimum ? [minimum] : [])])].sort((a, b) => a - b);
	return (
		<form
			className={styles.filters}
			role="search"
			aria-label={t("filterLabel")}
			onSubmit={(event) => {
				event.preventDefault();
				onApply(directoryFilters(new FormData(event.currentTarget)));
			}}
		>
			{showSearch && (
				<label className={`${styles.field} ${styles.search}`}>
					<span>{t("search")}</span>
					<span className={styles.searchInput}>
						<Search
							size={18}
							aria-hidden="true"
						/>
						<input
							type="search"
							name="search"
							dir="auto"
							defaultValue={filters.get("search") ?? ""}
							placeholder={t("searchHint")}
							maxLength={100}
						/>
					</span>
				</label>
			)}
			<label className={styles.field}>
				<span>{t("city")}</span>
				<input
					name="city"
					dir="auto"
					defaultValue={filters.get("city") ?? ""}
					placeholder={t("anyCity")}
					maxLength={100}
				/>
			</label>
			<div className={styles.category}>
				<CatalogLookup
					name="category"
					label={t("category")}
					value={filters.get("category") ?? ""}
					language={language}
					t={translate}
				/>
			</div>
			<FilterSelect
				name="listing_type"
				label={t("listingType")}
				value={filters.get("listing_type") ?? ""}
				options={[["", t("anyListing")], ...catalogKinds.map((kind) => [kind, t(`listing.${kind}`)])]}
			/>
			<FilterSelect
				name="min_rating"
				label={t("minimumRating")}
				value={minimum}
				options={[
					["", t("anyRating")],
					...ratings.map((value) => [value, t("ratingAndUp", { number: number.format(value) })]),
				]}
			/>
			<FilterSelect
				name="sort"
				label={t("sortLabel")}
				value={filters.get("sort") ?? "name"}
				options={providerSorts.map((sort) => [sort, t(`sort.${sort}`)])}
			/>
			<div className={styles.filterActions}>
				<CustomerButton
					type="submit"
					variant="primary"
				>
					{t("apply")}
				</CustomerButton>
				{filters.size > 0 && (
					<CustomerButton onClick={() => onApply(new URLSearchParams())}>{t("clear")}</CustomerButton>
				)}
			</div>
		</form>
	);
}

function DirectorySkeletons({ count }) {
	return Array.from({ length: count }, (_, index) => (
		<li
			key={index}
			className={styles.skeleton}
			aria-hidden="true"
		>
			<div />
			<div />
			<div />
		</li>
	));
}

export function Component() {
	const { t: translate, i18n } = useTranslation();
	const t = (key, options) => translate(`providerDirectory.${key}`, options);
	const heading = useId();
	const { pathname } = useLocation();
	const kind = providerDirectoryKindForPath(pathname);
	const title = t(`title.${kind}`);
	const [params, setParams] = useSearchParams();
	const filters = directoryFilters(params);
	const queryString = filters.toString();
	const language = i18n.resolvedLanguage === "ar" ? "ar" : "en";
	const directory = useProviderDirectory(kind === "companies" ? "company" : "creative", queryString, language);
	const number = new Intl.NumberFormat(language);
	const progress = t("progress", {
		loaded: number.format(directory.providers.length),
		total: number.format(directory.total),
	});
	useEffect(() => {
		const previousTitle = document.title;
		document.title = `${title} | Capture`;
		return () => {
			document.title = previousTitle;
		};
	}, [title]);

	return (
		<div className={styles.directory}>
			<header className={styles.hero}>
				<div>
					<h1 id={heading}>{title}</h1>
					<p>{t(`intro.${kind}`)}</p>
				</div>
				<nav
					className={styles.typeNav}
					aria-label={t("providerType")}
				>
					{Object.entries(providerDirectoryPaths).map(([key, path]) => (
						<Link
							key={key}
							to={{ pathname: path, search: queryString }}
							aria-current={key === kind ? "page" : undefined}
						>
							{t(`tab.${key}`)}
						</Link>
					))}
				</nav>
			</header>
			<DirectoryFilters
				key={kind + queryString}
				filters={filters}
				language={language}
				t={t}
				translate={translate}
				onApply={(next) => {
					if (next.toString() !== params.toString()) setParams(next);
				}}
			/>
			<section aria-labelledby={heading}>
				<p
					className={styles.progress}
					role="status"
					aria-atomic="true"
				>
					{directory.isPending ? t("loading") : directory.isInitialError ? null : progress}
				</p>
				{(directory.isPending || directory.providers.length > 0) && (
					<ul
						className={styles.grid}
						aria-busy={directory.isPending || directory.isFetchingNextPage}
					>
						{directory.providers.map((provider) => (
							<li key={provider.slug}>
								<ProviderDirectoryCard
									provider={provider}
									language={language}
									t={t}
								/>
							</li>
						))}
						{directory.isPending && <DirectorySkeletons count={directoryPageSize} />}
					</ul>
				)}
				<div className={styles.resultEnd}>
					{directory.observeNextPage && (
						<span
							ref={directory.sentinel}
							className={styles.resultSentinel}
							aria-hidden="true"
						/>
					)}
					{(directory.isInitialError || directory.isFetchNextPageError) && (
						<>
							<p role="alert">{t(directory.isInitialError ? "error" : "moreError")}</p>
							<CustomerButton onClick={directory.isInitialError ? directory.retry : directory.loadMore}>
								{t("retry")}
							</CustomerButton>
						</>
					)}
					{directory.showLoadMore && !directory.isFetchNextPageError && (
						<CustomerButton
							icon={ArrowDown}
							onClick={directory.loadMore}
							aria-disabled={directory.isFetchingNextPage}
						>
							{t(directory.isFetchingNextPage ? "loadingMore" : "loadMore")}
						</CustomerButton>
					)}
					{directory.isFetchingNextPage && (
						<p
							role="status"
							className={directory.showLoadMore ? "sr-only" : undefined}
						>
							{t("loadingMore")}
						</p>
					)}
					{!directory.isPending && !directory.isInitialError && !directory.hasNextPage && (
						<p>{t(directory.providers.length ? "end" : "empty")}</p>
					)}
				</div>
			</section>
		</div>
	);
}
