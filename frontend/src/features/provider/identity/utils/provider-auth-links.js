let reset = null;
let verification = null;

export function captureProviderAuthLink({ pathname, search, hash }, history) {
	reset = null;
	verification = null;
	if (pathname === "/provider/reset-password") {
		const params = new URLSearchParams(hash.slice(1));
		const [email] = params.getAll("email");
		const [token] = params.getAll("token");
		if (search || hash) history.replaceState(null, "", pathname);
		if (
			params.getAll("email").length === 1 &&
			params.getAll("token").length === 1 &&
			email.length <= 255 &&
			/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
			/^[a-z0-9_-]{1,255}$/i.test(token)
		)
			reset = { email, token };
	}
	if (/^\/email\/verify\/\d+\/[a-f0-9]{40}$/.test(pathname)) {
		history.replaceState(null, "", "/provider/verify-email");
		if (/^\?[^#\r\n]+$/.test(search)) verification = pathname + search;
	}
}

export function readProviderReset() {
	return reset;
}

export function clearProviderReset() {
	reset = null;
}

export function readProviderVerification() {
	return verification;
}

export function clearProviderVerification() {
	verification = null;
}
