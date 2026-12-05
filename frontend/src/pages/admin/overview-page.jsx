import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { admin } from "@/services/admin";
import { SmartOperationalQueue } from "@/features/dashboard/components/smart-operational-queue";
import { Download01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RecentActivityTables } from "@/features/dashboard/components/recent-activity-tables";
import { MarketplaceIntelligence } from "@/features/dashboard/components/marketplace-intelligence";
import { MarketplaceActivityFeed } from "@/features/dashboard/components/marketplace-activity-feed";
import { reportMatchesSelection } from "@/features/dashboard/api/overview.api";
import { DashboardCustomization } from "@/features/dashboard/components/dashboard-customization";
import { OverviewAnalytics } from "@/features/dashboard/components/overview-analytics";
import { OverviewKpiGrid } from "@/features/dashboard/components/overview-kpi-grid";
import { OverviewQuickActions } from "@/features/dashboard/components/overview-quick-actions";
import { ReportingPeriodPicker } from "@/features/dashboard/components/reporting-period-picker";
import { useOverviewReport } from "@/features/dashboard/hooks/use-overview-report";
import { downloadOverviewCsv } from "@/features/dashboard/utils/overview-csv";
import { ammanDate, reportingPeriod } from "@/features/dashboard/utils/reporting-period";

export function OverviewPage({ resolveDestination }) {
	const [preset, setPreset] = useState("last-30");
	const [custom, setCustom] = useState(null);
	const [today, setToday] = useState(ammanDate);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [customizeOpen, setCustomizeOpen] = useState(false);
	const [requestedExplorer, setRequestedExplorer] = useState(null);
	const editing = pickerOpen || customizeOpen;
	const period = reportingPeriod(preset, today, custom);
	const { registry, preferences, layout, explorer, report, savePreferences } = useOverviewReport(
		period,
		editing,
		requestedExplorer,
	);
	const queue = useQuery({
		queryKey: ["work-queue", "smart-summary"],
		queryFn: ({ signal }) => admin.smartQueue({ per_page: 1 }, signal),
		refetchInterval: editing ? false : 60_000,
	});
	const definitions = new Map(registry.data?.kpis.map((kpi) => [kpi.id, kpi]));
	const selected = layout?.kpi_ids.filter((id) => definitions.has(id)) ?? [];
	const ready = layout && reportMatchesSelection(report.data, period, layout, explorer);
	const displayed = ready ? report.data : null;
	const featured = layout?.featured_kpi_id ?? null;
	const incomplete =
		displayed && Object.values(displayed.kpis).some(({ state }) => ["error", "unavailable"].includes(state));
	const upstreamError = registry.isError || preferences.isError;
	const operationalWidgets = (
		<div className="flex min-w-0 flex-col gap-3">
			<SmartOperationalQueue query={queue} />
			<MarketplaceIntelligence
				period={period}
				resolveDestination={resolveDestination}
			/>
		</div>
	);

	useEffect(() => {
		if (editing) return;
		const timer = window.setInterval(() => setToday(ammanDate()), 60_000);
		return () => window.clearInterval(timer);
	}, [editing]);

	function changePeriod(id, range) {
		setToday(ammanDate());
		setPreset(id);
		if (range) setCustom(range);
	}

	return (
		<div className="mx-auto flex max-w-screen-2xl min-w-0 flex-col gap-6">
			<header className="flex flex-wrap items-end justify-between gap-4">
				<div className="min-w-0">
					<h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
					<p className="text-muted-foreground mt-1 text-sm">
						Monitor your marketplace performance and operations.
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<ReportingPeriodPicker
						preset={preset}
						period={period}
						today={today}
						open={pickerOpen}
						onOpenChange={setPickerOpen}
						onChange={changePeriod}
					/>
					<Button
						variant="outline"
						disabled={!displayed || !report.isSuccess}
						onClick={() => downloadOverviewCsv(displayed, layout, explorer)}
					>
						<HugeiconsIcon
							icon={Download01Icon}
							aria-hidden="true"
						/>
						Export CSV
					</Button>
					<DashboardCustomization
						open={customizeOpen}
						onOpenChange={setCustomizeOpen}
						configuration={preferences.data}
						registry={registry.data}
						onSave={savePreferences}
						onReload={preferences.refetch}
					/>
				</div>
			</header>
			{upstreamError ? (
				<div
					role="alert"
					className="flex flex-wrap items-center gap-3"
				>
					<p>Could not load dashboard setup.</p>
					<Button
						variant="outline"
						onClick={() => Promise.all([registry.refetch(), preferences.refetch()])}
					>
						Retry
					</Button>
				</div>
			) : (
				<section
					aria-label="Executive KPIs"
					className="@container flex min-w-0 flex-col gap-3"
				>
					{registry.data && layout && (
						<OverviewQuickActions
							actions={registry.data.quick_actions}
							selected={layout.quick_action_ids}
							report={displayed}
							queueCount={queue.data?.counts?.by_type.pending_providers}
							resolveDestination={resolveDestination}
						/>
					)}
					{displayed && (
						<div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
							<span>
								{displayed.period.date_from} – {displayed.period.date_to} · Asia/Amman
							</span>
							{displayed.period.is_partial && (
								<span>
									Includes today so far
									{displayed.period.previous?.is_partial
										? " · Compared through the same local time"
										: ""}
								</span>
							)}
						</div>
					)}
					{(report.isError || incomplete || (report.isSuccess && !displayed)) && (
						<div
							role="alert"
							className="flex flex-wrap items-center gap-2 text-sm"
						>
							<span>
								{displayed
									? "Some KPI values could not be loaded."
									: "Could not load the selected report."}
							</span>
							<Button
								variant="outline"
								size="sm"
								onClick={() => report.refetch()}
							>
								Retry report
							</Button>
						</div>
					)}
					{!displayed && !report.isError && !report.isSuccess && (
						<div
							aria-label="Loading executive KPIs"
							aria-busy="true"
							className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-3"
						>
							{Array.from({ length: selected.length || 4 }, (_, index) => (
								<Skeleton
									key={index}
									className="h-36 rounded-xl"
								/>
							))}
						</div>
					)}
					{displayed && selected.length === 0 && (
						<p className="text-muted-foreground text-sm">No KPI cards are available for this selection.</p>
					)}
					{displayed && selected.length > 0 && (
						<OverviewKpiGrid
							key={period.date_from + ":" + period.date_to}
							selected={selected}
							featured={featured}
							definitions={definitions}
							report={displayed}
							resolveDestination={resolveDestination}
						/>
					)}
				</section>
			)}
			{registry.data && layout ? (
				<OverviewAnalytics
					charts={registry.data.charts}
					preferences={layout}
					explorer={explorer}
					onExplorerChange={setRequestedExplorer}
					report={displayed}
					period={period}
					failed={report.isError || (report.isSuccess && !displayed)}
					resolveDestination={resolveDestination}
					operationalQueue={operationalWidgets}
				/>
			) : (
				operationalWidgets
			)}
			<div className="@container min-w-0">
				<div className="grid min-w-0 items-start gap-4 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,32%)] @3xl:items-stretch">
					<RecentActivityTables />
					<MarketplaceActivityFeed resolveDestination={resolveDestination} />
				</div>
			</div>
		</div>
	);
}
