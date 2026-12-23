import { MemoryRouter } from "react-router";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, expect, it } from "vitest";
import { CustomerLocaleProvider } from "../../../../../app/providers/customer-locale-provider.jsx";
import { changeCustomerLanguage, i18nReady } from "../../../../../lib/i18n/i18n.js";
import { CustomerHero } from "../customer-hero.jsx";
import { heroScenes, sceneInterval, wrapScene } from "../hero-scenes.js";

afterEach(() => changeCustomerLanguage("en"));

async function renderHero() {
	await i18nReady;
	const stream = await renderToReadableStream(
		createElement(CustomerLocaleProvider, null, createElement(MemoryRouter, null, createElement(CustomerHero))),
	);
	await stream.allReady;
	return new Response(stream).text();
}

it("renders the original Product headline and complete Search dock above the strip", async () => {
	const markup = await renderHero();
	expect(markup).toContain("<h1><span>Put it</span> <span>in frame.</span></h1>");
	expect(markup.match(/aria-pressed="(?:true|false)"/g)).toHaveLength(5);
	expect(markup.match(/aria-pressed="true"/g)).toHaveLength(1);
	expect(markup).toContain("Tabletop studio");
	expect(markup).toContain(">1:1</span>");
	expect(markup.indexOf('aria-label="Resource category: All"')).toBeLessThan(
		markup.indexOf('aria-label="Choose a project type"'),
	);
	expect(markup).toMatch(/href="\/account\/projects"[^>]*>[^]*Plan a Creative Project/);
	expect(markup).toContain("<form");
	expect(markup).not.toContain('aria-label="Pause autoplay"');
	expect(markup).toContain('aria-label="Scene 1 of 5"');
});

it("retains all viewfinder ratios and loops the four-second sequence in both directions", () => {
	expect(heroScenes.map((scene) => [scene.id, scene.aspect.join(":")])).toEqual([
		["product", "1:1"],
		["reels", "9:16"],
		["film", "16:9"],
		["portrait", "4:5"],
		["podcast", "3:2"],
	]);
	expect(sceneInterval).toBe(4000);
	expect(wrapScene(heroScenes.length)).toBe(0);
	expect(wrapScene(-1)).toBe(heroScenes.length - 1);
});

it("renders the Arabic Project and Search controls", async () => {
	await changeCustomerLanguage("ar");
	const markup = await renderHero();
	expect(markup).toContain("<h1><span>حطها</span> <span>بالكادر.</span></h1>");
	expect(markup).toContain("استوديو منتجات");
	expect(markup).toContain("بودكاست");
	expect(markup).toContain('aria-label="فئة الموارد: الكل"');
});
