import { useLayoutEffect, useRef, useState } from "react";
import { Outlet } from "react-router";
import { domAnimation, LazyMotion } from "motion/react";
import { div as MotionDiv } from "motion/react-m";
import { usePreferences } from "@/app/providers/Preferences";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AdminHeader, Toasts } from "./admin-header";
import { AdminSidebar } from "./admin-sidebar";
import { SidebarControl } from "./sidebar-control";

const sidebarWidths = { expanded: 256, icons: 64, hidden: 0 };

export function AdminLayout({ resolveSearchPath }) {
	const { preferences, update, motionReduced } = usePreferences();
	const [sidebarOverride, setSidebarOverride] = useState(null);
	const controlRef = useRef(null);
	const restoreControlFocus = useRef(false);
	const savedMode = preferences.sidebar;
	if (sidebarOverride && sidebarOverride.savedMode !== savedMode) {
		setSidebarOverride(null);
	}
	const mode = sidebarOverride?.savedMode === savedMode ? sidebarOverride.mode : savedMode;
	const expanded = mode === "expanded";

	useLayoutEffect(() => {
		if (restoreControlFocus.current) {
			restoreControlFocus.current = false;
			controlRef.current?.focus();
		}
	}, [mode]);

	function toggleSidebar(nextMode) {
		restoreControlFocus.current = expanded !== (nextMode === "expanded");
		setSidebarOverride(nextMode === savedMode ? null : { savedMode, mode: nextMode });
	}

	function saveSidebar(nextMode) {
		restoreControlFocus.current = expanded !== (nextMode === "expanded");
		setSidebarOverride(null);
		update("sidebar", nextMode);
	}

	const control = (
		<SidebarControl
			mode={mode}
			onToggle={toggleSidebar}
			onSave={saveSidebar}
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
					animate={{ "--admin-sidebar-width": sidebarWidths[mode] + "px" }}
					transition={{
						duration: motionReduced ? 0 : 0.25,
						ease: "easeInOut",
					}}
				>
					<AdminSidebar
						mode={mode}
						control={expanded ? control : null}
					/>
					<div className="min-w-0 md:pl-(--admin-sidebar-width)">
						<AdminHeader
							control={expanded ? null : control}
							resolveSearchPath={resolveSearchPath}
						/>
						<main className="bg-background min-h-[calc(100dvh-4rem)] min-w-0 px-(--page-padding-inline) py-(--page-padding-block) md:px-(--page-padding-wide)">
							<Outlet />
						</main>
					</div>
				</MotionDiv>
			</LazyMotion>
			<Toasts />
		</TooltipProvider>
	);
}
