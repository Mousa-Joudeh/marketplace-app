import { useEffect, useRef, useState } from "react";
import { useIsMutating, useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CircleAlert, Info, Lightbulb, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import { Link } from "react-router";
import { usePreferences } from "@/app/providers/Preferences";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { generateMarketplaceAnalysis, readMarketplaceIntelligence } from "../api/intelligence.api";
import { overviewDestination } from "../api/overview.api";

const numberFormat = new Intl.NumberFormat();
const reportTimeFormat = new Intl.DateTimeFormat("en", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Amman",
});
const queueMetrics = new Set(["past_start_pending_bookings", "upcoming_pending_bookings", "pending_providers"]);
const priorityOrder = { high: 0, medium: 1, normal: 2 };
const generationKey = ["marketplace-intelligence", "generate"];
const styles = {
	performance: {
		label: "Performance",
		icon: TrendingUp,
		tone: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
	},
	opportunity: {
		label: "Opportunity",
		icon: Lightbulb,
		tone: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
	},
	risk: { label: "Operational risk", icon: CircleAlert, tone: "bg-destructive/10 text-destructive" },
	operations: { label: "Operations", icon: CircleAlert, tone: "bg-muted text-foreground" },
	supply: { label: "Supply", icon: Info, tone: "bg-muted text-foreground" },
	ai: { label: "AI adoption", icon: Sparkles, tone: "bg-muted text-foreground" },
	activity: { label: "Activity", icon: Info, tone: "bg-muted text-foreground" },
};
const statusMessages = {
	no_data: "There is no reported activity to analyze for this selection.",
	unavailable: "AI analysis is currently unavailable.",
	busy: "Analysis is already running. Try again shortly.",
	cooldown: "Analysis was requested recently. Wait a moment before trying again.",
	invalid_response: "The AI response could not be verified. Try again.",
};

function findingStyle(finding) {
	if (finding.category === "marketplace") return styles.performance;
	if (finding.evidence_id === "providers_without_published_listings") return styles.opportunity;
	if (finding.category === "operations" && finding.priority !== "normal") return styles.risk;
	return styles[finding.category] ?? styles.activity;
}

function evidenceDescription(reading) {
	const current = numberFormat.format(reading.value);
	if (reading.scope === "snapshot") return `${current} in the current state.`;
	const prior = reading.comparison;
	if (prior?.state !== "available" || prior.value == null) return `${current} in the selected period.`;
	const previous = numberFormat.format(prior.value);
	const change = prior.percent_change;
	const comparison = change == null ? "" : ` (${change > 0 ? "+" : ""}${numberFormat.format(change)}%)`;
	return `${current} in the selected period vs. ${previous} in the previous period${comparison}.`;
}

function InsightRow({ finding, reading, resolveDestination, openReport }) {
	const { icon: Icon, tone } = findingStyle(finding);
	const destination = overviewDestination(finding.destination, resolveDestination);
	const icon = (
		<ArrowUpRight
			className="size-4"
			aria-hidden="true"
		/>
	);

	return (
		<li className="flex min-w-0 items-start gap-2.5 py-2">
			<span className={`grid size-7 shrink-0 place-items-center rounded-md ${tone}`}>
				<Icon
					className="size-4"
					aria-hidden="true"
				/>
			</span>
			<div className="min-w-0 flex-1">
				<h3 className="text-sm font-medium">{finding.title}</h3>
				<p className="text-muted-foreground text-xs tabular-nums">{evidenceDescription(reading)}</p>
			</div>
			{destination ? (
				<Link
					to={destination}
					aria-label={`Open related records for ${finding.title}`}
					className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
				>
					{icon}
				</Link>
			) : (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`View report for ${finding.title}`}
					onClick={openReport}
				>
					{icon}
				</Button>
			)}
		</li>
	);
}

function readingLabel(key) {
	return key.replaceAll("_", " ").replace(/^./u, (letter) => letter.toUpperCase());
}

function EvidenceDetails({ title, reading, destination }) {
	return (
		<div className="text-muted-foreground space-y-1 text-xs">
			<p className="tabular-nums">
				{reading.state === "available" ? evidenceDescription(reading) : readingLabel(reading.state)}
			</p>
			{reading.comparison && reading.comparison.state !== "available" && (
				<p>Previous period: {readingLabel(reading.comparison.state)}</p>
			)}
			{reading.coverage?.state && <p>Coverage: {readingLabel(reading.coverage.state)}</p>}
			{reading.coverage?.historical_coverage && (
				<p>Historical coverage: {readingLabel(reading.coverage.historical_coverage)}</p>
			)}
			{destination && (
				<Link
					to={destination}
					aria-label={`Open related records for ${title}`}
					className="text-primary inline-flex items-center gap-1 font-medium hover:underline"
				>
					Open related records{" "}
					<ArrowUpRight
						className="size-3.5"
						aria-hidden="true"
					/>
				</Link>
			)}
		</div>
	);
}

function IntelligenceReport({ report, findings, resolveDestination }) {
	if (!report) return null;

	const shownEvidence = new Set(findings.map(({ evidence_id }) => evidence_id));
	const otherEvidence = Object.entries(report.evidence ?? {}).filter(([id]) => !shownEvidence.has(id));
	const timestamp = report.as_of ? new Date(report.as_of) : null;
	const asOf = timestamp && Number.isFinite(timestamp.getTime()) ? reportTimeFormat.format(timestamp) : null;

	return (
		<>
			<div className="bg-muted/45 flex flex-wrap items-start justify-between gap-2 rounded-lg border px-3 py-2.5">
				<div className="min-w-0">
					<p className="font-medium">
						{report.period.date_from} to {report.period.date_to}
					</p>
					{asOf && <p className="text-muted-foreground mt-0.5 text-xs">As of {asOf} · Asia/Amman</p>}
				</div>
				{report.state !== "unavailable" && (
					<span className="text-muted-foreground flex items-center gap-1 text-xs">
						<ShieldCheck
							className="size-3.5 text-green-700 dark:text-green-400"
							aria-hidden="true"
						/>
						{report.state === "partial" ? "Verified · Partial coverage" : "Verified data"}
					</span>
				)}
			</div>
			<section
				aria-labelledby="intelligence-findings-title"
				className="space-y-2"
			>
				<h3
					id="intelligence-findings-title"
					className="font-semibold"
				>
					Verified findings
				</h3>
				{findings.length > 0 ? (
					<ul className="divide-y rounded-lg border px-3">
						{findings.map((finding) => {
							const reading = report.evidence[finding.evidence_id];
							const { icon: Icon, tone, label } = findingStyle(finding);
							const destination = overviewDestination(
								finding.destination ?? reading.drill_down,
								resolveDestination,
							);
							return (
								<li
									key={finding.id}
									className="flex items-start gap-2.5 py-3"
								>
									<span className={`grid size-7 shrink-0 place-items-center rounded-md ${tone}`}>
										<Icon
											className="size-3.5"
											aria-hidden="true"
										/>
									</span>
									<div className="min-w-0 space-y-1">
										<p className="text-muted-foreground text-xs">
											{label}
											{finding.priority &&
												finding.priority !== "normal" &&
												` · ${readingLabel(finding.priority)} priority`}
										</p>
										<h4 className="font-medium break-words">{finding.title}</h4>
										<EvidenceDetails
											title={finding.title}
											reading={reading}
											destination={destination}
										/>
										{finding.recommended_follow_up && (
											<p className="text-xs">{finding.recommended_follow_up}</p>
										)}
									</div>
								</li>
							);
						})}
					</ul>
				) : (
					<p className="text-muted-foreground">No verified findings for this selection.</p>
				)}
			</section>
			{otherEvidence.length > 0 && (
				<details className="rounded-lg border">
					<summary className="cursor-pointer px-3 py-2.5 font-medium">Additional evidence</summary>
					<ul className="divide-y border-t px-3">
						{otherEvidence.map(([id, reading]) => (
							<li
								key={id}
								className="space-y-1 py-2.5"
							>
								<p className="font-medium">{readingLabel(id)}</p>
								<EvidenceDetails
									title={readingLabel(id)}
									reading={reading}
									destination={overviewDestination(reading.drill_down, resolveDestination)}
								/>
							</li>
						))}
					</ul>
				</details>
			)}
			{report.limitations?.length > 0 && (
				<details className="rounded-lg border">
					<summary className="cursor-pointer px-3 py-2.5 font-medium">Data limitations</summary>
					<ul className="text-muted-foreground list-disc space-y-1 border-t py-2.5 ps-7 pe-3 text-xs">
						{report.limitations.map((limitation) => (
							<li key={limitation}>{limitation}</li>
						))}
					</ul>
				</details>
			)}
		</>
	);
}

function AnalysisResult({ analysis }) {
	return (
		<div className="bg-card space-y-3 rounded-md border p-3 text-sm">
			<div className="space-y-1">
				<h4 className="font-semibold">Executive summary</h4>
				<p
					lang="ar"
					dir="rtl"
					className="break-words"
				>
					{analysis.summary.text}
				</p>
			</div>
			{[
				["Interpretations", analysis.interpretations],
				["Recommendations", analysis.follow_up],
				["Questions to investigate", analysis.questions],
			].map(
				([title, entries]) =>
					entries.length > 0 && (
						<div
							key={title}
							className="space-y-1"
						>
							<h4 className="font-semibold">{title}</h4>
							<ul
								lang="ar"
								dir="rtl"
								className="list-disc space-y-1 ps-5"
							>
								{entries.map(({ text }, index) => (
									<li
										key={index}
										className="break-words"
									>
										{text}
									</li>
								))}
							</ul>
						</div>
					),
			)}
		</div>
	);
}

function matchesPeriod(report, period) {
	return report?.period?.date_from === period.date_from && report.period.date_to === period.date_to;
}

export function MarketplaceIntelligence({ period, resolveDestination }) {
	const { motionReduced } = usePreferences();
	const [sheetOpen, setSheetOpen] = useState(false);
	const [sheetTab, setSheetTab] = useState("business");
	const sheetOpener = useRef(null);
	const viewAllButton = useRef(null);
	const periodKey = period.date_from + "/" + period.date_to;
	const [selection, setSelection] = useState({ key: periodKey });
	const currentSelection = selection.key === periodKey;
	if (!currentSelection) setSelection({ key: periodKey });

	const verified = useQuery({
		queryKey: ["marketplace-intelligence", period],
		queryFn: ({ signal }) => readMarketplaceIntelligence(period, signal),
		staleTime: 60_000,
		refetchOnWindowFocus: true,
	});
	const generation = useMutation({
		mutationKey: generationKey,
		mutationFn: ({ requestedPeriod }) => generateMarketplaceAnalysis(requestedPeriod),
		retry: false,
	});
	const isGenerating = useIsMutating({ mutationKey: generationKey }) > 0;
	const generationLock = useRef(false);
	const retryAt = generation.error?.retryAt;
	const [expiredRetryAt, setExpiredRetryAt] = useState(null);
	const rateLimited = Boolean(retryAt && expiredRetryAt !== retryAt);
	useEffect(() => {
		if (!retryAt) return;
		const timer = setTimeout(() => setExpiredRetryAt(retryAt), Math.max(0, retryAt - Date.now()));
		return () => clearTimeout(timer);
	}, [retryAt]);

	const selectedGeneration = currentSelection && generation.variables?.selection === selection;
	const generated = selectedGeneration && matchesPeriod(generation.data?.report, period) ? generation.data : null;
	const fetchedReport = verified.data?.report;
	const report = (matchesPeriod(fetchedReport, period) ? fetchedReport : null) ?? generated?.report;
	const available = report && ["available", "partial"].includes(report.state);
	const findings = (report?.findings ?? []).filter(
		({ evidence_id }) => report.evidence[evidence_id]?.state === "available",
	);
	const preview = findings
		.filter(({ evidence_id }) => !queueMetrics.has(evidence_id))
		.sort((left, right) => (priorityOrder[left.priority] ?? 3) - (priorityOrder[right.priority] ?? 3))
		.slice(0, 3);
	const analysis =
		generated?.status === "generated" && generated.insights?.origin === "ai" ? generated.insights : null;
	const generationError = rateLimited || (selectedGeneration && generation.isError) ? generation.error : null;
	const feedback = generationError?.message ?? (generated ? statusMessages[generated.status] : null);

	function openReport(event, tab = "business") {
		sheetOpener.current = event.currentTarget;
		setSheetTab(tab);
		setSheetOpen(true);
	}

	async function generate() {
		if (!available || generationLock.current || isGenerating || rateLimited) return;
		generationLock.current = true;
		try {
			await generation.mutateAsync({ requestedPeriod: period, selection });
		} catch {
			// The mutation retains the API error and Retry-After timestamp for the UI.
		} finally {
			generationLock.current = false;
		}
	}

	function generationButton(inSheet = false) {
		return (
			<Button
				variant="primary-gradient"
				size="sm"
				className="max-w-full"
				onClick={(event) => {
					if (!inSheet) openReport(event, "analysis");
					void generate();
				}}
				disabled={!available || isGenerating || rateLimited}
			>
				<Sparkles
					className={
						motionReduced
							? undefined
							: "motion-safe:transition-transform motion-safe:group-hover/button:-rotate-12"
					}
					aria-hidden="true"
				/>
				{isGenerating ? "Generating AI analysis…" : "Generate AI Analysis"}
			</Button>
		);
	}

	const reportStatus = (
		<>
			{verified.isPending && (
				<div role="status">
					<span className="sr-only">Loading business insights…</span>
					<Skeleton className="h-12" />
				</div>
			)}
			{verified.isError && (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<p
						role="alert"
						className="text-muted-foreground text-xs"
					>
						{available ? "Could not refresh business insights." : "Could not load business insights."}
					</p>
					<Button
						variant="outline"
						size="xs"
						disabled={verified.isFetching}
						onClick={() => verified.refetch()}
					>
						Retry
					</Button>
				</div>
			)}
			{(report?.state === "unavailable" || (verified.isSuccess && !report)) && (
				<p className="text-muted-foreground text-xs">Business insights are unavailable for this selection.</p>
			)}
		</>
	);

	const advisory = (
		<p className="text-muted-foreground flex items-start gap-1.5 text-xs">
			<Info
				className="size-3.5 shrink-0"
				aria-hidden="true"
			/>{" "}
			AI-generated recommendations are advisory.
		</p>
	);

	return (
		<>
			<Card
				size="sm"
				aria-labelledby="marketplace-intelligence-title"
				className="min-w-0 gap-0"
			>
				<CardHeader className="flex flex-wrap items-center justify-between gap-y-1 border-b">
					<div className="flex min-w-0 items-center gap-2">
						<Sparkles
							className="text-primary size-4 shrink-0"
							aria-hidden="true"
						/>
						<h2
							id="marketplace-intelligence-title"
							className="text-sm font-semibold"
						>
							Marketplace Intelligence
						</h2>
					</div>
					<Button
						ref={viewAllButton}
						variant="link"
						size="xs"
						onClick={openReport}
					>
						View all
					</Button>
				</CardHeader>
				<CardContent className="space-y-2 pt-2">
					{reportStatus}
					{available && (
						<>
							<p className="text-muted-foreground flex items-center gap-1.5 text-xs">
								<ShieldCheck
									className="size-3.5 text-green-700 dark:text-green-400"
									aria-hidden="true"
								/>
								Verified data{report.state === "partial" && " · Partial coverage"}
							</p>
							{preview.length > 0 ? (
								<ul className="divide-y">
									{preview.map((finding) => (
										<InsightRow
											key={finding.id}
											finding={finding}
											reading={report.evidence[finding.evidence_id]}
											resolveDestination={resolveDestination}
											openReport={openReport}
										/>
									))}
								</ul>
							) : (
								<p className="text-muted-foreground text-xs">
									{findings.length
										? "Current operational findings are shown in Needs your attention."
										: "No findings for this selection."}
								</p>
							)}
						</>
					)}
					<div className="space-y-1.5 border-t pt-2">
						{generationButton()}
						{advisory}
					</div>
				</CardContent>
			</Card>
			<Sheet
				open={sheetOpen}
				onOpenChange={setSheetOpen}
			>
				<SheetContent
					className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
					finalFocus={() =>
						sheetOpener.current?.isConnected && !sheetOpener.current.disabled
							? sheetOpener.current
							: viewAllButton.current
					}
				>
					<SheetHeader className="shrink-0 border-b pr-14">
						<SheetTitle>Marketplace Intelligence</SheetTitle>
						<SheetDescription>
							Verified business insights, evidence, and AI executive analysis.
						</SheetDescription>
					</SheetHeader>
					<Tabs
						value={sheetTab}
						onValueChange={setSheetTab}
						className="min-h-0 flex-1 gap-0"
					>
						<div className="shrink-0 border-b px-4 sm:px-6">
							<TabsList
								variant="line"
								aria-label="Marketplace Intelligence views"
								className="items-stretch p-0"
							>
								<TabsTrigger
									value="business"
									className="h-full group-data-horizontal/tabs:after:bottom-[-2px]"
								>
									Business Insights
								</TabsTrigger>
								<TabsTrigger
									value="analysis"
									className="h-full group-data-horizontal/tabs:after:bottom-[-2px]"
								>
									AI Analysis
								</TabsTrigger>
							</TabsList>
						</div>
						<TabsContent
							value="business"
							className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6"
						>
							{reportStatus}
							<IntelligenceReport
								report={report}
								findings={findings}
								resolveDestination={resolveDestination}
							/>
						</TabsContent>
						<TabsContent
							value="analysis"
							className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-6"
						>
							<section
								aria-labelledby="executive-analysis-title"
								className="bg-muted/35 space-y-2 rounded-lg border p-3"
							>
								<div className="flex flex-wrap items-center justify-between gap-2">
									<h3
										id="executive-analysis-title"
										className="font-semibold"
									>
										AI Executive Analysis
									</h3>
									{generationButton(true)}
								</div>
								{advisory}
								{!available && reportStatus}
								{feedback && (
									<p
										role="status"
										className="text-sm"
									>
										{feedback}
									</p>
								)}
							</section>
							<div
								aria-live="polite"
								className="empty:hidden"
							>
								{analysis && <AnalysisResult analysis={analysis} />}
							</div>
						</TabsContent>
					</Tabs>
				</SheetContent>
			</Sheet>
		</>
	);
}
