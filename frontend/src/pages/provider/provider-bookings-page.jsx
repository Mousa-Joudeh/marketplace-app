import { Link, useOutletContext, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { RecordPagination } from "@/components/data-display/record-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerTimestamp } from "@/features/provider/overview/utils/provider-overview-model.js";
import { providerPagination, providerPath, workspaceError } from "@/features/provider/shared/provider-workspace.api.js";
import { providerBookings } from "@/features/provider/bookings/api/provider-bookings.api.js";
import { ProviderBookingExport } from "@/features/provider/bookings/components/provider-booking-export.jsx";
import {
	bookingFilters,
	bookingMoney,
	bookingRoute,
	bookingSorts,
	bookingStatuses,
	validBookingRange,
} from "@/features/provider/bookings/utils/provider-booking-model.js";

export function Component() {
	const { user, onDenied } = useOutletContext();
	const [params, setParams] = useSearchParams();
	const filters = bookingFilters(params);
	const query = useQuery({
		queryKey: [...workspaceKey(user.id), "bookings", "list", filters],
		queryFn: ({ signal }) => providerBookings.list(filters, signal),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, query.error);
	if (denied) return null;
	const rows = query.data?.data ?? [];
	function change(next) {
		setParams(providerPath("", { ...filters, page: 1, ...next }).slice(1));
	}
	return (
		<div className="mx-auto grid max-w-screen-2xl gap-6">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<PageHeading
					title="Bookings"
					description="Review customer requests and manage confirmed work."
				/>
				<ProviderBookingExport
					key={params.toString()}
					filters={filters}
					onDenied={onDenied}
				/>
			</header>
			<Card>
				<CardContent>
					<IdentityForm
						key={[filters.search, filters.status, filters.sort, filters.from, filters.until].join("|")}
						label="Apply booking filters"
						onSubmit={({ search, status, sort, from, until }) => {
							if ((from || until) && !validBookingRange(from, until))
								throw Object.assign(new Error(), {
									status: 422,
									errors: { dates: ["Choose a valid creation date range of up to 366 days."] },
								});
							change({ search: search.trim(), status, sort, from, until });
						}}
					>
						<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
							<IdentityField
								name="search"
								label="Booking reference"
								maxLength={32}
								defaultValue={filters.search}
							/>
							<IdentityField
								name="status"
								label="Status"
								options={[
									["", "All statuses"],
									...bookingStatuses.map((status) => [
										status,
										status[0].toUpperCase() + status.slice(1),
									]),
								]}
								defaultValue={filters.status}
							/>
							<IdentityField
								name="sort"
								label="Sort by"
								options={bookingSorts}
								defaultValue={filters.sort}
							/>
							<IdentityField
								name="from"
								label="Created from"
								type="date"
								defaultValue={filters.from}
							/>
							<IdentityField
								name="until"
								label="Created until"
								type="date"
								defaultValue={filters.until}
							/>
						</div>
					</IdentityForm>
					{params.size > 0 && (
						<Button
							variant="ghost"
							onClick={() => setParams("")}
						>
							Clear filters
						</Button>
					)}
				</CardContent>
			</Card>
			{query.isPending && (
				<Skeleton
					className="h-48"
					aria-label="Loading bookings"
				/>
			)}
			{query.isError && (
				<div role="alert">
					<p>{workspaceError(query.error)}</p>
					<Button onClick={() => query.refetch()}>Retry bookings</Button>
				</div>
			)}
			{query.isSuccess && (
				<Card className="min-w-0">
					<CardContent>
						{rows.length ? (
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>Reference</TableHead>
										<TableHead>Status</TableHead>
										<TableHead>Scheduled start</TableHead>
										<TableHead>Created</TableHead>
										<TableHead>Booking total</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{rows.map((item) => (
										<TableRow key={item.id}>
											<TableCell>
												<Link
													className="font-medium underline"
													to={bookingRoute(item.id)}
												>
													{item.reference}
												</Link>
											</TableCell>
											<TableCell>
												<Badge
													className="capitalize"
													variant="outline"
												>
													{item.status}
												</Badge>
											</TableCell>
											<TableCell>{providerTimestamp(item.starts_at) ?? "Unscheduled"}</TableCell>
											<TableCell>{providerTimestamp(item.created_at) ?? "—"}</TableCell>
											<TableCell>{bookingMoney(item.total_amount, item.currency)}</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						) : (
							<div>
								<h2 className="font-medium">
									{params.size ? "No bookings match this view" : "No booking requests yet"}
								</h2>
								<p className="text-muted-foreground text-sm">
									{params.size
										? "Adjust the filters or choose another page."
										: "Customer requests for your listings will appear here."}
								</p>
							</div>
						)}
						{query.data.meta.total > 0 && (
							<RecordPagination
								records={providerPagination(query.data.meta)}
								size={filters.per_page}
								onPage={(page) => change({ page })}
								onSize={(per_page) => change({ per_page })}
							/>
						)}
					</CardContent>
				</Card>
			)}
		</div>
	);
}
