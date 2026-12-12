import { renderToStaticMarkup } from "react-dom/server";
import { Download } from "lucide-react";
import { MemoryRouter } from "react-router";
import { it, expect } from "vitest";
import { CustomerButton } from "../customer-button.jsx";
it("retains submit semantics and blocks loading submissions", () => {
	const html = renderToStaticMarkup(
		<CustomerButton
			type="submit"
			loading
			icon={Download}
		>
			Send
		</CustomerButton>,
	);
	expect(html).toContain('type="submit"');
	expect(html).toContain('disabled=""');
	expect(html).toContain('aria-busy="true"');
	expect(html).toContain('aria-hidden="true">Send');
});
it("renders a single router link and preserves action hooks", () => {
	const html = renderToStaticMarkup(
		<MemoryRouter>
			<CustomerButton
				to="/space"
				data-gallery-action
			>
				Space
			</CustomerButton>
		</MemoryRouter>,
	);
	expect(html).toContain('href="/space"');
	expect(html).toContain("data-gallery-action");
	expect(html).not.toContain("<button");
});
