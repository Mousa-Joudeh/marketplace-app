import { Link, NavLink, useMatches, useOutletContext, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { workspaceKey, useWorkspaceAccessErrors } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerTimestamp } from "@/features/provider/overview/utils/provider-overview-model.js";
import { workspaceError } from "@/features/provider/shared/provider-workspace.api.js";
import { providerBookings } from "@/features/provider/bookings/api/provider-bookings.api.js";
import { ProviderBookingDecision } from "@/features/provider/bookings/components/provider-booking-decision.jsx";
import { ProviderBookingMessages } from "@/features/provider/bookings/components/provider-booking-messages.jsx";
import { ProviderBookingDeliveries } from "@/features/provider/bookings/components/provider-booking-deliveries.jsx";
import {
	bookingMoney,
	bookingRoute,
	validBookingId,
} from "@/features/provider/bookings/utils/provider-booking-model.js";

function BookingSnapshot({ booking }) {
	const timeFields = [
		["starts_at", "Scheduled start"],
		["ends_at", "Scheduled end"],
		["created_at", "Created"],
		["confirmed_at", "Confirmed"],
		["completed_at", "Completed"],
		["cancelled_at", "Cancelled"],
		["rejected_at", "Rejected"],
		["delivery_due_at", "Delivery due"],
		["payment_due_at", "Payment due"],
	];
	const entries = [
		...timeFields.filter(([key]) => booking[key]).map(([key, label]) => [label, providerTimestamp(booking[key])]),
		["Subtotal", bookingMoney(booking.subtotal_amount, booking.currency)],
		["Discount", bookingMoney(booking.discount_amount, booking.currency)],
		["Participants", booking.participant_count],
	];
	return (
		<>
			<Card>
				<CardHeader>
					<CardTitle>
						<h2>Booking snapshot</h2>
					</CardTitle>
				</CardHeader>
				<CardContent>
					<dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
						{entries
							.filter(([, value]) => value != null)
							.map(([label, value]) => (
								<div key={label}>
									<dt className="text-muted-foreground text-sm">{label}</dt>
									<dd>{value}</dd>
								</div>
							))}
					</dl>
					{booking.agreed_scope && (
						<div>
							<h3 className="font-medium">Agreed scope</h3>
							<p className="whitespace-pre-wrap">{booking.agreed_scope}</p>
						</div>
					)}
					{booking.rejection_reason && (
						<div>
							<h3 className="font-medium">Rejection reason</h3>
							<p className="whitespace-pre-wrap">{booking.rejection_reason}</p>
						</div>
					)}
				</CardContent>
			</Card>
			<Card>
				<CardHeader>
					<CardTitle>
						<h2>Booked items</h2>
					</CardTitle>
				</CardHeader>
				<CardContent>
					{booking.items_truncated && (
						<p role="status">Only the first 250 item snapshots are available here.</p>
					)}
					{!booking.items?.length && (
						<p className="text-muted-foreground">No item snapshots are available.</p>
					)}
					<ul className="divide-y">
						{booking.items?.map((item) => (
							<li
								key={item.id}
								className="grid gap-1 py-3"
							>
								<div className="flex flex-wrap items-center justify-between gap-2">
									<p className="font-medium">{item.title_snapshot}</p>
									<span>{bookingMoney(item.line_total_amount, booking.currency)}</span>
								</div>
								<p className="text-muted-foreground text-sm">
									{[
										item.item_role,
										"Quantity " + item.quantity,
										bookingMoney(item.unit_price, booking.currency) +
											(item.pricing_unit_snapshot ? " / " + item.pricing_unit_snapshot : ""),
										item.billable_minutes != null
											? item.billable_minutes + " billable minutes"
											: null,
										item.parent_booking_item_id
											? "Parent item #" + item.parent_booking_item_id
											: null,
									]
										.filter(Boolean)
										.join(" · ")}
								</p>
								{(item.starts_at || item.ends_at) && (
									<p className="text-muted-foreground text-sm">
										{providerTimestamp(item.starts_at) ?? "—"} –{" "}
										{providerTimestamp(item.ends_at) ?? "—"}
									</p>
								)}
							</li>
						))}
					</ul>
				</CardContent>
			</Card>
		</>
	);
}

export function Component() {
	const { user, onDenied } = useOutletContext();
	const { bookingId } = useParams();
	const tab = useMatches().at(-1).handle.bookingTab;
	const client = useQueryClient();
	const scope = workspaceKey(user.id);
	const valid = validBookingId(bookingId);
	const detailKey = [...scope, "bookings", "detail", bookingId];
	const query = useQuery({
		queryKey: detailKey,
		queryFn: ({ signal }) => providerBookings.detail(bookingId, signal),
		enabled: valid,
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, query.error);

	function refreshDashboard() {
		return Promise.all(
			["report", "queue", "alerts", "activity"].map((key) =>
				client.invalidateQueries({ queryKey: [...scope, key] }),
			),
		);
	}
	async function refresh(next, schedule = false) {
		if (next) client.setQueryData(detailKey, next);
		await Promise.all([
			client.invalidateQueries({ queryKey: detailKey }),
			client.invalidateQueries({ queryKey: [...scope, "bookings", "list"] }),
			refreshDashboard(),
			...(schedule ? [client.invalidateQueries({ queryKey: [...scope, "availability"] })] : []),
		]);
	}
	if (denied) return null;
	if (!valid || query.isError)
		return (
			<div
				role="alert"
				className="grid justify-items-start gap-3"
			>
				<p>{valid ? workspaceError(query.error) : "Booking not found."}</p>
				{valid && <Button onClick={() => query.refetch()}>Retry booking</Button>}
				<Link to="/provider/bookings">Back to bookings</Link>
			</div>
		);
	if (query.isPending)
		return (
			<Skeleton
				className="h-64"
				aria-label="Loading booking"
			/>
		);
	const booking = query.data.data;
	return (
		<div className="mx-auto grid max-w-screen-xl gap-5">
			<Link
				className="text-muted-foreground text-sm underline"
				to="/provider/bookings"
			>
				Back to bookings
			</Link>
			<header className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<PageHeading
						title={booking.reference}
						description="Booking timeline and work details in Asia/Amman."
					/>
					<div className="mt-2 flex flex-wrap gap-2">
						<Badge
							className="capitalize"
							variant="outline"
						>
							{booking.status}
						</Badge>
						<span className="text-sm">
							Booking total {bookingMoney(booking.total_amount, booking.currency)}
						</span>
					</div>
				</div>
				<ProviderBookingDecision
					key={bookingId}
					booking={booking}
					refresh={refresh}
					onDenied={onDenied}
				/>
			</header>
			<nav
				aria-label="Booking sections"
				className="flex flex-wrap gap-2 border-b pb-2"
			>
				{[
					["", "Details"],
					["messages", "Messages"],
					["deliveries", "Deliveries"],
				].map(([id, label]) => (
					<NavLink
						key={id}
						end
						className="focus-visible:ring-ring aria-[current=page]:bg-muted rounded-md px-3 py-2 text-sm focus-visible:ring-2 aria-[current=page]:font-medium"
						to={bookingRoute(bookingId, id)}
					>
						{label}
					</NavLink>
				))}
			</nav>
			{tab === "messages" ? (
				<ProviderBookingMessages
					key={bookingId}
					bookingId={bookingId}
					scope={scope}
					onDenied={onDenied}
					refreshDashboard={refreshDashboard}
				/>
			) : tab === "deliveries" ? (
				<ProviderBookingDeliveries
					key={bookingId}
					bookingId={bookingId}
					booking={booking}
					scope={scope}
					onDenied={onDenied}
					refresh={refresh}
				/>
			) : (
				<BookingSnapshot booking={booking} />
			)}
		</div>
	);
}
