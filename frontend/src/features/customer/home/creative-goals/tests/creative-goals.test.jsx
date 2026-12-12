import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, expect, it } from "vitest";
import { changeCustomerLanguage, i18nReady } from "../../../../../lib/i18n/i18n.js";
import { CustomerLocaleProvider } from "../../../../../app/providers/customer-locale-provider.jsx";
import { CreativeGoals } from "../creative-goals.jsx";
import { goals, goalInterval, wrapGoal } from "../creative-goal-data.js";

afterEach(() => changeCustomerLanguage("en"));

async function render() {
	await i18nReady;
	const stream = await renderToReadableStream(
		createElement(CustomerLocaleProvider, null, createElement(CreativeGoals)),
	);
	await stream.allReady;
	return new Response(stream).text();
}

it("renders one expanded goal with its ecosystem inside the navigation list", async () => {
	const markup = await render();
	expect(markup.match(/aria-expanded="true"/g)).toHaveLength(1);
	expect(markup.match(/aria-expanded="false"/g)).toHaveLength(5);
	expect(markup.match(/data-customer-search-trigger/g)).toHaveLength(3);
	expect(markup.indexOf('role="region"')).toBeLessThan(markup.indexOf("Social Content"));
	expect(markup).toContain('aria-label="Scene 1 of 6"');
});

it("uses a looping eight-second sequence and supported resource groups", () => {
	expect(goalInterval).toBe(8000);
	expect(wrapGoal(-1)).toBe(5);
	expect(wrapGoal(6)).toBe(0);
	expect(goals).toHaveLength(6);
	expect(
		goals.every(
			(goal) =>
				goal.resources.length === 3 &&
				goal.resources.every(([category]) =>
					["spaces", "services", "packages", "creatives", "companies"].includes(category),
				),
		),
	).toBe(true);
});

it("renders Arabic heading and resource labels", async () => {
	await changeCustomerLanguage("ar");
	const markup = await render();
	expect(markup).toContain("شو عم تعمل؟");
	expect(markup).toContain("تصوير منتجات");
	expect(markup).toContain("المساحات");
});
