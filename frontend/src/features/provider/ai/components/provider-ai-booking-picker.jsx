import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { providerBookings } from "../../bookings/api/provider-bookings.api.js";
import { useWorkspaceAccessErrors, workspaceKey } from "../../overview/hooks/use-provider-overview.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";

export function ProviderAiBookingPicker({ accountId, booking, onChange, onDenied }) {
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState("");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const query = useQuery({
		queryKey: [...workspaceKey(accountId), "bookings", "ai-picker", search, page],
		queryFn: ({ signal }) => providerBookings.list({ search, page, per_page: 15 }, signal),
		enabled: open,
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, query.error);
	if (denied) return null;

	return (
		<Popover
			open={open}
			onOpenChange={setOpen}
		>
			<PopoverTrigger
				render={
					<Button
						type="button"
						variant="outline"
						className="self-start"
					/>
				}
			>
				{booking ? "Booking " + booking.reference : "Choose booking"}
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="w-80 max-w-[calc(100vw-2rem)]"
			>
				<form
					className="flex gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						event.stopPropagation();
						setPage(1);
						setSearch(draft.trim());
					}}
				>
					<Input
						aria-label="Search booking reference"
						maxLength={32}
						value={draft}
						onChange={(event) => setDraft(event.target.value)}
					/>
					<Button
						type="submit"
						size="sm"
					>
						Search
					</Button>
				</form>
				{query.isPending && open && (
					<p
						role="status"
						className="text-sm"
					>
						Loading bookings…
					</p>
				)}
				{query.isError && (
					<div
						role="alert"
						className="grid gap-2 text-sm"
					>
						<p>{workspaceError(query.error)}</p>
						<Button
							type="button"
							size="sm"
							variant="outline"
							onClick={() => query.refetch()}
						>
							Retry bookings
						</Button>
					</div>
				)}
				{query.isSuccess && (
					<>
						{query.data.data.length === 0 && (
							<p className="text-muted-foreground text-sm">No owned bookings match this search.</p>
						)}
						<ul className="grid max-h-56 gap-1 overflow-auto">
							{query.data.data.map(({ id, reference, status }) => (
								<li key={id}>
									<Button
										type="button"
										size="sm"
										variant="ghost"
										className="w-full justify-start"
										onClick={() => {
											onChange({ id, reference });
											setOpen(false);
										}}
									>
										{reference} · {status}
									</Button>
								</li>
							))}
						</ul>
						<div className="flex items-center justify-between gap-2">
							<Button
								type="button"
								size="sm"
								variant="outline"
								disabled={page === 1}
								onClick={() => setPage(page - 1)}
							>
								Previous
							</Button>
							<span className="text-xs">Page {page}</span>
							<Button
								type="button"
								size="sm"
								variant="outline"
								disabled={page >= Math.min(query.data.meta.last_page, 10000)}
								onClick={() => setPage(page + 1)}
							>
								Next
							</Button>
						</div>
					</>
				)}
			</PopoverContent>
		</Popover>
	);
}
