import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { i18nReady } from "../../../../../lib/i18n/i18n.js";
import { ProductionPackages } from "../production-packages.jsx";
import { examples, nextPackage } from "../production-package-data.js";

it("wraps five examples and includes exactly twenty distinct WebP assets", () => {
	expect(examples).toHaveLength(5);
	expect(nextPackage(4)).toBe(0);
	const images = examples.flatMap(({ layers, final }) => [...layers, final]);
	expect(images.every((url) => typeof url === "string" && url.includes(".webp"))).toBe(true);
	expect(new Set(images).size).toBe(20);
});

it("renders five selectors and defers photographic requests off screen", async () => {
	await i18nReady;
	const markup = renderToStaticMarkup(<ProductionPackages />);
	expect(markup.match(/aria-pressed=/g)).toHaveLength(5);
	expect(markup).not.toContain("<img");
});
