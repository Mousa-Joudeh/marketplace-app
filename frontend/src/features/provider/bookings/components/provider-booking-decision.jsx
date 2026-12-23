import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { providerBookings } from "../api/provider-bookings.api.js";

export function ProviderBookingDecision({ booking, refresh, onDenied }) {
	const [action, setAction] = useState(null);
	const [reason, setReason] = useState("");
	const [notice, setNotice] = useState("");
	const mutation = useMutation({
		mutationFn: () =>
			action === "accept"
				? providerBookings.accept(booking.id)
				: providerBookings.reject(booking.id, reason.trim()),
		onSuccess: async (next) => {
			setNotice(
				action === "accept"
					? booking.reference?.startsWith("req-")
						? "Pre-approved. Awaiting customer payment."
						: "Booking accepted."
					: "Booking rejected.",
			);
			setAction(null);
			await refresh(next, action === "accept");
		},
		onError: async (error) => {
			if ([401, 403].includes(error.status)) onDenied(error.status);
			if ([404, 409].includes(error.status)) await refresh(null, action === "accept");
		},
	});
	function confirm(next) {
		mutation.reset();
		setReason("");
		setNotice("");
		setAction(next);
	}
	return (
		<>
			{booking.status === "pending" && (
				<div className="flex flex-wrap gap-2">
					<Button
						variant="outline"
						onClick={() => confirm("reject")}
					>
						Reject
					</Button>
					{booking.payment_due_at ? (
						<span>Payment deadline: {new Date(booking.payment_due_at).toLocaleString()}</span>
					) : (
						<Button onClick={() => confirm("accept")}>
							{booking.reference?.startsWith("req-") ? "Pre-approve" : "Accept"}
						</Button>
					)}
				</div>
			)}
			{notice && (
				<p
					role="status"
					className="text-sm"
				>
					{notice}
				</p>
			)}
			{action && (
				<AlertDialog
					open
					onOpenChange={(open) => {
						if (!open && !mutation.isPending) setAction(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogTitle>
							{action === "accept" ? "Accept this booking?" : "Reject this booking?"}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{action === "accept"
								? booking.reference?.startsWith("req-")
									? "The customer has 60 minutes to pay. The slot is secured only after the server confirms payment."
									: "The server will check scheduling and capacity before confirming."
								: "This closes the pending booking request."}
						</AlertDialogDescription>
						{action === "reject" && (
							<div className="grid gap-2">
								<Label htmlFor="booking-reason">Reason (optional)</Label>
								<Textarea
									id="booking-reason"
									maxLength={1000}
									value={reason}
									onChange={(e) => setReason(e.target.value)}
									disabled={mutation.isPending}
								/>
							</div>
						)}
						{mutation.isError && (
							<p role="alert">
								{workspaceError(
									mutation.error,
									"The booking changed or the requested schedule is unavailable. Review the refreshed booking before trying again.",
								)}
							</p>
						)}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={mutation.isPending}>Close</AlertDialogCancel>
							<Button
								variant={action === "reject" ? "destructive" : "default"}
								disabled={
									mutation.isPending || booking.status !== "pending" || mutation.error?.status === 409
								}
								onClick={() => mutation.mutate()}
							>
								{action === "accept" ? "Confirm acceptance" : "Confirm rejection"}
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</>
	);
}
