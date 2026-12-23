import { useEffect, useRef } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router";
import { checkFavoriteSessionError, favoriteScope } from "../catalog/use-catalog-favorites.js";
import { useExploreScroll } from "../explore/use-explore-results.js";
import { loadFavoritePage } from "./favorites-api.js";

export function useFavoritesResults(customer, filters) {
	const client = useQueryClient();
	const { key } = useLocation();
	const sentinel = useRef(null);
	const origin = [...favoriteScope(customer), "saved", key, filters.type, filters.sort, filters.query];
	const result = useInfiniteQuery({
		queryKey: origin,
		queryFn: async ({ pageParam, signal }) => {
			try {
				return await loadFavoritePage(customer, filters, pageParam, signal);
			} catch (error) {
				checkFavoriteSessionError(client, error);
				throw error;
			}
		},
		initialPageParam: 1,
		getNextPageParam: (page) => page.nextPage,
		staleTime: 60_000,
		gcTime: 15 * 60_000,
		retry: false,
		refetchOnWindowFocus: false,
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

	const items = new Map();
	for (const page of pages) {
		for (const item of page.items) items.set(item.type + ":" + item.listingId, item);
	}
	return {
		...result,
		origin,
		items: [...items.values()],
		total: pages.at(-1)?.total,
		sentinel,
		autoLoad,
		loadMore: () => {
			if (hasNextPage && !isFetching) void fetchNextPage({ cancelRefetch: false });
		},
	};
}
