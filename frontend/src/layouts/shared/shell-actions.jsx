import { Link } from "react-router";
import { create, span as MotionSpan } from "motion/react-m";
import { AiMagicIcon, ComputerIcon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { usePreferences } from "@/app/providers/preferences";
import { Button, buttonVariants } from "@/components/ui/button";

const MotionLink = create(Link);
const sparkle = {
	hover: {
		rotate: [0, -9, 6, 0],
		scale: [1, 1.12, 1.04, 1],
		transition: { duration: 0.4, ease: "easeInOut" },
	},
};

export function AskAiLink({ to, compactMobile = false }) {
	const { motionReduced } = usePreferences();
	const animate = !motionReduced;

	return (
		<MotionLink
			to={to}
			aria-label="Ask AI"
			className={buttonVariants({
				variant: "ghost",
				size: "default",
				className: compactMobile ? "ask-ai-button max-md:size-9 max-md:px-0" : "ask-ai-button",
			})}
			data-reduced-motion={animate ? undefined : ""}
			initial={false}
			whileHover={animate ? "hover" : undefined}
			whileTap={animate ? { scale: 0.97 } : undefined}
			transition={{ duration: 0.16, ease: "easeOut" }}
		>
			<MotionSpan
				aria-hidden="true"
				className="inline-flex"
				data-slot="ask-ai-sparkle"
				variants={sparkle}
			>
				<HugeiconsIcon icon={AiMagicIcon} />
			</MotionSpan>
			<span className={compactMobile ? "hidden md:inline" : "hidden sm:inline"}>Ask AI</span>
		</MotionLink>
	);
}

const themes = {
	system: { label: "System", icon: ComputerIcon, next: "dark" },
	dark: { label: "Dark", icon: Moon02Icon, next: "light" },
	light: { label: "Light", icon: Sun03Icon, next: "system" },
};

export function ThemeSwitcher() {
	const { preferences, update } = usePreferences();
	const { label, icon, next } = themes[preferences.theme];
	const nextLabel = themes[next].label;
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label={`Theme: ${label}`}
			aria-description={`Switch to ${nextLabel} theme`}
			title={`Theme: ${label} · Switch to ${nextLabel}`}
			onClick={() => update("theme", next)}
		>
			<HugeiconsIcon
				icon={icon}
				aria-hidden="true"
			/>
		</Button>
	);
}
