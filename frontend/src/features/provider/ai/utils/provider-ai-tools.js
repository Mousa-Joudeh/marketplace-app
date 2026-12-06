import { ammanDate } from "../../../dashboard/utils/reporting-period.js";
import { validBookingId, validBookingRange } from "../../bookings/utils/provider-booking-model.js";
import { availabilityResources } from "../../availability/utils/provider-availability-model.js";
import { workspaceError } from "../../shared/provider-workspace.api.js";

const resourceFields = ["resource_type", "resource_id"];
const dates = ["from", "until"];
const tools = {
	"listing-description": ["Listing description", "listing", resourceFields],
	"package-creation": ["Package ideas", "components", ["components"]],
	"business-performance": ["Business performance", "period", dates],
	scheduling: ["Scheduling suggestions", "slots", [...resourceFields, ...dates, "unit", "duration_minutes"]],
	"demand-forecast": ["Recorded booking forecast", "none", []],
	"review-sentiment": ["Rating trends", "period", dates],
	"customer-communication": ["Customer message draft", "booking", ["booking_id"]],
	marketing: ["Marketing copy", "marketing", resourceFields],
	"business-recommendations": ["Business recommendations", "period", dates],
	"provider-profile": ["Profile improvements", "none", []],
	"business-data-question": ["Business data question", "period", dates],
};

export const componentTypes = ["spaces", "services", "equipment"];
export const isAiTool = (id) => Object.hasOwn(tools, id);

export function visibleAiResult(result, selectedTool) {
	return result && (!selectedTool || result.tool === selectedTool) ? result.data : null;
}

export function eligibleAiTools(registry) {
	return registry.flatMap((entry) => {
		if (!isAiTool(entry?.id)) return [];
		const [label, scope, fields] = tools[entry.id];
		if (
			!Array.isArray(entry.inputs) ||
			entry.inputs.length !== fields.length + 1 ||
			!["text", ...fields].every((field) => entry.inputs.includes(field)) ||
			!Number.isSafeInteger(entry.max_text_length) ||
			entry.max_text_length < 1
		)
			return [];
		return [
			{
				...entry,
				label,
				scope,
				textLimit: Math.min(entry.max_text_length, 2000),
				requiresText: ["customer-communication", "business-data-question"].includes(entry.id),
			},
		];
	});
}

function invalid(message) {
	throw new Error(message);
}

export function aiPayload(tool, values, selection, today = ammanDate()) {
	const text = values.text.trim();
	if ((tool.requiresText && !text) || text.length > tool.textLimit) invalid("Check the brief length.");
	const payload = text ? { text } : {};
	const { scope } = tool;
	const { from, until } = values;
	const { resourceType, resourceId, components, bookingId, unit, durationRequired } = selection;

	if (scope === "slots" || (scope === "period" && (from || until))) {
		if (!validBookingRange(from, until)) invalid("Choose a valid start and end date, up to 366 days.");
		if (scope === "slots" && (from < today || Date.parse(until) - Date.parse(from) > 6 * 86400000))
			invalid("Choose up to seven calendar days starting today or later in Asia/Amman.");
		Object.assign(payload, { from, until });
	}
	if (["listing", "slots"].includes(scope) || (scope === "marketing" && resourceType)) {
		if (!availabilityResources.includes(resourceType) || !validBookingId(resourceId))
			invalid("Choose an owned listing.");
		Object.assign(payload, { resource_type: resourceType, resource_id: resourceId });
	}
	if (scope === "slots") {
		if (!["hourly", "daily", "fixed"].includes(unit)) invalid("Choose a listing with a supported booking unit.");
		payload.unit = unit;
		if (unit === "hourly" || (unit === "fixed" && durationRequired)) {
			const minutes = Number(values.duration_minutes);
			if (minutes < 30 || minutes > 1440 || minutes % 30 !== 0)
				invalid("Choose a duration from 30 to 1,440 minutes in 30-minute increments.");
			payload.duration_minutes = minutes;
		}
	}
	if (scope === "components") {
		if (
			!components.length ||
			components.length > 8 ||
			!components.every(({ type, id }) => componentTypes.includes(type) && validBookingId(id))
		)
			invalid("Choose one to eight owned catalog components.");
		payload.components = components.map(({ type, id }) => ({ type, id }));
	}
	if (scope === "booking") {
		if (!validBookingId(bookingId)) invalid("Choose an owned booking.");
		payload.booking_id = bookingId;
	}
	return payload;
}

export function aiError(error) {
	if (error?.status === 403) return "AI access is currently unavailable for this account.";
	if (error?.status === 429) {
		return error.retryAt
			? "AI is temporarily rate-limited. Try again after " + new Date(error.retryAt).toLocaleTimeString() + "."
			: "An AI usage or request limit was reached. Check tool availability before trying again.";
	}
	if (error?.status === 502)
		return "The AI service did not complete this request. Check the inputs before making another attempt.";
	if (error?.status === 503) return "The AI service is temporarily unavailable.";
	if (!error?.status)
		return "The AI response could not be confirmed. A new attempt may count toward your usage limit.";
	return workspaceError(error);
}
