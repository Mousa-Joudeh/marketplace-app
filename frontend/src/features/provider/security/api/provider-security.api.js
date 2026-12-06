import { request } from "../../../../services/api/client.js";
import { providerPath, providerWrite } from "../../shared/provider-workspace.api.js";

const sessions = "/api/provider/sessions";
const twoFactor = "/user/two-factor-authentication";
const recovery = "/user/two-factor-recovery-codes";

export const providerSecurity = {
	changePassword: (body) => providerWrite("/user/password", "PUT", body),
	confirmPassword: (password, signal) => providerWrite("/user/confirm-password", "POST", { password }, signal),
	enable: () => providerWrite(twoFactor, "POST"),
	confirmEnrollment: (code) => providerWrite("/user/confirmed-two-factor-authentication", "POST", { code }),
	disable: () => providerWrite(twoFactor, "DELETE"),
	qr: (signal) => request("/user/two-factor-qr-code", { signal }),
	setupKey: (signal) => request("/user/two-factor-secret-key", { signal }),
	recoveryCodes: (signal) => request(recovery, { signal }),
	regenerateCodes: () => providerWrite(recovery, "POST"),
	sessions: (filters, signal) => request(providerPath(sessions, filters), { signal }),
	revoke: (reference) => {
		if (!/^[A-Za-z0-9_-]{1,1024}$/.test(reference)) throw new Error("Invalid session reference.");
		return providerWrite(sessions + "/" + reference, "DELETE");
	},
};
