import { useRef } from "react";
import { useNavigate } from "react-router";
import { usePreferences } from "@/app/providers/preferences";
import { adminPages } from "@/config/admin-navigation";
import { useSession } from "@/features/auth";
import { getLocalGroups } from "../admin-commands";
import { parseRecordSearch } from "../api/admin-search.api";
import { useAdminRecordSearch } from "../hooks/use-admin-record-search";
import { CommandPaletteView, usePaletteState } from "./command-palette-view";

export function CommandPalette({ resolvePath, onOpenPreferences }) {
	const state = usePaletteState();
	const navigate = useNavigate();
	const openPreferencesAfterClose = useRef(false);
	const { data: account } = useSession();
	const { update } = usePreferences();
	const term = state.input.trim();
	const recordSearch = parseRecordSearch(term);
	const acceptsRecords = state.filter === "all" || state.filter === "records";
	const remote = useAdminRecordSearch({
		...recordSearch,
		enabled: state.open && acceptsRecords,
		accountId: account?.id,
		resolvePath,
	});
	const local = recordSearch.payment ? [] : getLocalGroups(term, state.filter);
	const groups = [
		...local,
		...remote.groups.map((group) => ({
			...group,
			items: group.items.map((item) => ({ ...item, icon: item.icon ?? adminPages[group.type].icon })),
		})),
	];
	const recordHint =
		[...recordSearch.term].length > 100
			? "Use at most 100 characters to search records."
			: recordSearch.payment
				? "Enter an exact payment ID or reference."
				: "Enter two characters or a numeric ID to search records.";

	return (
		<CommandPaletteView
			state={state}
			groups={groups}
			remote={remote}
			showRecordHint={acceptsRecords && (!term || !recordSearch.valid)}
			recordHint={recordHint}
			triggerLabel="Search marketplace"
			title="Admin command palette"
			description="Search actions, pages and marketplace records. Use the arrow keys to choose a result."
			partialError="Record search is unavailable. Local results are still shown."
			footer={
				acceptsRecords && (
					<span>
						Use <code>payment:</code> for exact payment lookup
					</span>
				)
			}
			onExecute={(item, close) => {
				if (item.action === "preferences") openPreferencesAfterClose.current = true;
				close();
				if (item.action === "theme") update("theme", item.value);
				else if (item.to) navigate(item.to);
			}}
			onOpenChangeComplete={(open) => {
				if (!open && openPreferencesAfterClose.current) {
					openPreferencesAfterClose.current = false;
					onOpenPreferences();
				}
			}}
		/>
	);
}
