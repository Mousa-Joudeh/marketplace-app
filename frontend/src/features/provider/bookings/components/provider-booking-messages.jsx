import { useCallback, useEffect, useRef, useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspaceAccessErrors } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerTimestamp } from "@/features/provider/overview/utils/provider-overview-model.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { providerBookings } from "../api/provider-bookings.api.js";
import { mergeMessages } from "../utils/provider-booking-model.js";
import { ProviderBookingFile } from "./provider-booking-export.jsx";
import { ProviderMessageComposer } from "./provider-message-composer.jsx";

function MessageRow({ item, allowReply, onReply, previous, mark, onDenied, bookingId }) {
	const ref = useRef(null);
	const unread = item.direction === "incoming" && !item.read_at;
	useEffect(() => {
		if (!unread || !ref.current) return;
		const node = ref.current;
		const observer = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting && document.visibilityState === "visible") mark(item.id);
		});
		observer.observe(node);
		return () => observer.disconnect();
	}, [unread, item.id, mark]);
	return (
		<li
			ref={ref}
			className={
				"grid gap-2 rounded-lg border p-3 " +
				(item.direction === "outgoing" ? "bg-muted/60 sm:ms-8" : "sm:me-8")
			}
		>
			<div className="flex flex-wrap items-center justify-between gap-2 text-xs">
				<strong>{item.direction === "outgoing" ? "You" : "Customer"}</strong>
				<time dateTime={item.created_at}>{providerTimestamp(item.created_at)}</time>
			</div>
			{item.reply_to_message_id && (
				<p className="text-muted-foreground border-s-2 ps-2 text-xs">
					Reply to #{item.reply_to_message_id}
					{previous?.body ? " · " + previous.body.slice(0, 100) : ""}
				</p>
			)}
			{item.body && <p className="text-sm wrap-anywhere whitespace-pre-wrap">{item.body}</p>}
			{item.attachment && (
				<ProviderBookingFile
					bookingId={bookingId}
					item={item}
					kind="message"
					onDenied={onDenied}
				/>
			)}
			<div className="flex flex-wrap items-center gap-2">
				<span className="text-muted-foreground text-xs">
					{item.read_at ? "Read " + providerTimestamp(item.read_at) : unread ? "Unread" : "Sent"}
				</span>
				<Button
					variant="ghost"
					size="sm"
					disabled={!allowReply}
					onClick={() => onReply(item)}
				>
					Reply
				</Button>
				{unread && (
					<Button
						variant="ghost"
						size="sm"
						onClick={() => mark(item.id, true)}
					>
						Mark read
					</Button>
				)}
			</div>
		</li>
	);
}

const perPage = 25;
export function ProviderBookingMessages({ bookingId, scope, onDenied, refreshDashboard }) {
	const client = useQueryClient();
	const [older, setOlder] = useState([]);
	const [reply, setReply] = useState(null);
	const [composerLocked, setComposerLocked] = useState(false);
	const [readError, setReadError] = useState(null);
	const [sent, setSent] = useState(false);
	const lastPage = useRef(1);
	const previousTail = useRef(null);
	const attempted = useRef(new Set());
	const controllers = useRef(new Map());
	const listRef = useRef(null);
	const scroll = useRef(null);
	const observerScope = useRef(null);
	const key = [...scope, "bookings", bookingId, "messages"];
	const tailKey = [...key, "tail"];

	useEffect(() => {
		const active = controllers.current;
		return () => {
			for (const request of active.values()) request.abort();
		};
	}, []);

	const tail = useQuery({
		queryKey: tailKey,
		queryFn: async ({ signal }) => {
			const at = lastPage.current;
			const page = await providerBookings.messages(bookingId, { page: at, per_page: perPage }, signal);
			const last = page.meta.last_page;
			lastPage.current = last;
			const newest =
				last === at
					? page
					: await providerBookings.messages(bookingId, { page: last, per_page: perPage }, signal);
			const prior =
				last <= 1
					? []
					: [
							last - 1 === at
								? page
								: await providerBookings.messages(
										bookingId,
										{ page: last - 1, per_page: perPage },
										signal,
									),
						];
			return { pages: [...prior, newest], last, first: Math.max(1, last - 1) };
		},
		refetchInterval: 30_000,
		refetchIntervalInBackground: false,
		gcTime: 0,
	});
	useEffect(() => {
		if (!tail.data) return;
		const previous = previousTail.current;
		previousTail.current = tail.data;
		if (!previous || previous.first >= tail.data.first) return;
		const moved = previous.pages.map((page) => page.meta.current_page).filter((page) => page < tail.data.first);
		if (moved.length) setOlder((current) => [...new Set([...current, ...moved])]);
	}, [tail.data]);
	const earlier = useQueries({
		queries: older.map((page) => ({
			queryKey: [...key, "page", page],
			queryFn: ({ signal }) => providerBookings.messages(bookingId, { page, per_page: perPage }, signal),
			gcTime: 0,
		})),
	});
	const denied = useWorkspaceAccessErrors(onDenied, tail.error, ...earlier.map((query) => query.error));
	const thread = mergeMessages([
		...earlier.flatMap((query) => (query.data ? [query.data] : [])),
		...(tail.data?.pages ?? []),
	]);
	const actions = useRef(null);
	useEffect(() => {
		actions.current = async (id, forced) => {
			if (controllers.current.has(id) || (attempted.current.has(id) && !forced)) return;
			attempted.current.add(id);
			const current = new AbortController();
			controllers.current.set(id, current);
			try {
				const { data } = await providerBookings.markRead(bookingId, id, current.signal);
				if (current.signal.aborted) return;
				const update = (page) => ({
					...page,
					data: page.data.map((item) => (String(item.id) === String(id) ? data : item)),
				});
				client.setQueryData(tailKey, (cached) => cached && { ...cached, pages: cached.pages.map(update) });
				client.setQueriesData({ queryKey: [...key, "page"] }, (cached) => cached && update(cached));
				setReadError(null);
				void refreshDashboard();
			} catch (error) {
				if (current.signal.aborted) return;
				if ([401, 403].includes(error.status)) onDenied(error.status);
				else setReadError(error);
			} finally {
				controllers.current.delete(id);
			}
		};
	});
	const mark = useCallback((id, forced = false) => {
		void actions.current?.(id, forced);
	}, []);

	useEffect(() => {
		const element = listRef.current;
		if (!element || !thread.length) return;
		if (scroll.current && earlier.every((query) => !query.isPending)) {
			element.scrollTop = scroll.current.top + element.scrollHeight - scroll.current.height;
			scroll.current = null;
		} else if (!observerScope.current) {
			observerScope.current = true;
			element.scrollTop = element.scrollHeight;
		}
	});

	if (denied) return null;
	let nextOlder = (tail.data?.first ?? 1) - 1;
	while (nextOlder > 0 && older.includes(nextOlder)) nextOlder -= 1;
	function loadOlder() {
		const element = listRef.current;
		if (element) scroll.current = { top: element.scrollTop, height: element.scrollHeight };
		setOlder((current) => [...current, nextOlder]);
	}
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Messages</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				{sent && (
					<p
						role="status"
						className="text-sm"
					>
						{tail.isError ? "Message sent. The conversation could not be refreshed." : "Message sent."}
					</p>
				)}
				{tail.isPending && (
					<Skeleton
						className="h-40"
						aria-label="Loading messages"
					/>
				)}
				{tail.isError && (
					<div role="alert">
						<p>{workspaceError(tail.error)}</p>
						<Button
							variant="outline"
							onClick={() => tail.refetch()}
						>
							Retry messages
						</Button>
					</div>
				)}
				{readError && (
					<p
						role="alert"
						className="text-sm"
					>
						The read state could not be saved. Use Mark read to retry.
					</p>
				)}
				{tail.data && (
					<>
						{nextOlder > 0 && (
							<Button
								variant="outline"
								className="self-start"
								disabled={earlier.some((query) => query.isPending)}
								onClick={loadOlder}
							>
								Load older messages
							</Button>
						)}
						{earlier.some((query) => query.isError) && (
							<Button
								variant="outline"
								onClick={() =>
									earlier.filter((query) => query.isError).forEach((query) => void query.refetch())
								}
							>
								Retry older messages
							</Button>
						)}
						{thread.length ? (
							<ol
								ref={listRef}
								className="grid max-h-[55vh] gap-2 overflow-auto"
								aria-label="Booking conversation"
								tabIndex={0}
							>
								{thread.map((item) => (
									<MessageRow
										key={item.id}
										item={item}
										bookingId={bookingId}
										mark={mark}
										onDenied={onDenied}
										allowReply={!reply && !composerLocked}
										onReply={setReply}
										previous={thread.find(
											(candidate) => String(candidate.id) === String(item.reply_to_message_id),
										)}
									/>
								))}
							</ol>
						) : (
							<p className="text-muted-foreground">No messages yet. Send a message about this booking.</p>
						)}
						<ProviderMessageComposer
							bookingId={bookingId}
							reply={reply}
							clearReply={() => setReply(null)}
							onDenied={onDenied}
							onLock={setComposerLocked}
							onSent={() => {
								setSent(true);
								void tail.refetch().then(({ isSuccess }) => {
									if (isSuccess && listRef.current)
										listRef.current.scrollTop = listRef.current.scrollHeight;
								});
							}}
						/>
					</>
				)}
			</CardContent>
		</Card>
	);
}
