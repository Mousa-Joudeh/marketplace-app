import { z } from "zod";

export const providerPassword = z
	.string()
	.min(8)
	.refine(
		(value) => new TextEncoder().encode(value).length <= 72 && !value.includes("\0"),
		"Use at most 72 bytes and no null characters.",
	);
export const evidenceTypes = ["image/jpeg", "image/png", "image/webp"];
export const evidenceMaxBytes = 5 * 1024 * 1024;
