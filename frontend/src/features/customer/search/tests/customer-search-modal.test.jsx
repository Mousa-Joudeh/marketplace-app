import { createElement, createRef } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { CustomerSearchModal } from "../customer-search-modal.jsx";

it("keeps the closed modal out of the document", () => {
	const html = renderToString(createElement(CustomerSearchModal, { open: false, trigger: createRef() }));
	expect(html).not.toContain('role="dialog"');
});
