import { Fragment, useId } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
	Pagination,
	PaginationContent,
	PaginationEllipsis,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
} from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const sizes = [10, 15, 25, 50].map((size) => ({ value: String(size), label: String(size) }));
export const readPageSize = (value) => (sizes.some((size) => size.value === value) ? Number(value) : 15);
export function readPage(value) {
	const page = Number(value);
	return Number.isSafeInteger(page) && page > 0 && page <= Math.floor(Number.MAX_SAFE_INTEGER / 50) ? page : 1;
}

// Laravel fixes its page size at 15. Read only the server pages intersecting the requested range.
export async function readRecordWindow(load, page, size, select = (response) => response) {
	const serverSize = 15;
	const offset = (page - 1) * size;
	const first = Math.floor(offset / serverSize) + 1;
	const response = await load(first);
	const source = select(response);
	const last = Math.min(source.last_page, Math.ceil((offset + size) / serverSize));
	const remaining = await Promise.all(
		Array.from({ length: Math.max(0, last - first) }, (_, index) => load(first + index + 1)),
	);
	const start = offset % serverSize;
	const data = [source, ...remaining.map(select)].flatMap((result) => result.data).slice(start, start + size);
	return {
		response,
		page: {
			data,
			total: source.total,
			current_page: page,
			last_page: Math.max(1, Math.ceil(source.total / size)),
			from: data.length ? offset + 1 : null,
			to: data.length ? offset + data.length : null,
		},
	};
}

export function RecordPagination({ records, size, onPage, onSize, compact = false }) {
	const id = useId();
	const { current_page: page, last_page: last, total, from, to } = records;
	const visible = [...new Set([1, page - 1, page, page + 1, last])]
		.filter((number) => number >= 1 && number <= last)
		.sort((a, b) => a - b);
	const sizeSelector = (
		<div className="flex items-center gap-2">
			<Label htmlFor={id}>Rows per page</Label>
			<Select
				items={sizes}
				value={String(size)}
				onValueChange={(value) => onSize(Number(value))}
			>
				<SelectTrigger
					id={id}
					size="sm"
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{sizes.map(({ value, label }) => (
						<SelectItem
							key={value}
							value={value}
						>
							{label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
	if (compact || !onSize) {
		return (
			<div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
				<p
					aria-live="polite"
					className="text-muted-foreground tabular-nums"
				>
					{from ?? 0}–{to ?? 0} of {total.toLocaleString()} records
				</p>
				<div className="flex flex-wrap items-center gap-2">
					{onSize ? sizeSelector : <span className="text-muted-foreground">{records.per_page} per page</span>}
					<Pagination className="mx-0 w-auto">
						<PaginationContent className="flex-wrap">
							<PaginationItem>
								<PaginationPrevious
									size="sm"
									disabled={page <= 1}
									onClick={() => onPage(Math.min(last, page - 1))}
								/>
							</PaginationItem>
							{visible.map((number, index) => (
								<Fragment key={number}>
									{index > 0 && number - visible[index - 1] > 1 && (
										<PaginationItem>
											<PaginationEllipsis />
										</PaginationItem>
									)}
									<PaginationItem>
										<PaginationLink
											isActive={number === page}
											size="icon-sm"
											aria-label={`Go to page ${number}`}
											onClick={() => onPage(number)}
										>
											{number === page && <span className="sr-only">Page </span>}
											{number}
										</PaginationLink>
									</PaginationItem>
								</Fragment>
							))}
							<PaginationItem>
								<PaginationNext
									size="sm"
									disabled={page >= last}
									onClick={() => onPage(page + 1)}
								/>
							</PaginationItem>
						</PaginationContent>
					</Pagination>
				</div>
			</div>
		);
	}
	return (
		<div className="flex flex-wrap items-center justify-between gap-3 border-t px-1 pt-3">
			<p
				className="text-muted-foreground text-sm tabular-nums"
				aria-live="polite"
			>
				{from ?? 0}–{to ?? 0} of {total.toLocaleString()} records
			</p>
			{sizeSelector}
			<nav
				className="flex flex-wrap items-center gap-1"
				aria-label="Pagination"
			>
				<Button
					size="sm"
					variant="outline"
					disabled={page <= 1}
					onClick={() => onPage(Math.min(last, page - 1))}
				>
					Previous
				</Button>
				{visible.map((number, index) => (
					<span
						key={number}
						className="flex items-center gap-1"
					>
						{index > 0 && number - visible[index - 1] > 1 && (
							<span
								className="px-1"
								aria-hidden="true"
							>
								…
							</span>
						)}
						<Button
							size="sm"
							variant={number === page ? "default" : "ghost"}
							aria-current={number === page ? "page" : undefined}
							aria-label={"Page " + number}
							onClick={() => onPage(number)}
						>
							{number}
						</Button>
					</span>
				))}
				<Button
					size="sm"
					variant="outline"
					disabled={page >= last}
					onClick={() => onPage(page + 1)}
				>
					Next
				</Button>
			</nav>
		</div>
	);
}
