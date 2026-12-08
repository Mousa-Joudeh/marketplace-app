import { useEffect, useRef, useState } from "react";
import { Outlet } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { providerError } from "@/features/provider/identity/api/provider-identity.api.js";

export function ProviderAuthLayout() {
	useEffect(() => {
		const previousTitle = document.title;
		document.title = "Capture Provider";
		return () => {
			document.title = previousTitle;
		};
	}, []);

	return (
		<main className="bg-background min-h-dvh px-4 py-6 sm:px-8">
			<header className="mx-auto flex max-w-6xl items-center gap-2.5 font-semibold">
				<span className="bg-primary text-primary-foreground grid size-9 place-items-center rounded-lg text-xs">
					C
				</span>
				Capture Provider
			</header>
			<div className="mx-auto mt-10 max-w-xl">
				<Outlet />
			</div>
		</main>
	);
}

export function IdentityPanel({ title, description, children }) {
	return (
		<section className="bg-card flex flex-col gap-5 rounded-xl border p-5 shadow-sm sm:p-8">
			<header>
				<h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
				{description && <p className="text-muted-foreground mt-2 text-sm">{description}</p>}
			</header>
			{children}
		</section>
	);
}

export function IdentityForm({ children, label, onSubmit }) {
	const [pending, setPending] = useState(false);
	const [error, setError] = useState(null);
	const inFlight = useRef(false);

	async function submit(event) {
		event.preventDefault();
		if (inFlight.current) return;
		inFlight.current = true;
		const values = Object.fromEntries(new FormData(event.currentTarget));
		setError(null);
		setPending(true);
		try {
			await onSubmit(values);
		} catch (failure) {
			setError(failure);
		} finally {
			inFlight.current = false;
			setPending(false);
		}
	}

	const fields = Object.entries(error?.status === 422 ? (error.errors ?? {}) : {});

	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={submit}
			aria-busy={pending}
		>
			<fieldset
				disabled={pending}
				className="flex min-w-0 flex-col gap-4"
			>
				{children}
			</fieldset>
			{error && (
				<div
					role="alert"
					className="text-destructive text-sm"
				>
					{fields.length ? (
						<ul className="list-inside list-disc">
							{fields.map(([field, messages]) => (
								<li key={field}>
									{typeof messages[0] === "string" ? messages[0] : "Check your input."}
								</li>
							))}
						</ul>
					) : (
						providerError(error)
					)}
				</div>
			)}
			<Button
				type="submit"
				disabled={pending}
			>
				{pending ? "Please wait…" : label}
			</Button>
		</form>
	);
}

export function IdentityField({ name, label, options, ...props }) {
	return (
		<div className="flex flex-col gap-2">
			<Label htmlFor={name}>{label}</Label>
			{options ? (
				<select
					id={name}
					name={name}
					className="bg-background focus-visible:ring-ring h-9 rounded-md border px-2 text-sm focus-visible:ring-2"
					{...props}
				>
					{options.map(([value, text]) => (
						<option
							key={value}
							value={value}
						>
							{text}
						</option>
					))}
				</select>
			) : (
				<Input
					id={name}
					name={name}
					{...props}
				/>
			)}
		</div>
	);
}
