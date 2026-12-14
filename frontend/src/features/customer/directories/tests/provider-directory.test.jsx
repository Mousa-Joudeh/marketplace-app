import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { directoryFilters, loadProviderDirectory, portfolioImages } from "../provider-directory-api.js";
import { ProviderDirectoryCard } from "../provider-directory-card.jsx";

vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const image = (id, featured = false) => ({
	media_type: "image",
	media_url: `/api/providers/studio/portfolio/${id}/image`,
	title: "Internal demo caption",
	is_featured: featured,
});
const company = {
	slug: "studio",
	type: "company",
	display_name: "Frame Studio",
	tagline: "Independent production team",
	city: "Amman",
	rating: { average: 4.75, count: 12 },
	listing_counts: { spaces: 0, services: 2, packages: 1 },
	specializations: [{ slug: "production", name: "Production" }],
};

it("sends validated directory filters, requested locale, and exact 15-record pages", async () => {
	const filters = new URLSearchParams(
		"search=Frame%20Studio&city=Amman&category=production&min_rating=4.25&listing_type=services&sort=-review_count&type=creative&page=29&unexpected=1",
	);
	request.mockResolvedValue({ data: [company], total: 60, current_page: 2, last_page: 4 });
	const signal = new AbortController().signal;
	await expect(loadProviderDirectory("company", filters.toString(), "ar", 2, signal)).resolves.toEqual({
		providers: [company],
		total: 60,
		nextPage: 3,
	});
	const [path, options] = request.mock.lastCall;
	expect(path.split("?")[0]).toBe("/api/marketplace/providers");
	expect(Object.fromEntries(new URLSearchParams(path.split("?")[1]))).toEqual({
		search: "Frame Studio",
		city: "Amman",
		category: "production",
		min_rating: "4.25",
		listing_type: "services",
		sort: "-review_count",
		type: "company",
		lang: "ar",
		per_page: "15",
		page: "2",
	});
	expect(options).toEqual({ signal });
	expect(
		directoryFilters(new URLSearchParams("min_rating=5.01&listing_type=service&sort=unknown&city=%20")).size,
	).toBe(0);
});

it("handles empty pages and rejects mismatched pagination metadata", async () => {
	request.mockResolvedValueOnce({ data: [], total: 0, current_page: 1, last_page: 1 });
	await expect(loadProviderDirectory("creative", "", "en", 1)).resolves.toEqual({
		providers: [],
		total: 0,
		nextPage: undefined,
	});
	request.mockResolvedValueOnce({ data: [company], total: 1, current_page: 1, last_page: 1 });
	await expect(loadProviderDirectory("company", "", "en", 2)).rejects.toThrow("Invalid provider directory page");
});

it("prioritizes the featured image, excludes unsupported URLs, and caps distinct previews", () => {
	const portfolio_preview = [
		image(1),
		image(2, true),
		image(2),
		image(3),
		image(4),
		{ ...image(5), media_url: "//other.test/5/image" },
	];
	expect(portfolioImages({ ...company, portfolio_preview })).toEqual([2, 1, 3].map((id) => image(id).media_url));
	expect(
		portfolioImages({
			...company,
			portfolio_preview: [{ ...image(5), media_url: "/api/providers/other/portfolio/5/image" }],
		}),
	).toEqual([]);
});

it.each([0, 1, 2, 3])("renders a factual provider card with %s images", (size) => {
	const provider = { ...company, portfolio_preview: [image(1), image(2, true), image(3)].slice(0, size) };
	const html = renderToStaticMarkup(
		<ProviderDirectoryCard
			provider={provider}
			language="en"
			t={(key) => key}
		/>,
	);
	expect(html).toContain("Frame Studio");
	expect(html).toContain("Production");
	expect(html).toContain("4.75");
	expect(html).toContain("<strong>0</strong> listing.spaces");
	expect(html.match(/<img /g) ?? []).toHaveLength(size);
	expect(html.includes("noImage")).toBe(size === 0);
	expect(html.includes('aria-expanded="false"')).toBe(size > 1);
	expect(html).not.toMatch(/<a\s|Internal demo caption/);
});
