import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { adminPages } from "@/config/admin-navigation";
import { RecordLink, RecordMenu, RecordSheet, useRecordSheet } from "@/features/resources/record-sheet";
import { records } from "@/services/api/resources";

const tables = {
	bookings: { heading: "Customer", extra: "Reference", date: "Created" },
	providers: { heading: "Provider", extra: "Provider type", date: "Created" },
	users: { heading: "User", extra: "Account type", date: "Registered" },
};
const dateFormat = new Intl.DateTimeFormat("en", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Amman",
});
const compactDateFormat = new Intl.DateTimeFormat("en", {
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
	timeZone: "Asia/Amman",
});
const refreshInterval = 60_000;
const statusTones = {
	pending: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
	active: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
	approved: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
	confirmed: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
	completed: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
	cancelled: "bg-destructive/10 text-destructive",
	rejected: "bg-destructive/10 text-destructive",
	suspended: "bg-destructive/10 text-destructive",
};

function label(value) {
	return value ? value.replaceAll("_", " ").replace(/^./u, (letter) => letter.toUpperCase()) : "—";
}

function Identity({ name, image, children }) {
	const initials = name
		?.trim()
		.split(/\s+/u)
		.slice(0, 2)
		.map((part) => Array.from(part)[0])
		.join("")
		.toUpperCase();

	return (
		<div className="flex items-center gap-2">
			{name && (
				<Avatar aria-hidden="true">
					<AvatarImage
						src={image}
						alt=""
					/>

					<AvatarFallback>{initials}</AvatarFallback>
				</Avatar>
			)}
			{children ?? (name || "—")}
		</div>
	);
}

function RecentActivityTable({ kind }) {
	const { heading, extra, date } = tables[kind];
	const { label: title, path } = adminPages[kind];
	const query = useQuery({
		queryKey: ["records", "recent-activity", kind],
		queryFn: ({ signal }) => records.list(kind, kind === "providers" ? { status: "all" } : {}, signal),
		select: (response) => response.data.slice(0, 5),
		staleTime: refreshInterval,
		refetchInterval: refreshInterval,
		refetchOnWindowFocus: true,
	});
	const sheet = useRecordSheet();

	return (
		<>
			<RecordSheet
				record={sheet.record}
				onClose={sheet.close}
			/>
			{query.isError && (
				<div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
					<p
						role="alert"
						className="text-sm"
					>
						Could not load recent {title.toLowerCase()}.
					</p>
					<Button
						variant="outline"
						size="sm"
						disabled={query.isFetching}
						onClick={() => query.refetch()}
					>
						Retry
					</Button>
				</div>
			)}
			{query.isPending && (
				<div
					role="status"
					className="p-3"
				>
					<span className="sr-only">Loading recent {title.toLowerCase()}…</span>
					<Skeleton className="h-28" />
				</div>
			)}
			{query.data?.length === 0 && (
				<p className="text-muted-foreground px-3 py-4">No recent {title.toLowerCase()}.</p>
			)}
			{Boolean(query.data?.length) && (
				<Table aria-label={`Recent ${title.toLowerCase()}`}>
					<TableHeader>
						<TableRow className="bg-muted/40 hover:bg-muted/40">
							{[heading, extra, date, "Status"].map((column) => (
								<TableHead
									key={column}
									className="text-muted-foreground h-8 px-3 text-xs"
								>
									{column}
								</TableHead>
							))}
							<TableHead className="w-10">
								<span className="sr-only">Actions</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{query.data.map((row) => {
							const isBooking = kind === "bookings";
							const isProvider = kind === "providers";
							const name = isBooking ? row.customer?.name : isProvider ? row.display_name : row.name;
							const image = isBooking
								? row.customer?.avatar_path
								: isProvider
									? row.logo_path
									: row.avatar_path;
							const recordName = (isBooking ? row.reference : name) || `${heading} #${row.id}`;
							const link = (
								<RecordLink
									kind={kind}
									id={row.id}
									name={recordName}
									onOpen={sheet.open}
								/>
							);
							const status = isProvider ? row.approval_status : row.status;
							const created = row.created_at ? new Date(row.created_at) : null;

							return (
								<TableRow key={row.id}>
									<TableCell className="px-2.5 py-1.5">
										<Identity
											name={name}
											image={image}
										>
											{!isBooking && name ? link : undefined}
										</Identity>
									</TableCell>
									<TableCell className="px-2.5 py-1.5 [&>button]:text-xs [&>button]:whitespace-nowrap">
										{isBooking ? link : label(isProvider ? row.provider_type : row.role)}
									</TableCell>
									<TableCell className="text-muted-foreground px-2.5 py-1.5 text-xs tabular-nums">
										{created && Number.isFinite(created.getTime()) ? (
											<time
												dateTime={row.created_at}
												title={dateFormat.format(created) + " · Asia/Amman"}
											>
												{compactDateFormat.format(created)}
											</time>
										) : (
											"—"
										)}
									</TableCell>
									<TableCell className="px-3 py-1.5">
										{status ? (
											<Badge
												variant="secondary"
												className={statusTones[status]}
											>
												{label(status)}
											</Badge>
										) : (
											"—"
										)}
									</TableCell>
									<TableCell className="px-2 py-1 text-right">
										<RecordMenu
											kind={kind}
											id={row.id}
											name={recordName}
											onOpen={sheet.open}
											detailsTo={path + "/" + row.id}
											triggerVariant="ghost"
										/>
									</TableCell>
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			)}
		</>
	);
}

export function RecentActivityTables() {
	const [active, setActive] = useState("bookings");

	return (
		<section
			aria-label="Recent activity"
			className="bg-card text-card-foreground min-w-0 rounded-xl border"
		>
			<Tabs
				value={active}
				onValueChange={setActive}
				className="min-w-0 gap-0"
			>
				<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-3 py-2.5 sm:px-4">
					<TabsList
						variant="line"
						aria-label="Recent records"
						className="gap-2 p-0 sm:gap-4"
					>
						{Object.keys(tables).map((kind) => (
							<TabsTrigger
								key={kind}
								value={kind}
								className="group-data-[variant=line]/tabs-list:after:bg-primary sm:px-3"
							>
								{adminPages[kind].label}
							</TabsTrigger>
						))}
					</TabsList>
					<Link
						to={adminPages[active].path}
						aria-label={`View all ${adminPages[active].label.toLowerCase()}`}
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						View all
					</Link>
				</div>
				{Object.keys(tables).map((kind) => (
					<TabsContent
						key={kind}
						value={kind}
						className="min-w-0"
					>
						{active === kind && <RecentActivityTable kind={kind} />}
					</TabsContent>
				))}
			</Tabs>
		</section>
	);
}
