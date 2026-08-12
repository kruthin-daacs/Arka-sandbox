# Arka

Decision intelligence for operators — Atlas, an Operating Surface, and threads for
reading what moved and what needs you.

Ported from the single-file prototype export kept in the repo as visual reference —
`Vedha Revenue loop.html`. Nothing builds from it; it is the design of record, and the
app is the port. (The prototype calls the product Vedha; the app calls it Arka.)

```bash
npm install
cp .env.example .env.local     # then fill in your Supabase credentials
npm run dev                    # http://localhost:3000
```

Without credentials the auth screens render a setup notice explaining what to add,
rather than failing with a stack trace.

### Local testing without auth

Most of the app is Atlas, the surfaces and the threads — none of which care who you
are. To work on those without a sign-in step, put this in `.env.local`:

```
NEXT_PUBLIC_DEV_NO_AUTH=1
```

`npm run dev` then renders every authed route against a stub session. No Supabase
project is needed at all, and the account menu says so instead of offering a Sign out
that would strand you on a `/login` with nothing behind it.

**It cannot follow you to a deployment.** `lib/auth/devBypass.ts` gates the flag on
`NODE_ENV` as well, which Next sets to `production` for both `next build` and
`next start` — so the flag is inert in any built output, including a local production
build. The domain rule is untouched: this skips the check rather than widening it.

Two things it does not fake, because the URL already covers them: the first-run arc
(`/atlas?welcome=1`) and the design-review overlay (`?annotations=1`).

Unset the flag to exercise real sign-in. If Google sign-in then bounces you to a
deployed URL instead of back to localhost, that is Supabase, not this app — both
`GoogleButton` and `/auth/callback` derive the origin from the request. Add
`http://localhost:3000/auth/callback` to **Authentication → URL Configuration →
Redirect URLs**; Supabase falls back to the project's Site URL for any `redirect_to`
that is not on that allow-list.

## Screens

| Route | Screen |
| --- | --- |
| `/login` | Email + password, or Continue with Google. |
| `/register` | Create an account, or Continue with Google. |
| `/atlas` | The whole business, top to bottom, in four altitude bands. |
| `/surface` | Live operating surface for one workflow, plus Model view. |
| `/threads/review` | A closed reading of what changed, read outside-in. |
| `/threads/focus` | One slice's share of the whole book. |

### Two workflows

Atlas draws every node but only two are walkable, and they are deliberately different
shapes — enough to prove the screens are a frame rather than one hard-coded report:

| | Revenue engine | Activation |
| --- | --- | --- |
| Altitude · cadence | Company · monthly | Functional · weekly |
| Surface states | recurring revenue vs ARR, guardrails, the movement bridge, today's worklist | activation rate vs target, the funnel by motion, stuck accounts |
| Review reads | how net-new changed vs July, worst mover hoisted with contributors | which funnel step moved, on which track |
| Model view | written up | deferred (the button is hidden) |

Which one a screen is reading rides on the URL as `?w=activation`; Revenue is the
default, so its URLs stay bare. This is the same call as promoting `view` to routes —
a surface for Activation and a surface for Revenue are two places, and both should
survive a refresh, the back button and a pasted link. `lib/store.tsx` reads the param;
`deriveWorkflowChrome()` in `lib/derive.ts` is the single place the wording that differs
between them is written down (crumb, period, review title).

A **Focus** thread is always a slice of the Revenue book, so opening one from either
review lands on `/threads/focus` with no workflow param.

Signing in lands you on the Surface. A **newly created account** lands on Atlas with the
first-run teaching header and the one-time first-thread guide — the arc the prototype
faked with its "enter as" toggle, now driven by whether the account actually has
history. For Google sign-in that is decided in `/auth/callback` by comparing
`created_at` against `last_sign_in_at`.

Append `?annotations=1` to any URL for the design-review overlay: the black meta strip
with state labels and demo jumps, plus the family/owner/status row on Atlas cards. The
prototype shipped this off by default and so does this app — it is not product chrome.
The strip carries five demo toggles: `selected`, `promoted`, `act`, `steady`, `empty`.

### Resting and transitional states

| State | How to see it | What changes |
| --- | --- | --- |
| **All steady** | `steady` toggle | Lead insight is replaced by a green "Nothing needs you this month" card; "What's moving" collapses to a single no-movement line; the worklist shows "Nothing needs you today"; the count badge is hidden. |
| **No threads** | `empty` toggle, or genuinely having none saved | The threads panel shows a dashed "No threads yet" card with a ＋ New thread button. |
| **Building** | Open any thread | A spinner + shimmer skeleton row labelled "Building…" is appended while the thread's rows stagger in. |
| **Already have one** | Start a Review of Revenue for this month | The plan carries a dashed banner — **Open it** runs the thread you already have, **Build a new one** dismisses the banner and leaves the plan standing. |

## The build plan

Starting a thread does not run it. `＋ New` (or a lead-insight button, or the first-run
guide) opens the plan: Arka narrates the recipe beat by beat, then settles into the
editable object. The plan **is** the build order, so the beats are numbered by position
and reorderable — ↑ / ↓ move one, × drops it, `＋ add a beat` offers the ones this
workflow affords but the recipe left out. Each beat states what it reads, what it
builds, and which atom it renders, so nothing about the output is a surprise.

Below the beats sit the scope chips (period, audience — editing one re-plans) and the
model scope, collapsed by default: which metrics, slices and things the beats draw on,
and which are available to add. `Confirm & run →` builds the thread, drops it at the top
of Your threads and toasts.

Recipes live in `mock/threads.json` under `planBeats`, keyed `kind:workflow`
(`review:revenue`, `review:activation`, `focus:revenue`) with `addableBeats` keyed by
workflow. `planBeatsFor()` falls back `kind:workflow` → `kind:revenue` →
`review:revenue`, so a new workflow renders something sane before its recipe is written.

## Layout

```
middleware.ts           session refresh + server-side route protection
app/                    routes; (app)/ is the authed group that shares the chrome
app/(app)/layout.tsx    auth + domain backstop, and where AppProvider mounts
app/auth/               OAuth callback + sign-out route handlers
lib/supabase/           browser + server clients, env + configured guard
lib/auth/devBypass.ts   the local auth-off flag, and why it cannot ship
tools/restore-comments.py  re-applies source comments this environment strips
components/auth/        login, register, Google button, setup notice
components/             AppShell (chrome + overlays) and one file per screen
components/MovementBridge.tsx  the reconciling bar chart, shared surface/review
components/FunnelTracks.tsx    the funnel by motion, level lens or delta lens
lib/data.ts             the only module that reads mock/*.json
lib/derive.ts           presentation logic (colours, ordering, geometry, reveal state)
lib/tokens.ts           semantic colour tokens -> var(--x) references
lib/store.tsx           app state + every handler, in one context
lib/css.ts              CSS-text -> style-object helper
app/globals.css         the palette (:root), base rules, keyframes
mock/*.json             all content, grouped by screen or workflow
```

`AppProvider` sits on the authed group rather than the root layout: it reads the URL
(including `?w=`), and the auth pages neither use the store nor should be pushed out of
static rendering by it.

### State lives in three places

Navigation is the URL — `view` and `workflow` were both state fields in the prototype,
and promoting them to a route plus a query param is what makes back/forward, deep links
and shareable threads work. Everything
ephemeral (open menus, toasts, the reveal counter, the in-flight build plan) lives in
the `lib/store.tsx` context. **Auth is a Supabase session cookie**, refreshed by
`middleware.ts` and read server-side — the store holds no auth state at all.

### Styling

The prototype carried ~440 inline `style="a:b;c:d"` attributes. Rather than hand-convert
each one into a JSX object — where a visual port silently drifts — `lib/css.ts` parses
the original CSS text and caches the result:

```tsx
<div style={s`display:flex;background:var(--surface)`} />
```

Global rules, the `.num` figure face and all ten keyframes are in `app/globals.css`.
Fonts (Figtree, IBM Plex Mono) are self-hosted by `next/font`, replacing the 17 woff2
files the prototype embedded by hand.

### Palette — "Ink & Slate"

Defined once, as custom properties in the `:root` block at the top of
`app/globals.css`. **No component, and no JSON file, contains a hex value.** To retune
the product's colour, edit that block.

Two rules hold the palette together:

1. **One accent hue.** The prototype ran six competing accents — blue, magenta, red,
   green, amber and indigo — which is the main reason it read as generic. Magenta
   (threads, plan overlay, deepen panel) and indigo (model context) both collapse into
   `--accent`.
2. **Colour carries data meaning only.** `--pos` / `--caution` / `--neg` are reserved
   for what the numbers are doing. Everything structural is neutral, so a red or green
   on screen always means something.

Presentation that used to be hardcoded now resolves through `lib/tokens.ts`:
`SEV_STYLE` (severity), `TONE` (direction a number moved), `MARK` (chart fills, keyed
from the JSON by name like `"accent"` / `"negative"`), `DELTA_STYLE` (how a funnel step's
conversion moved) and `SEGMENT_MARK` (the three segments in a composition bar).

The two charts follow the second rule closely. In the **movement bridge** the opening and
closing balances are `--mark-base` and a mover that didn't move is `--mark-flat` — a
balance is not good or bad, so only the movers are green and red. In the **composition
bars** the three segments are graded neutrals (`--seg-1..3`), because a segment's share
of a mover is a quantity; the finding is over-indexing against the 40% share of book, and
that is read off the bar rather than coloured in.

Alongside the hues, the surface was calmed: shadows collapsed to four
`--shadow-*` steps (the prototype had one-off 24–80px drops), coloured rules thinned
from 3–4px to 2–3px, the lead card's two-stop amber gradient replaced by a white card
with a caution rule, and the cream `#FCFCFA` node cards flattened to white.

## Auth

Supabase, via `@supabase/ssr`, with three clients: browser (`lib/supabase/client.ts`),
server (`lib/supabase/server.ts`, per-request — never hoist it to a singleton), and one
inside `middleware.ts`.

`middleware.ts` runs on every non-asset request. It refreshes the session cookie before
it expires and redirects signed-out visitors away from protected routes, preserving
where they were headed in `?next=`. That is a real improvement on the prototype's
client-side guard, which shipped protected markup to the browser and *then* redirected;
this never sends it. It uses `getUser()` (revalidates against Supabase) rather than
`getSession()` (trusts the cookie), and fails closed if Supabase is unreachable.

Sign-out is a `POST` to `/auth/signout`, so no prefetch or stray `GET` can sign someone
out.

### Who may sign in

Access is limited to one email domain — `dataactions.ai` by default, overridable with
`NEXT_PUBLIC_ALLOWED_EMAIL_DOMAINS` (comma-separated). `lib/auth/domain.ts` is the only
place the rule is written down.

It is checked in four places, and only two of them are enforcement:

| Where | What it does |
|---|---|
| `middleware.ts` | **The gate.** Signs out any session whose email fails, before any other branch, and bounces to `/login?error=domain`. |
| `app/auth/callback/route.ts` | **The gate for OAuth.** Google authenticates personal accounts happily, so the returned email is checked the moment it is known and the session is discarded on the spot. |
| `app/(app)/layout.tsx` | Backstop for the layer that renders company data, in case middleware is ever bypassed. |
| `LoginForm` / `RegisterForm` | Cosmetic only — says no before the round trip, and stops anyone creating an account they could never use. |

Matching is an exact, case-insensitive comparison on the last `@` segment, so
`evil-dataactions.ai`, `dataactions.ai.evil.com` and `sub.dataactions.ai` are all
rejected. Add subdomains explicitly if you ever need them.

The Google button also sends `hd=dataactions.ai`, which pre-filters Google's account
chooser. That is a convenience — it is a query parameter the user can strip — which is
why the callback still checks the email it gets back.

**Rejected accounts still exist in Supabase.** A personal Google account that reaches
the consent screen gets a row in `auth.users` before this app ever sees it; it just can
never hold a session. Blocking creation itself needs a Supabase-side *Before User
Created* auth hook or a trigger on `auth.users`.

### Supabase setup

1. Create a project, then copy the URL and anon key from **Project Settings → API**
   into `.env.local`. The anon key is meant to be public; row-level security is what
   protects data.
2. **Authentication → URL Configuration**: set Site URL, and add
   `http://localhost:3000/auth/callback` (plus your production equivalent) to the
   redirect allow-list.
3. **Authentication → Providers → Google**: enable it and paste the client ID and
   secret from a Google Cloud OAuth 2.0 credential. In Google Cloud, the authorised
   redirect URI is `https://<your-project>.supabase.co/auth/v1/callback` — Supabase's
   callback, not this app's.
4. **Authentication → Providers → Email**: "Confirm email" is on by default, so
   registration shows a "check your email" state instead of signing in immediately.
   Turn it off for local development if you want instant sign-in; `/register` handles
   both outcomes.

## Mock data

Everything the UI renders comes from `mock/*.json`, grouped so each file maps to one
future endpoint (`atlas.json` → `GET /api/atlas`, `activation.json` →
`GET /api/workflows/activation`, and so on). `lib/data.ts` is the only module that
imports them, so going live means changing that file — swap the imports for fetches and
make the getters async — not the components.

| File | Holds |
| --- | --- |
| `atlas.json` | the four altitude bands and their nodes; defer-menu options |
| `surface.json` | the Revenue surface: guardrails, movement bridge, segment composition, worklist, model cells + tags, deepen blocks |
| `activation.json` | the whole Activation workflow: guardrails, funnel (level lens), stuck accounts, funnel re-lensed to deltas, model tags |
| `threads.json` | review + focus lines, the review's delta bridge, plan recipes, resolve narration, scope options |
| `library.json` | saved threads, the new-thread picker, skills |
| `severity.json` | severity labels only |

Charts carry **geometry inputs, not geometry**: `bridge` is a list of
`{name, kind, val, label}` steps plus a `bridgeScale`, and `deriveBridge()` turns that
into floated bars and connectors. A real endpoint returns the movers; it should never be
asked for pixel tops.

Two known shortcuts, both deliberate:

- **Cryptic field names preserved.** `modelCells` uses `k`/`v`, `reviewLines` uses
  `n`/`q`, `savedViews` uses `ws`/`here`. Worth renaming in one deliberate pass, after
  the screens are trusted, so a rename bug and a port bug never look alike.
- **One-off prose stays in the components.** The lists are data; the sentences that
  exist exactly once on one screen ("Retention is dragging the month…") are written
  where they are read, as in the source prototype.

`library.json` also holds `skills`/`skillMap`, `atlas.json` holds `moveKey`, and
`threads.json` holds `reviewQuestions`, `waterfall`, `focusRows` and `planQuestions`.
The prototype carries all of these without rendering them; they are kept as data rather
than given invented UI. `planQuestions` joined that list in this pass — the plan overlay
now offers the reorderable beat list instead of a read-only tier/confidence table, so
`CONFIDENCE` left `lib/tokens.ts` with it.

The JSON is free of presentation: colour moved to `lib/tokens.ts`, and where the data
does need to name a colour it uses a semantic key (`"fill": "accent"`, `"deltaKind":
"worst"`) that `MARK` / `DELTA_STYLE` resolve. `severity.json` keeps only labels.

## Known issue, carried from the prototype

**The "Building…" row lands below the fold.** Every thread row renders at full
height while unrevealed (`opacity: 0`), so the skeleton that follows them sits far
below the fold — it exists for the ~1.2s of the reveal and is never actually
seen. This is exactly how the source prototype is structured, so it is reproduced
as-is. The fix, if wanted, is to render only the revealed rows so the skeleton follows
the last visible one; that turns the reveal from fade-in-place into progressive append,
which is a design call rather than a port bug.

## Fixed during the port

**The defer menu was dead.** `onRowDefer` stored the raw menu kind
(`'snooze'` / `'dismiss'`) while every read compared against `'snoozed'` / `'dismissed'`,
so Snooze and Dismiss only closed the menu — just Reassign did anything. The row-state
comment documented the intended values, so `lib/store.tsx` maps to those. The result line
was also gated on `done` alone, which made the `'Snoozed 3 days'` / `'Dismissed'` labels
unreachable; it now renders for any resolved row.

**Threads deep-linked blank.** Thread rows stagger in via a `threadReveal` counter that
only a click handler ever started — fine in the prototype, where a thread was
unreachable by URL. Once threads became routes, loading `/threads/review` directly (or
refreshing) left every row at `opacity: 0` forever. `lib/store.tsx` now starts the
reveal whenever a thread view is active and nothing has revealed yet, covering both
routes in.

**The dedup banner was dropped from the design of record.** The current prototype still
carries `dedupShow`, `onDedupOpen` and `onDedupBuildNew` in its logic, but no markup
renders them — so "you already have this thread: open it, or build a new one" was
unreachable there. It is kept here, since losing it means a second Monthly review builds
silently alongside the first.
