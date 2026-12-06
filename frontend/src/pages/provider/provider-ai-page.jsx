import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { providerAi } from "@/features/provider/ai/api/provider-ai.api.js";
import { ProviderAiToolForm } from "@/features/provider/ai/components/provider-ai-tool-form.jsx";
import { ProviderAiEvidence } from "@/features/provider/ai/components/provider-ai-evidence.jsx";
import { aiError, visibleAiResult } from "@/features/provider/ai/utils/provider-ai-tools.js";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";

export function Component() {
	const { user, onDenied } = useOutletContext();
	const client = useQueryClient();
	const inFlight = useRef(null);
	const [requested, setRequested] = useState("");
	const [pending, setPending] = useState(false);
	const [failure, setFailure] = useState(null);
	const [result, setResult] = useState(null);
	const [retryAt, setRetryAt] = useState(0);
	const key = workspaceKey(user.id);
	const registry = useQuery({
		queryKey: [...key, "ai", "tools"],
		queryFn: ({ signal }) => providerAi.tools(signal),
		refetchOnMount: "always",
		refetchOnWindowFocus: "always",
		retry: false,
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, registry.error);
	useEffect(() => () => inFlight.current?.abort(), []);
	useEffect(() => {
		if (!retryAt) return;
		const timer = window.setTimeout(() => setRetryAt(0), Math.min(Math.max(0, retryAt - Date.now()), 2147483647));
		return () => window.clearTimeout(timer);
	}, [retryAt]);

	if (denied) return null;
	const tools = registry.isSuccess ? registry.data : [];
	const selected = tools.find(({ id }) => id === requested) ?? tools[0];

	async function run(tool, body) {
		if (inFlight.current || retryAt || registry.isFetching || tool !== selected?.id) return;
		const controller = new AbortController();
		inFlight.current = controller;
		setPending(true);
		setFailure(null);
		setResult(null);
		try {
			const data = await providerAi.invoke(tool, body, controller.signal);
			if (!controller.signal.aborted) {
				setResult({ tool, data });
				void registry.refetch();
			}
		} catch (error) {
			if (controller.signal.aborted) return;
			if (error.status === 401) onDenied(401);
			else {
				setFailure(aiError(error));
				if (error.retryAt) setRetryAt(error.retryAt);
				if ([403, 429, 503].includes(error.status)) void registry.refetch();
				if (error.status === 403) void client.invalidateQueries({ queryKey: [...key, "registry"] });
			}
		} finally {
			inFlight.current = null;
			if (!controller.signal.aborted) setPending(false);
		}
	}

	return (
		<div className="mx-auto grid max-w-screen-xl min-w-0 gap-6">
			<PageHeading
				title="AI Assistant"
				description="Generate advice from your business data and review it before taking action."
			/>
			{registry.isPending && (
				<Skeleton
					className="h-40"
					role="status"
					aria-label="Checking AI tool availability"
				/>
			)}
			{registry.isError && (
				<div
					role="alert"
					className="grid gap-2 text-sm"
				>
					<p>Could not check which AI tools are available.</p>
					<Button
						type="button"
						size="sm"
						variant="outline"
						className="justify-self-start"
						onClick={() => registry.refetch()}
					>
						Retry availability check
					</Button>
				</div>
			)}
			{registry.isSuccess && !selected && (
				<Card>
					<CardHeader>
						<CardTitle>
							<h2>AI tools unavailable</h2>
						</CardTitle>
					</CardHeader>
					<CardContent className="grid gap-3">
						<p className="text-muted-foreground text-sm">
							There are currently no AI tools available for this account.
						</p>
						<Button
							type="button"
							size="sm"
							variant="outline"
							className="justify-self-start"
							disabled={registry.isFetching}
							onClick={() => registry.refetch()}
						>
							Check availability
						</Button>
					</CardContent>
				</Card>
			)}
			{selected && (
				<Card>
					<CardHeader>
						<CardTitle>
							<h2>{selected.label}</h2>
						</CardTitle>
						<CardDescription>{selected.description}</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4">
						<label className="grid max-w-md gap-1 text-sm">
							AI tool
							<select
								className="bg-background rounded-md border p-2"
								value={selected.id}
								disabled={pending}
								onChange={(event) => {
									setRequested(event.target.value);
									setResult(null);
									setFailure(null);
								}}
							>
								{tools.map(({ id, label }) => (
									<option
										key={id}
										value={id}
									>
										{label}
									</option>
								))}
							</select>
						</label>
						<ProviderAiToolForm
							key={selected.id}
							tool={selected}
							accountId={user.id}
							onDenied={onDenied}
							disabled={registry.isFetching || Boolean(retryAt)}
							pending={pending}
							onRun={run}
						/>
					</CardContent>
				</Card>
			)}
			{pending && (
				<p
					role="status"
					className="text-muted-foreground text-sm"
				>
					Waiting for advice…
				</p>
			)}
			{failure && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{failure}
				</p>
			)}
			<ProviderAiEvidence result={visibleAiResult(result, selected?.id)} />
		</div>
	);
}
