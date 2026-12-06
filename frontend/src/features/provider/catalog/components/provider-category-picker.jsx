import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";
import { providerCatalog } from "../api/provider-catalog.api.js";

export function ProviderCategoryPicker({
	accountId,
	value,
	onChange,
	label = "Category",
	allowClear = false,
	onDenied,
}) {
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState("");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const [selection, setSelection] = useState(null);
	const query = useQuery({
		queryKey: [...workspaceKey(accountId), "categories", search, page],
		queryFn: ({ signal }) => providerCatalog.categories({ search, page }, signal),
		enabled: open,
		gcTime: 0,
	});
	const accessStatus = [401, 403].includes(query.error?.status) ? query.error.status : null;
	useEffect(() => {
		if (accessStatus) onDenied?.(accessStatus);
	}, [accessStatus, onDenied]);
	const selected =
		String(selection?.id) === String(value)
			? selection
			: query.data?.data.find((row) => String(row.id) === String(value));
	const selectedName = selected?.name ?? (value ? "Category #" + value : "Select category");

	function choose(category) {
		setSelection(category);
		onChange(category?.id ?? "");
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
						aria-label={label + ": " + selectedName}
					/>
				}
			>
				{selectedName}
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
						setSearch(draft.trim());
						setPage(1);
					}}
				>
					<Input
						aria-label="Search categories"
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
						All categories
					</Button>
				)}
				{query.isPending && (
					<p
						role="status"
						className="text-sm"
					>
						Loading categories…
					</p>
				)}
				{query.isError && (
					<div role="alert">
						<p>{workspaceError(query.error)}</p>
						<Button
							size="sm"
							onClick={() => query.refetch()}
						>
							Retry
						</Button>
					</div>
				)}
				{query.isSuccess && (
					<>
						<ul className="grid max-h-52 gap-1 overflow-auto">
							{query.data.data.map((category) => (
								<li key={category.id}>
									<Button
										className="w-full justify-start"
										variant="ghost"
										size="sm"
										aria-pressed={String(category.id) === String(value)}
										onClick={() => choose(category)}
									>
										{category.name}
									</Button>
								</li>
							))}
						</ul>
						{!query.data.data.length && (
							<p className="text-muted-foreground text-sm">No active categories match this search.</p>
						)}
						<div className="flex items-center justify-between gap-1">
							<Button
								size="sm"
								variant="outline"
								disabled={page === 1}
								onClick={() => setPage(page - 1)}
							>
								Previous
							</Button>
							<span className="text-xs">Page {page}</span>
							<Button
								size="sm"
								variant="outline"
								disabled={page >= query.data.meta.last_page}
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
