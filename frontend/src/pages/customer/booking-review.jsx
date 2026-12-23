import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CustomerButton as Button } from "../../components/customer/customer-button.jsx";
import { request, postWithCsrf } from "../../services/api/client.js";
export function BookingReview({ path, t }) {
	const [busy, setBusy] = useState(false),
		[error, setError] = useState(false);
	const query = useQuery({
		queryKey: ["booking-review", path],
		queryFn: async ({ signal }) => {
			try {
				return (await request(path, { signal })).data;
			} catch (e) {
				if (e.status === 404) return null;
				throw e;
			}
		},
		retry: false,
		gcTime: 0,
	});
	async function send(event) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setBusy(true);
		setError(false);
		try {
			await postWithCsrf(
				path,
				{ rating: Number(form.get("rating")), comment: form.get("comment"), is_anonymous: true },
				true,
			);
			await query.refetch();
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	}
	if (query.isPending) return <p>{t("loading")}</p>;
	if (query.isError) return <p role="alert">{t("failure")}</p>;
	if (query.data)
		return (
			<article>
				<h2>
					{t("rating")} · {query.data.rating}
				</h2>
				<p>{query.data.comment}</p>
			</article>
		);
	return (
		<form onSubmit={send}>
			<label>
				{t("rating")}
				<select
					name="rating"
					required
					defaultValue=""
				>
					<option value="">—</option>
					{[1, 2, 3, 4, 5].map((n) => (
						<option key={n}>{n}</option>
					))}
				</select>
			</label>
			<label>
				{t("comment")}
				<textarea
					name="comment"
					maxLength={4000}
				/>
			</label>
			<Button
				type="submit"
				loading={busy}
			>
				{t("send")}
			</Button>
			{error && <p role="alert">{t("failure")}</p>}
		</form>
	);
}
