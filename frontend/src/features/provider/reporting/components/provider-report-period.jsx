import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ReportingPeriodPicker } from "@/features/dashboard/components/reporting-period-picker";
import { ammanDate, reportingPeriod } from "@/features/dashboard/utils/reporting-period.js";
import { reportingDays } from "../utils/provider-reporting-model.js";

export function ProviderReportPeriod({ period, preset, invalid, onChange, optional = false }) {
	const [open, setOpen] = useState(false);
	const today = ammanDate();
	return (
		<div className="grid gap-1">
			<div className="flex flex-wrap items-center gap-2">
				<ReportingPeriodPicker
					preset={preset}
					period={period ?? reportingPeriod("last-30", today)}
					today={today}
					maxDays={reportingDays}
					open={open}
					onOpenChange={setOpen}
					onChange={(next, custom) => onChange(reportingPeriod(next, today, custom))}
				/>
				{optional && (
					<Button
						type="button"
						variant="ghost"
						disabled={!period && !invalid}
						onClick={() => onChange(null)}
					>
						All dates
					</Button>
				)}
			</div>
			<p className="text-muted-foreground text-xs">
				{period ? period.date_from + " – " + period.date_to + " · Asia/Amman" : "All dates · Asia/Amman"}
			</p>
			{invalid && (
				<p
					role="status"
					className="text-muted-foreground text-xs"
				>
					The URL date range is invalid. Showing the default range for this page.
				</p>
			)}
		</div>
	);
}
