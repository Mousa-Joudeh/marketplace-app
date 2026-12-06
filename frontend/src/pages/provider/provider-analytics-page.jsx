import { useOutletContext, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { Button } from "@/components/ui/button";
import {
	ProviderKpis,
	ProviderOverviewCharts,
} from "@/features/provider/overview/components/provider-overview-charts.jsx";
import { providerOverview } from "@/features/provider/overview/api/provider-overview.api.js";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { matchingReport } from "@/features/provider/overview/utils/provider-overview-model.js";
import { ProviderReportPeriod } from "@/features/provider/reporting/components/provider-report-period.jsx";
import { ProviderReportExport } from "@/features/provider/reporting/components/provider-report-export.jsx";
import { periodFilters, reportPeriod } from "@/features/provider/reporting/utils/provider-reporting-model.js";

export function Component() {
	const { user, registry, onDenied } = useOutletContext();
	const [params, setParams] = useSearchParams();
	const range = reportPeriod(params);
	const { period } = range;
	const compare = params.get("compare") !== "off";
	const selection = { kpi_ids: registry.kpis.map(({ id }) => id), chart_ids: registry.charts.map(({ id }) => id) };
	const report = useQuery({
		queryKey: [...workspaceKey(user.id), "analytics", period, compare, selection],
		queryFn: async ({ signal }) => {
			const { data } = await providerOverview.analytics(period, selection, compare, signal);
			if (!matchingReport(data, period, selection))
				throw new Error("The report did not match the selected period.");
			return data;
		},
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, report.error);
	if (denied) return null;

	function change(nextPeriod, nextCompare) {
		setParams({ ...periodFilters(nextPeriod), ...(nextCompare ? {} : { compare: "off" }) });
	}

	return (
		<div className="mx-auto grid max-w-screen-2xl min-w-0 gap-6">
			<PageHeading
				title="Analytics"
				description="Compare booking and review metrics across reporting periods."
			/>
			<div className="flex flex-wrap items-start gap-3">
				<ProviderReportPeriod
					{...range}
					onChange={(next) => change(next, compare)}
				/>
				<label className="flex min-h-9 items-center gap-2 text-sm">
					<input
						type="checkbox"
						checked={compare}
						onChange={(event) => change(period, event.target.checked)}
					/>
					Compare previous period
				</label>
				<ProviderReportExport
					key={[user.id, period.date_from, period.date_to].join(":")}
					period={period}
					onDenied={onDenied}
				/>
			</div>
			{report.data?.previous_period && (
				<p className="text-muted-foreground text-sm">
					Previous period {report.data.previous_period.from} – {report.data.previous_period.until}
				</p>
			)}
			{report.isError && (
				<div
					role="alert"
					className="flex flex-wrap items-center gap-2 text-sm"
				>
					<p>Could not load this report.</p>
					<Button
						type="button"
						size="sm"
						variant="outline"
						onClick={() => report.refetch()}
					>
						Retry report
					</Button>
				</div>
			)}
			<section
				aria-label="Business KPIs"
				className="@container min-w-0"
			>
				<ProviderKpis
					definitions={registry.kpis}
					data={report.data}
					pending={report.isPending}
					failed={report.isError}
				/>
			</section>
			<ProviderOverviewCharts
				definitions={registry.charts}
				charts={report.data?.charts}
				failed={report.isError}
			/>
		</div>
	);
}
