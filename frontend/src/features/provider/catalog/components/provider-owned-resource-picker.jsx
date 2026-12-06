import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { providerCatalog } from "../api/provider-catalog.api.js";
import { catalogLabels, stock } from "../utils/provider-catalog-model.js";

export function ProviderOwnedResourcePicker({ accountId, type, value, onChange, onDenied, allowClear = false }) {
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState("");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const [chosen, setChosen] = useState(null);
	const key = workspaceKey(accountId);
	const selection = useQuery({
		queryKey: [...key, "catalog", type, "item", String(value)],
		queryFn: ({ signal }) => providerCatalog.item(type, value, signal),
		enabled: open && Boolean(value),
		gcTime: 0,
	});
	const list = useQuery({
		queryKey: [...key, "catalog", type, "picker", search, page],
		queryFn: ({ signal }) => providerCatalog.list(type, { search, page, per_page: 15 }, signal),
		enabled: open,
		gcTime: 0,
	});
	const access = [list.error, selection.error].find((error) => [401, 403].includes(error?.status))?.status;
	useEffect(() => {
		if (access) onDenied?.(access);
	}, [access, onDenied]);
	const label = catalogLabels[type][0];
	const chosenTitle = chosen && String(chosen.id) === String(value) ? chosen.title : null;
	const title =
		selection.data?.data.title ?? chosenTitle ?? (value ? label + " #" + value : "Choose " + label.toLowerCase());

	function choose(item) {
		setChosen(item ? { id: item.id, title: item.title } : null);
		onChange(item?.id ?? "", item);
		setOpen(false);
	}

	return (
		<Popover
			open={open}
			onOpenChange={setOpen}
		>
			<PopoverTrigger
				render={
					<Button
						variant="outline"
						className="max-w-full justify-start"
						aria-label={label + ": " + title}
					/>
				}
			>
				{title}
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="w-80 max-w-[calc(100vw-2rem)]"
			>
				<form
					className="flex gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						e.stopPropagation();
						setPage(1);
						setSearch(draft.trim());
					}}
				>
					<Input
						aria-label={"Search " + catalogLabels[type][1].toLowerCase()}
						value={draft}
						onChange={(e) => setDraft(e.target.value)}
						maxLength={100}
					/>
					<Button
						type="submit"
						size="sm"
					>
						Search
					</Button>
				</form>
				{allowClear && (
					<Button
						variant="ghost"
						size="sm"
						onClick={() => choose(null)}
					>
						Clear selection
					</Button>
				)}
				{list.isPending && <p role="status">Loading resources…</p>}
				{list.isError && (
					<div role="alert">
						<p>{workspaceError(list.error)}</p>
						<Button
							size="sm"
							onClick={() => list.refetch()}
						>
							Retry
						</Button>
					</div>
				)}
				{list.isSuccess && (
					<>
						<ul className="grid max-h-56 gap-1 overflow-auto">
							{list.data.data.map((item) => (
								<li key={item.id}>
									<Button
										size="sm"
										variant="ghost"
										className="h-auto min-h-8 w-full justify-start whitespace-normal"
										onClick={() => choose(item)}
									>
										{item.title}
										{type === "equipment" ? " · " + stock(item) + " usable" : ""}
									</Button>
								</li>
							))}
						</ul>
						{!list.data.data.length && (
							<p className="text-muted-foreground text-sm">No owned resources match this search.</p>
						)}
						<div className="flex items-center justify-between gap-1">
							<Button
								variant="outline"
								size="sm"
								disabled={page <= 1}
								onClick={() => setPage(page - 1)}
							>
								Previous
							</Button>
							<span className="text-xs">Page {page}</span>
							<Button
								variant="outline"
								size="sm"
								disabled={page >= list.data.meta.last_page}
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
