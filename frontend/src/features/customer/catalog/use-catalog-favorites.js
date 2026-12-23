import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	changeCatalogFavorite,
	loadCatalogCustomer,
	loadCatalogFavorites,
	verifyCatalogCustomer,
} from "./catalog-api.js";

const identityKey = ["catalog-customer"];
const favorites = "customer-favorites";
const pendingByClient = new WeakMap();

export function favoriteScope(customer) {
	return [favorites, customer];
}

async function readIdentity(client, signal) {
	let customer;
	try {
		customer = await loadCatalogCustomer(signal);
	} finally {
		if (!signal?.aborted) {
			client.removeQueries({
				predicate: ({ queryKey }) => queryKey[0] === favorites && queryKey[1] !== customer,
			});
		}
	}
	return customer;
}

export function useFavoriteCustomer(enabled = true) {
	const client = useQueryClient();
	return useQuery({
		queryKey: identityKey,
		queryFn: ({ signal }) => readIdentity(client, signal),
		enabled,
		staleTime: 0,
		retry: false,
		refetchOnWindowFocus: "always",
	});
}

export function checkFavoriteSessionError(client, error) {
	if (error.name !== "FavoriteSessionChanged" && ![401, 403, 419].includes(error.status)) return;
	client.removeQueries({ queryKey: [favorites] });
	void client.invalidateQueries({ queryKey: identityKey });
}

function updateSavedPages(data, kind, listing, remove, notes) {
	if (!data || (!remove && notes === undefined)) return data;
	const matches = (item) => item.type === kind && item.listingId === listing;
	const removed = remove && data.pages.some((page) => page.items.some(matches));
	return {
		...data,
		pages: data.pages.map((page) => ({
			...page,
			total: removed ? Math.max(0, page.total - 1) : page.total,
			items: remove
				? page.items.filter((item) => !matches(item))
				: page.items.map((item) => (matches(item) && item.listing ? { ...item, notes } : item)),
		})),
	};
}

export async function mutateCustomerFavorite(client, { customer, kind, listing, remove = false, notes, origin }) {
	if (!Number.isSafeInteger(customer) || client.getQueryData(identityKey) !== customer) {
		throw new Error("Customer session changed");
	}
	const listingId = String(listing);
	const lock = JSON.stringify([customer, kind, listingId]);
	const pending = pendingByClient.get(client) ?? new Set();
	if (pending.has(lock)) throw new Error("Favorite update already in progress");
	pendingByClient.set(client, pending);
	pending.add(lock);
	const scope = favoriteScope(customer);
	let attempted = false;
	try {
		if (notes !== undefined) {
			const source = origin && client.getQueryState(origin);
			if (
				source?.status !== "success" ||
				source.isInvalidated ||
				!source.data?.pages.some((page) =>
					page.items.some((item) => item.type === kind && item.listingId === listingId && item.listing),
				)
			)
				throw new Error("The favorite is no longer available");
		}
		attempted = true;
		const response = await changeCatalogFavorite(kind, listingId, remove, customer, notes);
		await verifyCatalogCustomer(customer);
		if (client.getQueryData(identityKey) !== customer) return;
		await client.cancelQueries({ queryKey: scope });
		if (client.getQueryData(identityKey) !== customer) return;
		if (notes === undefined) {
			client.setQueryData([...scope, "ids", kind], (previous) => {
				if (!previous) return previous;
				const next = new Set(previous);
				if (remove) next.delete(listingId);
				else next.add(listingId);
				return next;
			});
		}
		const savedNotes = response?.data?.notes;
		if (notes !== undefined && savedNotes !== null && typeof savedNotes !== "string") {
			void client.invalidateQueries({ queryKey: scope });
			throw new Error("Invalid note response");
		}
		client.setQueriesData({ queryKey: [...scope, "saved"] }, (data) =>
			updateSavedPages(data, kind, listingId, remove, savedNotes),
		);
		if (notes === undefined) void client.invalidateQueries({ queryKey: scope });
	} catch (error) {
		checkFavoriteSessionError(client, error);
		if (attempted) void client.invalidateQueries({ queryKey: scope });
		throw error;
	} finally {
		pending.delete(lock);
	}
}

export function useCatalogFavorites(kind, enabled = true) {
	const client = useQueryClient();
	const identity = useFavoriteCustomer(enabled);
	const customer = identity.data;
	const ready = enabled && Number.isSafeInteger(customer) && !identity.isFetching && !identity.isError;
	const result = useQuery({
		queryKey: [...favoriteScope(customer), "ids", kind],
		queryFn: async ({ signal }) => {
			try {
				return await loadCatalogFavorites(kind, customer, signal);
			} catch (error) {
				checkFavoriteSessionError(client, error);
				throw error;
			}
		},
		enabled: ready,
		retry: false,
		refetchOnWindowFocus: false,
	});
	const mutation = useMutation({
		mutationFn: (change) => mutateCustomerFavorite(client, change),
	});
	return {
		guest: enabled && customer === "guest" && !identity.isFetching && !identity.isError,
		ids: ready && !result.isError ? result.data : undefined,
		busy: mutation.isPending,
		error: enabled && (result.isError || identity.isError || mutation.isError),
		toggle: (listing) => {
			if (ready && !result.isError && result.data && !mutation.isPending) {
				mutation.mutate({ customer, kind, listing, remove: result.data.has(String(listing)) });
			}
		},
	};
}
