import { useState, useSyncExternalStore } from "react";
import { ArrowDown01Icon, Calendar03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { TZDate } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ammanDate, REPORTING_PRESETS, validateReportingPeriod } from "../utils/reporting-period";

const timeZone = "Asia/Amman";
const twoMonthQuery = "(min-width: 960px)";
const calendarKeys = new Set([
	"ArrowUp",
	"ArrowDown",
	"ArrowLeft",
	"ArrowRight",
	"Home",
	"End",
	"PageUp",
	"PageDown",
	"Enter",
	" ",
]);

function canShowTwoMonths() {
	return window.matchMedia(twoMonthQuery).matches;
}

function subscribeToWidth(listener) {
	const media = window.matchMedia(twoMonthQuery);
	media.addEventListener("change", listener);
	return () => media.removeEventListener("change", listener);
}

function calendarDate(value) {
	const [year, month, day] = value.split("-").map(Number);
	return new TZDate(year, month - 1, day, timeZone);
}

export function ReportingPeriodPicker({ preset, period, today, open, onOpenChange, onChange, maxDays }) {
	const showTwo = useSyncExternalStore(subscribeToWidth, canShowTwoMonths, () => false);
	const [draft, setDraft] = useState();
	const [focusCalendar, setFocusCalendar] = useState(false);
	const label = REPORTING_PRESETS.find(([id]) => id === preset)?.[1];
	const todayDate = calendarDate(today);
	const selection =
		draft?.from && draft.to ? { date_from: ammanDate(draft.from), date_to: ammanDate(draft.to) } : null;
	const error = selection ? validateReportingPeriod(selection, today, maxDays) : "";

	function openRange(next, details) {
		if (!next) return;
		setFocusCalendar(details.event?.type === "keydown");
		setDraft({ from: calendarDate(period.date_from), to: calendarDate(period.date_to) });
	}

	function apply() {
		if (!selection || error) return;
		onChange("custom", selection);
		onOpenChange(false);
	}

	return (
		<DropdownMenu
			open={open}
			onOpenChange={onOpenChange}
		>
			<DropdownMenuTrigger
				render={
					<Button
						variant="outline"
						aria-label={"Reporting period: " + label}
					/>
				}
			>
				<HugeiconsIcon
					icon={Calendar03Icon}
					aria-hidden="true"
				/>
				{label}
				<HugeiconsIcon
					icon={ArrowDown01Icon}
					className="text-muted-foreground"
					aria-hidden="true"
				/>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				className="min-w-44"
			>
				<DropdownMenuGroup>
					<DropdownMenuLabel>Reporting period</DropdownMenuLabel>
					<DropdownMenuRadioGroup
						value={preset}
						onValueChange={(value) => {
							onChange(value);
							onOpenChange(false);
						}}
					>
						{REPORTING_PRESETS.filter(([id]) => id !== "custom").map(([id, title]) => (
							<DropdownMenuRadioItem
								key={id}
								value={id}
							>
								{title}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuSub onOpenChange={openRange}>
					<DropdownMenuSubTrigger
						openOnHover
						delay={100}
						closeDelay={150}
					>
						Custom range
						{preset === "custom" && <span className="sr-only">, selected</span>}
					</DropdownMenuSubTrigger>
					<DropdownMenuSubContent
						side={showTwo ? "right" : "bottom"}
						sideOffset={4}
						className="w-max max-w-[calc(100vw-1rem)] p-0"
						role="dialog"
						aria-label="Custom reporting range"
						initialFocus={false}
					>
						<div
							onKeyDown={(event) => {
								if (calendarKeys.has(event.key)) event.stopPropagation();
							}}
						>
							<Calendar
								mode="range"
								timeZone={timeZone}
								today={todayDate}
								numberOfMonths={showTwo ? 2 : 1}
								defaultMonth={calendarDate(period.date_from)}
								endMonth={todayDate}
								disabled={{ after: todayDate }}
								selected={draft}
								onSelect={setDraft}
								resetOnSelect
								autoFocus={focusCalendar}
								showOutsideDays={!showTwo}
							/>
							<div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
								<p
									role="status"
									className="text-muted-foreground text-xs"
								>
									{selection
										? selection.date_from + " – " + selection.date_to
										: "Choose a start and end date"}
								</p>
								<Button
									type="button"
									size="sm"
									onClick={apply}
									disabled={!selection || Boolean(error)}
								>
									Apply range
								</Button>
								{error && (
									<p
										role="alert"
										className="text-destructive basis-full text-xs"
									>
										{error}
									</p>
								)}
							</div>
						</div>
					</DropdownMenuSubContent>
				</DropdownMenuSub>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
