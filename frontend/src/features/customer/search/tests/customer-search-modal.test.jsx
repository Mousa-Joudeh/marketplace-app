import { createElement, createRef } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { CustomerSearchModal } from "../customer-search-modal.jsx";
import { searchResultPath } from "../marketplace-search.js";

it("keeps the closed modal out of the document", () => {
	const html = renderToString(createElement(CustomerSearchModal, { open: false, trigger: createRef() }));
	expect(html).not.toContain('role="dialog"');
});

it("routes quick previews to the public listing or provider detail", () => {
	expect(searchResultPath("spaces", "studio-one")).toBe("/spaces/studio-one");
	expect(searchResultPath("companies", "studio-one")).toBe("/providers/studio-one");
	expect(searchResultPath("all", "studio-one")).toBeNull();
	expect(searchResultPath("creatives", "../private")).toBeNull();
});
