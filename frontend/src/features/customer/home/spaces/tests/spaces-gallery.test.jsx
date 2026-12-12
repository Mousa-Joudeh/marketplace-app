import { DiscoveryCard } from "../../discovery/discovery-card.jsx";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { galleryDistance, DiscoveryGallery } from "../../discovery/discovery-gallery.jsx";

const listing = {
	id: "1",
	slug: "studio",
	title: "Published studio",
	hourly: null,
	daily: null,
	capacity: null,
	amenities: [],
};

it("centers the active card and wraps neighboring cards without duplicating data", () => {
	expect([0, 1, 2, 3, 4].map((index) => galleryDistance(index, 0, 5))).toEqual([0, 1, 2, -2, -1]);
	expect(galleryDistance(0, 1, 2)).toBe(-1);
});

it.each([1, 2])("renders exactly %s unique cards and one active preview", (count) => {
	const spaces = Array.from({ length: count }, (_, index) => ({
		...listing,
		id: String(index),
		slug: "studio-" + index,
	}));
	const markup = renderToString(
		createElement(DiscoveryGallery, {
			items: spaces,
			labels: {},
			renderCard: (item, { active }) =>
				createElement(DiscoveryCard, { listing: item, active, fields: [], labels: { view: "View listing" } }),
			renderDetails: (item) => item.title,
		}),
	);
	expect(markup.match(/<article/g)).toHaveLength(count);
	expect(markup.match(/aria-pressed="true"/g)).toHaveLength(1);
	expect(markup).toContain('aria-valuemax="' + count + '"');
});
