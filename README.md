# FairCard Marketing Site

One-page marketing website for **FairCard** — golf league and tournament management for **course managers and league organizers**. Domain: [faircardgolf.com](https://faircardgolf.com).

Visitors learn how FairCard works, see features and pricing (free for courses), and request more info through a contact form.

## What you’ll need

- A computer with [Node.js](https://nodejs.org/) 20+ installed (includes `npm`)
- Free accounts (when you’re ready to go live):
  - [Supabase](https://supabase.com) — stores form submissions
  - [Resend](https://resend.com) — emails you when someone submits the form
  - [Vercel](https://vercel.com) — hosts the website for free

In **production** (Vercel), both Supabase and Resend must be configured — the form will show an error instead of a fake success if either is missing or fails.

---

## 1. Run the site on your computer

1. Open a terminal in this project folder.
2. Install dependencies:

```bash
npm install
```

3. Start the development server:

```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser.

Optional: copy the example env file so you’re ready for the next steps:

```bash
cp .env.example .env.local
```

---

## 2. Set up Supabase (save form submissions)

1. Sign up at [supabase.com](https://supabase.com) and click **New project**.
2. Choose a name, set a database password, and wait for the project to finish creating.
3. In the left sidebar, open **SQL Editor** → **New query**.
4. Open the file `supabase/setup.sql` in this repo, copy everything, paste it into the SQL Editor, and click **Run**.
5. Open **Project Settings** (gear icon) → **API**.
6. Copy:
   - **Project URL** → paste into `.env.local` as `SUPABASE_URL`
   - **service_role** key (under “Project API keys”; click Reveal) → paste as `SUPABASE_SERVICE_ROLE_KEY`

> Important: the **service_role** key is a secret. It must only live in `.env.local` and in Vercel’s environment settings — never in front-end code or a public GitHub file.

### Check that tables exist

In Supabase, open **Table Editor**. You should see:

- `info_requests` — each “Get more info” form submit
- `analytics_events` — privacy-friendly page views and form submits
- `managers` — course manager accounts (username login)

If you already ran an older setup script, run the `managers` table section from `supabase/setup.sql` again so Manager Login works.

### Manager login sessions

Add a long random secret used to sign login cookies (Vercel → Environment Variables):

```bash
SESSION_SECRET=your_long_random_string
```

Generate one with: `openssl rand -base64 32`

### Legal pages (draft until you activate)

Public drafts: `/terms` and `/privacy` (no login required). Footer, login/registration, and Manager Hub **Settings → Legal** link to both. Documents ship as **draft** in code and in migration `20260416`. They are not binding and do not gate Hub access until you activate them in Supabase (`status = 'active'`, `effective_at = now()`). After activation, verified managers must accept the active Terms version (checkbox + server-side acceptance record) before Hub pages or mutations work. TV displays and public result links do not require acceptance. Existing managers are never auto-marked as accepted.

### Manager Hub

After login, managers land on `/dashboard` (Manager Hub) with sidebar navigation for Leagues, Tournaments, Players, Scoring, Standings, Results, Settings, and Live TV Standings. The dashboard shows live clubhouse statistics, leagues, handicap review, upcoming events, needs-attention items, recent activity, and notifications. Manager Hub access is free for authorized course managers — there is no paywall.

### Live TV Standings

`/dashboard/live-tv` is a simplified competition picker (Current/Past Leagues and Tournaments plus search). Clicking a competition creates a secure display token and opens the full-screen clubhouse television leaderboard at `/display/standings/[token]` in a new tab. The TV surface has no Manager Hub chrome, rotates pages every 12 seconds, rotates between applicable leaderboard types after each page cycle, and polls the read-only `/api/display/standings/[token]` endpoint for authoritative score updates. Display link creation/revocation remains available on the Standings page. Requires migrations `20260413` and `20260414`.

### Results

`/dashboard/results` is the historical results center for completed league weeks, finalized tournaments, and completed seasons. It reads authoritative scorecards through the shared standings/scoring builders (no continuous polling). Season place-point champions, skins payouts, and finalized historical corrections remain explicitly unavailable until those engines are finished and tested. Share links reuse revocable `standings_display_tokens` for read-only viewers.

### Leagues + API rate-limit tables

After `setup.sql`, run these migrations in Supabase **SQL Editor** (same FairCard project — do not create a new project):

1. `supabase/migrations/20260404_manager_leagues.sql`
2. `supabase/migrations/20260404_rate_limit_buckets.sql`
3. `supabase/migrations/20260405_league_join_codes_tee_pairings.sql` — join codes, tee settings, pairing enhancements + `service_role` grants
4. `supabase/migrations/20260406_clubhouse_golfers_handicaps.sql` — stable clubhouse IDs, golfers, memberships, FairCard Handicap history, notifications, activity, rounds stub
5. `supabase/migrations/20260407_manager_tournaments.sql` — tournaments, rounds, registrations, teams, divisions, pairings, handicap snapshots, results, finalizations
6. `supabase/migrations/20260408_tournament_scoring.sql` — hole setup, scorecards, hole scores, match fixtures, score audits, course rating/slope/par columns
7. `supabase/migrations/20260409_tournament_score_processing.sql` — links eligible scorecards to `golf_rounds`, FairCard differential columns, flight handicap bands
8. `supabase/migrations/20260410_clubhouse_settings_course_codes.sql` — permanent clubhouse join codes, issued-code registry, course layouts/tees/ratings, staff invitations, defaults, notification preferences
9. `supabase/migrations/20260411_live_scoring.sql` — scorecard review statuses, append-only `score_corrections` audit, league scorecards/hole scores, competition result versions, finalized-correction permission flag
10. `supabase/migrations/20260412_security_authz.sql` — manager email verification columns (existing accounts backfilled as verified), league/tournament `clubhouse_id` backfill from owning manager
11. `supabase/migrations/20260413_staff_role_enforcement.sql` — database capability functions (`assert_clubhouse_capability`) so readonly/staff roles are enforced in Postgres as well as server actions
12. `supabase/migrations/20260414_standings_display_tokens.sql` — hashed, revocable clubhouse TV standings display tokens (no manager credentials on TVs)
13. `supabase/migrations/20260415_permanent_competition_join_codes.sql` — database triggers that make league/tournament join codes immutable once issued (plus re-seed of `issued_join_codes`)
14. `supabase/migrations/20260416_legal_documents_acceptance.sql` — versioned Terms/Privacy documents + append-only acceptance records (seeded as **draft**; activate only after you approve)

Copy each file → paste into SQL Editor → **Run**. Run the entire script with nothing highlighted. Validate new migrations on a test database before production. Do not apply `20260411`–`20260416` in production until you approve them. Manager Hub mutations require `20260413` after deploy. TV Display links require `20260414`. Permanent competition join-code immutability requires `20260415`. Legal acceptance tables require `20260416` (drafts do not block Hub until you set `status = 'active'`).

New manager accounts stay locked out of Manager Hub until they click the email verification link. Public signup remains available and free; no administrator approval is required. League and tournament authorization uses permanent clubhouse UUIDs only — course names never grant access.

### Live Scoring

`/dashboard/scoring` is the clubhouse Live Scoring control center. It reads published pairings from league and tournament management (it does not create a second pairing system). Managers monitor active events, playing groups, digital scorecards, review queues, and provisional leaderboards. All score saves and corrections go through one centralized backend (`src/lib/live-scoring/corrections.ts`) shared with tournament (and future Results) pages. Finalized historical corrections stay blocked until full recalculation is tested. Manager Hub remains free.

Leagues and tournaments tables store clubhouse-scoped data with RLS (service role / server only). Managers only read/write events for their own clubhouse through authenticated Next.js routes. `rate_limit_buckets` backs shared API rate limiting across serverless instances.

`SESSION_SECRET` is required in every hosted environment (Production and Preview). There is no hardcoded session fallback.

**Golfer accounts:** one FairCard golfer can belong to many clubhouses/leagues/tournaments. Join codes identify a league or tournament only — they are not authentication. `/api/leagues/join` remains rate-limited and requires an authenticated golfer `player_id` for enrollment. Manager-approved handicaps are labeled **FairCard Handicap** (not USGA Official Handicap Indexes). Tournament handicap snapshots lock when a tournament begins and do not change mid-event.

### Tournaments (Manager Hub)

Managers create, edit, archive, and duplicate (settings only) standalone tournaments at `/dashboard/tournaments`. Join codes use the clubhouse abbreviation plus four digits (example `ACC7861`) and stay unique across active league and tournament codes.

All eight formats use the shared scoring engine: stroke play, match play, two-person best ball, 2/3/4-person scramble, Stableford, and alternate shot. Tournament detail tabs cover course rating/slope/par + hole stroke indexes, flights/divisions, digital scorecards, match fixtures (match play), live leaderboard sync while active, and finalization with centralized FairCard Handicap recalculation for eligible individual rounds. Net scoring and differentials require course rating, slope, and par together — FairCard never invents zeros. Scramble and alternate-shot team scores are excluded from individual handicap history. Official handicaps are never overwritten.

---

## 3. Set up Resend (email notifications)

Each form submit sends:
- an alert to **admin@faircardgolf.com** with all submitted fields
- a confirmation email to the person who filled out the form

1. Sign up at [resend.com](https://resend.com).
2. Create an API key and set `RESEND_API_KEY` in Vercel and `.env.local`. Never put this in frontend code or GitHub.
3. Verify **faircardgolf.com** under Resend → **Domains**.
4. Set:

```bash
RESEND_API_KEY=re_xxxxxxxx
NOTIFICATION_EMAIL=admin@faircardgolf.com
RESEND_FROM_EMAIL=FairCard Golf <notifications@faircardgolf.com>
```

5. On Vercel: **Settings → Environment Variables** (Production) → add the same values → **Redeploy**.

If email sending fails, the form shows an error instead of a fake success message.

---

## 4. Analytics (no cookies, no ad trackers)

The site records:

- `page_view` when someone opens the page
- `form_submit` when a request is saved successfully

Events go into the Supabase `analytics_events` table. To see counts, run in the SQL Editor:

```sql
select count(*) as page_views
from analytics_events
where event_type = 'page_view';

select count(*) as form_submits
from analytics_events
where event_type = 'form_submit';
```

---

## 5. Deploy for free on Vercel

1. Push this project to GitHub (or GitLab / Bitbucket).
2. Go to [vercel.com](https://vercel.com), sign in, and click **Add New… → Project**.
3. Import your repository.
4. Before deploying, open **Environment Variables** and add the same values from `.env.local`:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `RESEND_API_KEY`
   - `NOTIFICATION_EMAIL`
   - `RESEND_FROM_EMAIL`
   - `SESSION_SECRET`
5. Click **Deploy**. Vercel will build and give you a temporary URL like `something.vercel.app`.

Every time you push to your main branch, Vercel redeploys automatically.

---

## 6. Connect faircardgolf.com

1. In Vercel, open your project → **Settings → Domains**.
2. Add `faircardgolf.com` and `www.faircardgolf.com`.
3. Vercel will show DNS records. At the place you bought the domain (GoDaddy, Namecheap, Google Domains, Cloudflare, etc.):
   - For the root domain (`faircardgolf.com`), add the **A** record Vercel shows (or their ALIAS/ANAME if offered).
   - For `www`, add the **CNAME** pointing to `cname.vercel-dns.com` (or whatever Vercel displays).
4. Wait for DNS to update (often a few minutes, sometimes up to 48 hours).
5. When Vercel shows the domain as valid, visit https://faircardgolf.com.

Also finish Resend domain verification (step 3) so notification emails can come from your own address.

---

## Project structure (simple map)

| Path | What it is |
|------|------------|
| `src/app/page.tsx` | The one marketing page |
| `src/components/` | Header, hero, sections, form |
| `src/app/api/info-request/` | Saves the form + sends email |
| `src/app/api/analytics/` | Records page views |
| `supabase/setup.sql` | Database tables |
| `.env.example` | List of secret names to fill in |
| `public/images/` | Golf photos (swap these files anytime; keep the same names) |

---

## Swapping images later

Replace these files (keep the names):

- `public/images/hero-golf.jpg` — full-bleed hero background
- `public/images/course-fairway.jpg` — soft background in the pricing section

---

## Scripts

```bash
npm run dev    # local development
npm run build  # production build
npm run start  # run the production build locally
npm run lint   # check for code issues
```

## Privacy note (footer)

Form data is only used to contact course managers about FairCard. Analytics events do not use cookies or third-party ad trackers.


## Manager Hub appearance & Players (dev branch)

Development branch `cursor/players-ids-dark-mode-02a8` adds:

- Full-width Players table (5 columns) with on-demand player details sheet
- FairCard Player ID format: clubhouse initials + 5 digits (`src/lib/player-ids`)
- Manager Hub Light / Dark / System appearance (header + Settings)

**Do not apply** `supabase/migrations/20261217_player_id_prefix_format.sql` or convert existing Player IDs without explicit approval.

UI fixture screenshots (sample data only): set `UI_FIXTURES=1` and open `/ui-fixtures/players` (404 when unset).
