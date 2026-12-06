import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ammanDate, reportingPeriod } from "../../../dashboard/utils/reporting-period.js";
import { isOverviewAccessError, providerOverview } from "../api/provider-overview.api.js";
import { matchingReport } from "../utils/provider-overview-model.js";
import {
	overviewPreferences,
	readOverviewPreferences,
	writeOverviewPreferences,
} from "../utils/provider-overview-preferences.js";

export function workspaceKey(accountId) {
	return ["provider", "workspace", accountId];
}

export function useWorkspaceAccessErrors(onDenied, ...errors) {
	const status = errors.find(isOverviewAccessError)?.status;
	useEffect(() => {
		if (status) onDenied(status);
	}, [onDenied, status]);
	return Boolean(status);
}

export function useProviderOverview(accountId, registry, editing) {
	const [saved, setSaved] = useState(() => readOverviewPreferences(accountId));
	const [storageFailed, setStorageFailed] = useState(false);
	const [today, setToday] = useState(ammanDate);
	const preferences = overviewPreferences(saved, registry, today);
	const period = reportingPeriod(preferences.preset, today, preferences.custom);
	const { kpi_ids, chart_ids } = preferences;
	const hasSelection = kpi_ids.length + chart_ids.length > 0;

	useEffect(() => {
		if (editing) return;
		const refresh = () => setToday(ammanDate());
		const timer = window.setInterval(refresh, 60_000);
		window.addEventListener("focus", refresh);
		return () => {
			window.clearInterval(timer);
			window.removeEventListener("focus", refresh);
		};
	}, [editing]);

	const report = useQuery({
		queryKey: [...workspaceKey(accountId), "report", period, kpi_ids, chart_ids],
		queryFn: async ({ signal }) => {
			const { data } = await providerOverview.report(period, { kpi_ids, chart_ids }, signal);
			if (!matchingReport(data, period, { kpi_ids, chart_ids }))
				throw new Error("The report did not match the selection.");
			return data;
		},
		enabled: hasSelection,
		gcTime: 0,
	});

	function save(next) {
		const valid = overviewPreferences(next, registry, ammanDate());
		setToday(ammanDate());
		setSaved(valid);
		setStorageFailed(!writeOverviewPreferences(accountId, valid));
	}

	return { preferences, period, today, report, hasSelection, save, storageFailed };
}

export function useProviderActivity(accountId, filters) {
	return useInfiniteQuery({
		queryKey: [...workspaceKey(accountId), "activity", filters],
		queryFn: ({ pageParam, signal }) => providerOverview.activity({ ...filters, cursor: pageParam }, signal),
		initialPageParam: null,
		getNextPageParam: (page) => page.next_cursor ?? undefined,
		gcTime: 0,
	});
}
