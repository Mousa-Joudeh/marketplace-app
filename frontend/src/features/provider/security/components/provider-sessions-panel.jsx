import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RecordPagination } from "@/components/data-display/record-pagination";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useProviderAuthNavigation } from "@/features/provider/identity/hooks/use-provider-session.js";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerPagination, workspaceError } from "../../shared/provider-workspace.api.js";
import { providerSecurity } from "../api/provider-security.api.js";
import { useProviderPasswordConfirmation } from "./provider-password-confirmation.jsx";

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Amman" });

export function ProviderSessionsPanel({ user, onDenied }) {
	const { signOut } = useProviderAuthNavigation();
	const { run, dialog, isConfirming } = useProviderPasswordConfirmation();
	const [page, setPage] = useState(1);
	const [size, setSize] = useState(15);
	const [target, setTarget] = useState(null);
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const list = useQuery({
		queryKey: [...workspaceKey(user.id), "security", "sessions", page, size],
		queryFn: ({ signal }) => providerSecurity.sessions({ page, per_page: size }, signal),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, list.error);
	if (denied) return null;

	async function action() {
		const selected = target;
		setTarget(null);
		setError("");
		setNotice("");
		await run(
			async () => {
				setBusy(true);
				try {
					if (selected.is_current) {
						await signOut();
						return;
					}
					await providerSecurity.revoke(selected.reference);
					setNotice("Session ended.");
					if (page > 1 && list.data?.data.length === 1) setPage(page - 1);
					else await list.refetch();
				} finally {
					setBusy(false);
				}
			},
			(failure) => {
				if ([401, 403].includes(failure.status)) onDenied(failure.status);
				else if ([404, 409].includes(failure.status)) {
					setError(
						failure.status === 404
							? "The session expired or was already ended. The list has been refreshed."
							: "Use Sign out for the current session.",
					);
					void list.refetch();
				} else setError(workspaceError(failure));
			},
		);
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Active sessions</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<p className="text-muted-foreground text-sm">
					Review last activity in Asia/Amman and end sessions you no longer use.
				</p>
				{list.isPending && (
					<Skeleton
						className="h-24"
						aria-label="Loading sessions"
					/>
				)}
				{list.isError && (
					<div role="alert">
						<p>{workspaceError(list.error)}</p>
						<Button onClick={() => list.refetch()}>Retry sessions</Button>
					</div>
				)}
				{list.isSuccess && (
					<>
						{!list.data.data.length && (
							<p className="text-muted-foreground text-sm">No active sessions on this page.</p>
						)}
						<ul className="divide-y">
							{list.data.data.map((session) => (
								<li
									key={session.reference}
									className="flex flex-wrap items-center justify-between gap-2 py-2"
								>
									<div>
										{session.is_current && <Badge variant="outline">Current session</Badge>}
										<p className="text-sm">
											Last active {date.format(new Date(session.last_active_at))}
										</p>
									</div>
									<Button
										size="sm"
										variant="outline"
										disabled={busy || isConfirming}
										onClick={() => setTarget(session)}
									>
										{session.is_current ? "Sign out" : "End session"}
									</Button>
								</li>
							))}
						</ul>
						{list.data.meta.total > 0 && (
							<RecordPagination
								records={providerPagination(list.data.meta)}
								size={size}
								onPage={setPage}
								onSize={(next) => {
									setSize(next);
									setPage(1);
								}}
								compact
							/>
						)}
					</>
				)}
				{notice && (
					<p
						role="status"
						className="text-sm"
					>
						{notice}
					</p>
				)}
				{error && (
					<p
						role="alert"
						className="text-destructive text-sm"
					>
						{error}
					</p>
				)}
			</CardContent>
			{dialog}
			{target && (
				<AlertDialog
					open
					onOpenChange={(open) => {
						if (!open) setTarget(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogTitle>{target.is_current ? "Sign out now?" : "End this session?"}</AlertDialogTitle>
						<AlertDialogDescription>
							{target.is_current
								? "You will return to sign in."
								: "The other session will need to sign in again."}
						</AlertDialogDescription>
						<AlertDialogFooter>
							<AlertDialogCancel>Cancel</AlertDialogCancel>
							<Button
								variant="destructive"
								onClick={action}
							>
								Confirm
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</Card>
	);
}
