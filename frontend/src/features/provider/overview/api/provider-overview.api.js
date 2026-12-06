import { ApiError, request } from "../../../../services/api/client.js";

const base = "/api/provider";
const reportTypes = new Set(["bookings", "booking_value"]);

function url(path, params) {
	const query = new URLSearchParams(params).toString();
	return base + path + (query ? "?" + query : "");
}

function dates(period) {
	return { from: period.date_from, until: period.date_to };
}

export function dashboardPath(period, selection) {
	const params = new URLSearchParams({ ...dates(period), compare: "previous" });
	for (const field of ["kpi_ids", "chart_ids"]) {
		for (const id of selection[field]) params.append(field + "[]", id);
	}
	return url("/dashboard", params);
}

export const providerOverview = {
	registry: (signal) => request(url("/dashboard/registry"), { signal }),
	report: (period, selection, signal) => request(dashboardPath(period, selection), { signal }),
	queue: (signal) => request(url("/dashboard/operational-queue"), { signal }),
	alerts: (type, signal) => request(url("/alerts", { type }), { signal }),
	profile: (signal) => request(url("/profile"), { signal }),
	activity({ cursor, type, period }, signal) {
		const params = { per_page: 10 };
		if (cursor) params.cursor = cursor;
		if (type) params.type = type;
		if (period) Object.assign(params, dates(period));
		return request(url("/activity", params), { signal });
	},
	async exportReport(report, period, signal) {
		if (!reportTypes.has(report)) throw new Error("Choose a supported export.");
		const response = await fetch(url("/analytics/export", { ...dates(period), report, format: "csv" }), {
			signal,
			credentials: "same-origin",
			redirect: "error",
			cache: "no-store",
			headers: { Accept: "application/json, text/csv" },
		});
		if (!response.ok) {
			const body = response.headers.get("content-type")?.includes("application/json")
				? await response.json().catch(() => null)
				: null;
			throw new ApiError(response.status, "Could not export this report.", body?.errors);
		}
		if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "text/csv") {
			throw new Error("The server did not return a CSV file.");
		}
		return response.blob();
	},
};

export function isOverviewAccessError(error) {
	return [401, 403].includes(error?.status);
}
