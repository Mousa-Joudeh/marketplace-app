import { useEffect, useLayoutEffect, useRef } from "react";
import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { useLocation, useNavigationType } from "react-router";
import { catalogKinds } from "../../../config/customer-catalog.js";
import { catalogPage, loadCatalog, loadMixedCatalog } from "../catalog/catalog-api.js";
import { catalogApiQuery, parseCatalogQuery, updateCatalogQuery } from "../catalog/catalog-query.js";
import { directoryFilters, loadProviderDirectory } from "../directories/provider-directory-api.js";
import { categories, marketplaceSearchParams, searchCategory, searchTerm } from "../search/marketplace-search.js";

const positions = new Map();
const previews = 3;
const queryOptions = { staleTime: 60_000, retry: false, refetchOnWindowFocus: false };
const isListing = (type) => catalogKinds.includes(type);

export function exploreParams(query, type, filters = new URLSearchParams()) {
	const params = new URLSearchParams();
	const term = searchTerm(query);
	const category = searchCategory(type);
	if (term) params.set("q", term);
	if (category === "all") return params;
	params.set("type", category);
	const validated = isListing(category) ? updateCatalogQuery(category, filters, {}) : directoryFilters(filters);
	validated.delete("search");
	for (const [key, value] of validated) params.append(key, value);
	return params;
}

export function parseExploreParams(params) {
	const query = searchTerm(params.get("q"));
	const type = searchCategory(params.get("type"));
	const filters = exploreParams("", type, params);
	filters.delete("type");
	return { query, type, filters };
}

function listingResults({ listings, meta }) {
	return {
		rows: listings,
		total: meta.total,
		nextPage: meta.current_page < Math.min(1000, meta.last_page) ? meta.current_page + 1 : undefined,
	};
}

async function loadExplorePage(type, filters, query, language, page, signal, preview = false) {
	const params = new URLSearchParams(filters);
	if (query) params.set("search", query);
	if (!isListing(type)) {
		const result = await loadProviderDirectory(
			type === "creatives" ? "creative" : "company",
			params,
			language,
			page,
			signal,
			preview ? previews : undefined,
		);
		return { rows: result.providers, total: result.total, nextPage: result.nextPage };
	}
	const accepted = parseCatalogQuery(type, params);
	accepted.search = query;
	const api = new URLSearchParams(catalogApiQuery({ ...accepted, page }, language));
	if (preview) api.set("per_page", String(previews));
	return listingResults(await loadCatalog(type, api, signal));
}

async function loadListingPreviews(query, language, signal) {
	const params = marketplaceSearchParams(query, language, previews);
	params.set("image_limit", "5");
	const response = await loadMixedCatalog(params, signal);
	return Object.fromEntries(
		catalogKinds.map((type) => {
			try {
				return [type, listingResults(catalogPage(type, response?.[type]))];
			} catch {
				return [type, null];
			}
		}),
	);
}

export function useExploreGroups(query, language) {
	const listings = useQuery({
		...queryOptions,
		queryKey: ["explore-listing-previews", query, language],
		queryFn: ({ signal }) => loadListingPreviews(query, language, signal),
	});
	const types = categories.slice(1);
	const groups = useQueries({
		queries: types.map((type) => ({
			...queryOptions,
			queryKey: ["explore-preview", type, query, language],
			enabled: !isListing(type) || listings.isError || (listings.isSuccess && !listings.data[type]),
			queryFn: ({ signal }) => loadExplorePage(type, "", query, language, 1, signal, true),
		})),
	});
	return types.map((type, index) => {
		const mixed = listings.data?.[type];
		const group = groups[index];
		if (mixed) return { type, data: mixed };
		return { type, data: group.data, pending: group.isPending, error: group.isError, retry: group.refetch };
	});
}

export function useExploreScroll(ready) {
	const { key } = useLocation();
	const restore = useNavigationType() === "POP";
	const positioned = useRef(null);
	useLayoutEffect(() => {
		if (restore && !ready) return;
		function remember() {
			positions.delete(key);
			positions.set(key, window.scrollY);
			if (positions.size > 60) positions.delete(positions.keys().next().value);
		}
		let listening = false;
		const frame = requestAnimationFrame(() => {
			if (positioned.current !== key) {
				positioned.current = key;
				window.scrollTo({ top: restore ? (positions.get(key) ?? 0) : 0, behavior: "instant" });
			}
			if (ready) {
				window.addEventListener("scroll", remember, { passive: true });
				listening = true;
				remember();
			}
		});
		return () => {
			cancelAnimationFrame(frame);
			if (listening) window.removeEventListener("scroll", remember);
		};
	}, [key, ready, restore]);
}

export function useExploreCategory(type, filters, query, language) {
	const { key } = useLocation();
	const sentinel = useRef(null);
	const result = useInfiniteQuery({
		...queryOptions,
		queryKey: ["explore-category", key, type, filters, query, language],
		queryFn: ({ pageParam, signal }) => loadExplorePage(type, filters, query, language, pageParam, signal),
		initialPageParam: 1,
		getNextPageParam: (page) => page.nextPage,
		staleTime: Infinity,
		gcTime: 30 * 60_000,
	});
	const { data, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = result;
	const pages = data?.pages ?? [];
	const autoLoad = hasNextPage && pages.length < 3 && typeof IntersectionObserver !== "undefined";
	useExploreScroll(!result.isPending);

	useEffect(() => {
		if (!autoLoad || isFetching || isFetchNextPageError || !sentinel.current) return;
		let active = true;
		const observer = new IntersectionObserver(
			(entries) => {
				if (!active || !entries.some((entry) => entry.isIntersecting)) return;
				active = false;
				observer.disconnect();
				void fetchNextPage({ cancelRefetch: false });
			},
			{ rootMargin: "0px 0px 120px" },
		);
		observer.observe(sentinel.current);
		return () => {
			active = false;
			observer.disconnect();
		};
	}, [key, autoLoad, isFetching, isFetchNextPageError, fetchNextPage]);

	const rows = [...new Map(pages.flatMap((page) => page.rows.map((row) => [row.id ?? row.slug, row]))).values()];
	return {
		...result,
		rows,
		total: pages.at(-1)?.total,
		sentinel,
		autoLoad,
		loadMore: () => {
			if (hasNextPage && !isFetching) void fetchNextPage({ cancelRefetch: false });
		},
	};
}
