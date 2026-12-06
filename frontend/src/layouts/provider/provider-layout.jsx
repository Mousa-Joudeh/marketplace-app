import { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Outlet, useOutletContext } from "react-router";
import { domAnimation, LazyMotion } from "motion/react";
import { div as MotionDiv } from "motion/react-m";
import { usePreferences } from "@/app/providers/preferences";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarControl } from "@/layouts/admin/sidebar-control";
import { providerOverview } from "@/features/provider/overview/api/provider-overview.api.js";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { ProviderHeader } from "./provider-header.jsx";
import { ProviderSidebar } from "./provider-sidebar.jsx";

const sidebarWidths = { expanded: 256, icons: 64, hidden: 0 };

function ProviderWorkspace({ context }) {
	const { user, onDenied } = context;
	const { preferences, update, motionReduced } = usePreferences();
	const [override, setOverride] = useState(null);
	const controlRef = useRef(null);
	const restoreControlFocus = useRef(false);
	if (override && override.savedMode !== preferences.sidebar) setOverride(null);
	const mode = override?.savedMode === preferences.sidebar ? override.mode : preferences.sidebar;
	const expanded = mode === "expanded";
	const queue = useQuery({
		queryKey: [...workspaceKey(user.id), "queue"],
		queryFn: ({ signal }) => providerOverview.queue(signal),
		refetchInterval: 60_000,
		gcTime: 0,
	});
	const profile = useQuery({
		queryKey: [...workspaceKey(user.id), "profile"],
		queryFn: ({ signal }) => providerOverview.profile(signal),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, queue.error, profile.error);

	useLayoutEffect(() => {
		if (restoreControlFocus.current) {
			restoreControlFocus.current = false;
			controlRef.current?.focus();
		}
	}, [mode]);

	function changeSidebar(nextMode, persist) {
		restoreControlFocus.current = expanded !== (nextMode === "expanded");
		setOverride(
			persist || nextMode === preferences.sidebar ? null : { savedMode: preferences.sidebar, mode: nextMode },
		);
		if (persist) update("sidebar", nextMode);
	}

	if (denied) return null;
	const businessName = profile.data?.data?.display_name;

	const control = (
		<SidebarControl
			mode={mode}
			onToggle={(next) => changeSidebar(next, false)}
			onSave={(next) => changeSidebar(next, true)}
			controlRef={controlRef}
		/>
	);

	return (
		<TooltipProvider>
			<LazyMotion
				features={domAnimation}
				strict
			>
				<MotionDiv
					initial={false}
					animate={{ "--provider-sidebar-width": sidebarWidths[mode] + "px" }}
					transition={{ duration: motionReduced ? 0 : 0.25, ease: "easeInOut" }}
				>
					<ProviderSidebar
						mode={mode}
						control={expanded ? control : null}
						businessName={businessName}
						approvalStatus={context.approvalStatus}
					/>
					<div className="min-w-0 md:pl-(--provider-sidebar-width)">
						<ProviderHeader
							user={user}
							control={expanded ? null : control}
							queue={queue}
							onDenied={onDenied}
							businessName={businessName}
							approvalStatus={context.approvalStatus}
						/>
						<main
							id="provider-content"
							tabIndex={-1}
							className="bg-background min-h-[calc(100dvh-4rem)] min-w-0 px-(--page-padding-inline) py-(--page-padding-block) md:px-(--page-padding-wide)"
						>
							<Outlet context={{ ...context, queue, businessName }} />
						</main>
					</div>
				</MotionDiv>
			</LazyMotion>
		</TooltipProvider>
	);
}

export function Component() {
	const context = useOutletContext();
	const { activeKey, activateScope } = usePreferences();
	const key = "capture:provider:" + context.user.id + ":appearance:v1";

	useLayoutEffect(() => activateScope(key), [activateScope, key]);
	useLayoutEffect(() => {
		const title = document.title;
		document.title = "Capture Provider";
		return () => {
			document.title = title;
		};
	}, []);

	if (activeKey !== key) return null;
	return (
		<ProviderWorkspace
			key={context.user.id}
			context={context}
		/>
	);
}
