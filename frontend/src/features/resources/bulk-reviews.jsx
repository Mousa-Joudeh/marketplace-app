import { useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { records } from "@/services/api/resources";
import { useNotifications } from "@/store/notifications";
import { moderateReviewBatch } from "./resources";

export function BulkReviews({ rows, onDone }) {
	const client = useQueryClient();
	const notify = useNotifications((state) => state.add);
	const [target, setTarget] = useState("");
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [results, setResults] = useState([]);
	const [candidates, setCandidates] = useState([]);
	const submitting = useRef(false);
	const trigger = useRef(null);
	const reasonId = useId();
	const retryable = results.filter((row) => !row.success && row.retryable);
	function open(status, button) {
		trigger.current = button;
		setCandidates(rows.filter((row) => row.status !== status));
		setReason("");
		setResults([]);
		setTarget(status);
	}
	async function submit(attempts) {
		if (submitting.current || !reason.trim() || !attempts.length) return;
		submitting.current = true;
		setBusy(true);
		const all = await moderateReviewBatch(attempts, results, (id) =>
			records.write("reviews", id, "PATCH", { status: target, reason: reason.trim() }, "status"),
		);
		setResults(all);
		const updated = all.filter((row) => row.success).length;
		notify("Review moderation finished", updated + " updated · " + (all.length - updated) + " failed");
		try {
			await Promise.all(
				["records", "record"].map((key) =>
					client.invalidateQueries({ queryKey: [key, "reviews"], refetchType: "none" }),
				),
			);
		} finally {
			submitting.current = false;
			setBusy(false);
		}
	}
	function close() {
		setTarget("");
		if (results.length) {
			onDone();
			void Promise.all(
				["records", "record"].map((key) =>
					client.refetchQueries({ queryKey: [key, "reviews"], type: "active" }),
				),
			);
		}
	}
	return (
		<>
			{rows.length > 0 && (
				<div className="flex flex-wrap items-center gap-2 border-b pb-3">
					<Button
						size="sm"
						variant="outline"
						disabled={rows.every((row) => row.status === "hidden")}
						onClick={(event) => open("hidden", event.currentTarget)}
					>
						Hide selected
					</Button>
					<Button
						size="sm"
						variant="outline"
						disabled={rows.every((row) => row.status === "published")}
						onClick={(event) => open("published", event.currentTarget)}
					>
						Publish selected
					</Button>
				</div>
			)}
			{target && (
				<Dialog
					open
					onOpenChange={(openState) => {
						if (!openState && !submitting.current) close();
					}}
				>
					<DialogContent finalFocus={() => (trigger.current?.isConnected ? trigger.current : undefined)}>
						<DialogTitle>{target === "hidden" ? "Hide reviews" : "Publish reviews"}</DialogTitle>
						<DialogDescription>
							{results.length
								? results.filter((row) => row.success).length +
									" updated · " +
									results.filter((row) => !row.success).length +
									" failed."
								: candidates.length + " reviews will be submitted individually."}
						</DialogDescription>
						{results.length ? (
							<>
								<ul className="max-h-64 space-y-2 overflow-auto">
									{results.map((row) => (
										<li
											key={row.id}
											className="text-sm"
										>
											{row.title} · {row.message}
										</li>
									))}
								</ul>
								<div className="flex flex-wrap justify-end gap-2">
									{retryable.length > 0 && (
										<Button
											variant="outline"
											disabled={busy}
											onClick={() => submit(retryable)}
										>
											{busy ? "Retrying…" : "Retry failed reviews"}
										</Button>
									)}
									<Button
										disabled={busy}
										onClick={close}
									>
										Done
									</Button>
								</div>
							</>
						) : (
							<form
								onSubmit={(event) => {
									event.preventDefault();
									void submit(candidates);
								}}
								className="space-y-3"
							>
								<Label htmlFor={reasonId}>Reason *</Label>
								<Textarea
									id={reasonId}
									required
									disabled={busy}
									maxLength={1000}
									value={reason}
									onChange={(event) => setReason(event.target.value)}
								/>
								<div className="flex justify-end gap-2">
									<Button
										type="button"
										variant="outline"
										disabled={busy}
										onClick={close}
									>
										Cancel
									</Button>
									<Button
										type="submit"
										disabled={busy || !reason.trim()}
									>
										{busy ? "Updating…" : "Confirm"}
									</Button>
								</div>
							</form>
						)}
					</DialogContent>
				</Dialog>
			)}
		</>
	);
}
