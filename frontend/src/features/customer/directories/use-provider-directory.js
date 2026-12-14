import { useEffect, useLayoutEffect, useRef } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocation, useNavigationType } from "react-router";
import { loadProviderDirectory } from "./provider-directory-api.js";

const scrollPositions = new Map();
const historyLimit = 60;
const autoPageLimit = 3;

function useDirectoryScroll(entry, restore, ready) {
	const positionedEntry = useRef(null);
	useLayoutEffect(() => {
		if (restore && !ready) return;

		function remember() {
			scrollPositions.delete(entry);
			scrollPositions.set(entry, window.scrollY);
			if (scrollPositions.size > historyLimit) scrollPositions.delete(scrollPositions.keys().next().value);
		}

		// Let native history scrolling settle before positioning a new entry once.
		const frame = window.requestAnimationFrame(() => {
			if (positionedEntry.current !== entry) {
				positionedEntry.current = entry;
				const top = restore ? (scrollPositions.get(entry) ?? 0) : 0;
				if (window.scrollY !== top) window.scrollTo({ top, behavior: "instant" });
			}
			if (!ready) return;
			window.addEventListener("scroll", remember, { passive: true });
			remember();
		});
		return () => {
			window.cancelAnimationFrame(frame);
			window.removeEventListener("scroll", remember);
		};
	}, [entry, ready, restore]);
}

export function useProviderDirectory(type, filters, language) {
	const { key } = useLocation();
	const restore = useNavigationType() === "POP";
	const sentinel = useRef(null);
	const query = useInfiniteQuery({
		queryKey: ["provider-directory", key, type, filters, language],
		// Keep each history entry's in-flight page reusable across remounts.
		queryFn: ({ pageParam }) => loadProviderDirectory(type, filters, language, pageParam),
		initialPageParam: 1,
		getNextPageParam: (page) => page.nextPage,
		staleTime: Infinity,
		gcTime: 30 * 60_000,
		retry: false,
	});
	const { data, fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } = query;
	const pages = data?.pages ?? [];
	const observeNextPage = hasNextPage && pages.length < autoPageLimit && typeof IntersectionObserver !== "undefined";
	useDirectoryScroll(key, restore, Boolean(data));

	useEffect(() => {
		if (!observeNextPage || !sentinel.current || isFetching || isFetchNextPageError) return;
		let active = true;
		const observer = new IntersectionObserver(
			(entries) => {
				if (!active || !entries.some((entry) => entry.isIntersecting)) return;
				stopObserving();
				void fetchNextPage({ cancelRefetch: false });
			},
			{ rootMargin: "0px 0px 120px" },
		);
		function stopObserving() {
			active = false;
			observer.disconnect();
		}
		observer.observe(sentinel.current);
		return stopObserving;
	}, [key, observeNextPage, fetchNextPage, isFetching, isFetchNextPageError]);

	const providers = [
		...new Map(pages.flatMap((page) => page.providers.map((provider) => [provider.slug, provider]))).values(),
	];
	return {
		providers,
		total: pages.at(-1)?.total ?? 0,
		sentinel,
		observeNextPage,
		isPending: query.isPending,
		isInitialError: query.isError && !data,
		isFetchingNextPage: query.isFetchingNextPage,
		isFetchNextPageError,
		hasNextPage,
		showLoadMore: hasNextPage && !observeNextPage,
		loadMore: () => {
			if (hasNextPage && !isFetching) void fetchNextPage({ cancelRefetch: false });
		},
		retry: () => void query.refetch({ cancelRefetch: false }),
	};
}
