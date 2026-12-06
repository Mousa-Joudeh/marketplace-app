import { useOutletContext, useSearchParams } from "react-router";
import { PageHeading } from "@/components/layout/page-heading";
import { ProviderActivityFeed } from "@/features/provider/overview/components/provider-activity-feed.jsx";
import { ProviderReportPeriod } from "@/features/provider/reporting/components/provider-report-period.jsx";
import { periodFilters, reportPeriod } from "@/features/provider/reporting/utils/provider-reporting-model.js";

export function Component() {
	const { user, onDenied } = useOutletContext();
	const [params, setParams] = useSearchParams();
	const range = reportPeriod(params, true);
	return (
		<div className="mx-auto grid max-w-screen-xl min-w-0 gap-6">
			<PageHeading
				title="Activity"
				description="Review recorded actions on bookings, deliveries, and reviews."
			/>
			<div className="justify-self-start">
				<ProviderReportPeriod
					{...range}
					optional
					onChange={(next) => setParams(periodFilters(next))}
				/>
			</div>
			<ProviderActivityFeed
				accountId={user.id}
				appliedPeriod={range.period}
				onDenied={onDenied}
			/>
		</div>
	);
}
