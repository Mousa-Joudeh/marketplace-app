import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { providerBookings } from "../api/provider-bookings.api.js";
import { bookingFileError, bookingFileTypes, safeDeliveryUrl } from "../utils/provider-booking-model.js";

function invalid(message) {
	return Object.assign(new Error(message), { status: 422, errors: { delivery: [message] } });
}

export function ProviderDeliveryEditor({
	booking,
	previous,
	hasSuccessor,
	onClose,
	onSaved,
	refreshHistory,
	onDenied,
}) {
	const [source, setSource] = useState("file");
	const [file, setFile] = useState(null);
	const [reviewRequired, setReviewRequired] = useState(false);
	const [reviewing, setReviewing] = useState(false);
	const [reviewError, setReviewError] = useState("");
	const [recent, setRecent] = useState(null);
	const active = useRef(null);
	const refreshingHistory = useRef(false);
	useEffect(() => () => active.current?.abort(), []);
	const blocked =
		booking.status !== "confirmed" ||
		hasSuccessor ||
		Boolean(previous && recent?.some((row) => String(row.previous_delivery_id) === String(previous.id)));

	async function submit(values) {
		if (blocked || reviewRequired) throw invalid("Review the refreshed delivery history before saving again.");
		const link = source === "link" ? safeDeliveryUrl(values.external_url.trim()) : null;
		const error =
			source === "file" ? bookingFileError(file) : !link ? "Enter an HTTPS link without credentials." : "";
		if (error) throw invalid(error);
		const request = new AbortController();
		active.current = request;
		const payload = {
			title: values.title.trim(),
			delivery_type: values.delivery_type,
			notes: values.notes.trim() || null,
			...(previous
				? { previous_delivery_id: previous.id }
				: values.booking_item_id
					? { booking_item_id: values.booking_item_id }
					: {}),
			...(source === "file" ? { file } : { external_url: link }),
		};
		try {
			await providerBookings.createDelivery(booking.id, payload, request.signal);
		} catch (failure) {
			if (request.signal.aborted) return;
			if ([401, 403].includes(failure.status)) {
				onDenied(failure.status);
				return;
			}
			if (failure.status === 409 || !failure.status || failure.status >= 500) {
				setReviewRequired(true);
				await review();
				throw invalid(
					failure.status === 409
						? "The booking or version changed. Review the current history."
						: "Delivery could not be confirmed. Check the history before sending again.",
				);
			}
			throw failure;
		} finally {
			active.current = null;
		}
		if (!request.signal.aborted) onSaved();
	}

	async function review() {
		if (refreshingHistory.current) return;
		refreshingHistory.current = true;
		setReviewing(true);
		setReviewError("");
		setRecent(null);
		try {
			setRecent(await refreshHistory());
		} catch (error) {
			setReviewError(workspaceError(error));
		} finally {
			refreshingHistory.current = false;
			setReviewing(false);
		}
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !active.current) onClose();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-auto">
				<DialogHeader>
					<DialogTitle>{previous ? "Create delivery version" : "Add delivery"}</DialogTitle>
					<DialogDescription>
						Saved deliveries are immutable. Upload a file or share an HTTPS link.
					</DialogDescription>
				</DialogHeader>
				{previous && (
					<p className="text-sm">
						Successor to #{previous.id} · {previous.delivery_type}{" "}
						{previous.booking_item_id ? "· Item #" + previous.booking_item_id : ""}
					</p>
				)}
				{blocked && (
					<p
						role="alert"
						className="text-sm"
					>
						This booking or predecessor is no longer eligible for this delivery.
					</p>
				)}
				{reviewRequired && (
					<div className="grid gap-2">
						<p className="text-sm">
							Check whether the delivery already appears in history before attempting another save.
						</p>
						{recent && (
							<ul
								className="grid max-h-32 gap-1 overflow-auto text-sm"
								aria-label="Recent delivery versions"
							>
								{recent.length ? (
									recent.map(({ id, title }) => (
										<li key={id}>
											#{id} · {title}
										</li>
									))
								) : (
									<li>No recent versions.</li>
								)}
							</ul>
						)}
						<div className="flex flex-wrap gap-2">
							<Button
								type="button"
								variant="outline"
								disabled={reviewing}
								onClick={review}
							>
								{reviewing ? "Refreshing…" : "Refresh recent history"}
							</Button>
							{recent && !blocked && !reviewing && (
								<Button
									type="button"
									variant="outline"
									onClick={() => {
										if (!refreshingHistory.current) setReviewRequired(false);
									}}
								>
									Allow another attempt
								</Button>
							)}
						</div>
						{reviewError && <p role="alert">{reviewError}</p>}
					</div>
				)}
				<IdentityForm
					label="Create delivery"
					onSubmit={submit}
				>
					<IdentityField
						name="title"
						label="Delivery title"
						maxLength={255}
						required
						defaultValue={previous?.title ?? ""}
					/>
					<IdentityField
						name="delivery_type"
						label="Delivery type"
						options={
							previous?.delivery_type === "final"
								? [["final", "Final"]]
								: [
										["draft", "Draft"],
										["final", "Final"],
									]
						}
					/>
					{!previous && (
						<IdentityField
							name="booking_item_id"
							label="Booking item"
							options={[
								["", "Whole booking"],
								...(booking.items ?? []).map((item) => [String(item.id), item.title_snapshot]),
							]}
						/>
					)}
					<IdentityField
						name="source"
						label="Delivery source"
						value={source}
						options={[
							["file", "Upload file"],
							["link", "HTTPS link"],
						]}
						onChange={(e) => {
							setSource(e.target.value);
							setFile(null);
						}}
					/>
					{source === "file" ? (
						<>
							<IdentityField
								name="file"
								label="Delivery file"
								type="file"
								accept={bookingFileTypes.join(",")}
								required
								onChange={(e) => setFile(e.target.files[0] ?? null)}
							/>
							<p className="text-muted-foreground text-xs">PDF, JPEG or PNG up to 10 MiB.</p>
						</>
					) : (
						<IdentityField
							name="external_url"
							label="Delivery link"
							type="url"
							maxLength={2048}
							required
						/>
					)}
					<div className="grid gap-2">
						<Label htmlFor="delivery-notes">Notes (optional)</Label>
						<Textarea
							id="delivery-notes"
							name="notes"
							maxLength={4000}
						/>
					</div>
				</IdentityForm>
			</DialogContent>
		</Dialog>
	);
}
