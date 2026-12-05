import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { formatChartValue } from "../utils/overview-chart-model";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0") + ":00");
const fills = [18, 33, 48, 65, 86];
const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -24, ArrowDown: 24 };
const unobserved = { backgroundImage: "repeating-linear-gradient(135deg, transparent 0 3px, var(--border) 3px 4px)" };

function duration(seconds) {
	const hrs = Math.floor(seconds / 3600);
	const mins = Math.floor((seconds % 3600) / 60);
	const rest = seconds % 60;
	return [hrs ? hrs + "h" : null, mins ? mins + "m" : null, rest ? rest + "s" : null].filter(Boolean).join(" ");
}

function inspection(point, index) {
	const time = weekdays[Math.floor(index / 24)] + " " + hours[index % 24];
	return (
		time +
		(point?.observed_seconds > 0
			? " · " +
				formatChartValue(point.value) +
				" bookings created · " +
				duration(point.observed_seconds) +
				" observed"
			: " · Unobserved")
	);
}

export function BookingCreationHeatmap({ readings, period }) {
	const [selection, setSelection] = useState("current");
	const [focus, setFocus] = useState(0);
	const [hover, setHover] = useState(null);
	const refs = useRef([]);
	const activePeriod =
		selection === "previous" && readings.previous.length
			? "previous"
			: readings.current.length
				? "current"
				: "previous";
	const current = readings[activePeriod];
	const cells = new Map(current.map((cell) => [(cell.weekday - 1) * 24 + cell.hour, cell]));
	const max = Math.max(1, ...[...readings.current, ...readings.previous].map((cell) => cell.value ?? 0));
	const index = hover ?? focus;

	function navigate(event, position) {
		let next;
		if (Object.hasOwn(moves, event.key)) next = position + moves[event.key];
		else if (event.key === "Home") next = Math.floor(position / 24) * 24;
		else if (event.key === "End") next = Math.floor(position / 24) * 24 + 23;
		else return;
		event.preventDefault();
		next = Math.max(0, Math.min(167, next));
		refs.current[next]?.focus();
	}

	return (
		<div className="flex min-w-0 flex-col gap-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-muted-foreground text-xs">Bookings created by weekday and hour · Asia/Amman</p>
				{readings.previous.length > 0 && !!readings.current.length && (
					<div
						className="flex gap-1"
						role="group"
						aria-label="Heatmap comparison"
					>
						{["current", "previous"].map((choice) => (
							<Button
								key={choice}
								type="button"
								size="sm"
								variant={activePeriod === choice ? "secondary" : "ghost"}
								aria-pressed={activePeriod === choice}
								onClick={() => setSelection(choice)}
							>
								{choice === "current" ? "Current" : "Previous"}
							</Button>
						))}
					</div>
				)}
			</div>
			{activePeriod === "previous" && period.previous && (
				<p className="text-muted-foreground text-xs">
					Previous period · {period.previous.date_from} – {period.previous.date_to}
					{period.previous.is_partial ? " · Partial" : ""}
				</p>
			)}
			<div
				className="min-w-0 overflow-x-auto pb-1"
				onMouseLeave={() => setHover(null)}
			>
				<div
					role="grid"
					aria-label="Booking creation by local weekday and hour"
					className="flex min-w-[39rem] flex-col gap-1"
				>
					<div
						role="row"
						className="grid grid-cols-[3rem_repeat(24,minmax(0,1fr))] gap-1 text-center"
					>
						<span
							role="columnheader"
							className="sr-only"
						>
							Weekday
						</span>
						<span aria-hidden="true" />
						{hours.map((label, hour) => (
							<span
								role="columnheader"
								aria-label={label}
								key={label}
								className="text-muted-foreground text-[0.625rem] tabular-nums"
							>
								{hour % 3 === 0 ? label.slice(0, 2) : ""}
							</span>
						))}
					</div>
					{weekdays.map((day, row) => (
						<div
							role="row"
							key={day}
							className="grid grid-cols-[3rem_repeat(24,minmax(0,1fr))] gap-1"
						>
							<span
								role="rowheader"
								className="text-muted-foreground self-center text-xs"
							>
								<abbr title={day}>{day.slice(0, 3)}</abbr>
							</span>
							{hours.map((hour, column) => {
								const position = row * 24 + column;
								const point = cells.get(position);
								const seen = point?.observed_seconds > 0;
								const level = point?.value > 0 ? Math.ceil((point.value / max) * fills.length) - 1 : -1;
								const style = !seen
									? unobserved
									: level >= 0
										? {
												backgroundColor:
													"color-mix(in oklab, var(--primary) " +
													fills[level] +
													"%, var(--background))",
											}
										: undefined;
								return (
									<div
										key={hour}
										role="gridcell"
										className="min-w-0"
									>
										<button
											ref={(node) => {
												refs.current[position] = node;
											}}
											type="button"
											aria-label={inspection(point, position)}
											tabIndex={focus === position ? 0 : -1}
											className={cn(
												"focus-visible:outline-ring block h-5 w-full rounded-sm border focus-visible:outline-2",
												seen && level < 0 && "bg-muted",
											)}
											style={style}
											onFocus={() => {
												setFocus(position);
												setHover(null);
											}}
											onMouseEnter={() => setHover(position)}
											onKeyDown={(event) => navigate(event, position)}
										/>
									</div>
								);
							})}
						</div>
					))}
				</div>
			</div>
			<p
				role="status"
				className="bg-muted/60 text-foreground min-h-8 rounded-md px-2.5 py-2 text-xs tabular-nums"
			>
				{inspection(cells.get(index), index)}
			</p>
			<div
				aria-label="Heatmap intensity legend"
				className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
			>
				<span>Less</span>
				<span
					className="flex gap-1"
					aria-hidden="true"
				>
					{fills.map((fill) => (
						<span
							key={fill}
							className="size-3 rounded-sm border"
							style={{
								backgroundColor: "color-mix(in oklab, var(--primary) " + fill + "%, var(--background))",
							}}
						/>
					))}
				</span>
				<span>More</span>
				<span className="inline-flex items-center gap-1">
					<span className="bg-muted size-3 rounded-sm border" />
					Observed zero
				</span>
				<span className="inline-flex items-center gap-1">
					<span
						style={unobserved}
						className="size-3 rounded-sm border"
					/>
					Unobserved
				</span>
			</div>
		</div>
	);
}
