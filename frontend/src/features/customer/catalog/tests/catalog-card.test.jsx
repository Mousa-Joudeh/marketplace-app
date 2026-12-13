import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { expect, it } from "vitest";
import { CatalogCard } from "../catalog-card.jsx";

const t = (key, options) => key + (options?.title ? " " + options.title : "");
const item = {
	id: "12",
	slug: "editing",
	title: "Editing",
	images: [],
	pricing: { currency: "JOD", price: "23.500", unit: "fixed", add_on_only: true },
};

function render(images, favorites = { guest: true }) {
	return renderToString(
		createElement(
			MemoryRouter,
			null,
			createElement(CatalogCard, {
				kind: "services",
				item: { ...item, images },
				language: "en",
				favorites,
				t,
			}),
		),
	);
}

it("keeps guest Favorites separate from preview and hides gallery controls for one image", () => {
	const markup = render([{ url: "/image-1" }]);
	expect(markup).toContain('href="/auth/login"');
	expect(markup).toContain("customerCatalog.addOn");
	expect(markup).not.toContain("customerCatalog.rating");
	expect(markup).toContain("customerCatalog.openFocus Editing");
	expect(markup).toContain('aria-expanded="false"');
	expect(markup).toMatch(/aria-controls="[^"]+"/);
	expect(markup).toContain('data-focused="false"');
	expect(markup).not.toContain("customerCatalog.nextImage");
	expect(markup).not.toMatch(/href="\/services\//);
});

it("presents both gallery controls with multiple images and honors saved state", () => {
	const markup = render([{ url: "/image-1" }, { url: "/image-2" }], { ids: new Set(["12"]) });
	expect(markup).toContain("customerCatalog.previousImage Editing");
	expect(markup).toContain("customerCatalog.nextImage Editing");
	expect(markup).toContain('aria-pressed="true"');
	expect(markup).toContain("customerCatalog.unsave Editing");
	expect(markup).toContain("01 / 02");
	expect(markup).toMatch(/class="[^"]*gallery[^"]*" inert/);
});
