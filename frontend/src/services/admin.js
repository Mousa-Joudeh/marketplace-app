import moment from "moment";
import { adminAuthApi, mockMode } from "@/features/auth/api/admin-auth.api.js";
import { postWithCsrf, request } from "./api/client";
import { readMockRecords } from "./mock/storage";

export { mockMode };
const adminPaths = "/api/admin";

const providerNames = ["Frame Studio", "Northlight Media", "Amman Sound House", "Wide Angle Creative"];
const demoProviders = Array.from(
	{ length: 19 },
	(_, index) => providerNames[index] ?? "Production Studio " + (index + 1),
).map((display_name, index) => ({
	id: index + 1,
	display_name,
	city: "Amman",
	approval_status: "pending",
	created_at: moment()
		.subtract(6 - index, "days")
		.toISOString(),
}));
export const providers = mockMode ? readMockRecords("providers", demoProviders) : demoProviders;
export const bookings = Array.from({ length: 5 }, (_, index) => ({
	id: index + 1,
	reference: "BK-" + (1028 - index),
	status: ["pending", "confirmed", "completed", "confirmed", "completed"][index],
	created_at: moment()
		.subtract(index + 1, "hours")
		.toISOString(),
}));
export const upcoming = Array.from({ length: 3 }, (_, index) => ({
	id: index + 12,
	reference: "BK-" + (1032 + index),
	status: "pending",
	starts_at: moment()
		.add(2 + index * 3, "hours")
		.toISOString(),
	provider_profile_id: index + 1,
}));
function demoQueue(type, page, size = 15) {
	const pending = providers.filter((row) => row.approval_status === "pending");
	const counts = {
		pending_providers: pending.length,
		upcoming_pending_bookings: upcoming.length,
	};
	const rows = { pending_providers: pending, upcoming_pending_bookings: upcoming }[type] ?? [];
	const path = adminPaths + "/work-queue";
	const pageUrl = path + "?type=" + type + "&page=1";
	const last = Math.max(1, Math.ceil(rows.length / size));
	const pageLink = (number) => path + "?type=" + type + "&page=" + number;
	const data = structuredClone(rows.slice((page - 1) * size, page * size));
	return {
		type,
		counts,
		items: {
			data,
			total: rows.length,
			current_page: page,
			last_page: last,
			per_page: size,
			from: data.length ? (page - 1) * size + 1 : null,
			to: data.length ? (page - 1) * size + data.length : null,
			path,
			first_page_url: pageUrl,
			last_page_url: pageLink(last),
			next_page_url: page < last ? pageLink(page + 1) : null,
			prev_page_url: page > 1 ? pageLink(page - 1) : null,
			links: [
				{
					url: page > 1 ? pageLink(page - 1) : null,
					label: "&laquo; Previous",
					active: false,
				},
				...Array.from({ length: last }, (_, index) => ({
					url: pageLink(index + 1),
					label: String(index + 1),
					active: page === index + 1,
				})),
				{
					url: page < last ? pageLink(page + 1) : null,
					label: "Next &raquo;",
					active: false,
				},
			],
		},
	};
}

function demoAnalytics(range = {}) {
	const timezone = "Asia/Amman";
	const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
	const end = moment.utc(range.date_to ?? today, "YYYY-MM-DD");
	const start = range.date_from ? moment.utc(range.date_from, "YYYY-MM-DD") : end.clone().subtract(29, "days");
	const current = moment.utc(today, "YYYY-MM-DD");
	const daily = Array.from({ length: end.diff(start, "days") + 1 }, (_, index) => {
		const date = start.clone().add(index, "days");
		const age = current.diff(date, "days");
		const active = age >= 0 && age < 45;
		return {
			date: date.format("YYYY-MM-DD"),
			page_visits: active ? 38 + ((age * 23) % 47) : 0,
			new_bookings: active ? 1 + ((age * 7) % 9) : 0,
		};
	});
	const totals = daily.reduce(
		(sum, day) => ({
			page_visits: sum.page_visits + day.page_visits,
			new_bookings: sum.new_bookings + day.new_bookings,
		}),
		{ page_visits: 0, new_bookings: 0 },
	);
	return {
		date_from: daily[0].date,
		date_to: daily.at(-1).date,
		timezone,
		totals,
		daily,
	};
}

export const admin = mockMode
	? {
			...adminAuthApi,
			async dashboard() {
				await adminAuthApi.me();
				return {
					metrics: {
						bookings: 128,
						spaces: 24,
						services: 67,
						pending_providers: providers.filter((row) => row.approval_status === "pending").length,
					},
					recent_bookings: bookings,
				};
			},
			async queue({ type, page }) {
				await adminAuthApi.me();
				return demoQueue(type, page);
			},
			async smartQueue({ type = "pending_providers", page = 1, per_page = 15 }) {
				const result = demoQueue(type, page, per_page);
				const byType = { ...result.counts, past_start_pending_bookings: 0 };
				return {
					...result,
					counts: {
						by_type: byType,
						by_priority: {
							high: 0,
							medium: byType.upcoming_pending_bookings,
							normal: byType.pending_providers,
						},
					},
				};
			},
			async analytics(signal, range) {
				await adminAuthApi.me();
				return demoAnalytics(range);
			},
			async insights(range) {
				await adminAuthApi.me();
				const report = demoAnalytics(range);
				const active = report.totals.page_visits > 0;
				return {
					status: active ? "generated" : "no_data",
					report,
					insights: active
						? {
								summary: "يظهر التقرير نشاط الحجوزات وزيارات الصفحات خلال الفترة المحددة.",
								observations: ["تفاوت عدد الحجوزات الجديدة بين الأيام."],
								recommended_actions: ["راجع أيام النشاط المرتفع وقارنها بتوافر المزوّدين."],
							}
						: null,
				};
			},
			async operations(signal, range) {
				await adminAuthApi.me();
				const { date_from, date_to, timezone, daily } = demoAnalytics(range);
				const count = daily.filter((day) => day.page_visits).length;
				const scriptCount = Math.floor(count * 0.3);
				const shotCount = Math.floor(count * 0.2);
				const by_tool_and_status = [
					["content_plan", count - scriptCount - shotCount],
					["script_draft", scriptCount],
					["shot_list", shotCount],
				]
					.filter(([, total]) => total > 0)
					.map(([tool_key, total]) => ({
						tool_key,
						status: "completed",
						count: total,
						input_tokens: 220 * total,
						output_tokens: 160 * total,
					}));
				return {
					date_from,
					date_to,
					timezone,
					sessions: {
						count,
						input_tokens: 220 * count,
						output_tokens: 160 * count,
						by_tool_and_status,
					},
					subscriptions_started: {
						count: Math.floor(count / 5),
						by_plan_and_status:
							count >= 5
								? [
										{
											plan_code: "studio",
											status: "active",
											count: Math.floor(count / 5),
										},
									]
								: [],
					},
				};
			},
		}
	: {
			...adminAuthApi,
			dashboard: (signal) => request(adminPaths + "/dashboard", { signal }),
			smartQueue: (filters, signal) =>
				request(adminPaths + "/work-queue?" + new URLSearchParams({ view: "smart", ...filters }), { signal }),
			queue: ({ type, page }, signal) =>
				request(adminPaths + "/work-queue?" + new URLSearchParams({ type, page }), { signal }),
			analytics: (signal, range) =>
				request(adminPaths + "/analytics?" + new URLSearchParams(range), {
					signal,
				}),
			insights: (range) => postWithCsrf(adminPaths + "/ai/insights", range),
			operations: (signal, range) =>
				request(adminPaths + "/ai/operations?" + new URLSearchParams(range), {
					signal,
				}),
		};
