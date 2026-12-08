import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, Outlet } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, buttonVariants } from "@/components/ui/button";
import { ProviderAccessGate } from "@/features/provider/identity/components/provider-access-gate.jsx";
import { providerIdentity } from "@/features/provider/identity/api/provider-identity.api.js";
import { providerOverview } from "@/features/provider/overview/api/provider-overview.api.js";
import { workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { normalizeRegistry } from "@/features/provider/overview/utils/provider-overview-model.js";

function OperationalGate({ user }) {
	const client = useQueryClient();
	const [denied, setDenied] = useState(null);
	const applicationKey = ["provider", "application", user.id];
	const application = useQuery({
		queryKey: applicationKey,
		queryFn: ({ signal }) => providerIdentity.application(signal),
		refetchOnMount: "always",
		gcTime: 0,
	});
	const ready =
		application.isFetchedAfterMount &&
		application.isSuccess &&
		application.data?.data?.email_verified === true &&
		application.data.data.approval_status === "approved";
	const registry = useQuery({
		queryKey: [...workspaceKey(user.id), "registry"],
		queryFn: async ({ signal }) => normalizeRegistry((await providerOverview.registry(signal)).data),
		enabled: ready && !denied,
		refetchOnMount: "always",
		refetchInterval: 60_000,
		gcTime: 0,
	});
	const status = denied ?? registry.error?.status ?? application.error?.status;
	const blocked = status === 401 || status === 403;
	const onDenied = useCallback((failure) => setDenied(failure), []);

	useEffect(() => {
		const queryKey = workspaceKey(user.id);
		return () => {
			void client.cancelQueries({ queryKey });
			client.removeQueries({ queryKey, type: "inactive" });
		};
	}, [client, user.id]);

	useEffect(() => {
		if (!blocked) return;
		const queryKey = workspaceKey(user.id);
		void client.cancelQueries({ queryKey });
		client.removeQueries({ queryKey, type: "inactive" });
		void client.invalidateQueries({ queryKey: ["provider", "session"] });
		void client.invalidateQueries({ queryKey: ["provider", "application", user.id] });
	}, [blocked, client, user.id]);

	if (status === 401)
		return (
			<Navigate
				replace
				to="/provider/sign-in"
			/>
		);
	if (
		status === 403 ||
		application.error?.status === 404 ||
		(application.isFetchedAfterMount && application.isSuccess && !ready)
	) {
		return (
			<Navigate
				replace
				to="/provider/onboarding"
				state={status === 403 ? { workspaceDenied: true } : undefined}
			/>
		);
	}
	if (application.isError || registry.isError) {
		return (
			<main className="mx-auto grid max-w-xl gap-4 p-8">
				<h1 className="text-xl font-semibold">Could not check workspace access</h1>
				<p role="alert">The Provider workspace is temporarily unavailable.</p>
				<div className="flex flex-wrap gap-2">
					<Button onClick={() => (application.isError ? application.refetch() : registry.refetch())}>
						Try again
					</Button>
					<Link
						to="/provider/onboarding"
						className={buttonVariants({ variant: "outline" })}
					>
						Application status
					</Link>
				</div>
			</main>
		);
	}
	if (!ready || !registry.isFetchedAfterMount || !registry.isSuccess) {
		return (
			<p
				role="status"
				className="text-muted-foreground p-6 text-sm"
			>
				Checking workspace access…
			</p>
		);
	}
	return (
		<Outlet
			context={{ user, registry: registry.data, approvalStatus: application.data.data.approval_status, onDenied }}
		/>
	);
}

export function RequireOperationalProvider() {
	return (
		<ProviderAccessGate>
			{(user) => (
				<OperationalGate
					key={user.id}
					user={user}
				/>
			)}
		</ProviderAccessGate>
	);
}
