import { useRef } from "react";
import { useNavigate } from "react-router";
import {
	Add01Icon,
	AiMagicIcon,
	CalendarCheckIn01Icon,
	SlidersHorizontalIcon,
	Task01Icon,
} from "@hugeicons/core-free-icons";
import { providerDestination, providerDestinations } from "@/layouts/provider/provider-sidebar";
import { useWorkspaceAccessErrors } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { useProviderRecordSearch } from "../hooks/use-provider-record-search";
import { CommandPaletteView, usePaletteState } from "./command-palette-view";

const recordIds = new Set(["bookings", "spaces", "services", "equipment", "packages"]);
const sources = providerDestinations.filter(({ id }) => recordIds.has(id));
const pages = providerDestinations.map(({ id, path, label, icon }) => ({ id: "page:" + id, to: path, label, icon }));
const createLabels = {
	spaces: "Create space",
	services: "Create service",
	equipment: "Add equipment",
	packages: "Create package",
};
const actions = [
	{
		id: "pending-bookings",
		label: "Review pending bookings",
		to: providerDestination("bookings") + "?status=pending",
		icon: Task01Icon,
	},
	...sources
		.filter(({ id }) => Object.hasOwn(createLabels, id))
		.map(({ id, path }) => ({
			id: "create:" + id,
			to: path + "/new",
			label: createLabels[id],
			icon: Add01Icon,
		})),
	{
		id: "manage-availability",
		label: "Manage availability",
		to: providerDestination("availability"),
		icon: CalendarCheckIn01Icon,
	},
	{ id: "open-ai", label: "Open AI Assistant", to: providerDestination("ai"), icon: AiMagicIcon },
	{ id: "preferences", label: "Open Appearance Preferences", icon: SlidersHorizontalIcon },
];

export function ProviderCommandPalette({ accountId, onDenied, onOpenPreferences }) {
	const state = usePaletteState();
	const navigate = useNavigate();
	const openPreferencesAfterClose = useRef(false);
	const term = state.input.trim();
	const acceptsRecords = state.filter === "all" || state.filter === "records";
	const remote = useProviderRecordSearch({ term, accountId, enabled: state.open && acceptsRecords, sources });
	const denied = useWorkspaceAccessErrors(onDenied, remote.denied);
	if (denied) return null;

	const words = term.toLocaleLowerCase().split(/\s+/).filter(Boolean);
	const groups = [
		{ type: "actions", label: "Quick actions", items: actions },
		{ type: "pages", label: "Navigation", items: pages },
	]
		.filter(({ type }) => state.filter === "all" || state.filter === type)
		.map((group) => ({
			...group,
			items: group.items.filter(({ label }) => words.every((word) => label.toLocaleLowerCase().includes(word))),
		}))
		.filter(({ items }) => items.length);
	const length = [...term].length;

	return (
		<CommandPaletteView
			state={state}
			groups={[...groups, ...remote.groups]}
			remote={remote}
			showRecordHint={acceptsRecords && (length < 2 || length > 100)}
			recordHint={
				length > 100
					? "Use at most 100 characters to search records."
					: "Enter two characters to search records."
			}
			triggerLabel="Search workspace"
			title="Provider command palette"
			description="Search workspace actions, pages, bookings and catalog records. Use the arrow keys to choose a result."
			partialError="Some record searches are unavailable. Available results are still shown."
			captureShortcut
			onExecute={(item, close) => {
				if (item.id === "preferences") openPreferencesAfterClose.current = true;
				close();
				if (item.to) navigate(item.to);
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
