import { adminPages } from "@/config/admin-navigation";
import { Link } from "react-router";
import { create, span as MotionSpan } from "motion/react-m";
import { AiMagicIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { usePreferences } from "@/app/providers/preferences";
import { buttonVariants } from "@/components/ui/button";

const MotionLink = create(Link);
const sparkle = {
	hover: {
		rotate: [0, -9, 6, 0],
		scale: [1, 1.12, 1.04, 1],
		transition: { duration: 0.4, ease: "easeInOut" },
	},
};

export function AskAiButton() {
	const { motionReduced } = usePreferences();
	const animate = !motionReduced;

	return (
		<MotionLink
			to={adminPages.aiInsights.path}
			aria-label="Ask AI"
			className={buttonVariants({ variant: "ghost", size: "default", className: "ask-ai-button" })}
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
			<span className="hidden sm:inline">Ask AI</span>
		</MotionLink>
	);
}
