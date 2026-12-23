import { useCatalogFavorites } from "../catalog/use-catalog-favorites.js";

export function useSpaceFavorites(enabled) {
	const favorites = useCatalogFavorites("spaces", enabled);
	return { ...favorites, busy: favorites.busy ? true : null };
}
