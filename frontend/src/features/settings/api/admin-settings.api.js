import { postWithCsrf, request } from "@/services/api/client";

const twoFactor = "/user/two-factor-authentication";
const recovery = "/user/two-factor-recovery-codes";

async function write(path, method, body) {
	try {
		return await request(path, { method, body });
	} catch (error) {
		if (error.status !== 419) throw error;
		await request("/sanctum/csrf-cookie");
		return request(path, { method, body });
	}
}

export const adminSettingsApi = {
	updateName: (name, authenticatedEmail) =>
		write("/user/profile-information", "PUT", { name, email: authenticatedEmail }),
	changePassword: (body) => write("/user/password", "PUT", body),
	confirmPassword: (password) => postWithCsrf("/user/confirm-password", { password }),
	enable: () => postWithCsrf(twoFactor),
	disable: () => write(twoFactor, "DELETE"),
	confirmEnrollment: (code) => postWithCsrf("/user/confirmed-two-factor-authentication", { code }),
	async setup(signal) {
		const [{ svg }, { secretKey }] = await Promise.all([
			request("/user/two-factor-qr-code", { signal }),
			request("/user/two-factor-secret-key", { signal }),
		]);
		return { svg, secretKey };
	},
	recoveryCodes: (signal) => request(recovery, { signal }),
	regenerateCodes: () => postWithCsrf(recovery),
};
