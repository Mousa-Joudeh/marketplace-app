import { useId } from "react";
import { ComputerIcon, InformationCircleIcon, Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { sidebarModes, usePreferences } from "@/app/providers/preferences";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";

const themeOptions = [
	{ value: "light", label: "Light", icon: Sun03Icon },
	{ value: "dark", label: "Dark", icon: Moon02Icon },
	{ value: "system", label: "System", icon: ComputerIcon },
];

const sidebarOptions = [
	{ value: "expanded", label: sidebarModes.expanded, width: 256 },
	{ value: "icons", label: sidebarModes.icons, width: 64 },
	{ value: "hidden", label: sidebarModes.hidden, width: 0 },
];

function PreferenceSection({ title, description, children }) {
	const id = useId();

	return (
		<section
			aria-labelledby={id}
			className="bg-card text-card-foreground rounded-xl border px-4 py-5 sm:px-5"
		>
			<h2
				id={id}
				className="text-base font-semibold tracking-tight"
			>
				{title}
			</h2>
			{description && <p className="text-muted-foreground mt-1 text-sm leading-relaxed">{description}</p>}
			<div className="mt-4">{children}</div>
		</section>
	);
}

function PreferenceSwitch({ label, description, checked, onChange }) {
	const id = useId();

	return (
		<div className="flex items-start justify-between gap-4">
			<div className="min-w-0">
				<Label
					htmlFor={id}
					className="inline-block cursor-pointer"
				>
					{label}
				</Label>
				<p
					id={id + "-description"}
					className="text-muted-foreground mt-1 text-sm leading-relaxed"
				>
					{description}
				</p>
			</div>
			<Switch
				id={id}
				aria-describedby={id + "-description"}
				checked={checked}
				onCheckedChange={onChange}
				className="focus-visible:outline-foreground mt-0.5 focus-visible:outline-2 focus-visible:outline-offset-2"
			/>
		</div>
	);
}

function SidebarPreview({ mode }) {
	const rail = mode === "expanded" ? "w-[32%]" : "w-[13%]";

	return (
		<span
			aria-hidden="true"
			className="bg-muted/50 flex h-10 w-full overflow-hidden rounded-sm border"
		>
			{mode !== "hidden" && <span className={rail + " bg-muted shrink-0 border-e"} />}
			<span className="flex min-w-0 flex-1 flex-col gap-1.5 p-1.5">
				<span className="bg-muted h-1 w-2/3 rounded-full" />
				<span className="bg-muted h-1 w-full rounded-full" />
			</span>
		</span>
	);
}

function PreferenceChoices({ label, options, value, onChange }) {
	return (
		<RadioGroup
			aria-label={label}
			value={value}
			onValueChange={onChange}
			className="grid-cols-3 gap-2 sm:gap-3"
		>
			{options.map(({ value: option, label: name, icon, width }) => (
				<RadioGroupItem
					key={option}
					value={option}
					nativeButton
					aria-label={name}
					aria-description={icon ? undefined : width + " pixels"}
					className="border-input bg-card text-card-foreground hover:bg-muted/60 focus-visible:outline-foreground data-checked:text-foreground dark:bg-card aspect-auto h-auto min-h-19 w-full min-w-0 flex-col items-center justify-center gap-2 rounded-lg px-2 py-3 text-center text-sm leading-tight font-medium after:hidden focus-visible:outline-2 focus-visible:outline-offset-2 data-checked:border-[color:var(--preference-selected-border)] data-checked:bg-(--preference-selected-surface) data-checked:hover:bg-(--preference-selected-surface) dark:data-checked:border-[color:var(--preference-selected-border)] dark:data-checked:bg-(--preference-selected-surface)"
					render={(props) => (
						<button
							{...props}
							type="button"
						>
							{icon ? (
								<HugeiconsIcon
									icon={icon}
									size={20}
									aria-hidden="true"
								/>
							) : (
								<SidebarPreview mode={option} />
							)}
							<span>{name}</span>
							{!icon && (
								<span
									aria-hidden="true"
									className="text-muted-foreground text-xs"
								>
									{width}px
								</span>
							)}
						</button>
					)}
				/>
			))}
		</RadioGroup>
	);
}

export function AppearancePreferenceControls() {
	const { preferences, update } = usePreferences();

	return (
		<div className="grid gap-4">
			<PreferenceSection
				title="Appearance"
				description="Customize your theme and layout density."
			>
				<PreferenceChoices
					label="Theme"
					options={themeOptions}
					value={preferences.theme}
					onChange={(value) => update("theme", value)}
				/>
				<div className="mt-4 border-t pt-4">
					<PreferenceSwitch
						label="Compact Layout"
						description="Reduces page spacing, card padding, table row density, and form spacing."
						checked={preferences.compact}
						onChange={(value) => update("compact", value)}
					/>
				</div>
			</PreferenceSection>
			<PreferenceSection title="Accessibility">
				<PreferenceSwitch
					label="Reduce Motion"
					description="Minimize custom animations and transitions."
					checked={preferences.reduceMotion}
					onChange={(value) => update("reduceMotion", value)}
				/>
				<div className="mt-4 border-t pt-4">
					<PreferenceSwitch
						label="High Contrast"
						description="Increase border and secondary text contrast."
						checked={preferences.contrast}
						onChange={(value) => update("contrast", value)}
					/>
				</div>
			</PreferenceSection>
			<PreferenceSection
				title="Sidebar Preferences"
				description="Choose your preferred desktop sidebar layout. Mobile navigation always uses a drawer."
			>
				<PreferenceChoices
					label="Desktop sidebar layout"
					options={sidebarOptions}
					value={preferences.sidebar}
					onChange={(value) => update("sidebar", value)}
				/>
			</PreferenceSection>
			<p className="text-muted-foreground flex items-start gap-2 px-1 text-sm leading-relaxed">
				<HugeiconsIcon
					icon={InformationCircleIcon}
					size={17}
					aria-hidden="true"
					className="mt-0.5 shrink-0"
				/>
				Preferences are saved locally in your browser storage.
			</p>
		</div>
	);
}
