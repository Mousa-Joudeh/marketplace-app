import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { imageAccept, imageValidation, workspaceError } from "../../shared/provider-workspace.api.js";
import { catalogImagePath, providerCatalog } from "../api/provider-catalog.api.js";

function CatalogImage({ image, type, id }) {
	const [failed, setFailed] = useState(false);
	const src = catalogImagePath(type, id, image.id);
	return !failed && image.url === src ? (
		<img
			loading="lazy"
			className="aspect-video w-full rounded-md object-cover"
			src={src}
			alt={image.alt_text ?? ""}
			onError={() => setFailed(true)}
		/>
	) : (
		<p className="bg-muted text-muted-foreground flex aspect-video items-center justify-center rounded-md text-sm">
			Image unavailable
		</p>
	);
}

function MediaEditor({ image, onClose, onSave }) {
	const [file, setFile] = useState(null);
	const [preview, setPreview] = useState(null);
	const controller = useRef(null);
	useEffect(() => () => controller.current?.abort(), []);
	useEffect(() => {
		if (!file || imageValidation(file)) return;
		const url = URL.createObjectURL(file);
		setPreview(url);
		return () => URL.revokeObjectURL(url);
	}, [file]);

	async function submit(values) {
		if (file || !image) {
			const error = imageValidation(file);
			if (error) throw Object.assign(new Error(error), { status: 422, errors: { file: [error] } });
		}
		controller.current = new AbortController();
		await onSave(
			{
				file: file ?? undefined,
				sort_order: Number(values.sort_order),
				is_cover: values.is_cover === "on",
				alt_text: values.alt_text.trim() || null,
				caption: values.caption.trim() || null,
			},
			image?.id,
			controller.current.signal,
		);
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-auto">
				<DialogHeader>
					<DialogTitle>{image ? "Edit listing image" : "Add listing image"}</DialogTitle>
					<DialogDescription>JPEG, PNG or WebP up to 5 MiB.</DialogDescription>
				</DialogHeader>
				<IdentityForm
					label={image ? "Save image" : "Upload image"}
					onSubmit={submit}
				>
					<IdentityField
						name="file"
						label={image ? "Replacement image (optional)" : "Image"}
						type="file"
						accept={imageAccept}
						required={!image}
						onChange={(e) => setFile(e.target.files[0] ?? null)}
					/>
					{file && !imageValidation(file) && preview && (
						<img
							className="max-h-40 rounded-md object-contain"
							src={preview}
							alt="Selected image"
						/>
					)}
					<IdentityField
						name="alt_text"
						label="Alternative text"
						maxLength={255}
						defaultValue={image?.alt_text ?? ""}
					/>
					<IdentityField
						name="caption"
						label="Caption"
						maxLength={1000}
						defaultValue={image?.caption ?? ""}
					/>
					<IdentityField
						name="sort_order"
						label="Display order"
						type="number"
						min={0}
						max={10000}
						defaultValue={image?.sort_order ?? 0}
						required
					/>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							name="is_cover"
							defaultChecked={image?.is_cover}
						/>{" "}
						Use as cover image
					</label>
				</IdentityForm>
			</DialogContent>
		</Dialog>
	);
}

export function ProviderCatalogMedia({ accountId, type, id, onDenied, published }) {
	const client = useQueryClient();
	const [editor, setEditor] = useState(null);
	const [remove, setRemove] = useState(null);
	const [notice, setNotice] = useState("");
	const [revision, setRevision] = useState(0);
	const base = [...workspaceKey(accountId), "catalog", type];
	const query = useQuery({
		queryKey: [...base, "images", id],
		queryFn: ({ signal }) => providerCatalog.images(type, id, signal),
		gcTime: 0,
	});
	async function refresh() {
		setRevision((current) => current + 1);
		await client.invalidateQueries({ queryKey: [...workspaceKey(accountId), "catalog"] });
		await client.invalidateQueries({ queryKey: [...workspaceKey(accountId), "profile"] });
	}
	const save = useMutation({
		mutationFn: ({ body, image, signal }) => providerCatalog.saveImage(type, id, image, body, signal),
		onSuccess: async () => {
			setEditor(null);
			setNotice("Listing image saved.");
			await refresh();
		},
		onError: (error) => {
			if (error.status === 409) void refresh();
		},
	});
	const deletion = useMutation({
		mutationFn: (image) => providerCatalog.removeImage(type, id, image),
		onSuccess: async () => {
			setRemove(null);
			setNotice("Listing image removed.");
			await refresh();
		},
		onError: (error) => {
			if (error.status === 409) void refresh();
		},
	});
	const denied = useWorkspaceAccessErrors(onDenied, query.error, save.error, deletion.error);
	if (denied) return null;
	const images = query.data?.data ?? [];
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<h2>Listing images</h2>
				</CardTitle>
			</CardHeader>
			<CardContent>
				<p className="text-muted-foreground text-sm">
					{images.length} of 10 images. Add at least one for publication review.
				</p>
				{published && <p className="text-sm">Changing images can return the published listing to draft.</p>}
				{notice && (
					<p
						className="text-sm"
						role="status"
					>
						{notice}
					</p>
				)}
				{query.isPending && (
					<Skeleton
						className="h-32"
						aria-label="Loading listing images"
					/>
				)}
				{query.isError && (
					<div role="alert">
						<p>{workspaceError(query.error)}</p>
						<Button onClick={() => query.refetch()}>Retry images</Button>
					</div>
				)}
				{query.isSuccess && (
					<>
						{!images.length && (
							<p className="text-muted-foreground text-sm">
								No listing images. Add a clear image of what customers will book or receive.
							</p>
						)}
						<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
							{images.map((image) => (
								<div
									key={image.id}
									className="grid gap-2 rounded-lg border p-2"
								>
									<CatalogImage
										key={revision}
										image={image}
										type={type}
										id={id}
									/>
									<div className="flex items-center gap-2 text-xs">
										<span>Order {image.sort_order}</span>
										{image.is_cover && <Badge variant="secondary">Cover</Badge>}
									</div>
									{image.caption && <p className="text-sm">{image.caption}</p>}
									<div className="flex flex-wrap gap-2">
										<Button
											size="sm"
											variant="outline"
											onClick={() => setEditor(image)}
										>
											Edit image
										</Button>
										<Button
											size="sm"
											variant="ghost"
											onClick={() => {
												deletion.reset();
												setRemove(image);
											}}
										>
											Remove image
										</Button>
									</div>
								</div>
							))}
						</div>
						<Button
							className="self-start"
							disabled={images.length >= 10}
							onClick={() => {
								setNotice("");
								setEditor({});
							}}
						>
							Add image
						</Button>
					</>
				)}
			</CardContent>
			{editor && (
				<MediaEditor
					image={editor.id ? editor : null}
					onClose={() => setEditor(null)}
					onSave={(body, image, signal) => save.mutateAsync({ body, image, signal })}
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
						<AlertDialogTitle>Remove listing image?</AlertDialogTitle>
						<AlertDialogDescription>
							The image will be removed. Removing the last image can affect publication.
						</AlertDialogDescription>
						{deletion.isError && <p role="alert">{workspaceError(deletion.error)}</p>}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={deletion.isPending}>Cancel</AlertDialogCancel>
							<Button
								variant="destructive"
								disabled={deletion.isPending}
								onClick={() => deletion.mutate(remove.id)}
							>
								Remove image
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			)}
		</Card>
	);
}
