import { useState } from "react";
import { Link, useOutletContext } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/page-heading";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { IdentityField, IdentityForm } from "@/layouts/provider/provider-auth-layout";
import { providerBusiness } from "@/features/provider/business/api/provider-business.api.js";
import { useWorkspaceAccessErrors, workspaceKey } from "@/features/provider/overview/hooks/use-provider-overview.js";
import { workspaceError } from "@/features/provider/shared/provider-workspace.api.js";

const fields = [
	["display_name", "Display name", 255, true],
	["city", "City", 120, true],
	["district", "District", 120, false],
	["tagline", "Tagline", 160, false],
	["bio", "Biography", 4000, false],
];
const labels = Object.fromEntries(fields.map(([name, label]) => [name, label]));

function ProfilePreview({ accountId, slug }) {
	const query = useQuery({
		queryKey: [...workspaceKey(accountId), "public-profile", slug],
		queryFn: ({ signal }) => providerBusiness.publicProfile(slug, signal),
		gcTime: 0,
	});
	if (query.isPending)
		return (
			<Skeleton
				className="h-32"
				aria-label="Loading public preview"
			/>
		);
	if (query.isError) return <p role="alert">{workspaceError(query.error)}</p>;
	const profile = query.data.data;
	return (
		<div className="flex flex-col gap-2 rounded-lg border p-4">
			<h3 className="text-lg font-semibold">{profile.display_name}</h3>
			<p className="text-muted-foreground text-sm">
				{[profile.city, profile.district].filter(Boolean).join(", ")}
			</p>
			{profile.tagline && <p>{profile.tagline}</p>}
			{profile.bio && <p className="whitespace-pre-wrap">{profile.bio}</p>}
		</div>
	);
}

export function Component() {
	const { user, onDenied } = useOutletContext();
	const client = useQueryClient();
	const [preview, setPreview] = useState(false);
	const queryKey = [...workspaceKey(user.id), "profile"];
	const query = useQuery({ queryKey, queryFn: ({ signal }) => providerBusiness.profile(signal), gcTime: 0 });
	const save = useMutation({
		mutationFn: providerBusiness.updateProfile,
		onSuccess: (next) => {
			client.setQueryData(queryKey, next);
			void client.invalidateQueries({ queryKey: [...workspaceKey(user.id), "public-profile"] });
		},
	});
	const denied = useWorkspaceAccessErrors(onDenied, query.error, save.error);
	const data = query.data?.data;
	if (denied) return null;
	return (
		<div className="mx-auto flex max-w-screen-xl flex-col gap-6">
			<PageHeading
				title="Business Profile"
				description="Edit the profile customers see and complete your business details."
			/>
			{query.isPending && (
				<Skeleton
					className="h-72"
					aria-label="Loading business profile"
				/>
			)}
			{query.isError && (
				<div
					role="alert"
					className="grid justify-items-start gap-2"
				>
					<p>{workspaceError(query.error)}</p>
					<Button onClick={() => query.refetch()}>Retry profile</Button>
				</div>
			)}
			{data && !query.isError && (
				<div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
					<Card>
						<CardHeader>
							<CardTitle>
								<h2>Public business details</h2>
							</CardTitle>
						</CardHeader>
						<CardContent>
							<p className="text-muted-foreground text-sm">
								Keep direct contact details out of public text. Legal details are managed in Application
								status.
							</p>
							<IdentityForm
								label="Save profile"
								onSubmit={(values) =>
									save.mutateAsync(
										Object.fromEntries(fields.map(([name]) => [name, values[name].trim() || null])),
									)
								}
							>
								{fields.map(([name, label, maxLength, required]) =>
									name === "bio" ? (
										<div
											key={name}
											className="grid gap-2"
										>
											<Label htmlFor={name}>{label}</Label>
											<Textarea
												id={name}
												name={name}
												maxLength={maxLength}
												defaultValue={data[name] ?? ""}
											/>
										</div>
									) : (
										<IdentityField
											key={name}
											name={name}
											label={label}
											maxLength={maxLength}
											required={required}
											defaultValue={data[name] ?? ""}
										/>
									),
								)}
							</IdentityForm>
							{save.isSuccess && (
								<p
									role="status"
									className="text-sm"
								>
									Profile saved.
								</p>
							)}
						</CardContent>
					</Card>
					<div className="grid gap-4">
						<Card>
							<CardHeader>
								<CardTitle>
									<h2>Profile completion</h2>
								</CardTitle>
							</CardHeader>
							<CardContent>
								<p className="text-2xl font-semibold tabular-nums">{data.completion.percent}%</p>
								<progress
									aria-label="Profile completion"
									max={100}
									value={data.completion.percent}
									className="accent-primary w-full"
								/>
								<p className="text-muted-foreground text-sm">
									{data.completion.completed} of {data.completion.total} details complete
								</p>
								{data.completion.missing_fields.length > 0 && (
									<ul className="grid gap-1 text-sm">
										{data.completion.missing_fields.map((field) => (
											<li key={field}>
												<a
													className="underline"
													href={"#" + field}
												>
													Add {labels[field] ?? field}
												</a>
											</li>
										))}
									</ul>
								)}
							</CardContent>
						</Card>
						<Card>
							<CardHeader>
								<CardTitle>
									<h2>Published categories</h2>
								</CardTitle>
							</CardHeader>
							<CardContent>
								<div className="flex flex-wrap gap-1.5">
									{data.categories.map(({ id, name }) => (
										<Badge
											key={id}
											variant="secondary"
										>
											{name}
										</Badge>
									))}
								</div>
								{!data.categories.length && (
									<p className="text-muted-foreground text-sm">
										Categories appear here after your listings are published.
									</p>
								)}
								{data.categories_has_more && (
									<p className="text-muted-foreground text-xs">Showing the first 50 categories.</p>
								)}
								<Link
									className={buttonVariants({ variant: "outline" })}
									to="/provider/portfolio"
								>
									Manage portfolio
								</Link>
								<Button
									variant="outline"
									onClick={() => setPreview(!preview)}
								>
									{preview ? "Hide public preview" : "View public preview"}
								</Button>
								{preview && (
									<ProfilePreview
										accountId={user.id}
										slug={data.slug}
									/>
								)}
							</CardContent>
						</Card>
					</div>
				</div>
			)}
		</div>
	);
}
