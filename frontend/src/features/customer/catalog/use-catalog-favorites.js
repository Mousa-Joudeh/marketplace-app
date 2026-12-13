import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { changeCatalogFavorite, loadCatalogCustomer, loadCatalogFavorites } from "./catalog-api.js";

export function useCatalogFavorites(kind) {
	const client = useQueryClient();
	const identity = useQuery({
		queryKey: ["catalog-customer"],
		queryFn: ({ signal }) => loadCatalogCustomer(signal),
		gcTime: 0,
		staleTime: 0,
	});
	const customer = identity.data;
	const active = Number.isSafeInteger(customer);
	const ready = active && !identity.isFetching && !identity.isError;
	const key = ["catalog-favorites", customer, kind];
	const favorites = useQuery({
		queryKey: key,
		queryFn: ({ signal }) => loadCatalogFavorites(kind, customer, signal),
		enabled: ready,
		gcTime: 0,
		refetchOnWindowFocus: false,
	});
	const mutation = useMutation({
		mutationFn: ({ listing, saved }) => changeCatalogFavorite(kind, listing, saved, customer),
		onSuccess: (_, { listing, saved }) => {
			client.setQueryData(key, (current) => {
				if (!current) return current;
				const result = new Set(current);
				if (saved) result.delete(listing);
				else result.add(listing);
				return result;
			});
		},
		onError: () => {
			void client.invalidateQueries({ queryKey: ["catalog-customer"] });
		},
	});
	return {
		guest: customer === "guest" && !identity.isFetching && !identity.isError,
		ids: ready && !favorites.isError ? favorites.data : undefined,
		busy: mutation.isPending,
		error: favorites.isError || identity.isError || mutation.isError,
		toggle: (listing) => {
			if (ready && !favorites.isError && favorites.data && !mutation.isPending) {
				mutation.mutate({ listing, saved: favorites.data.has(listing) });
			}
		},
	};
}
