import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { providerReporting } from "../api/provider-reporting.api.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";

export function ProviderReviewReply({ review, blocked, listUnverified, onDenied, onRefresh, onBlock, onRecheck }) {
	const inFlight = useRef(false);
	const [open, setOpen] = useState(false);
	const [text, setText] = useState("");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const [checking, setChecking] = useState(false);
	const [confirmed, setConfirmed] = useState("");
	const reply = review.provider_reply || confirmed;

	async function submit(event) {
		event.preventDefault();
		if (inFlight.current || blocked || listUnverified || reply || review.provider_replied_at) return;
		const value = text.trim();
		if (!value || value.length > 2000 || /<\/?[a-z][^>]*>|<!--[\s\S]*?-->/i.test(value)) {
			setError("Enter a plain-text reply of 1–2,000 characters.");
			return;
		}
		inFlight.current = true;
		setPending(true);
		setError("");
		try {
			const { data } = await providerReporting.reply(review.id, value);
			setConfirmed(data?.provider_reply ?? value);
		} catch (failure) {
			if ([401, 403].includes(failure.status)) onDenied(failure.status);
			else if ([404, 409].includes(failure.status)) {
				setError(workspaceError(failure, "The review has changed or already has a reply."));
				onBlock(review.id);
				onRefresh();
			} else if (!failure.status || failure.status >= 500) {
				onBlock(review.id);
				setError("Publication could not be confirmed. Refresh this review to check whether you can retry.");
			} else setError(workspaceError(failure));
			return;
		} finally {
			inFlight.current = false;
			setPending(false);
		}
		onRefresh();
	}

	async function recheck() {
		setChecking(true);
		try {
			setError((await onRecheck(review.id)) ? "" : "Reply eligibility could not be confirmed.");
		} finally {
			setChecking(false);
		}
	}

	if (reply)
		return (
			<div className="bg-muted/50 rounded-md p-3 text-sm">
				<p className="font-medium">Provider reply</p>
				<p className="mt-1 break-words whitespace-pre-wrap">{reply}</p>
				{confirmed && (
					<p
						role="status"
						className="sr-only"
					>
						Reply published.
					</p>
				)}
			</div>
		);
	if (review.provider_replied_at)
		return <p className="text-muted-foreground text-sm">A reply has already been recorded.</p>;
	if (!open && !blocked)
		return (
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="self-start"
				disabled={listUnverified}
				onClick={() => setOpen(true)}
			>
				Reply
			</Button>
		);

	return (
		<form
			onSubmit={submit}
			className="grid gap-2"
		>
			<label className="grid gap-1 text-sm">
				Public reply
				<Textarea
					required
					maxLength={2000}
					value={text}
					disabled={pending || blocked}
					onChange={(event) => setText(event.target.value)}
				/>
			</label>
			<p className="text-muted-foreground text-xs">You can publish one reply per review.</p>
			{error && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{error}
				</p>
			)}
			{blocked && !error && (
				<p
					role="status"
					className="text-muted-foreground text-sm"
				>
					Refresh this review to confirm reply eligibility.
				</p>
			)}
			<div className="flex flex-wrap gap-2">
				{!blocked && (
					<Button
						type="submit"
						size="sm"
						disabled={pending || listUnverified || !text.trim()}
					>
						{pending ? "Publishing…" : "Publish reply"}
					</Button>
				)}
				{!blocked && (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={pending}
						onClick={() => setOpen(false)}
					>
						Close
					</Button>
				)}
				{blocked && (
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={checking}
						onClick={recheck}
					>
						{checking ? "Checking…" : "Refresh review"}
					</Button>
				)}
			</div>
		</form>
	);
}
