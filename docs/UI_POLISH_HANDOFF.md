# SeatRelist UI Polish Handoff

This document captures the five visual and craft gaps identified during the landing page polish so the same standard can be extended consistently across the rest of the UI (`/app`, `styles.css`, `product.css`, `app.html`, and interactive views).

---

## Five Gaps to Address Across the App

### 1. Dark-mode surface calibration and primary CTA contrast
- **Current gap**: In `service/public/styles.css`, `:root[data-theme="dark"]` uses cool blue-grey surfaces (`#10121b` / `#181d2b` / `#212637`) and switches `--primary` to a pale pastel periwinkle (`#a5b8ff` with `#101d49` text), making primary actions look washed out compared to light mode.
- **Target direction**: Align dark surfaces with the crisp warm-neutral obsidian palette established on the landing page (`#0f0e0e` background, `#171616` cards, `#211f1e` muted surfaces, `rgb(255 255 255 / 0.085)` hairlines) and use a vibrant, glossy electric cobalt primary (`#3b62f6` with `#5d80ff` top highlight, `#ffffff` foreground, and specular inner highlight shadow) so primary CTAs stay crisp and jewel-like in both themes.

### 2. Visual hierarchy, materiality, and contrast rhythm
- **Current gap**: On `/app`, the `Tickets` tab has a strong focal cobalt event cover and ticket-seam checkout card, while `Gate`, `My tickets`, `Receipts`, and `Organizer` fall back to uniform flat `.desk-panel` cards with equal visual weight.
- **Target direction**: Use warm paper (`#fffaf5`) + hairline separation (`border-bottom`, spacing, typography) for routine controls and reserve elevated cards, subtle cobalt surfaces, or deep obsidian contrast panels (`#121111`) for primary focal artifacts (e.g., owned ticket passes, active EIP-712 check-in QR card, confirmed receipt summary, and organizer event health overview).

### 3. Semantic status pills, badges, and tabular numeric craft
- **Current gap**: Key state indicators (`.sale-pill`, `#ticket-state`, `#receipt-source`, waitlist states, pending operations) use understated neutral pills that blend into form surfaces, making live states harder to scan quickly.
- **Target direction**: Standardize on glossy semantic candy pills (`candy-cobalt` for active/face-value actions, `candy-green` for verified/admitted/on-sale states, `candy-amber` for waiting/expiring states, `candy-ember` for errors/cancelled states) paired with `1.65` stroke icons from `/assets/icons.svg` and tight `tabular-nums` (`Geist Mono`) formatting for prices, counts, countdowns, and block numbers.

### 4. Lifecycle timelines, loading states, and composed empty states
- **Current gap**: Multi-step on-chain feedback (`#pending-operations`, `#receipt-entries`, `#queue-status`, `#ticket-activity`) and empty/loading states (`Loading availability…`, `Connect your wallet to find your tickets.`) render as plain text lines or basic blocks.
- **Target direction**:
  - Use a clean vertical step-timeline pattern (glossy green completed nodes, active cobalt node, amber/ember fault node connected by a hairline spine) for multi-step checkout, receipt verification entries, and ticket activity history.
  - Replace plain `"Loading…"` strings with layout-matched subtle skeleton placeholders and crisp composed empty states (icon tile + clear next action).

### 5. Navigation polish, spacing cadence, and responsive ergonomics
- **Current gap**: Narrow viewports and multi-panel workspace views (`Gate`, `Receipts`, `Organizer`) have tight spacing transitions and uneven visual density across tabs.
- **Target direction**: Refine header/tab polish (consistent hover/active tactile feedback, clear active pill contrast in both themes), tighten desktop-to-mobile collapse with zero horizontal overflow at `390px`, and verify smooth focus rings and alignment across every form row and action bar.

---

## Reference Implementation Already in Repo

- Landing tokens, obsidian chapter framing, candy pills, step-timeline spine, and glossy cobalt button treatment live in `service/public/landing.css` and `service/public/index.html`.
- Additional line icons (`lock`, `refresh`, `bolt`, `coins`, `alert`) are already available in `service/public/assets/icons.svg`.

---

## Guardrails for Follow-up Changes

1. **Strict CSP (`default-src 'self'`)**: `service/src/api.ts` enforces a strict Content Security Policy. Do **not** add inline `<script>` tags or inline `style="..."` attributes (in HTML or JS); drive visual states with CSS classes and `data-*` attributes.
2. **Static asset registration**: Any newly added files under `service/public/` must be added to `staticFiles` in `service/src/api.ts`, followed by `pnpm build`.
3. **Preserve E2E test selectors and accessible names**: `service/test/browser.mjs` asserts specific element IDs (`#message`, `#pending-operations`, `#owned-tickets`, `#queue-status`, `#gate-progress`, `#gate-video`, `#permit`, `#permit-qr`, `#qr-code`, `#qr-file`, `#offline-status`, `#admin-create`, `#new-*`) and accessible button/link/label names (e.g., `Buy ticket`, `Join waitlist`, `Accept offer`, `Accept with sponsored gas`, `My tickets`, `Refresh tickets`, `Open ticket`, `List for resale`, `Sign holder permit`, `Scan QR`, `Complete check-in`, `Open organizer tools`, `Deploy event from wallet`, `Claim refund`). Keep these intact.
4. **Verification**: Visually verify both Light and Dark themes across desktop and `390px` mobile with zero console/CSP errors, and run `pnpm test` (and `pnpm test:browser` when changing `/app` markup or scripts).
