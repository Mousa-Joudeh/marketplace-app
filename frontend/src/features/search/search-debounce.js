export function waitForInput(signal) {
	return new Promise((resolve, reject) => {
		signal.throwIfAborted();
		const timer = setTimeout(() => {
			signal.removeEventListener("abort", abort);
			resolve();
		}, 300);

		function abort() {
			clearTimeout(timer);
			reject(signal.reason);
		}

		signal.addEventListener("abort", abort, { once: true });
	});
}
