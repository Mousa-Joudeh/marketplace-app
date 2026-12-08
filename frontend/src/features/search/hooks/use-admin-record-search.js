import { useQuery } from "@tanstack/react-query";
import { getSearchGroups, searchAdmin } from "../api/admin-search.api";

import { waitForInput } from "../search-debounce.js";

export function useAdminRecordSearch({ term, payment, valid, enabled, accountId, resolvePath }) {
	const activeTerm = enabled && valid && accountId != null ? term : null;
	const query = useQuery({
		queryKey: ["admin-global-search", accountId, activeTerm, payment],
		queryFn: async ({ signal }) => {
			await waitForInput(signal);
			return searchAdmin(activeTerm, payment, signal);
		},
		enabled: activeTerm !== null,
		gcTime: 0,
		retry: false,
	});

	return {
		groups: activeTerm === null ? [] : getSearchGroups(query.data, resolvePath, payment),
		pending: activeTerm !== null && (query.isPending || query.isFetching),
		error: activeTerm !== null && query.isError ? query.error : null,
		retry: query.refetch,
	};
}
