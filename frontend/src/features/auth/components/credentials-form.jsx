import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight02Icon, LockPasswordIcon, Mail01Icon, ViewIcon, ViewOffIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { loginSchema } from "../schemas/auth.schema.js";
import { ADMIN_FORGOT_PASSWORD_PATH } from "@/config/admin-routes.js";
import { Link } from "react-router";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group.jsx";

const fields = [
	{
		name: "email",
		label: "Email",
		autoComplete: "username",
		type: "email",
		placeholder: "Enter your email",
		icon: Mail01Icon,
	},
	{
		name: "password",
		label: "Password",
		autoComplete: "current-password",
		type: "password",
		placeholder: "Enter your password",
		icon: LockPasswordIcon,
	},
];

export function CredentialsForm({ onSubmit, from }) {
	const [showPassword, setShowPassword] = useState(false);
	const submitting = useRef(false);
	const form = useForm({
		resolver: zodResolver(loginSchema),
		defaultValues: { email: "", password: "", remember: false },
	});
	const { errors, isSubmitting } = form.formState;
	async function submit(values) {
		try {
			await onSubmit(values);
		} catch (error) {
			const invalidFields = fields.filter(({ name }) => error.errors?.[name]?.[0]);
			for (const [index, { name }] of invalidFields.entries()) {
				form.setError(name, { message: error.errors[name][0] }, { shouldFocus: index === 0 });
			}
			form.setError("root", { message: error.message || "Sign-in failed." });
		}
	}

	async function handleSubmit(event) {
		event.preventDefault();
		if (submitting.current) return;
		submitting.current = true;
		try {
			await form.handleSubmit(submit)(event);
		} finally {
			submitting.current = false;
		}
	}

	return (
		<form
			noValidate
			className="flex flex-col gap-6"
			onSubmit={handleSubmit}
		>
			{fields.map(({ name, label, type, icon, ...attributes }) => {
				const password = name === "password";
				return (
					<div
						className="flex flex-col gap-2"
						key={name}
					>
						<Label htmlFor={name}>{label}</Label>
						<InputGroup>
							<InputGroupAddon>
								<HugeiconsIcon
									icon={icon}
									size={18}
									aria-hidden="true"
								/>
							</InputGroupAddon>
							<InputGroupInput
								id={name}
								required
								{...attributes}
								{...form.register(name)}
								type={password && showPassword ? "text" : type}
								aria-invalid={Boolean(errors[name])}
								aria-describedby={errors[name] ? name + "-error" : undefined}
							/>
							{password && (
								<InputGroupAddon align="inline-end">
									<InputGroupButton
										type="button"
										size="icon-xs"
										variant="ghost"
										aria-label={showPassword ? "Hide password" : "Show password"}
										aria-controls={name}
										onClick={() => setShowPassword((visible) => !visible)}
									>
										<HugeiconsIcon
											icon={showPassword ? ViewOffIcon : ViewIcon}
											aria-hidden="true"
										/>
									</InputGroupButton>
								</InputGroupAddon>
							)}
						</InputGroup>
						{errors[name] && (
							<p
								id={name + "-error"}
								className="text-destructive text-sm"
							>
								{errors[name].message}
							</p>
						)}
					</div>
				);
			})}
			<div className="flex items-center justify-between">
				<div className="-my-1 flex items-center gap-2.5">
					<Checkbox
						id="remember"
						checked={form.watch("remember")}
						onCheckedChange={(checked) => form.setValue("remember", checked)}
					/>
					<Label htmlFor="remember">Remember me</Label>
				</div>

				<Link
					to={ADMIN_FORGOT_PASSWORD_PATH}
					state={{ from }}
					className="w-fit text-sm font-medium hover:underline hover:underline-offset-4"
				>
					Forgot password?
				</Link>
			</div>
			{errors.root && (
				<p
					role="alert"
					className="text-destructive text-sm"
				>
					{errors.root.message}
				</p>
			)}
			<Button
				type="submit"
				variant="primary-gradient"
				className="relative mt-4 w-full"
				disabled={isSubmitting}
			>
				{isSubmitting ? "Signing in…" : "Sign in"}
			</Button>
		</form>
	);
}
