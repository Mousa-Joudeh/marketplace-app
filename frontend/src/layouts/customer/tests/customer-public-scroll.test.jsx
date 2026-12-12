import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CustomerPublicScroll } from "../customer-public-scroll.jsx";

it("renders no scroll wrapper or animation instance on the server", () => {
	expect(renderToStaticMarkup(<CustomerPublicScroll />)).toBe("");
});
