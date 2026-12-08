import { useState } from "react";
import { useOutletContext } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { RecordPagination } from "@/components/data-display/record-pagination";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { IdentityField } from "@/layouts/provider/provider-auth-layout";
import { providerBusiness } from "@/features/provider/business/api/provider-business.api.js";
import { ProviderPortfolioEditor } from "@/features/provider/business/components/provider-portfolio-editor.jsx";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { providerPagination, workspaceError } from "@/features/provider/shared/provider-workspace.api.js";

function PortfolioMedia({ item, slug }) {
	const [broken, setBroken] = useState(false);
	const url = item.media_url;
	if (
		item.media_type === "image" &&
		url === "/api/providers/" + encodeURIComponent(slug) + "/portfolio/" + item.id + "/image" &&
		!broken
	) {
		return (
			<img
				loading="lazy"
				src={url}
				onError={() => setBroken(true)}
				alt={item.title}
				className="aspect-video w-full object-cover"
			/>
		);
	}
	if (
		item.media_type === "video" &&
		/^https:\/\/(?:www\.youtube\.com\/watch\?v=|vimeo\.com\/)[\w-]+$/.test(url ?? "")
	) {
		return (
			<a
				className="bg-muted flex aspect-video items-center justify-center underline"
				href={url}
				target="_blank"
				rel="noreferrer"
			>
				Open video
			</a>
		);
	}
	return (
		<div className="bg-muted text-muted-foreground flex aspect-video items-center justify-center text-sm">
			Preview unavailable
		</div>
	);
}

export function Component() {
	const { user, onDenied } = useOutletContext();
	const client = useQueryClient();
	const [type, setType] = useState("");
	const [page, setPage] = useState(1);
	const [size, setSize] = useState(15);
	const [preview, setPreview] = useState(false);
	const [editor, setEditor] = useState(null);
	const [remove, setRemove] = useState(null);
	const [notice, setNotice] = useState("");
	const base = [...workspaceKey(user.id), "portfolio"];
	const profile = useQuery({
		queryKey: [...workspaceKey(user.id), "profile"],
		queryFn: ({ signal }) => providerBusiness.profile(signal),
		gcTime: 0,
	});
	const slug = profile.data?.data.slug;
	const filters = { media_type: type, page, per_page: size };
	const list = useQuery({
		queryKey: [...base, preview ? ["public", slug] : ["owned"], filters],
		queryFn: ({ signal }) =>
			preview
				? providerBusiness.publicPortfolio(slug, filters, signal)
				: providerBusiness.portfolio(filters, signal),
		enabled: !preview || Boolean(slug),
		gcTime: 0,
	});
	const refresh = () => client.invalidateQueries({ queryKey: base });
	const save = useMutation({
		mutationFn: ({ body, id, signal }) => providerBusiness.savePortfolio(body, id, signal),
		onSuccess: async () => {
			setEditor(null);
			setNotice("Portfolio item saved.");
			await refresh();
		},
	});
	const deletion = useMutation({
		mutationFn: providerBusiness.removePortfolio,
		onSuccess: async () => {
			if (page > 1 && list.data?.data.length === 1) setPage(page - 1);
			setRemove(null);
			setNotice("Portfolio item removed.");
			await refresh();
		},
	});
	const denied = useWorkspaceAccessErrors(
		onDenied,
		profile.error,
		preview ? null : list.error,
		save.error,
		deletion.error,
	);
	if (denied) return null;
	return (
		<div className="mx-auto flex max-w-screen-xl flex-col gap-6">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<PageHeading
					title="Portfolio"
					description="Curate images and video links for your public business profile."
				/>
				<div className="flex flex-wrap gap-2">
					<Button
						variant="outline"
						disabled={!slug}
						onClick={() => {
							setPreview(!preview);
							setPage(1);
						}}
					>
						{preview ? "Back to management" : "Public preview"}
					</Button>
					{!preview && (
						<Button
							onClick={() => {
								setNotice("");
								setEditor({});
							}}
						>
							Add portfolio item
						</Button>
					)}
				</div>
			</header>
			<div className="max-w-64">
				<IdentityField
					name="portfolio-kind"
					label="Media type"
					value={type}
					onChange={(e) => {
						setType(e.target.value);
						setPage(1);
					}}
					options={[
						["", "All media"],
						["image", "Images"],
						["video", "Videos"],
					]}
				/>
			</div>
			{notice && (
				<p
					role="status"
					className="text-sm"
				>
					{notice}
				</p>
			)}
			{list.isPending && (
				<Skeleton
					className="h-56"
					aria-label="Loading portfolio"
				/>
			)}
			{list.isError && (
				<div
					role="alert"
					className="grid justify-items-start gap-2"
				>
					<p>{workspaceError(list.error)}</p>
					<Button onClick={() => list.refetch()}>Retry portfolio</Button>
				</div>
			)}
			{list.isSuccess &&
				(list.data.data.length ? (
					<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
						{list.data.data.map((item) => (
							<Card
								key={item.id}
								className="pt-0"
							>
								<PortfolioMedia
									key={item.media_url}
									item={item}
									slug={slug}
								/>
								<CardHeader>
									<CardTitle>
										<h2>{item.title}</h2>
									</CardTitle>
								</CardHeader>
								<CardContent>
									{item.description && <p className="whitespace-pre-wrap">{item.description}</p>}
									<div className="flex flex-wrap gap-2">
										<Badge variant="outline">
											{item.media_type === "image" ? "Image" : "Video"}
										</Badge>
										{item.is_featured && <Badge variant="secondary">Featured</Badge>}
									</div>
									{!preview && (
										<div className="flex flex-wrap gap-2">
											<Button
												variant="outline"
												onClick={() => setEditor(item)}
											>
												Edit
											</Button>
											<Button
												variant="ghost"
												onClick={() => {
													deletion.reset();
													setRemove(item);
												}}
											>
												Remove
											</Button>
										</div>
									)}
								</CardContent>
							</Card>
						))}
					</div>
				) : (
					<Card>
						<CardContent>
							<p>{type ? "No items match this media filter." : "Your portfolio is empty."}</p>
							{type && (
								<Button
									variant="outline"
									onClick={() => {
										setType("");
										setPage(1);
									}}
								>
									Clear filter
								</Button>
							)}
						</CardContent>
					</Card>
				))}
			{list.isSuccess && list.data.meta.total > 0 && (
				<RecordPagination
					records={providerPagination(list.data.meta)}
					size={size}
					onPage={setPage}
					onSize={(next) => {
						setSize(next);
						setPage(1);
					}}
					compact
				/>
			)}
			{editor && (
				<ProviderPortfolioEditor
					item={editor.id ? editor : null}
					onClose={() => setEditor(null)}
					onSave={(body, id, signal) => save.mutateAsync({ body, id, signal })}
				/>
			)}
			{remove && (
				<AlertDialog
					open
					onOpenChange={(open) => {
						if (!open && !deletion.isPending) setRemove(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogTitle>Remove {remove.title}?</AlertDialogTitle>
						<AlertDialogDescription>
							This item will be removed from your public portfolio.
						</AlertDialogDescription>
						{deletion.isError && <p role="alert">{workspaceError(deletion.error)}</p>}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={deletion.isPending}>Cancel</AlertDialogCancel>
							<Button
								variant="destructive"
								disabled={deletion.isPending}
								onClick={() => deletion.mutate(remove.id)}
							>
								Remove item
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</div>
	);
}
