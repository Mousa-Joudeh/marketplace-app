import { useQueries } from "@tanstack/react-query";
import { providerBookings } from "../../provider/bookings/api/provider-bookings.api.js";
import { bookingRoute, validBookingId } from "../../provider/bookings/utils/provider-booking-model.js";
import { providerCatalog } from "../../provider/catalog/api/provider-catalog.api.js";
import { workspaceKey } from "../../provider/overview/hooks/use-provider-overview.js";
import { waitForInput } from "../search-debounce.js";

const pageSize = 5;

export function providerSearchOptions(term, accountId, enabled, sources) {
	const search = term.trim();
	const length = [...search].length;
	if (!enabled || accountId == null || length < 2 || length > 100) return [];
	return sources
		.filter(({ id }) => id !== "bookings" || length <= 32)
		.map(({ id, path, label, icon }) => ({
			queryKey: [...workspaceKey(accountId), "global-search", id, search],
			queryFn: async ({ signal }) => {
				await waitForInput(signal);
				const filters = { search, page: 1, per_page: pageSize };
				const response =
					id === "bookings"
						? await providerBookings.list(filters, signal)
						: await providerCatalog.list(id, filters, signal);
				if (!Array.isArray(response?.data)) throw new Error("Invalid search response.");
				const items = response.data.slice(0, pageSize).flatMap((record) => {
					if (!validBookingId(record?.id)) return [];
					const name = id === "bookings" ? record.reference : record.title;
					if (typeof name !== "string" || !name.trim()) return [];
					return [
						{
							id: id + ":" + record.id,
							label: name,
							icon,
							status: typeof record.status === "string" ? record.status : "",
							to: id === "bookings" ? bookingRoute(record.id) : path + "/" + record.id,
						},
					];
				});
				return { type: id, label, items, hasMore: Number(response.meta?.last_page) > 1 };
			},
			gcTime: 0,
			retry: false,
			refetchOnWindowFocus: false,
			refetchOnReconnect: false,
		}));
}

export function summarizeProviderSearch(queries) {
	const errors = queries.filter(({ isError }) => isError);
	const denied = errors.find(({ error }) => [401, 403].includes(error?.status))?.error;
	return {
		groups: denied ? [] : queries.flatMap(({ data, isSuccess }) => (isSuccess && data.items.length ? [data] : [])),
		pending: queries.some(({ isPending, isFetching }) => isPending || isFetching),
		error: errors.length ? { message: "Could not search records. Try again." } : null,
		denied,
		retry: () => errors.map((query) => query.refetch()),
	};
}

export function useProviderRecordSearch({ term, accountId, enabled, sources }) {
	return summarizeProviderSearch(useQueries({ queries: providerSearchOptions(term, accountId, enabled, sources) }));
}
