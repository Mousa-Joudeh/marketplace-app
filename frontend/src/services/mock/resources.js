import moment from "moment";
import { bookings, providers, upcoming } from "../admin";
import { ApiError } from "../api/client";
import { resourcePath, resources, valueAt } from "@/features/resources/resources";
import { readMockRecords, saveMockRecords } from "./storage";

const now = moment().toISOString();
const photography = {
	id: 1,
	name: "Photography",
	slug: "photography",
	parent_id: null,
	is_active: true,
	sort_order: 0,
	description: "Photography and studio production.",
};
const categories = readMockRecords("categories", [photography]);
const users = readMockRecords("users", [
	{
		id: 1,
		name: "Demo Admin",
		email: "admin@example.test",
		role: "admin",
		status: "active",
		city: "Amman",
		created_at: now,
	},
	{
		id: 2,
		name: "Lina Haddad",
		email: "lina@example.test",
		role: "customer",
		status: "active",
		city: "Amman",
		created_at: now,
	},
	...providers.map((row) => ({
		id: row.id + 2,
		name: row.display_name,
		email: "provider" + row.id + "@example.test",
		role: "provider",
		status: "active",
		city: row.city,
		created_at: row.created_at,
	})),
]);
const catalog = ["spaces", "services", "packages"];
const lists = {
	providers,
	users,
	categories,
	bookings: [...upcoming, ...bookings].map((row) => ({
		...row,
		created_at: row.created_at ?? now,
		starts_at: row.starts_at ?? now,
		ends_at: moment(row.starts_at ?? now)
			.add(2, "hours")
			.toISOString(),
		customer_id: 2,
		customer: { id: 2, name: users[1].name },
		provider_profile_id: row.provider_profile_id ?? 1,
		provider_profile: {
			id: row.provider_profile_id ?? 1,
			display_name: providers[(row.provider_profile_id ?? 1) - 1].display_name,
		},
		total_amount: "45.000",
		currency: "JOD",
	})),
	payments: [
		{
			id: 1,
			booking_id: 1,
			reference: "PAY-1028",
			method: "cliq",
			status: "paid",
			transaction_type: "charge",
			amount: "45.000",
			currency: "JOD",
			paid_at: now,
			created_at: now,
			booking: { id: 1, reference: "BK-1028" },
		},
	],
	reviews: [
		{
			id: 1,
			booking_id: 3,
			title: "Great studio experience",
			rating: 5,
			status: "published",
			is_anonymous: false,
			created_at: now,
			booking: { id: 3, reference: "BK-1026" },
		},
	],
};
const titles = ["Daylight photography studio", "Editorial photography", "Four short-form videos"];
catalog.forEach((type, index) => {
	lists[type] = [
		{
			id: 1,
			title: titles[index],
			slug: titles[index].toLowerCase().replaceAll(" ", "-"),
			status: "draft",
			created_at: now,
			provider_profile_id: 1,
			category_id: 1,
			provider_profile: { id: 1, display_name: providers[0].display_name },
			category: { id: 1, name: photography.name, slug: photography.slug },
			...(type === "spaces" ? { hourly_rate: "45.000" } : { price: "90.000" }),
			...(type === "services" ? { pricing_unit: "session" } : {}),
		},
	];
});
for (const type of [...catalog, "reviews"]) lists[type] = readMockRecords(type, lists[type]);

function currentRow(type, row) {
	if (!catalog.includes(type)) return row;
	const { id, name, slug } = find("categories", row.category_id);
	return { ...row, category: { id, name, slug } };
}

const amman = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" });

export function list(type, params) {
	const { search = "", page = 1 } = params;
	const fields = resources[type].searchFields ?? ["title", "slug"];
	const status = params.status ?? (type === "providers" ? "pending" : "");
	const rows = lists[type]
		.filter((row) => {
			if (
				search &&
				!fields.some((key) =>
					String(valueAt(row, key) ?? "")
						.toLowerCase()
						.includes(search.toLowerCase()),
				)
			)
				return false;
			const rowStatus = row.approval_status ?? row.status ?? (row.is_active ? "active" : "inactive");
			if (status && status !== "all" && rowStatus !== status) return false;
			return Object.entries(params).every(([key, value]) => {
				if (!value || ["search", "page", "status"].includes(key)) return true;
				if (key === "account_status") return users.find((user) => user.id === row.id + 2)?.status === value;
				if (key === "provider_id") return String(row.provider_profile_id) === value;
				if (key === "parent_id" && value === "root") return row.parent_id == null;
				if (key === "date_from") return amman.format(new Date(row.starts_at)) >= value;
				if (key === "date_to") return amman.format(new Date(row.starts_at)) <= value;
				return String(row[key]) === value;
			});
		})
		.sort((a, b) =>
			type === "categories"
				? a.sort_order - b.sort_order || a.id - b.id
				: b.created_at.localeCompare(a.created_at) || b.id - a.id,
		);
	const current = Number(page);
	const last = Math.max(1, Math.ceil(rows.length / 15));
	const start = (current - 1) * 15;
	const data = rows.slice(start, start + 15);
	const path = resourcePath(type);
	const url = (number) => path + "?" + new URLSearchParams({ ...params, page: number });
	const prev = current > 1 ? url(current - 1) : null;
	const next = current < last ? url(current + 1) : null;
	return {
		data: structuredClone(data.map((row) => currentRow(type, row))),
		current_page: current,
		last_page: last,
		per_page: 15,
		total: rows.length,
		from: data.length ? start + 1 : null,
		to: data.length ? start + data.length : null,
		first_page_url: url(1),
		last_page_url: url(last),
		prev_page_url: prev,
		next_page_url: next,
		path,
		links: [
			{ url: prev, label: "&laquo; Previous", active: false },
			...Array.from({ length: last }, (_, index) => ({
				url: url(index + 1),
				label: String(index + 1),
				active: current === index + 1,
			})),
			{ url: next, label: "Next &raquo;", active: false },
		],
	};
}

function find(type, id) {
	const row = lists[type].find((item) => item.id === Number(id));
	if (!row) throw new ApiError(404, "Record not found.");
	return row;
}

export function detail(type, id) {
	const row = currentRow(type, find(type, id));
	const extras = {
		providers: () => ({
			slug: row.display_name.toLowerCase().replaceAll(" ", "-"),
			district: null,
			public_address: null,
			tagline: null,
			bio: null,
			logo_path: null,
			cover_path: null,
			instagram_url: null,
		}),
		categories: () => ({
			parent: categories.find((category) => category.id === row.parent_id) ?? null,
			icon_key: null,
			cover_image_path: null,
			created_at: now,
			updated_at: now,
		}),
		users: () => ({
			email_verified_at: now,
			provider_profile:
				row.role === "provider"
					? { id: row.id - 2, approval_status: find("providers", row.id - 2).approval_status }
					: null,
		}),
		bookings: () => ({
			items: [],
			payments: lists.payments.filter((payment) => payment.booking_id === row.id),
			subtotal_amount: row.total_amount,
			discount_amount: "0.000",
		}),
		payments: () => ({ parent_payment_id: null, processed_at: now, updated_at: now, parent_payment: null }),
		reviews: () => ({
			comment: "The session ran smoothly.",
			review_media: [],
			provider_reply: null,
			moderated_at: null,
		}),
	};
	return {
		data: structuredClone({ ...(extras[type]?.() ?? { description: null, images: [], updated_at: now }), ...row }),
	};
}

function conflict(message) {
	throw new ApiError(409, message);
}

export function mutate(type, id, method, body) {
	const row = id == null ? null : find(type, id);
	if (type === "categories") {
		const linked = () =>
			categories.some((category) => category.parent_id === row.id) ||
			catalog.some((key) => lists[key].some((item) => item.category_id === row.id));
		if (method === "DELETE") {
			if (linked()) conflict("This category has linked records.");
			categories.splice(categories.indexOf(row), 1);
			saveMockRecords(type, categories);
			return null;
		}
		for (const field of ["name", "slug"]) {
			if (categories.some((category) => category !== row && category[field] === body[field])) {
				throw new ApiError(422, "Check the category fields.", { [field]: ["This value is already in use."] });
			}
		}
		if (row && body.is_active === false && row.is_active && linked()) conflict("This category has linked records.");
		if (body.parent_id != null) {
			const parent = categories.find((category) => category.id === body.parent_id);
			if (
				!parent?.is_active ||
				parent.parent_id != null ||
				parent === row ||
				categories.some((category) => row && category.parent_id === row.id)
			) {
				throw new ApiError(422, "Invalid parent category.", {
					parent_id: ["Choose an active top-level category."],
				});
			}
		}
		if (row) Object.assign(row, body);
		else categories.push({ id: Math.max(0, ...categories.map((category) => category.id)) + 1, ...body });
		saveMockRecords(type, categories);
		return detail(type, row?.id ?? categories.at(-1).id);
	}
	const field = type === "providers" ? "approval_status" : "status";
	if (type === "providers" && row[field] !== "pending") conflict("Only pending providers can be reviewed.");
	if (type === "users" && row.role === "admin") conflict("Administrator accounts cannot be changed here.");
	if (row[field] === body.status) conflict("The record already has this status.");
	if (catalog.includes(type)) {
		const permitted = { draft: ["published"], hidden: ["published"], published: ["hidden"] };
		if (!permitted[row.status]?.includes(body.status)) conflict("This listing status change is unavailable.");
	}
	if (catalog.includes(type) && body.status === "published") {
		const provider = find("providers", row.provider_profile_id);
		if (
			provider.approval_status !== "approved" ||
			find("users", provider.id + 2).status !== "active" ||
			!find("categories", row.category_id).is_active
		) {
			conflict("Publishing requires an approved provider, an active account and an active category.");
		}
	}
	row[field] = body.status;
	if (type === "reviews")
		Object.assign(row, {
			moderation_reason: body.reason,
			moderated_by_user_id: 1,
			moderated_at: moment().toISOString(),
		});
	saveMockRecords(type, lists[type]);
	return {
		data: {
			id: row.id,
			[field]: row[field],
			...(type === "reviews"
				? {
						moderation_reason: row.moderation_reason,
						moderated_by_user_id: row.moderated_by_user_id,
						moderated_at: row.moderated_at,
					}
				: {}),
		},
	};
}
