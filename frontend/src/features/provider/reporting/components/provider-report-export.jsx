import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { saveBookingDownload } from "../../bookings/api/provider-bookings.api.js";
import { isOverviewAccessError, providerOverview } from "../../overview/api/provider-overview.api.js";

export function ProviderReportExport({ period, onDenied, finance = false }) {
	const inFlight = useRef(null);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	useEffect(() => () => inFlight.current?.abort(), []);

	async function download(report) {
		if (inFlight.current) return;
		const controller = new AbortController();
		inFlight.current = controller;
		setPending(true);
		setError("");
		try {
			const blob = await (finance
				? providerOverview.financeExport(period, controller.signal)
				: providerOverview.exportReport(report, period, controller.signal));
			if (!controller.signal.aborted) {
				saveBookingDownload(
					blob,
					["provider", report.replaceAll("_", "-"), period.date_from, period.date_to].join("-") + ".csv",
				);
			}
		} catch (failure) {
			if (controller.signal.aborted) return;
			if (isOverviewAccessError(failure)) onDenied(failure.status);
			else
				setError(
					failure.status === 422
						? "This period could not be exported. Exports support up to 10,000 rows. Try a shorter period."
						: "Could not download this report. Try again.",
				);
		} finally {
			inFlight.current = null;
			if (!controller.signal.aborted) setPending(false);
		}
	}

	const label = pending ? "Exporting…" : "Export CSV";
	return (
		<>
			{finance ? (
				<Button
					type="button"
					variant="outline"
					disabled={pending}
					onClick={() => void download("booking_value")}
				>
					{label}
				</Button>
			) : (
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								variant="outline"
								disabled={pending}
							/>
						}
					>
						{label}
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuGroup>
							<DropdownMenuItem onClick={() => void download("bookings")}>
								Bookings by creation date
							</DropdownMenuItem>
							<DropdownMenuItem onClick={() => void download("booking_value")}>
								Booking value by confirmation date
							</DropdownMenuItem>
						</DropdownMenuGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
			{error && (
				<p
					role="alert"
					className="text-destructive basis-full text-sm"
				>
					{error}
				</p>
			)}
		</>
	);
}
