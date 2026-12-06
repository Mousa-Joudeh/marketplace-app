import { beforeEach, expect, it, vi } from "vitest";
import { request } from "../../../../services/api/client.js";
import { providerUpload, providerWrite } from "../../shared/provider-workspace.api.js";
import { providerBusiness } from "../api/provider-business.api.js";
vi.mock("../../../../services/api/client.js", () => ({ request: vi.fn() }));
vi.mock("../../shared/provider-workspace.api.js", async (original) => ({
	...(await original()),
	providerUpload: vi.fn(),
	providerWrite: vi.fn(),
}));
beforeEach(() => vi.clearAllMocks());

it("keeps the public preview and owned portfolio API separate", () => {
	providerBusiness.portfolio({ media_type: "video", page: 2 });
	providerBusiness.publicPortfolio("sample", { media_type: "video", page: 2 });
	expect(request.mock.calls.map(([path]) => path)).toEqual([
		"/api/provider/profile/portfolio?media_type=video&page=2",
		"/api/providers/sample/portfolio?media_type=video&page=2",
	]);
});

it("uses a multipart override only when replacing image bytes", () => {
	providerBusiness.savePortfolio({ title: "Example" }, 9);
	expect(providerWrite).toHaveBeenCalledWith(
		"/api/provider/profile/portfolio/9",
		"PATCH",
		{ title: "Example" },
		undefined,
	);
	const values = { image: new Blob(["example"], { type: "image/jpeg" }) };
	providerBusiness.savePortfolio(values, 9);
	expect(providerUpload).toHaveBeenCalledWith("/api/provider/profile/portfolio/9", values, {
		patch: true,
		signal: undefined,
	});
});
