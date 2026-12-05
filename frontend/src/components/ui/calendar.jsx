"use client";

import { ArrowDown01Icon, ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { DayPicker, getDefaultClassNames } from "react-day-picker";
import { buttonVariants } from "@/components/ui/button";

const chevrons = { left: ArrowLeft01Icon, right: ArrowRight01Icon, down: ArrowDown01Icon };

export function Calendar({ className, classNames, components, showOutsideDays = true, ...props }) {
	const defaults = getDefaultClassNames();
	const navigation = cn(
		buttonVariants({ variant: "ghost", size: "icon" }),
		"size-(--calendar-cell) aria-disabled:opacity-50",
	);
	return (
		<DayPicker
			data-slot="calendar"
			showOutsideDays={showOutsideDays}
			className={cn("bg-popover text-popover-foreground p-3 [--calendar-cell:2.125rem]", className)}
			classNames={{
				...defaults,
				months: "relative flex gap-4",
				month: "min-w-0",
				nav: "absolute inset-x-0 top-0 flex items-center justify-between",
				button_previous: navigation,
				button_next: navigation,
				month_caption:
					"flex h-(--calendar-cell) items-center justify-center px-(--calendar-cell) text-sm font-semibold",
				month_grid: "border-collapse",
				weekday: "text-muted-foreground h-8 text-center text-xs font-normal",
				day: "size-(--calendar-cell) p-0 text-center",
				day_button: cn(
					buttonVariants({ variant: "ghost", size: "icon" }),
					"size-(--calendar-cell) rounded-md font-medium aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
				),
				selected: "[&_button]:bg-foreground [&_button]:text-background",
				range_start: "bg-muted rounded-s-md",
				range_middle: "bg-muted [&_button]:bg-transparent [&_button]:text-foreground",
				range_end: "bg-muted rounded-e-md",
				today: "font-semibold [&_button:not([aria-pressed=true])]:ring-1 [&_button:not([aria-pressed=true])]:ring-inset [&_button:not([aria-pressed=true])]:ring-border",
				outside: "text-muted-foreground",
				hidden: "invisible",
				...classNames,
			}}
			components={{
				Chevron: ({ className: iconClass, orientation }) => (
					<HugeiconsIcon
						icon={chevrons[orientation] ?? ArrowDown01Icon}
						className={cn("size-4", iconClass)}
						aria-hidden="true"
					/>
				),
				...components,
			}}
			{...props}
		/>
	);
}
