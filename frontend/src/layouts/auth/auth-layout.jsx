import { domAnimation, LazyMotion } from "motion/react";
import { div as MotionDiv } from "motion/react-m";
import { usePreferences } from "@/app/providers/Preferences";
import dashboardImage from "@/assets/images/admin-login-dashboard.webp";
import glassImage from "@/assets/images/admin-login-glass.webp";
import { brand } from "@/config/brand";

export function AuthLayout({ children }) {
	const { motionReduced } = usePreferences();
	const animateEntrance = !motionReduced;

	return (
		<main className="bg-card dark:bg-background grid min-h-dvh md:grid-cols-[minmax(0,50fr)_minmax(0,50fr)]">
			<section
				className="grid min-w-0 grid-rows-[2.5rem_1fr_2.5rem] px-6 py-6 sm:px-8 lg:px-10"
				aria-labelledby="sign-in-title"
			>
				<header className="flex items-center gap-2.5 self-start text-base font-semibold tracking-tight">
					<span
						className="bg-primary text-primary-foreground grid size-9 shrink-0 place-items-center rounded-lg text-xs font-bold"
						aria-hidden="true"
					>
						{brand.initials}
					</span>
					{brand.name}
				</header>
				<LazyMotion
					features={domAnimation}
					strict
				>
					<MotionDiv
						className="my-8 flex w-full max-w-[400px] flex-col gap-7 place-self-center"
						initial={animateEntrance ? { opacity: 0, y: 8 } : false}
						animate={{ opacity: 1, y: 0 }}
						transition={{
							duration: animateEntrance ? 0.22 : 0,
							ease: "easeOut",
						}}
					>
						{children}
					</MotionDiv>
				</LazyMotion>
			</section>
			<aside
				className="relative isolate m-[8px] hidden min-w-0 flex-col justify-center gap-7 overflow-hidden rounded-[8px] bg-zinc-900 p-6 text-white md:flex lg:gap-9 lg:p-9 xl:p-10"
				aria-labelledby="showcase-title"
			>
				<picture
					className="absolute inset-0 -z-10"
					aria-hidden="true"
				>
					<source
						media="(min-width: 48rem)"
						srcSet={glassImage}
						type="image/webp"
					/>
					<img
						alt=""
						className="size-full object-cover"
						decoding="async"
					/>
				</picture>
				<h2
					id="showcase-title"
					className="max-w-[26ch] text-3xl leading-tight font-semibold tracking-tight text-balance lg:text-4xl xl:text-5xl"
				>
					Manage your marketplace with clarity and control.
				</h2>
				<picture>
					<source
						media="(min-width: 48rem)"
						srcSet={dashboardImage}
						type="image/webp"
					/>
					<img
						alt="Marketplace Admin Overview showing demo metrics and a bookings chart"
						width={1280}
						height={800}
						className="h-auto w-full rounded-sm border border-white/20"
						decoding="async"
						fetchPriority="high"
					/>
				</picture>
			</aside>
		</main>
	);
}
