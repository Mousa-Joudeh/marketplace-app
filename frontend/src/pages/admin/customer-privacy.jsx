import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { mockMode } from "@/services/admin";
import { request } from "@/services/api/client";

const root = "/api/admin/customer-privacy";
export function privacyDecision(type, row, decision) {
	const allowed =
		type === "export" ? ["approved", "rejected"] : type === "deletion" ? ["acknowledged", "rejected"] : [];
	if (
		!allowed.includes(decision) ||
		row.request?.status !== "pending" ||
		!row.request.id ||
		!/^\d+$/.test(row.customer_id)
	)
		throw new Error("Invalid request");
	return { path: root + "/" + row.customer_id + "/" + type, body: { request_id: row.request.id, decision } };
}
export function Component() {
	const [type, setType] = useState("export");
	return (
		<div className="space-y-4">
			<PageHeading
				title="Privacy requests"
				description="Review pending customer requests for data exports or account deletion."
			/>
			{mockMode ? (
				<p>Privacy requests require an active API connection.</p>
			) : (
				<>
					<div className="flex gap-2">
						{["export", "deletion"].map((k) => (
							<Button
								key={k}
								aria-pressed={type === k}
								variant={type === k ? "default" : "outline"}
								onClick={() => setType(k)}
							>
								{k === "export" ? "Data exports" : "Account deletion"}
							</Button>
						))}
					</div>
					<RequestList
						key={type}
						type={type}
					/>
				</>
			)}
		</div>
	);
}
function RequestList({ type }) {
	const [page, setPage] = useState(1);
	const query = useQuery({
		queryKey: ["privacy", type, page],
		queryFn: ({ signal }) => request(root + "?" + new URLSearchParams({ type, page }), { signal }),
		gcTime: 0,
		retry: false,
	});
	const mutation = useMutation({
		retry: false,
		mutationFn: async ({ path, body }) => {
			await request("/sanctum/csrf-cookie");
			await request(path, { method: "PATCH", body });
		},
		onSettled: async () => {
			const next = await query.refetch();
			if (page > 1 && next.data?.data.length === 0) setPage(page - 1);
		},
	});
	const exporting = type === "export";
	function decide(row, decision) {
		const action = privacyDecision(type, row, decision);
		const label =
			decision === "approved"
				? "Allow download for 24 hours"
				: decision === "acknowledged"
					? "Acknowledge without deleting the account"
					: "Reject this request";
		if (window.confirm(label + " for customer #" + row.customer_id + "?")) mutation.mutate(action);
	}
	const busy = query.isFetching || mutation.isPending;
	return (
		<Card>
			<CardContent className="space-y-4">
				<p>
					{exporting
						? "Approval allows a data export for 24 hours."
						: "Acknowledgement records receipt only. It does not delete the account."}
				</p>
				{mutation.isError && (
					<p role="alert">Could not apply this decision. Check the latest request before retrying.</p>
				)}
				{mutation.isSuccess && <p role="status">Decision recorded.</p>}
				{query.isPending ? (
					<p role="status">Loading requests…</p>
				) : query.isError ? (
					<p role="alert">Unable to load requests.</p>
				) : query.data.data.length === 0 ? (
					<p>No pending requests.</p>
				) : (
					query.data.data.map((row) => (
						<article
							key={row.request.id}
							className="flex flex-wrap items-center justify-between gap-3 border-t py-3"
						>
							<div>
								<strong>Customer #{row.customer_id}</strong>
								<p>{new Date(row.request.requested_at).toLocaleString()}</p>
							</div>
							<div className="flex flex-wrap gap-2">
								<Button
									disabled={busy}
									onClick={() => decide(row, exporting ? "approved" : "acknowledged")}
								>
									{exporting ? "Approve export" : "Acknowledge"}
								</Button>
								<Button
									variant="outline"
									disabled={busy}
									onClick={() => decide(row, "rejected")}
								>
									Reject
								</Button>
							</div>
						</article>
					))
				)}
				<div className="flex gap-2">
					<Button
						variant="outline"
						disabled={busy || page === 1}
						onClick={() => setPage(page - 1)}
					>
						Previous
					</Button>
					<Button
						variant="outline"
						disabled={busy}
						onClick={() => query.refetch()}
					>
						Refresh
					</Button>
					<Button
						variant="outline"
						disabled={busy || !query.data || page >= Math.min(query.data.last_page, 1000)}
						onClick={() => setPage(page + 1)}
					>
						Next
					</Button>
				</div>
			</CardContent>
		</Card>
	);
}
