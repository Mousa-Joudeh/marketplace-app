import { useNavigate } from "react-router";
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CustomerButton } from "../../../components/customer/customer-button.jsx";
import { customerLoginPath } from "../../../app/router/guards/require-customer.jsx";
import { createBooking, getAvailability, getQuote } from "./listing-details-api.js";
import styles from "./listing-details.module.css";

const zone = "Asia/Amman";
const ammanDate = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });

function Quote({ item, form, slot, guest, t, money }) {
	const quote = useMutation({ mutationFn: () => getQuote(item, form, slot), retry: false, gcTime: 0 });
	const navigate = useNavigate();
	const key = useRef(null);
	const booking = useMutation({
		mutationFn: () => createBooking(item, form, slot, (key.current ??= crypto.randomUUID())),
		retry: false,
		gcTime: 0,
		onSuccess: (id) => navigate("/account/bookings/" + id),
	});
	const price = quote.data;
	if (guest || quote.error?.status === 401)
		return <CustomerButton to={customerLoginPath}>{t("listing.login")}</CustomerButton>;
	return (
		<>
			<CustomerButton
				variant="primary"
				disabled={booking.isPending}
				loading={quote.isPending}
				onClick={() => quote.mutate()}
			>
				{t("listing.quote")}
			</CustomerButton>
			{quote.error && (
				<BookingError
					error={quote.error}
					t={t}
				/>
			)}
			{price && (
				<div
					className={styles.quote}
					role="status"
				>
					<h3>{t("listing.validated")}</h3>
					<p>
						{t("listing.subtotal")} <strong>{money(price.subtotal)}</strong>
					</p>
					{price.add_ons?.map((line) => (
						<p key={line.id}>
							<span>
								{item.components.find((c) => c.add_on?.id === line.id)?.title} × {line.quantity}
							</span>
							<strong>{money(line.total)}</strong>
						</p>
					))}
					<p>
						{t("listing.total")} <strong>{money(price.total)}</strong>
					</p>
					<small>{t("listing.nonbinding")}</small>
					<CustomerButton
						variant="primary"
						loading={booking.isPending}
						onClick={() => booking.mutate()}
					>
						{t("customerRoute.book")}
					</CustomerButton>
					{booking.error && (
						<BookingError
							error={booking.error}
							t={t}
						/>
					)}
				</div>
			)}
		</>
	);
}

function BookingError({ error, t }) {
	const key =
		{ 404: "missing", 409: "conflict", 422: "invalid", 403: "denied", 429: "slow" }[error.status] ?? "error";
	return <p role="alert">{t("listing." + key)}</p>;
}

function Slots({ item, form, guest, t, language, money }) {
	const [selected, setSelected] = useState("");
	const result = useQuery({
		queryKey: ["listing-slots", item.type, item.slug, form],
		queryFn: ({ signal }) => getAvailability(item, form, signal),
		retry: false,
		gcTime: 0,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});
	if (result.isFetching) return <p role="status">{t("customerCatalog.loading")}</p>;
	if (result.error)
		return (
			<BookingError
				error={result.error}
				t={t}
			/>
		);
	const { slots, participant_limit } = result.data;
	if (!slots.length) return <p role="status">{t("listing.emptySlots")}</p>;
	const time = new Intl.DateTimeFormat(language, { timeZone: zone, hour: "2-digit", minute: "2-digit" });
	const slot = slots.find((s) => s.starts_at === selected);
	const range = (s) => time.format(new Date(s.starts_at)) + " – " + time.format(new Date(s.ends_at));
	return (
		<>
			<h3>{t("listing.times")}</h3>
			{participant_limit != null && <small>{t("listing.limit", { value: participant_limit })}</small>}
			<div className={styles.row}>
				{slots.map((s) => (
					<button
						type="button"
						key={s.starts_at}
						aria-pressed={s === slot}
						onClick={() => setSelected(s.starts_at)}
					>
						{range(s)}
					</button>
				))}
			</div>
			{slot && (
				<>
					{slot.intervals?.length > 1 && <p>{slot.intervals.map(range).join(" · ")}</p>}
					<Quote
						key={selected}
						{...{ item, form, slot, guest, t, money }}
					/>
				</>
			)}
		</>
	);
}

export function ListingBooking({ item, guest, t, language }) {
	const config = item.booking_configuration;
	const units = config.supported_units;
	const min = Math.max(30, Math.ceil((config.min_booking_minutes ?? 30) / 30) * 30);
	const max = Math.min(1440, config.max_booking_minutes ?? 1440);
	const [form, setForm] = useState({
		unit: units[0],
		date: "",
		duration: Math.max(min, Math.min(60, Math.floor(max / 30) * 30)),
		participants: 1,
		extras: {},
	});
	const [checked, setChecked] = useState(0);
	const offers = item.components.filter((c) => c.optional && c.add_on);
	const money = new Intl.NumberFormat(language, { style: "currency", currency: item.pricing.currency }).format;
	function update(field, value) {
		setChecked(0);
		setForm({ ...form, [field]: value });
	}
	function changeOffer(id, value) {
		const extras = { ...form.extras };
		if (value === null) delete extras[id];
		else extras[id] = value;
		update("extras", extras);
	}
	const today = ammanDate.format(new Date());
	const first = config.bookable_from ? ammanDate.format(new Date(config.bookable_from)) : today;
	const last = config.bookable_until ? ammanDate.format(new Date(config.bookable_until)) : undefined;
	const rate = item.pricing[form.unit + "_rate"] ?? item.pricing.price;
	const unitLabel = t("customerCatalog.options." + (form.unit ?? "fixed"));
	return (
		<section
			id="booking"
			tabIndex={-1}
			className={styles.split + " " + styles.booking}
		>
			<div className={styles.receipt}>
				<h2>{t("listing.customize")}</h2>
				{units.length > 0 && (
					<>
						<p>{t("listing.estimate")}</p>
						<h3 key={form.unit}>
							{money(rate)} · {unitLabel}
						</h3>
						<p>{t("listing.zone")}</p>
						{form.unit === "hourly" && (
							<small>
								{t("listing.duration")} · {min}–{max}
							</small>
						)}
						{config.configured_participant_limit != null && (
							<small>{t("listing.limit", { value: config.configured_participant_limit })}</small>
						)}
						{config.booking_lead_time_hours > 0 && (
							<small>
								{t("listing.lead")} · {config.booking_lead_time_hours}
							</small>
						)}
						{form.date && (
							<p key={form.date}>
								{form.date} · {t("listing.people")} × {form.participants}
							</p>
						)}
						{offers
							.filter((c) => form.extras[c.add_on.id] != null)
							.map((c) => (
								<p key={c.add_on.id}>
									{c.title} × {form.extras[c.add_on.id]}
								</p>
							))}
					</>
				)}
			</div>
			{!units.length ? (
				<p>{t(item.pricing.add_on_only ? "customerCatalog.addOn" : "listing.unavailable")}</p>
			) : (
				<form
					className={styles.form}
					onSubmit={(event) => {
						event.preventDefault();
						setChecked((value) => value + 1);
					}}
				>
					<div className={styles.row}>
						{units.map((unit) => (
							<button
								key={unit}
								type="button"
								aria-pressed={form.unit === unit}
								onClick={() => update("unit", unit)}
							>
								{t("customerCatalog.options." + unit)}
							</button>
						))}
					</div>
					<div className={styles.inputs}>
						<label>
							{t("listing.date")}
							<input
								required
								type="date"
								value={form.date}
								min={first > today ? first : today}
								max={last}
								onChange={(e) => update("date", e.target.value)}
							/>
						</label>
						<label>
							{t("listing.people")}
							<input
								required
								type="number"
								min="1"
								max={Math.min(100000, config.configured_participant_limit ?? 100000)}
								value={form.participants}
								onChange={(e) => update("participants", e.target.value)}
							/>
						</label>
						{form.unit === "hourly" && (
							<label>
								{t("listing.duration")}
								<input
									required
									type="number"
									min={min}
									max={max}
									step="30"
									value={form.duration}
									onChange={(e) => update("duration", e.target.value)}
								/>
							</label>
						)}
					</div>
					{form.unit === "fixed" && (
						<p>
							{t("listing.duration")} · {config.fixed_duration_minutes}
						</p>
					)}
					{offers.length > 0 && <h3>{t("listing.extras")}</h3>}
					{offers.map(({ title, quantity, add_on: offer, duration_minutes }) => {
						const count = form.extras[offer.id];
						return (
							<div
								className={styles.offer}
								key={offer.id}
							>
								<label>
									<input
										type="checkbox"
										checked={count != null}
										disabled={count == null && Object.keys(form.extras).length >= 50}
										onChange={(e) => changeOffer(offer.id, e.target.checked ? 1 : null)}
									/>
									<span>
										{title}
										<small>
											{money(offer.unit_price)} · {t("listing." + offer.unit)}{" "}
											{duration_minutes &&
												" · " + duration_minutes + " " + t("customerCatalog.fields.minutes")}
										</small>
									</span>
								</label>
								{count != null && (
									<label>
										{t("listing.qty")}
										<input
											required
											type="number"
											min="1"
											max={quantity}
											value={count}
											onChange={(e) => changeOffer(offer.id, e.target.value)}
										/>
									</label>
								)}
							</div>
						);
					})}
					<CustomerButton
						type="submit"
						variant="primary"
					>
						{t("listing.check")}
					</CustomerButton>
					{checked > 0 && (
						<Slots
							key={checked}
							{...{ item, form, guest, t, language, money }}
						/>
					)}
				</form>
			)}
		</section>
	);
}
