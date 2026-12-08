import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RecordPagination } from "@/components/data-display/record-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspaceAccessErrors } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerTimestamp } from "@/features/provider/overview/utils/provider-overview-model.js";
import { providerPagination, workspaceError } from "../../shared/provider-workspace.api.js";
import { providerBookings } from "../api/provider-bookings.api.js";
import { safeDeliveryUrl } from "../utils/provider-booking-model.js";
import { ProviderBookingFile } from "./provider-booking-export.jsx";
import { ProviderDeliveryEditor } from "./provider-delivery-editor.jsx";

function DeliveryDetail({ bookingId, version, keyRoot, onClose, onDenied }) {
	const query = useQuery({
		queryKey: [...keyRoot, "detail", version],
		queryFn: ({ signal }) => providerBookings.delivery(bookingId, version, signal),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, query.error);
	if (denied) return null;
	const item = query.data?.data;
	const link = item && safeDeliveryUrl(item.external_url);
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{item?.title ?? "Delivery version #" + version}</DialogTitle>
					<DialogDescription>Saved delivery details</DialogDescription>
				</DialogHeader>
				{query.isPending && (
					<Skeleton
						className="h-20"
						aria-label="Loading delivery"
					/>
				)}
				{query.isError && (
					<div role="alert">
						<p>{workspaceError(query.error)}</p>
						<Button
							variant="outline"
							onClick={() => query.refetch()}
						>
							Retry delivery
						</Button>
					</div>
				)}
				{item && (
					<div className="grid gap-2 text-sm">
						<p>
							Version #{item.id} · {item.delivery_type} · {providerTimestamp(item.delivered_at)}
						</p>
						<p>{item.booking_item_id ? "Booking item #" + item.booking_item_id : "Whole booking"}</p>
						{item.previous_delivery_id && <p>Previous delivery #{item.previous_delivery_id}</p>}
						{item.notes && <p className="wrap-anywhere whitespace-pre-wrap">{item.notes}</p>}
						{item.file ? (
							<ProviderBookingFile
								bookingId={bookingId}
								item={item}
								kind="delivery"
								onDenied={onDenied}
							/>
						) : link ? (
							<a
								href={link}
								target="_blank"
								rel="noreferrer"
								className="underline"
							>
								Open delivery link
							</a>
						) : (
							<p>Delivery link unavailable.</p>
						)}
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}

export function ProviderBookingDeliveries({ bookingId, booking, scope, onDenied, refresh }) {
	const client = useQueryClient();
	const [page, setPage] = useState(1);
	const [size, setSize] = useState(25);
	const [editor, setEditor] = useState(null);
	const [detail, setDetail] = useState(null);
	const [notice, setNotice] = useState("");
	const key = [...scope, "bookings", bookingId, "deliveries"];
	const query = useQuery({
		queryKey: [...key, "list", page, size],
		queryFn: ({ signal }) => providerBookings.deliveries(bookingId, { page, per_page: size }, signal),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, query.error);
	if (denied) return null;
	const rows = query.data?.data ?? [];
	const hasSuccessor = (id) =>
		rows.some((row) => row.previous_delivery_id != null && String(row.previous_delivery_id) === String(id));
	const confirmed = booking.status === "confirmed";
	async function refreshHistory() {
		const [, recent] = await Promise.all([
			refresh(null),
			client.fetchQuery({
				queryKey: [...key, "list", 1, size],
				queryFn: ({ signal }) => providerBookings.deliveries(bookingId, { page: 1, per_page: size }, signal),
				staleTime: 0,
				gcTime: 0,
			}),
		]);
		if (page !== 1) await query.refetch({ throwOnError: true });
		return recent.data;
	}
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Deliveries</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<p className="text-muted-foreground text-sm">
						{confirmed
							? "Share work and preserve delivery versions."
							: "Delivery creation is available for confirmed bookings."}
					</p>
					{confirmed && (
						<Button
							disabled={!query.isSuccess || query.isFetching}
							onClick={() => {
								setNotice("");
								setEditor({});
							}}
						>
							Add delivery
						</Button>
					)}
				</div>
				{notice && (
					<p role="status">
						{notice}
						{query.isError ? " Delivery history could not be refreshed." : ""}
					</p>
				)}
				{query.isPending && (
					<Skeleton
						className="h-32"
						aria-label="Loading deliveries"
					/>
				)}
				{query.isError && (
					<div role="alert">
						<p>{workspaceError(query.error)}</p>
						<Button
							variant="outline"
							onClick={() => query.refetch()}
						>
							Retry deliveries
						</Button>
					</div>
				)}
				{query.isSuccess && (
					<>
						{!rows.length && <p className="text-muted-foreground">No delivery versions on this page.</p>}
						<ul className="divide-y">
							{rows.map((item) => (
								<li
									key={item.id}
									className="flex flex-wrap items-center justify-between gap-2 py-3"
								>
									<div>
										<p className="font-medium">
											{item.title}{" "}
											<Badge
												variant="outline"
												className="capitalize"
											>
												{item.delivery_type}
											</Badge>
										</p>
										<p className="text-muted-foreground text-xs">
											#{item.id} · {providerTimestamp(item.delivered_at)}
											{item.previous_delivery_id
												? " · Previous #" + item.previous_delivery_id
												: ""}
										</p>
									</div>
									<div className="flex flex-wrap gap-2">
										<Button
											size="sm"
											variant="outline"
											onClick={() => setDetail(item.id)}
										>
											View version
										</Button>
										{confirmed && !hasSuccessor(item.id) && (
											<Button
												size="sm"
												variant="ghost"
												onClick={() => {
													setNotice("");
													setEditor({ previous: item });
												}}
											>
												Create successor
											</Button>
										)}
									</div>
								</li>
							))}
						</ul>
						{query.data.meta.total > 0 && (
							<RecordPagination
								records={providerPagination(query.data.meta)}
								size={size}
								onPage={setPage}
								onSize={(next) => {
									setSize(next);
									setPage(1);
								}}
							/>
						)}
					</>
				)}
				{detail && (
					<DeliveryDetail
						bookingId={bookingId}
						version={detail}
						keyRoot={key}
						onClose={() => setDetail(null)}
						onDenied={onDenied}
					/>
				)}
				{editor && (
					<ProviderDeliveryEditor
						booking={booking}
						previous={editor.previous}
						hasSuccessor={editor.previous ? hasSuccessor(editor.previous.id) : false}
						onClose={() => setEditor(null)}
						onDenied={onDenied}
						refreshHistory={refreshHistory}
						onSaved={() => {
							setEditor(null);
							setPage(1);
							setNotice("Delivery version created.");
							void client.invalidateQueries({ queryKey: key });
							void refresh(null);
						}}
					/>
				)}
			</CardContent>
		</Card>
	);
}
