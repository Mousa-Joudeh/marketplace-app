import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { bookingFileError, bookingFileTypes } from "../utils/provider-booking-model.js";
import { providerBookings } from "../api/provider-bookings.api.js";

export function ProviderMessageComposer({ bookingId, reply, clearReply, onDenied, onSent, onLock }) {
	const [body, setBody] = useState("");
	const [file, setFile] = useState(null);
	const [retry, setRetry] = useState(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [conflict, setConflict] = useState(false);
	const controller = useRef(null);
	const upload = useRef(null);
	useEffect(() => () => controller.current?.abort(), []);

	async function send(event) {
		event.preventDefault();
		if (controller.current || conflict) return;
		const text = body.trim();
		const invalid = file ? bookingFileError(file) : !text ? "Enter a message or choose an attachment." : "";
		if (invalid) {
			setError(invalid);
			return;
		}
		const payload = retry ?? {
			client_message_id: crypto.randomUUID(),
			...(text ? { body: text } : {}),
			...(file ? { attachment: file } : {}),
			...(reply ? { reply_to_message_id: reply.id } : {}),
		};
		const active = new AbortController();
		controller.current = active;
		setBusy(true);
		setError("");
		onLock(true);
		try {
			await providerBookings.sendMessage(bookingId, payload, active.signal);
		} catch (failure) {
			if (active.signal.aborted) return;
			if ([401, 403].includes(failure.status)) onDenied(failure.status);
			else {
				if (failure.status !== 422 && failure.status !== 404) setRetry(payload);
				else {
					setRetry(null);
					onLock(false);
				}
				setConflict(failure.status === 409);
				setError(
					workspaceError(
						failure,
						"This message identifier already belongs to different content. Review the thread before discarding this attempt.",
					),
				);
			}
			return;
		} finally {
			controller.current = null;
			if (!active.signal.aborted) setBusy(false);
		}
		if (active.signal.aborted) return;
		setRetry(null);
		setBody("");
		setFile(null);
		clearReply();
		onLock(false);
		if (upload.current) upload.current.value = "";
		onSent();
	}
	return (
		<form
			className="grid gap-3"
			onSubmit={send}
			aria-busy={busy}
		>
			{reply && (
				<div className="bg-muted flex flex-wrap items-center justify-between gap-2 rounded-md p-2 text-sm">
					<span>
						Replying to message #{reply.id}
						{reply.body ? " · " + reply.body.slice(0, 80) : ""}
					</span>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={busy || Boolean(retry)}
						onClick={clearReply}
					>
						Cancel reply
					</Button>
				</div>
			)}
			<div className="grid gap-2">
				<Label htmlFor="booking-message">Message</Label>
				<Textarea
					id="booking-message"
					value={body}
					maxLength={4000}
					disabled={busy || Boolean(retry)}
					onChange={(e) => setBody(e.target.value)}
				/>
			</div>
			<div className="grid gap-2">
				<Label htmlFor="booking-attachment">Attachment (optional)</Label>
				<Input
					id="booking-attachment"
					ref={upload}
					type="file"
					accept={bookingFileTypes.join(",")}
					disabled={busy || Boolean(retry)}
					onChange={(e) => setFile(e.target.files[0] ?? null)}
				/>
				<p className="text-muted-foreground text-xs">One PDF, JPEG or PNG, up to 10 MiB.</p>
			</div>
			{error && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{error}
				</p>
			)}
			{retry && (
				<p className="text-muted-foreground text-sm">
					Retry sends the same message. Discarding unlocks the composer for a new attempt.
				</p>
			)}
			<div className="flex gap-2">
				<Button
					type="submit"
					disabled={busy || conflict}
				>
					{busy ? "Sending…" : retry ? "Retry same message" : "Send message"}
				</Button>
				{retry && (
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						onClick={() => {
							setRetry(null);
							setConflict(false);
							setError("");
							onLock(false);
						}}
					>
						Discard retry
					</Button>
				)}
			</div>
		</form>
	);
}
