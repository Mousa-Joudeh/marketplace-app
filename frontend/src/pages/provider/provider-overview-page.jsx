import { useState } from "react";
import { Link, useOutletContext } from "react-router";
import { Task01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ReportingPeriodPicker } from "@/features/dashboard/components/reporting-period-picker";
import { ProviderOperationalQueue } from "@/features/provider/overview/components/provider-operational-queue.jsx";
import { ProviderActivityFeed } from "@/features/provider/overview/components/provider-activity-feed.jsx";
import {
	ProviderKpis,
	ProviderOverviewCharts,
} from "@/features/provider/overview/components/provider-overview-charts.jsx";
import { ProviderOverviewCustomization } from "@/features/provider/overview/components/provider-overview-customization.jsx";
import {
	useProviderOverview,
	useWorkspaceAccessErrors,
} from "@/features/provider/overview/hooks/use-provider-overview.js";
import { ProviderReportExport } from "@/features/provider/reporting/components/provider-report-export.jsx";
import { providerMaxReportingDays } from "@/features/provider/overview/utils/provider-overview-preferences.js";
import { providerDestination } from "@/layouts/provider/provider-sidebar.jsx";

const actions = [
	{ id: "create-space", destination: "spaces", label: "Create Space", suffix: "/new" },
	{ id: "create-service", destination: "services", label: "Create Service", suffix: "/new" },
	{ id: "create-package", destination: "packages", label: "Create Package", suffix: "/new" },
	{ id: "add-equipment", destination: "equipment", label: "Add Equipment", suffix: "/new" },
	{ id: "manage-availability", destination: "availability", label: "Manage Availability" },
	{ id: "manage-bookings", destination: "bookings", label: "Manage Bookings" },
	{ id: "manage-deliveries", destination: "bookings", label: "Manage Deliveries" },
	{ id: "open-ai", destination: "ai", label: "Open AI Assistant" },
];
const enabledActions = [
	"create-space",
	"create-service",
	"create-package",
	"add-equipment",
	"manage-availability",
	"manage-bookings",
	"open-ai",
];

function QuickActions({ enabled = [] }) {
	const links = actions.flatMap((action) => {
		const destination = enabled.includes(action.id) && providerDestination(action.destination);
		return destination ? [{ ...action, to: destination + (action.suffix ?? "") }] : [];
	});
	if (!links.length) return null;
	return (
		<nav
			aria-label="Quick actions"
			className="flex flex-wrap gap-2"
		>
			{links.map(({ id, label, to }) => (
				<Link
					key={id}
					to={to}
					className={buttonVariants({ variant: "outline", className: "bg-card" })}
				>
					<HugeiconsIcon
						icon={Task01Icon}
						className="text-primary"
						aria-hidden="true"
					/>
					{label}
				</Link>
			))}
		</nav>
	);
}

export function Component() {
	const { user, registry, queue, businessName, onDenied } = useOutletContext();
	const [periodOpen, setPeriodOpen] = useState(false);
	const [customizeOpen, setCustomizeOpen] = useState(false);
	const { preferences, period, today, report, hasSelection, save, storageFailed } = useProviderOverview(
		user.id,
		registry,
		periodOpen || customizeOpen,
	);
	const denied = useWorkspaceAccessErrors(onDenied, report.error);
	if (denied) return null;

	const kpis = preferences.kpi_ids.map((id) => registry.kpis.find((definition) => definition.id === id));
	const charts = preferences.chart_ids.map((id) => registry.charts.find((definition) => definition.id === id));

	return (
		<div className="mx-auto flex max-w-screen-2xl min-w-0 flex-col gap-6">
			<header className="flex flex-wrap items-end justify-between gap-4">
				<div className="min-w-0">
					<h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
					<p className="text-muted-foreground mt-1 text-sm">
						{businessName
							? "Performance and operations for " + businessName
							: "Monitor your business performance and operations."}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<ReportingPeriodPicker
						preset={preferences.preset}
						period={period}
						today={today}
						open={periodOpen}
						onOpenChange={setPeriodOpen}
						maxDays={providerMaxReportingDays}
						onChange={(preset, custom) =>
							save({ ...preferences, preset, custom: custom ?? preferences.custom })
						}
					/>
					<ProviderReportExport
						key={[user.id, period.date_from, period.date_to].join(":")}
						period={period}
						onDenied={onDenied}
					/>
					<ProviderOverviewCustomization
						preferences={preferences}
						registry={registry}
						open={customizeOpen}
						onOpenChange={setCustomizeOpen}
						onSave={save}
					/>
				</div>
			</header>
			<section
				aria-label="Business KPIs"
				className="@container flex min-w-0 flex-col gap-3"
			>
				<QuickActions enabled={enabledActions} />
				<div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
					<span>
						{period.date_from} – {period.date_to} · {registry.timezone}
					</span>
					{report.data?.previous_period && (
						<span>
							Previous period: {report.data.previous_period.from} – {report.data.previous_period.until}
						</span>
					)}
				</div>
				{storageFailed && (
					<p
						role="status"
						className="text-muted-foreground text-sm"
					>
						Layout changes apply for this visit. Browser storage is unavailable.
					</p>
				)}
				{report.isError && (
					<div
						role="alert"
						className="flex flex-wrap items-center gap-2 text-sm"
					>
						<p>Could not load the selected report.</p>
						<Button
							variant="outline"
							size="sm"
							onClick={() => report.refetch()}
						>
							Retry report
						</Button>
					</div>
				)}
				<ProviderKpis
					definitions={kpis}
					data={report.data}
					pending={hasSelection && report.isPending}
					failed={report.isError}
				/>
			</section>
			<ProviderOverviewCharts
				definitions={charts}
				charts={report.data?.charts}
				failed={report.isError}
				queue={<ProviderOperationalQueue query={queue} />}
			/>
			<ProviderActivityFeed
				accountId={user.id}
				period={period}
				onDenied={onDenied}
			/>
		</div>
	);
}
