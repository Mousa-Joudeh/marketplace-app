import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { expect, it } from "vitest";
import { CustomerLocaleProvider } from "../../../../../app/providers/customer-locale-provider.jsx";
import { i18nReady } from "../../../../../lib/i18n/i18n.js";
import { OneFrame } from "../one-frame.jsx";
import { oneFrameScene, oneFrameStage } from "../one-frame-scene.js";

it("takes the same five scroll stages in either direction and clamps outside the sticky range", () => {
	const tops = [100, 0, -199, -200, -400, -600, -800, -1000, -1100];
	expect(tops.map((top) => oneFrameStage(top, 1800, 800))).toEqual([0, 0, 0, 1, 2, 3, 4, 4, 4]);
	expect(oneFrameStage(-100, 800, 800)).toBe(0);
});

it("keeps all configured regions within the image and frames the bottle tightly", () => {
	for (const {
		region: [x, y, width, height],
	} of oneFrameScene.stages) {
		expect(x + width).toBeLessThanOrEqual(1);
		expect(y + height).toBeLessThanOrEqual(1);
		expect(Math.min(x, y, width, height)).toBeGreaterThan(0);
	}
	expect(oneFrameScene.stages[3].region[2]).toBeLessThan(0.2);
});

it("renders the original opening copy, opening label, and five segments", async () => {
	await i18nReady;
	const stream = await renderToReadableStream(createElement(CustomerLocaleProvider, null, createElement(OneFrame)));
	await stream.allReady;
	const html = await new Response(stream).text();
	expect(html).toContain("One frame. Many hands.");
	expect(html).toContain("The final shot");
	expect(html.match(/data-filled=/g)).toHaveLength(5);
});
