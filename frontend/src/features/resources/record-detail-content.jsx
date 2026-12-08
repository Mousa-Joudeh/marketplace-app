import { useState } from "react";
import {
	ArrowUpRight,
	Building2,
	CalendarDays,
	CreditCard,
	Layers,
	Star,
	Package,
	Store,
	UserRound,
	Wrench,
} from "lucide-react";
import { Link } from "react-router";
import { adminPages } from "@/config/admin-navigation";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	catalogKinds,
	recordFieldLabel,
	recordFieldValue,
	getRecordSections,
	recordStatus,
} from "./record-detail-fields";
import { columnLabel, providerInitials, recordTitle, resourcePath, resources, valueAt } from "./resources";

const icons = {
	users: UserRound,
	providers: Store,
	categories: Layers,
	spaces: Building2,
	services: Wrench,
	packages: Package,
	bookings: CalendarDays,
	payments: CreditCard,
	reviews: Star,
};
const tones = {
	confirmed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
	completed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
	failed: "bg-destructive/10 text-destructive",
	cancelled: "bg-destructive/10 text-destructive",
	active: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
	published: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
	approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
	pending: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
	hidden: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
	rejected: "bg-destructive/10 text-destructive",
	suspended: "bg-destructive/10 text-destructive",
};

function Identity({ kind, row, compact }) {
	const Icon = icons[kind];
	const name = compact ? valueAt(row, resources[kind].columns[0]) || recordTitle(row) : recordTitle(row);
	const status = recordStatus(kind, row);
	const subtitle = row.transaction_type
		? columnLabel(row.transaction_type)
		: kind === "users"
			? row.role && columnLabel(row.role)
			: row.tagline || row.slug;
	const metadata = subtitle || (compact && resources[kind].singularTitle);

	return (
		<div className="flex min-w-0 items-center gap-3">
			{kind === "users" || kind === "providers" ? (
				<Avatar
					size="lg"
					className={compact ? "shrink-0" : undefined}
					aria-hidden="true"
				>
					<AvatarImage src={row.avatar_path} />
					<AvatarFallback>{providerInitials(name || "")}</AvatarFallback>
				</Avatar>
			) : (
				<span
					className="bg-muted text-muted-foreground grid size-12 shrink-0 place-items-center rounded-xl"
					aria-hidden="true"
				>
					<Icon className="size-5" />
				</span>
			)}
			<div className="min-w-0">
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
					{compact ? (
						<h2 className="max-w-full text-lg leading-tight font-semibold wrap-anywhere">{name}</h2>
					) : (
						<h1 className="text-2xl font-semibold wrap-anywhere sm:text-3xl">{name}</h1>
					)}
					{status && (
						<Badge
							variant="outline"
							className={tones[status]}
						>
							{columnLabel(status)}
						</Badge>
					)}
				</div>
				{metadata && <p className="text-muted-foreground text-sm wrap-anywhere">{metadata}</p>}
			</div>
		</div>
	);
}

function Section({ title, children }) {
	return (
		<Card
			size="sm"
			className="min-w-0"
		>
			<CardHeader className="border-b">
				<CardTitle
					role="heading"
					aria-level={2}
				>
					{title}
				</CardTitle>
			</CardHeader>
			<CardContent>{children}</CardContent>
		</Card>
	);
}

function FieldSection({ group, row }) {
	const [title, ...fields] = group;
	const visible = fields.filter((field) => field !== "parent.name" || row.parent?.name);
	return (
		<Section title={title}>
			<dl className="divide-y text-sm">
				{visible.map((field) => (
					<div
						key={field}
						className="grid min-w-0 gap-1 py-2 first:pt-0 last:pb-0 sm:grid-cols-[minmax(6rem,2fr)_minmax(0,3fr)] sm:gap-3"
					>
						<dt className="text-muted-foreground wrap-anywhere">{recordFieldLabel(field)}</dt>
						<dd className="min-w-0 wrap-anywhere whitespace-pre-wrap">{recordFieldValue(row, field)}</dd>
					</div>
				))}
			</dl>
		</Section>
	);
}

function GalleryImage({ kind, row, image }) {
	const [failed, setFailed] = useState(false);
	const src = resourcePath(kind) + "/" + encodeURIComponent(row.id) + "/images/" + encodeURIComponent(image.id);
	return (
		<figure className="overflow-hidden rounded-lg border">
			<div className="bg-muted grid aspect-video place-items-center">
				{failed ? (
					<p className="text-muted-foreground text-sm">Image unavailable</p>
				) : (
					<img
						src={src}
						loading="lazy"
						onError={() => setFailed(true)}
						alt={image.alt_text || recordTitle(row)}
						className="h-full w-full object-contain"
					/>
				)}
			</div>
			{(image.is_cover || image.caption) && (
				<figcaption className="px-3 py-2 text-sm wrap-anywhere">{image.caption || "Cover image"}</figcaption>
			)}
		</figure>
	);
}

function Gallery({ kind, row, compact }) {
	const images = Array.isArray(row.images) ? row.images : [];
	const visible = compact ? [images.find((image) => image.is_cover) ?? images[0]].filter(Boolean) : images;
	return (
		<Section title="Photos">
			{visible.length ? (
				<div className={compact ? "grid gap-3" : "grid gap-3 sm:grid-cols-2"}>
					{visible.map((image) => (
						<GalleryImage
							key={image.id}
							{...{ kind, row, image }}
						/>
					))}
				</div>
			) : (
				<p className="text-muted-foreground text-sm">No photos for this listing.</p>
			)}
		</Section>
	);
}

function RelatedRecords({ kind, row }) {
	const links = {
		users: [["providers", row.provider_profile, "Provider profile"]],
		categories: [["categories", row.parent, row.parent?.name]],
		bookings: [
			["users", row.customer, row.customer?.name],
			["providers", row.provider_profile, row.provider_profile?.display_name],
		],
		payments: [
			["bookings", row.booking, row.booking?.reference],
			[
				"payments",
				row.parent_payment,
				row.parent_payment?.reference && "Original transaction " + row.parent_payment.reference,
			],
		],
		reviews: [["bookings", row.booking, row.booking?.reference]],
	}[kind] ?? [
		["providers", row.provider_profile, row.provider_profile?.display_name],
		["categories", row.category, row.category?.name],
	];
	const available = links.filter(([, record]) => /^[1-9]\d*$/.test(record?.id));
	if (!available.length) return null;
	return (
		<Section title="Related records">
			<ul className="grid gap-2">
				{available.map(([target, record, title]) => (
					<li key={target}>
						<Link
							className="text-primary inline-flex items-center gap-1 wrap-anywhere underline-offset-4 hover:underline"
							to={adminPages[target].path + "/" + record.id}
						>
							{title || adminPages[target].label}{" "}
							<ArrowUpRight
								className="size-4 shrink-0"
								aria-hidden="true"
							/>
						</Link>
					</li>
				))}
			</ul>
		</Section>
	);
}

function BookingBreakdown({ row }) {
	return (
		<>
			<Section title="Booking items">
				{row.items?.length ? (
					<ul className="divide-y">
						{row.items.map((item) => (
							<li
								key={item.id}
								className="grid gap-1 py-3 first:pt-0 last:pb-0"
							>
								<div className="flex flex-wrap justify-between gap-2 text-sm font-medium">
									<span>{item.title_snapshot}</span>
									<span>
										{recordFieldValue({ ...item, currency: row.currency }, "line_total_amount")}
									</span>
								</div>
								<p className="text-muted-foreground text-sm">
									{item.quantity} ×{" "}
									{recordFieldValue({ ...item, currency: row.currency }, "unit_price")}
									{item.pricing_unit_snapshot && " · " + columnLabel(item.pricing_unit_snapshot)}
									{item.billable_minutes != null && " · " + item.billable_minutes + " billable min"}
								</p>
								{(item.starts_at || item.ends_at) && (
									<p className="text-muted-foreground text-sm">
										{recordFieldValue(item, "starts_at")} – {recordFieldValue(item, "ends_at")}
									</p>
								)}
							</li>
						))}
					</ul>
				) : (
					<p className="text-muted-foreground text-sm">No booking items recorded.</p>
				)}
			</Section>
			<Section title="Related payments">
				{row.payments?.length ? (
					<ul className="divide-y">
						{row.payments.map((payment) => (
							<li
								key={payment.id}
								className="grid gap-1 py-3 first:pt-0 last:pb-0"
							>
								<Link
									className="text-primary text-sm font-medium hover:underline"
									to={adminPages.payments.path + "/" + payment.id}
								>
									{payment.reference}
								</Link>
								<p className="text-muted-foreground text-sm">
									{[
										recordFieldValue(payment, "transaction_type"),
										recordFieldValue(payment, "status"),
										recordFieldValue(payment, "amount"),
									].join(" · ")}
								</p>
							</li>
						))}
					</ul>
				) : (
					<p className="text-muted-foreground text-sm">No payment records linked.</p>
				)}
			</Section>
		</>
	);
}

export default function RecordDetailContent({ kind, row, compact = false, actions, providerPanel }) {
	const { main, side } = getRecordSections(kind);
	return (
		<div className="grid min-w-0 gap-5">
			<div className={compact ? "grid gap-3" : "flex flex-wrap items-start justify-between gap-4"}>
				<Identity {...{ kind, row, compact }} />
				{actions}
			</div>
			<div
				className={compact ? "grid gap-3" : "grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"}
			>
				<div className="grid min-w-0 gap-3">
					{providerPanel}
					{catalogKinds.includes(kind) && <Gallery {...{ kind, row, compact }} />}
					{(compact && ["bookings", "reviews"].includes(kind) ? main.slice(0, 1) : main).map((group) => (
						<FieldSection
							key={group[0]}
							group={group}
							row={row}
						/>
					))}
					{kind === "bookings" && !compact && <BookingBreakdown row={row} />}
				</div>
				<div className="grid min-w-0 gap-3">
					{side.map((group) => (
						<FieldSection
							key={group[0]}
							group={group}
							row={row}
						/>
					))}
					<RelatedRecords {...{ kind, row }} />
				</div>
			</div>
		</div>
	);
}
