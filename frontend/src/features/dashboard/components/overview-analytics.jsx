import { div as MotionDiv } from "motion/react-m";
import { usePreferences } from "@/app/providers/preferences";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OverviewChartCard } from "./overview-chart-card";

function ExplorerSelector({ label, value, onChange, charts }) {
	return (
		<Select
			value={value}
			onValueChange={onChange}
			items={charts.map(({ id, label }) => ({ value: id, label }))}
		>
			<SelectTrigger
				aria-label={label}
				className="max-w-full min-w-0"
			>
				<SelectValue />
			</SelectTrigger>
			<SelectContent
				alignItemWithTrigger={false}
				align="end"
				className="w-72 max-w-[min(var(--available-width),calc(100vw-2rem))] min-w-0"
			>
				<SelectGroup>
					{charts.map(({ id, label }) => (
						<SelectItem
							key={id}
							value={id}
							className="[&>span:first-child]:min-w-0 [&>span:first-child]:shrink [&>span:first-child]:whitespace-normal"
						>
							{label}
						</SelectItem>
					))}
				</SelectGroup>
			</SelectContent>
		</Select>
	);
}

export function OverviewAnalytics({
	charts,
	preferences,
	explorer,
	onExplorerChange,
	report,
	period,
	failed,
	resolveDestination,
	operationalQueue,
}) {
	const { motionReduced } = usePreferences();
	const registry = new Map(charts.map((chart) => [chart.id, chart]));
	const active = registry.get(explorer);
	const widgets = preferences.chart_widget_ids.map((id) => registry.get(id)).filter(Boolean);
	const reportPeriod = report?.period ?? period;
	if (!active && widgets.length === 0) return operationalQueue;

	function card(definition, large = false) {
		return (
			<OverviewChartCard
				key={definition.id}
				definition={definition}
				chart={report?.charts[definition.id]}
				period={reportPeriod}
				large={large}
				failed={failed}
				resolveDestination={resolveDestination}
			/>
		);
	}

	return (
		<MotionDiv
			initial={motionReduced ? false : { opacity: 0.85 }}
			animate={{ opacity: 1 }}
			transition={{ duration: motionReduced ? 0 : 0.18 }}
			className="flex min-w-0 flex-col gap-6"
		>
			{active && (
				<section
					aria-labelledby="overview-explorer-title"
					className="@container flex min-w-0 flex-col gap-3"
				>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2
							id="overview-explorer-title"
							className="text-lg font-semibold tracking-tight"
						>
							Business Performance Explorer
						</h2>
					</div>
					<div className="grid min-w-0 items-start gap-4 @2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @2xl:items-stretch">
						<div className="flex min-w-0 flex-col gap-2">
							<div className="flex justify-end">
								<ExplorerSelector
									label="Main Explorer chart"
									value={explorer}
									onChange={onExplorerChange}
									charts={charts}
								/>
							</div>
							{card(active, true)}
						</div>
						{operationalQueue}
					</div>
				</section>
			)}
			{!active && operationalQueue}
			{widgets.length > 0 && (
				<section
					aria-labelledby="overview-widgets-title"
					className="@container flex min-w-0 flex-col gap-3"
				>
					<h2
						id="overview-widgets-title"
						className="text-lg font-semibold tracking-tight"
					>
						Chart widgets
					</h2>
					<div className="grid min-w-0 gap-4 @3xl:grid-cols-2">
						{widgets.map((definition) => card(definition))}
					</div>
				</section>
			)}
		</MotionDiv>
	);
}
