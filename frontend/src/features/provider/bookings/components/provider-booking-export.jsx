import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { providerBookings, saveBookingDownload } from "../api/provider-bookings.api.js";

export function ProviderBookingFile({ bookingId, item, kind, onDenied }) {
	const controller = useRef(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	useEffect(() => () => controller.current?.abort(), []);
	const file = kind === "delivery" ? item.file : item.attachment;
	if (!file) return null;
	async function download() {
		if (controller.current) return;
		const request = new AbortController();
		controller.current = request;
		setBusy(true);
		setError("");
		try {
			const blob = await providerBookings.downloadFile(bookingId, item, kind, request.signal);
			if (!request.signal.aborted) saveBookingDownload(blob, file.name || "booking-file");
		} catch (failure) {
			if (request.signal.aborted) return;
			if ([401, 403].includes(failure.status)) onDenied(failure.status);
			else setError(workspaceError(failure));
		} finally {
			controller.current = null;
			if (!request.signal.aborted) setBusy(false);
		}
	}
	return (
		<div className="grid justify-items-start gap-1">
			<Button
				type="button"
				size="sm"
				variant="outline"
				className="h-auto max-w-full wrap-anywhere whitespace-normal"
				disabled={busy}
				onClick={download}
			>
				{busy ? "Downloading…" : "Download " + (file.name ?? "file")}
			</Button>
			{error && (
				<p
					role="alert"
					className="text-sm"
				>
					{error}
				</p>
			)}
		</div>
	);
}

export function ProviderBookingExport({ filters, onDenied }) {
	const [open, setOpen] = useState(false);
	const controller = useRef(null);
	useEffect(() => () => controller.current?.abort(), []);
	async function exportCsv(dates) {
		controller.current?.abort();
		const request = new AbortController();
		controller.current = request;
		try {
			const blob = await providerBookings.export({ ...filters, ...dates }, request.signal);
			if (request.signal.aborted) return;
			saveBookingDownload(blob, "provider-bookings-" + dates.from + "-" + dates.until + ".csv");
			setOpen(false);
		} catch (error) {
			if (request.signal.aborted) return;
			if ([401, 403].includes(error.status)) onDenied(error.status);
			else {
				const message =
					error.status === 422
						? "Choose a valid creation range of up to 366 days with no more than 10,000 matching bookings."
						: workspaceError(error);
				throw Object.assign(new Error(message), { status: 422, errors: { export: [message] } });
			}
		}
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(value) => {
				if (!value) controller.current?.abort();
				setOpen(value);
			}}
		>
			<DialogTrigger render={<Button variant="outline" />}>Export CSV</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Export bookings</DialogTitle>
					<DialogDescription>
						Export all matching results by creation date in Asia/Amman. Current search, status and sorting
						will apply.
					</DialogDescription>
				</DialogHeader>
				{open && (
					<IdentityForm
						label="Download CSV"
						onSubmit={exportCsv}
					>
						<IdentityField
							name="from"
							type="date"
							label="Export from"
							defaultValue={filters.from}
							required
						/>
						<IdentityField
							name="until"
							type="date"
							label="Export until"
							defaultValue={filters.until}
							required
						/>
					</IdentityForm>
				)}
			</DialogContent>
		</Dialog>
	);
}
