import { Link } from "react-router";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import styles from "./customer-button.module.css";

export function CustomerButton({
	children,
	variant = "secondary",
	icon: Icon,
	leadingIcon: LeadingIcon,
	iconPosition = "trailing",
	directional = false,
	iconFrame = false,
	loading = false,
	disabled = false,
	type = "button",
	to,
	href,
	className = "",
	onClick,
	...props
}) {
	const link = to != null || href != null;
	const blocked = disabled || loading || [true, "true"].includes(props["aria-disabled"]);
	const Element = link ? (blocked || to == null ? "a" : Link) : ButtonPrimitive;
	const semantics = link
		? blocked
			? { role: "link", "aria-disabled": true, tabIndex: 0 }
			: to != null
				? { to }
				: { href }
		: { type, disabled: disabled || loading };
	const icon = Icon && (
		<span
			aria-hidden="true"
			className={styles.icon}
			data-directional={directional}
			data-frame={iconFrame}
		>
			<span className={styles.iconLayer}>
				<Icon />
			</span>
			<span className={styles.iconLayer}>
				<Icon />
			</span>
		</span>
	);
	return (
		<Element
			{...props}
			{...semantics}
			data-customer-button={variant}
			aria-busy={loading || undefined}
			className={styles.button + " " + className}
			onClick={blocked ? (event) => event.preventDefault() : onClick}
		>
			{LeadingIcon && (
				<LeadingIcon
					aria-hidden="true"
					className={styles.leading}
				/>
			)}
			{iconPosition === "leading" && icon}
			{children != null && (
				<span className={styles.label}>
					<span>{children}</span>
					<span aria-hidden="true">{children}</span>
				</span>
			)}
			{iconPosition === "trailing" && icon}
		</Element>
	);
}
