import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth";
import {
	overviewSelection,
	readOverviewPreferences,
	readOverviewRegistry,
	readOverviewReport,
	writeOverviewPreferences,
} from "../api/overview.api";

export function useOverviewReport(period, editing, requestedExplorer) {
	const { data: account } = useSession();
	const client = useQueryClient();
	const accountId = account?.id;
	const preferencesKey = ["admin-overview-preferences", accountId];
	const registry = useQuery({
		queryKey: ["admin-overview-registry", accountId],
		queryFn: ({ signal }) => readOverviewRegistry(signal),
		enabled: accountId != null,
		staleTime: 60_000,
	});
	const preferences = useQuery({
		queryKey: preferencesKey,
		queryFn: ({ signal }) => readOverviewPreferences(signal),
		enabled: accountId != null,
		refetchOnWindowFocus: !editing,
	});
	const layout =
		preferences.data && registry.data ? overviewSelection(preferences.data.preferences, registry.data.kpis) : null;
	const charts = registry.data?.charts ?? [];
	const explorer =
		charts.find(({ id }) => id === requestedExplorer)?.id ??
		charts.find(({ id }) => id === "new_bookings_trend")?.id ??
		charts[0]?.id ??
		null;
	const report = useQuery({
		queryKey: [
			"admin-overview-report",
			accountId,
			period.date_from,
			period.date_to,
			layout?.kpi_ids,
			layout?.chart_widget_ids,
			explorer,
		],
		queryFn: ({ signal }) => readOverviewReport(period, layout, signal, explorer),
		enabled: accountId != null && Boolean(registry.data && layout),
		refetchInterval: editing ? false : 60_000,
		refetchOnWindowFocus: !editing,
	});

	async function savePreferences(body) {
		await client.cancelQueries({ queryKey: preferencesKey, exact: true });
		const next = await writeOverviewPreferences(body);
		if (client.getQueryData(["admin-session"])?.id === accountId) {
			client.setQueryData(preferencesKey, next);
		}
		return next;
	}

	return {
		registry,
		preferences,
		layout,
		explorer,
		report,
		savePreferences,
	};
}
