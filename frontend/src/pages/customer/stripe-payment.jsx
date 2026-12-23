import { useState, useRef, useEffect } from "react";
import { CustomerButton as Button } from "../../components/customer/customer-button.jsx";
import { postWithCsrf, request } from "../../services/api/client.js";
let script;
function loadStripe() {
	if (!script)
		script = new Promise((resolve, reject) => {
			const el = document.createElement("script");
			el.src = "https://js.stripe.com/clover/stripe.js";
			el.onload = () => resolve(window.Stripe);
			el.onerror = () => {
				script = null;
				reject(new Error("Stripe unavailable"));
			};
			document.head.append(el);
		});
	return script;
}
export function usd(data) {
	if (data?.currency !== "USD" || !Number.isSafeInteger(data.amount_minor) || data.amount_minor < 0)
		throw new Error("Invalid payment");
	return (data.amount_minor / 100).toFixed(2) + " USD";
}
export function Receipt({ path, t }) {
	const [text, setText] = useState("");
	async function check() {
		try {
			const { data } = await request(path);
			setText(usd(data) + " · " + data.status);
		} catch {
			setText(t("failure"));
		}
	}
	return (
		<>
			<Button onClick={check}>{t("receipt")}</Button>
			<span role="status">{text}</span>
		</>
	);
}
export function StripePayment({ path, t, deadline }) {
	const target = useRef(null),
		checkout = useRef(null);
	const [amount, setAmount] = useState(""),
		[busy, setBusy] = useState(false),
		[notice, setNotice] = useState("");
	useEffect(() => () => checkout.current?.element.destroy(), []);
	async function pay() {
		setBusy(true);
		setNotice("");
		try {
			if (Date.now() >= Date.parse(deadline)) throw new Error("Closed");
			if (!checkout.current) {
				const key = import.meta.env.VITE_STRIPE_TEST_PUBLISHABLE_KEY;
				if (!key?.startsWith("pk_test_")) throw new Error("Unavailable");
				const Stripe = await loadStripe();
				if (!target.current) return;
				const stripe = Stripe(key);
				const { data } = await postWithCsrf(path + "/payments/stripe", {}, true);
				if (!target.current) return;
				const label = usd(data);
				const elements = stripe.elements({ clientSecret: data.client_secret });
				const element = elements.create("payment");
				element.mount(target.current);
				checkout.current = { stripe, elements, element };
				setAmount(label);
			} else {
				const { stripe, elements } = checkout.current;
				const result = await stripe.confirmPayment({ elements, redirect: "if_required" });
				if (result.error) throw new Error("Payment failed");
				checkout.current.element.destroy();
				checkout.current = null;
				setNotice("waiting");
			}
		} catch {
			setNotice("failure");
		} finally {
			setBusy(false);
		}
	}
	return (
		<>
			<div ref={target} />
			{notice !== "waiting" && (
				<Button
					variant="primary"
					loading={busy}
					onClick={pay}
				>
					{t("pay") + (amount ? " · " + amount : "")}
				</Button>
			)}
			{notice && <p role="status">{t(notice)}</p>}
		</>
	);
}
