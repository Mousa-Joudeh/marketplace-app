# Marketplace design system

The approved identity uses Royal Blue, Zinc, and Inter with a creative visual direction, balanced density, moderate corner rounding, and System as the default theme. Apply these standards across Admin, Provider, Customer, and authentication views. [ARCHITECTURE.md](ARCHITECTURE.md) defines technical ownership and [AGENTS.md](AGENTS.md) governs delivery and review.

## Visual direction and layout

| Experience     | Visual expression                                             | Layout priorities                                                                                     |
| -------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Admin          | Creative and restrained                                       | A clear operational shell, scannable navigation and tables, and prominent exceptions and next actions |
| Provider       | Professional and productive                                   | Space for ongoing work, clear progress and status, and direct access to frequent actions              |
| Customer       | Premium, expressive, and photography-driven where appropriate | Browse, compare, and transact with visible pricing, availability, and next steps when supported       |
| Authentication | Focused and consistent with the role experience               | A clear heading, labeled form, visible recovery path when supported, and legible feedback             |

Use typography, alignment, spacing, and selective color to establish hierarchy. Use a consistent content grid. Make an overview lead with the most important information and actions. Give management views a heading, relevant filters, results, and predictable navigation. Put essential context and actions first on a detail page. Group longer forms by task and keep recovery close to the affected controls.

Design for narrow screens first. Collapse navigation into an accessible disclosure or drawer when the shell needs the space. Stack cards and form groups as content dictates. Keep table labels and essential actions available when horizontal scrolling is needed. Check narrow, intermediate, and wide widths, zoom, and touch and keyboard operation. Choose layout changes at content breakpoints and use Tailwind breakpoints consistently.

## Token system

Use primitives for raw values, semantic tokens for roles, and component tokens for reusable component-specific needs. Define theme values centrally through CSS variables and map Tailwind and shadcn utilities to them. Prefer shared semantic tokens in feature code. Pair foreground and background tokens where their interaction matters.

| Layer              | Standard                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Primitives         | Royal Blue `#2563EB`, Zinc neutrals, Inter, a 4 px spacing grid, and a moderate radius scale                                     |
| Semantic surfaces  | Background, foreground, card, popover, muted, secondary, accent, border, and input                                               |
| Actions and focus  | Primary and primary foreground, hover and pressed states, destructive and destructive foreground, and focus ring                 |
| Feedback           | Success, warning, error, info, and neutral treatments with distinct text and surface roles                                       |
| Component bindings | Button variants, field border and focus, sidebar surface and selection, and chart series where shared semantics are insufficient |

Use Royal Blue as the brand primitive and default basis for primary actions and selection. Zinc provides neutral surfaces, borders, and text. Derive light and dark semantic values independently as needed for legibility. A brand value can stay fixed while the interactive or text token changes by theme.

The following values are implementation candidates for a first token review. Exact semantic colors, contrast pairings, and browser rendering are pending verification in light, dark, and relevant interaction states. The existing stylesheet uses orange primary and sidebar accents, so it is a baseline for the transition.

The Primary Brand Color must remain configurable through centralized Design Tokens. Changing the brand color must not require modifying individual components, pages, layouts, or business logic. All dependent tokens must be reviewed for visual consistency and accessibility.

| Token family | Starting candidates                                                                                                                                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typography   | Inter with system sans-serif fallback. Use 14–16 px body text, smaller supporting labels where legible, and 20–32 px headings by hierarchy. Start with weights 400, 500, 600, and 700 and a 1.5 body line height. Use tabular numerals for comparable values. |
| Spacing      | 4, 8, 12, 16, 24, 32, and 48 px for predictable control, group, and section spacing. Balance scanability with useful data density.                                                                                                                            |
| Radius       | 6 px for small elements, 8 px for controls, and 12 px for cards or overlays. Reserve full rounding for elements such as status pills and avatars.                                                                                                             |
| Elevation    | Use surface and border differences for everyday structure. Apply subtle shadows to floating layers and overlays where they help mark elevation.                                                                                                               |
| Motion       | Start with about 150 ms for brief feedback and 200–250 ms for overlays or layout transitions. Validate timing and reduced-motion behavior in the rendered UI.                                                                                                 |

## Components and interaction

| Pattern                    | Standard                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Buttons                    | Use primary for the main action in a group. Use secondary, outline, ghost, or destructive variants according to intent. Keep sizing and icon spacing aligned with inputs. Include hover, pressed, focus, disabled, and pending states and preserve the label while work is pending. Give icon-only buttons an accessible name. |
| Forms                      | Use persistent labels, relevant help, appropriate input attributes, and clear required conventions. Show inline errors tied to fields and a form-level error when needed. Preserve entries after recoverable failures and guide keyboard focus to actionable feedback.                                                         |
| Tables                     | Align comparable values, use accessible headers and sort indicators, and show result counts, filters, and pagination as supported by the API. Keep filter state legible, provide a way to clear it, and use consistent row actions. Check overflow at narrow widths.                                                           |
| Cards and KPIs             | Give each card a clear subject. Show the value with its unit, period, and comparison context where available. Use verified metric definitions and align drill-downs with the records counted.                                                                                                                                  |
| Status                     | Use consistent labels and semantic colors. Pair color with text and, where helpful, an icon. Use the same treatment for the same status across views.                                                                                                                                                                          |
| Dialogs, sheets, and menus | Use a dialog for focused tasks or consequential confirmations and a sheet for supplementary detail when helpful. Label overlays, handle Escape appropriately, contain focus in modals, and return focus on close. Keep cancel and confirm actions clear.                                                                       |
| Feedback                   | Use reserved space or skeletons for loading, distinct empty views for no data and no matches, actionable recovery for errors, and concise success feedback. Use persistent inline feedback when the user must act on it.                                                                                                       |
| Icons                      | Use Lucide with consistent size and stroke. Name interactive icons and hide decorative ones from the accessibility tree. Core actions should remain understandable with visible text where the layout permits.                                                                                                                 |
| Charts                     | Use labeled series, units, periods, readable axes, and consistent colors across views. Distinguish series with labels, markers, or patterns where needed. Provide a text summary or accessible data view for meaningful information and show loading, empty, and failure states.                                               |

## Theme and motion

Offer Light, Dark, and System. System follows the device and updates when the setting changes. An explicit choice persists and takes precedence until changed. Keep established preference identifiers and values compatible during migration, including supported density, sidebar, contrast, and motion preferences.

Use CSS for routine feedback and transitions. Use GSAP only when an approved interaction needs sequencing that CSS cannot adequately provide. Respect device and in-app reduced-motion settings. Preserve the meaning of feedback when motion is reduced.

## Accessibility and governance

Target WCAG 2.2 AA. Check text contrast at 4.5:1 for regular text and 3:1 for large text, and 3:1 for applicable control boundaries and meaningful graphics. Check foreground and background combinations after rendering, including overlays, chart states, muted text, and focus indicators in both themes. Contrast verification is pending. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

Use semantic landmarks, logical headings, accessible names, visible and unobscured focus, and predictable keyboard order. Check keyboard navigation, focus restoration, zoom and reflow, and accessible target size. Announce important changes when users of assistive technology would otherwise miss them.

Reuse shadcn primitives and approved variants when they support the interaction. Extend the token system or component variants when a recurring need is established. Follow the scope and review process in [AGENTS.md](AGENTS.md#references-and-approval) for changes to shared standards.
