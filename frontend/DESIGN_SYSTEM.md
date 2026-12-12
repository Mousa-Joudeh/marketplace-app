# Marketplace design system

The approved identity uses Vibrant Red, Zinc, and Inter with a creative visual direction, balanced density, moderate corner rounding, and System as the default theme. Apply these standards across Admin, Provider, Customer, and authentication views. [ARCHITECTURE.md](ARCHITECTURE.md) defines technical ownership and [AGENTS.md](AGENTS.md) governs delivery and review.

## Visual direction and layout

| Experience     | Visual expression                                             | Layout priorities                                                                                     |
| -------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Admin          | Creative and restrained                                       | A clear operational shell, scannable navigation and tables, and prominent exceptions and next actions |
| Provider       | Professional and productive                                   | Space for ongoing work, clear progress and status, and direct access to frequent actions              |
| Customer       | Premium, expressive, and photography-driven where appropriate | Browse, compare, and transact with visible pricing, availability, and next steps when supported       |
| Authentication | Focused and consistent with the role experience               | A clear heading, labeled form, visible recovery path when supported, and legible feedback             |

Use typography, alignment, spacing, and selective color to establish hierarchy. Use a consistent content grid. Make an overview lead with the most important information and actions. Give management views a heading, relevant filters, results, and predictable navigation. Put essential context and actions first on a detail page. Group longer forms by task and keep recovery close to the affected controls.

Design for narrow screens first. Collapse navigation into an accessible disclosure or drawer when the shell needs the space. Stack cards and form groups as content dictates. Keep table labels and essential actions available when horizontal scrolling is needed. Check narrow, intermediate, and wide widths, zoom, and touch and keyboard operation. Choose layout changes at content breakpoints and use Tailwind breakpoints consistently.

Use a full-height 45/55 split for Admin authentication on desktop and tablet. Place the Marketplace identity at the upper left and center an unframed form up to 400 px wide. Use 40 px fields with 10 px corners, leading icons, and a labeled password toggle. Inset the showcase by 8 px and use an 8 px radius. Show a flat, straight-on capture of the Admin Overview with demo data over the red-glass backdrop. Hide the showcase on mobile. Use the same layout for two-factor verification and recovery codes.

Admin sign-in opens at `/admin/auth/sign-in`. Place **Forgot password?** directly below the password field and before **Remember me**. The separate verification page at `/admin/auth/mfa` supports verification and recovery codes. Sign-in, MFA, and password recovery share the auth layout. The protected Admin profile opens at `/admin/profile`.

## Token system

Use primitives for raw values, semantic tokens for roles, and component tokens for reusable component-specific needs. Define theme values centrally through CSS variables and map Tailwind and shadcn utilities to them. Prefer shared semantic tokens in feature code. Pair foreground and background tokens where their interaction matters.

| Layer              | Standard                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Primitives         | Vibrant Red `#FF3B30`, Zinc neutrals, Inter, a 4 px spacing grid, and a moderate radius scale                                    |
| Semantic surfaces  | Background, foreground, card, popover, muted, secondary, accent, border, and input                                               |
| Actions and focus  | Primary action fill and foreground, hover and pressed states, contextual brand text, destructive feedback, and focus ring        |
| Feedback           | Success, warning, error, info, and neutral treatments with distinct text and surface roles                                       |
| Component bindings | Button variants, field border and focus, sidebar surface and selection, and chart series where shared semantics are insufficient |

Use Vibrant Red as the brand primitive and pair the primary action fill with Zinc 950 text. Derive theme-specific text, selection, focus, sidebar, and chart colors from the brand primitive where appropriate. Preserve a separate rose treatment for destructive actions and error feedback. Use clear labels or supporting text to communicate destructive intent.

Use the following values as starting points for component sizing. Verify semantic color pairings and interaction states in the rendered interface in both themes.

The Primary Brand Color must remain configurable through centralized Design Tokens. Changing the brand color must not require modifying individual components, pages, layouts, or business logic. All dependent tokens must be reviewed for visual consistency and accessibility.

| Token family | Starting candidates                                                                                                                                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typography   | Inter with system sans-serif fallback. Use 14–16 px body text, smaller supporting labels where legible, and 20–32 px headings by hierarchy. Start with weights 400, 500, 600, and 700 and a 1.5 body line height. Use tabular numerals for comparable values. |
| Spacing      | 4, 8, 12, 16, 24, 32, and 48 px for predictable control, group, and section spacing. Balance scanability with useful data density.                                                                                                                            |
| Radius       | 6 px for small elements, 8 px for controls, and 12 px for cards or overlays. Reserve full rounding for elements such as status pills and avatars.                                                                                                             |
| Elevation    | Use surface and border differences for everyday structure. Apply subtle shadows to floating layers and overlays where they help mark elevation.                                                                                                               |
| Motion       | Start with about 150 ms for brief feedback and 200–250 ms for overlays or layout transitions. Validate timing and reduced-motion behavior in the rendered UI.                                                                                                 |

## Components and interaction

| Pattern                    | Standard                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buttons                    | Use primary for the main action in a group. Use the opt-in `primary-gradient` variant for an emphasized primary action that calls for the brand gradient. It pairs a vertical coral-to-red fill and red border with Zinc 950 text. Use secondary, outline, ghost, or destructive variants according to intent. Keep sizing and icon spacing aligned with inputs. Include hover, pressed, focus, disabled, and pending states and preserve the label while work is pending. Give icon-only buttons an accessible name. |
| Forms                      | Use persistent labels, relevant help, appropriate input attributes, and clear required conventions. Show inline errors tied to fields and a form-level error when needed. Preserve entries after recoverable failures and guide keyboard focus to actionable feedback.                                                                                                                                                                                                                                                |
| Tables                     | Align comparable values, use accessible headers and sort indicators, and show result counts, filters, and pagination as supported by the API. Keep filter state legible, provide a way to clear it, and use consistent row actions. Check overflow at narrow widths.                                                                                                                                                                                                                                                  |
| Cards and KPIs             | Give each card a clear subject. Show the value with its unit, period, and comparison context where available. Use verified metric definitions and align drill-downs with the records counted.                                                                                                                                                                                                                                                                                                                         |
| Status                     | Use consistent labels and semantic colors. Pair color with text and, where helpful, an icon. Use the same treatment for the same status across views.                                                                                                                                                                                                                                                                                                                                                                 |
| Dialogs, sheets, and menus | Use a dialog for focused tasks or consequential confirmations and a sheet for supplementary detail when helpful. Label overlays, handle Escape appropriately, contain focus in modals, and return focus on close. Keep cancel and confirm actions clear.                                                                                                                                                                                                                                                              |
| Feedback                   | Use reserved space or skeletons for loading, distinct empty views for no data and no matches, actionable recovery for errors, and concise success feedback. Use persistent inline feedback when the user must act on it.                                                                                                                                                                                                                                                                                              |
| Icons                      | Use Hugeicons in Admin authentication and the application shell. Use Lucide elsewhere. Keep size and stroke consistent. Name interactive icons and hide decorative ones from the accessibility tree.                                                                                                                                                                                                                                                                                                                  |
| Charts                     | Use labeled series, units, periods, readable axes, and consistent colors across views. Distinguish series with labels, markers, or patterns where needed. Provide a text summary or accessible data view for meaningful information and show loading, empty, and failure states.                                                                                                                                                                                                                                      |

## Theme and motion

Offer Light, Dark, and System. System follows the device and updates when the setting changes. An explicit choice persists and takes precedence until changed. Keep established preference identifiers and values compatible during migration, including supported density, sidebar, contrast, and motion preferences.

The header theme button cycles System, Dark, and Light. Its icon and accessible label reflect the current mode, and its accessible description announces the next mode. Theme changes synchronize with Appearance Preferences.

Open the Admin account menu beneath the avatar, aligned to its end edge. Use a 280 px menu with an 8 px radius and dividers between identity, account links, theme, and sign-out. Use the authenticated name and initials. Show email when supplied by the session. Offer Profile and Settings, followed by a Light, Dark, and System segmented radio group that applies changes without dismissing the menu. Show sign-out progress and allow retry after failure.

Open Appearance Preferences from the Admin header in a right-side sheet. Use 480 px on desktop and full width on mobile. Keep the heading and close button above the scrolling controls. Organize the controls under Appearance, Accessibility, and Sidebar Preferences. Use radio cards for theme and sidebar choices, and switches for Compact Layout, Reduce Motion, and High Contrast.

Apply and save choices immediately in browser storage. Keep the brand color in the Design System. Compact Layout reduces page and card padding, table row spacing, and form gaps while preserving typography and control sizes. High Contrast strengthens the semantic border, focus, and secondary text colors. Both normal and high-contrast modes must meet the relevant contrast requirements.

The desktop sidebar has three saved modes. Expanded is 256 px and places the sidebar control beside the brand. Icon only is 64 px and gives each navigation link a tooltip. Collapsed is 0 px and removes the sidebar links from keyboard navigation. Icon only and Collapsed place the control in the header immediately before the breadcrumb. Show one desktop control at a time. Keep the mobile drawer independent.

Use a flat sidebar with an independently scrolling navigation region. Pair a soft red active-row fill with a foreground that meets the contrast target in each theme. Keep breadcrumbs on the left. Order header tools as Global Search, Ask AI, Theme, Appearance Preferences, Notifications, then Admin account. Use an outlined search trigger with a leading icon and `Ctrl+K` or `⌘K` keycaps when space permits. Use initials from the signed-in Admin's name for the account avatar.

Open the Admin command palette in the upper center, up to 680 px wide and 75 viewport-height units tall. Keep the input, filters, and shortcut footer fixed around a scrolling results list. Use a subtle neutral fill for the active row, resource icons and supported secondary information, and consistent grouping for actions, pages, and records. Keep input focus during keyboard navigation and respect high contrast and reduced motion.

A click, Enter, or Space temporarily switches Expanded to Icon only and switches either other mode to Expanded. The preference cards show the saved default. A 500 ms hold or Arrow Down opens **Sidebar control**. The menu lists **Expanded**, **Collapsed**, and **Icon only** in that order and marks the visible mode. Selecting an item applies and saves that mode immediately, closes the menu, and returns focus to the visible control. Use the menu's arrow-key navigation and Escape behavior. A completed hold suppresses the following click, and pointer cancellation clears the pending hold.

Use Motion for React to transition the desktop sidebar width and content offset together. Apply changes immediately when the system or in-app reduced-motion setting is enabled.

The Ask AI link uses a thin moving gradient border and a red-to-coral fill derived from the brand token. Pair the fill with Zinc 950 text and the Hugeicons sparkle. Keep the standard header control size, provide a visible focus outline, and check text contrast against every fill stop in Light and Dark. Use CSS for continuous gradient motion and Motion for React for the brief hover sparkle and pressed scale. Keep the gradient and focus indicator visible when either reduced-motion preference disables animation.

Use CSS for routine hover and focus transitions. Use Motion for React for the Admin authentication entrance, with a duration in the 150–300 ms range. Use GSAP only when an approved interaction needs sequencing that CSS cannot adequately provide. Skip the entrance when either the device or in-app reduced-motion setting is enabled.

## Accessibility and governance

Target WCAG 2.2 AA. Check text contrast at 4.5:1 for regular text and 3:1 for large text, and 3:1 for applicable control boundaries and meaningful graphics. Check foreground and background combinations after rendering, including overlays, chart states, muted text, and focus indicators in both themes. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

Use semantic landmarks, logical headings, accessible names, visible and unobscured focus, and predictable keyboard order. Check keyboard navigation, focus restoration, zoom and reflow, and accessible target size. Announce important changes when users of assistive technology would otherwise miss them.

Reuse shadcn primitives and approved variants when they support the interaction. Extend the token system or component variants when a recurring need is established. Follow the scope and review process in [AGENTS.md](AGENTS.md#references-and-approval) for changes to shared standards.

## Customer action buttons

Use CustomerButton for every Customer primary and secondary CTA. Supply a Lucide icon when needed, mark directional icons explicitly, and name icon-only actions. Use native submit buttons for forms and links for navigation. Keep one accessible label. Use Capture tokens and the shared 350ms rolling text and icon transition, with reduced-motion support. Keep selection, playback, favorites, menus and dialog controls semantically appropriate. Document technical or design exceptions before introducing standalone CTA styling.
