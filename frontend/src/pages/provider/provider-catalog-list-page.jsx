import { useState } from "react";
import { Link, useMatches, useOutletContext, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { RecordPagination } from "@/components/data-display/record-pagination";
import { FilterField } from "@/components/layout/filter-field";
import { PageHeading } from "@/components/layout/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { IdentityField } from "@/layouts/provider/provider-auth-layout";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerPagination, providerPath, workspaceError } from "@/features/provider/shared/provider-workspace.api.js";
import { providerCatalog } from "@/features/provider/catalog/api/provider-catalog.api.js";
import {
	catalogFilters,
	catalogLabels,
	catalogSorts,
	catalogStatuses,
	money,
	stock,
} from "@/features/provider/catalog/utils/provider-catalog-model.js";
import { ProviderCategoryPicker } from "@/features/provider/catalog/components/provider-category-picker.jsx";

const descriptions = {
	spaces: "Manage bookable locations, rates and associated equipment.",
	services: "Manage your production services, delivery modes and scope of work.",
	equipment: "Track usable inventory and add-on pricing.",
	packages: "Build offers from the spaces, services and equipment you own.",
};

function ListFilters({ type, user, onDenied, filters, onChange, onClear }) {
	const [search, setSearch] = useState(filters.search);
	return (
		<div className="flex flex-wrap items-end gap-3">
			<form
				className="flex flex-wrap items-end gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					onChange({ search: search.trim() });
				}}
			>
				<FilterField
					id="catalog-search"
					label={type === "equipment" ? "Search inventory title" : "Search title or slug"}
				>
					<Input
						id="catalog-search"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						maxLength={100}
					/>
				</FilterField>
				<Button
					type="submit"
					variant="outline"
				>
					Search
				</Button>
			</form>
			<div className="grid gap-2">
				<span className="text-sm font-medium">Category</span>
				<ProviderCategoryPicker
					accountId={user.id}
					onDenied={onDenied}
					allowClear
					value={filters.category_id}
					onChange={(category_id) => onChange({ category_id })}
				/>
			</div>
			<IdentityField
				name="catalog-status"
				label={type === "equipment" ? "Record status" : "Publication status"}
				value={filters.status}
				options={catalogStatuses}
				onChange={(e) => onChange({ status: e.target.value })}
			/>
			<IdentityField
				name="catalog-sort"
				label="Sort by"
				value={filters.sort}
				options={catalogSorts}
				onChange={(e) => onChange({ sort: e.target.value })}
			/>
			{(filters.search || filters.status || filters.category_id || filters.sort !== "-created_at") && (
				<Button
					variant="ghost"
					onClick={onClear}
				>
					Clear filters
				</Button>
			)}
		</div>
	);
}

function rateSummary(type, item) {
	if (type === "equipment") return money(Number(item.addon_price)) + " add-on";
	if (type === "spaces")
		return [
			item.hourly_rate && money(Number(item.hourly_rate)) + "/hour",
			item.daily_rate && money(Number(item.daily_rate)) + "/day",
		]
			.filter(Boolean)
			.join(" · ");
	return money(Number(item.price)) + (item.pricing_unit === "hourly" ? "/hour" : "");
}

function rowDetail(type, item) {
	if (type === "equipment")
		return (
			stock(item) + " usable of " + item.stock_quantity + (item.inventory_code ? " · " + item.inventory_code : "")
		);
	if (type === "spaces") return [item.city, item.capacity + " guests"].filter(Boolean).join(" · ");
	if (type === "services")
		return (
			{ remote: "Remote", onsite: "On-site", customer_location: "Customer location" }[item.location_mode] +
			(item.is_addon_only ? " · Add-on only" : "")
		);
	return item.session_duration_minutes ? item.session_duration_minutes + " minutes" : "Fixed-price package";
}

export function Component() {
	const type = useMatches().at(-1).handle.catalogType;
	const { user, onDenied } = useOutletContext();
	const [params, setParams] = useSearchParams();
	const filters = catalogFilters(params);
	const list = useQuery({
		queryKey: [...workspaceKey(user.id), "catalog", type, "list", filters],
		queryFn: ({ signal }) => providerCatalog.list(type, filters, signal),
		gcTime: 0,
	});
	const denied = useWorkspaceAccessErrors(onDenied, list.error);
	if (denied) return null;
	const [singular, title] = catalogLabels[type];
	const root = "/provider/catalog/" + type;
	const filterActive = Boolean(
		filters.search || filters.status || filters.category_id || filters.sort !== "-created_at",
	);
	const pager = list.data?.meta;
	const createLabel = type === "equipment" ? "Add equipment" : "Create " + singular.toLowerCase();

	function change(next) {
		const nextPath = providerPath("", { ...filters, page: 1, ...next });
		setParams(nextPath.slice(1));
	}

	return (
		<div className="mx-auto flex max-w-screen-2xl min-w-0 flex-col gap-6">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<PageHeading
					title={title}
					description={descriptions[type]}
				/>
				<Link
					className={buttonVariants()}
					to={root + "/new"}
				>
					{createLabel}
				</Link>
			</header>
			<ListFilters
				key={type + ":" + filters.search}
				type={type}
				user={user}
				onDenied={onDenied}
				filters={filters}
				onChange={change}
				onClear={() => setParams("")}
			/>
			{list.isPending && (
				<Skeleton
					className="h-56"
					aria-label={"Loading " + title.toLowerCase()}
				/>
			)}
			{list.isError && (
				<div
					className="grid justify-items-start gap-2"
					role="alert"
				>
					<p>{workspaceError(list.error)}</p>
					<Button onClick={() => list.refetch()}>Retry list</Button>
				</div>
			)}
			{list.isSuccess &&
				(list.data.data.length ? (
					<Card className="min-w-0">
						<CardContent className="min-w-0">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>{singular}</TableHead>
										<TableHead>Price</TableHead>
										<TableHead>Status</TableHead>
										<TableHead className="text-right">Actions</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{list.data.data.map((item) => {
										const url = root + "/" + item.id;
										return (
											<TableRow key={item.id}>
												<TableCell>
													<Link
														to={url}
														className="font-medium hover:underline"
													>
														{item.title}
													</Link>
													<p className="text-muted-foreground text-xs">
														{rowDetail(type, item)}
													</p>
												</TableCell>
												<TableCell>{rateSummary(type, item)}</TableCell>
												<TableCell>
													<Badge
														variant={item.status === "published" ? "secondary" : "outline"}
														className="capitalize"
													>
														{item.status ?? "Unknown"}
													</Badge>
												</TableCell>
												<TableCell className="text-right">
													<Link
														className={buttonVariants({ variant: "outline", size: "sm" })}
														to={url + "/edit"}
														aria-label={"Edit " + item.title}
													>
														Edit
													</Link>
												</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
							<RecordPagination
								records={providerPagination(pager)}
								size={filters.per_page}
								onPage={(page) => change({ page })}
								onSize={(per_page) => change({ per_page })}
							/>
						</CardContent>
					</Card>
				) : (
					<Card>
						<CardContent className="items-start">
							<h2 className="font-semibold">
								{filterActive || filters.page > 1
									? "No records on this page"
									: "No " + title.toLowerCase() + " yet"}
							</h2>
							<p className="text-muted-foreground text-sm">
								{filterActive
									? "Adjust your search or filters."
									: "Build your catalog by adding your first resource."}
							</p>
							{filterActive || filters.page > 1 ? (
								<Button
									variant="outline"
									onClick={() => setParams("")}
								>
									Back to all records
								</Button>
							) : (
								<Link
									className={buttonVariants()}
									to={root + "/new"}
								>
									{createLabel}
								</Link>
							)}
						</CardContent>
					</Card>
				))}
		</div>
	);
}
