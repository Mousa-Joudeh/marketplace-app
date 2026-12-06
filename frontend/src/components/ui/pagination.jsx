import { cn } from "cn";

import { Button, buttonVariants } from "@/components/ui/button";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, ArrowRight01Icon, MoreHorizontalCircle01Icon } from "@hugeicons/core-free-icons";

function Pagination({ className, ...props }) {
	return (
		<nav
			role="navigation"
			aria-label="pagination"
			data-slot="pagination"
			className={cn("mx-auto flex w-full justify-center", className)}
			{...props}
		/>
	);
}

function PaginationContent({ className, ...props }) {
	return (
		<ul
			data-slot="pagination-content"
			className={cn("flex items-center gap-1", className)}
			{...props}
		/>
	);
}

function PaginationItem({ ...props }) {
	return (
		<li
			data-slot="pagination-item"
			{...props}
		/>
	);
}

function PaginationLink({ className, isActive, size = "icon", disabled, href, children, ...props }) {
	if (isActive) {
		return (
			<span
				aria-current="page"
				data-slot="pagination-link"
				data-active
				className={buttonVariants({ variant: "default", size, className: cn("hover:bg-primary", className) })}
			>
				{children}
			</span>
		);
	}

	const isLink = Boolean(href) && !disabled;
	return (
		<Button
			variant="ghost"
			size={size}
			className={className}
			data-slot="pagination-link"
			disabled={disabled}
			nativeButton={!isLink}
			render={isLink ? <a href={href} /> : undefined}
			{...props}
		>
			{children}
		</Button>
	);
}

function PaginationPrevious({ className, text = "Previous", ...props }) {
	return (
		<PaginationLink
			aria-label="Go to previous page"
			size="default"
			className={cn("pl-2!", className)}
			{...props}
		>
			<HugeiconsIcon
				icon={ArrowLeft01Icon}
				strokeWidth={2}
				data-icon="inline-start"
			/>
			<span className="hidden sm:block">{text}</span>
		</PaginationLink>
	);
}

function PaginationNext({ className, text = "Next", ...props }) {
	return (
		<PaginationLink
			aria-label="Go to next page"
			size="default"
			className={cn("pr-2!", className)}
			{...props}
		>
			<span className="hidden sm:block">{text}</span>
			<HugeiconsIcon
				icon={ArrowRight01Icon}
				strokeWidth={2}
				data-icon="inline-end"
			/>
		</PaginationLink>
	);
}

function PaginationEllipsis({ className, ...props }) {
	return (
		<span
			aria-hidden
			data-slot="pagination-ellipsis"
			className={cn("flex size-9 items-center justify-center [&_svg:not([class*='size-'])]:size-4", className)}
			{...props}
		>
			<HugeiconsIcon
				icon={MoreHorizontalCircle01Icon}
				strokeWidth={2}
			/>
			<span className="sr-only">More pages</span>
		</span>
	);
}

export {
	Pagination,
	PaginationContent,
	PaginationEllipsis,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
};
