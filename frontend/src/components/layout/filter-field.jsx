import { Label } from "@/components/ui/label";

export function FilterField({ id, label, children, className = "" }) {
	return (
		<div className={"grid min-w-0 gap-2 " + className}>
			<Label
				htmlFor={id}
				className="leading-5"
			>
				{label}
			</Label>
			{children}
		</div>
	);
}
