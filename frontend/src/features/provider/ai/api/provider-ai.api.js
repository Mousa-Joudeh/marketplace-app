import { request } from "../../../../services/api/client.js";
import { providerWrite } from "../../shared/provider-workspace.api.js";
import { eligibleAiTools, isAiTool } from "../utils/provider-ai-tools.js";

const path = "/api/provider/ai/";
export const providerAi = {
	async tools(signal) {
		const { data } = await request(path + "tools", { signal });
		if (!Array.isArray(data)) throw new Error("The AI registry is unavailable.");
		return eligibleAiTools(data);
	},
	async invoke(tool, payload, signal) {
		if (!isAiTool(tool)) throw new Error("Invalid AI tool.");
		const { data } = await providerWrite(path + tool, "POST", payload, signal);
		if (
			!["completed", "insufficient_evidence"].includes(data?.state) ||
			!Array.isArray(data.advice) ||
			!data.advice.every((item) => typeof item === "string") ||
			!data.evidence ||
			typeof data.evidence !== "object"
		) {
			throw new Error("The AI response did not match the expected format.");
		}
		return data;
	},
};
