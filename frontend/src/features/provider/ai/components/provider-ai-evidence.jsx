import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBookingValue, providerTimestamp, queueTypes } from "../../overview/utils/provider-overview-model.js";

const metricLabels = {
	bookings_created: "Bookings created",
	qualifying_bookings: "Qualifying bookings",
	published_reviews: "Published reviews",
	average_rating: "Average rating",
};

function Facts({ rows }) {
	const facts = rows.filter(([, value]) => value != null && value !== "");
	return (
		facts.length > 0 && (
			<dl className="grid gap-2 text-sm">
				{facts.map(([label, value]) => (
					<div
						key={label}
						className="grid gap-1 sm:grid-cols-[minmax(0,12rem)_1fr]"
					>
						<dt className="text-muted-foreground">{label}</dt>
						<dd className="break-words">{value}</dd>
					</div>
				))}
			</dl>
		)
	);
}

function periodLabel(period) {
	return period?.from && period.until ? period.from + " – " + period.until : null;
}

function ListingEvidence({ listing }) {
	return (
		<Facts
			rows={[
				["Listing", listing.title],
				["Catalog type", listing.type],
				["Description", listing.description],
			]}
		/>
	);
}

function Evidence({ evidence }) {
	const facts = [
		["Reporting period", periodLabel(evidence.period)],
		["Previous period", periodLabel(evidence.previous_period)],
		["Timezone", evidence.timezone],
		["Booking status", evidence.status],
		["Booking starts", providerTimestamp(evidence.starts_at)],
		["Delivery due", providerTimestamp(evidence.delivery_due_at)],
		["City", evidence.city],
		["Tagline", evidence.tagline],
		["Profile bio", evidence.bio],
		["Published ratings", evidence.count],
		["Average rating", evidence.average_rating],
		["Basis", evidence.basis],
		["Projection week starting", evidence.next_week],
		["Estimated recorded bookings", evidence.estimated_count],
		[
			"Historical weekly range",
			evidence.historical_range ? evidence.historical_range.low + "–" + evidence.historical_range.high : null,
		],
		["Projection limitation", evidence.limitation],
	];
	for (const metric of evidence.metrics ?? []) {
		if (!Object.hasOwn(metricLabels, metric.id)) continue;
		const label = metricLabels[metric.id];
		facts.push([label, metric.value ?? "Unavailable"]);
		if (metric.comparison?.previous_value != null)
			facts.push([label + " (previous)", metric.comparison.previous_value]);
	}
	const money = evidence.booking_value;
	if (money?.currency === "JOD" && /^\d+(\.\d{1,3})?$/.test(money.value)) {
		facts.push(["Booking value", formatBookingValue(money.value)]);
		if (/^\d+(\.\d{1,3})?$/.test(money.comparison?.previous_value))
			facts.push(["Booking value (previous)", formatBookingValue(money.comparison.previous_value)]);
	}
	if (evidence.settlement_status === "unavailable") facts.push(["Settlement status", "Unavailable"]);

	return (
		<div className="grid gap-3">
			<Facts rows={facts} />
			{evidence.listing && <ListingEvidence listing={evidence.listing} />}
			{evidence.components?.length > 0 && (
				<ul
					className="grid gap-3 divide-y"
					aria-label="Selected package components"
				>
					{evidence.components.map((listing, index) => (
						<li
							key={index}
							className="pb-2"
						>
							<ListingEvidence listing={listing} />
						</li>
					))}
				</ul>
			)}
			{evidence.candidate_slots?.length > 0 && (
				<div className="grid gap-1 text-sm">
					<p className="font-medium">Candidate slots in Asia/Amman</p>
					<ul className="list-inside list-disc">
						{evidence.candidate_slots.map(({ starts_at, ends_at, intervals }) => (
							<li key={starts_at}>
								{(intervals ?? [{ starts_at, ends_at }])
									.map(
										(interval) =>
											providerTimestamp(interval.starts_at) +
											" – " +
											providerTimestamp(interval.ends_at),
									)
									.join(" · ")}
							</li>
						))}
					</ul>
				</div>
			)}
			{evidence.history?.length > 0 && (
				<details className="text-sm">
					<summary className="cursor-pointer font-medium">Recorded weekly bookings</summary>
					<Facts rows={evidence.history.map(({ from, until, count }) => [from + " – " + until, count])} />
				</details>
			)}
			{evidence.distribution?.length > 0 && (
				<Facts
					rows={evidence.distribution.map(({ rating, count }) => [
						rating + (rating === 1 ? "-star rating" : "-star ratings"),
						count,
					])}
				/>
			)}
			{evidence.queue_sample_counts && (
				<div className="grid gap-1 text-sm">
					<p className="font-medium">Operational queue sample counts</p>
					<Facts
						rows={Object.entries(evidence.queue_sample_counts)
							.filter(([type]) => Object.hasOwn(queueTypes, type))
							.map(([type, count]) => [queueTypes[type], count])}
					/>
				</div>
			)}
		</div>
	);
}

export function ProviderAiEvidence({ result }) {
	if (!result) return null;
	return (
		<Card aria-live="polite">
			<CardHeader>
				<CardTitle>
					<h2>Advice</h2>
				</CardTitle>
			</CardHeader>
			<CardContent className="grid gap-4">
				{result.state === "insufficient_evidence" ? (
					<p className="text-muted-foreground text-sm">
						There is insufficient evidence for this tool and selection.
					</p>
				) : (
					<>
						<ul className="grid gap-2 text-sm">
							{result.advice.map((advice, index) => (
								<li
									key={index}
									className="break-words whitespace-pre-wrap"
								>
									{advice}
								</li>
							))}
						</ul>
						<section className="grid gap-2 border-t pt-3">
							<h3 className="text-sm font-semibold">Evidence used</h3>
							<Evidence evidence={result.evidence} />
						</section>
					</>
				)}
			</CardContent>
		</Card>
	);
}
