import { formatChartValue } from "../utils/overview-chart-model";

export function OverviewChartTooltip({ active, payload, entries, isDate, formatValue = formatChartValue }) {
	const point = payload?.[0]?.payload;
	const row = point?.points ? point : point?.payload;
	if (!active || !row?.points) return null;

	return (
		<div className="bg-popover text-popover-foreground flex max-w-60 min-w-36 flex-col gap-2 rounded-lg border px-3 py-2 text-xs shadow-sm">
			<p className="font-semibold">{isDate ? (row.date ?? row.label) : row.label}</p>
			<dl className="flex flex-col gap-1.5">
				{entries.map((entry) => {
					const reading = row.points[entry.key];
					if (!reading) return null;
					return (
						<div
							key={entry.key}
							className="flex justify-between gap-4"
						>
							<dt className="text-muted-foreground">
								{entry.label}
								{isDate && reading.key && <span className="block">{reading.range ?? reading.key}</span>}
							</dt>
							<dd className="font-medium tabular-nums">{formatValue(reading.value)}</dd>
						</div>
					);
				})}
			</dl>
		</div>
	);
}
