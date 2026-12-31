# ILAW Planner on Supabase

| File | What it is | Where it goes |
| --- | --- | --- |
| `setup.sql` | Accounts, daily limits, the admin page | SQL Editor, paste and Run |
| `credits.sql` | Credits, the store, GCash top-ups, what the AI costs (after `setup.sql`) | SQL Editor, paste and Run |
| `functions/ilaw-ai/index.ts` | ILAW's server: keeps the AI key, checks what was bought, asks the AI | Edge Functions, name `ilaw-ai` |

Run them in this order: `credits.sql` replaces some of the account rules in `setup.sql`, so run it again whenever `setup.sql` was run.
Both SQL files can be run again at any time: accounts, balances, purchases and settings stay.

## Installing credits

1. **SQL Editor**: paste `credits.sql`, tap Run.
2. **Edge Functions** > Deploy a new function > Via Editor. Name: `ilaw-ai`. Replace the sample code with
   `functions/ilaw-ai/index.ts` and deploy. In the function's details, turn **Verify JWT** off (the function checks the
   sign-in itself).
3. **Edge Functions > Secrets**: add `GEMINI_API_KEY`. The key goes only here: never in this repository, the app or the
   admin page. On a paid Supabase plan also add `ILAW_MAX_SECONDS` = `390`.
   For payment messages on your phone, also add `TELEGRAM_BOT_TOKEN` (from @BotFather in Telegram), then tap
   **Connect Telegram** on the admin page.
4. In ILAW: **Admin > Credits and store**. It says when the server is ready. Choose **Only me** and make a real lesson,
   then fill in GCash and the prices, then choose **Everyone**. **Off** brings the old way back; balances are kept.

While credits are off, or `credits.sql` is not installed, ILAW works as before with AI keys.

## Changing the server

Its source is `web/src/server` (`edge.ts` and the same prompts and rules the app uses). After a change there:
`npm run build:server` in `web`, commit the new `index.ts`, and paste it again in Supabase (Deploy updates).

## Tests

On a plain PostgreSQL, in this order: `test-stub.sql`, `setup.sql`, `test.sql`, `credits.sql`, `test-credits.sql`, `money.sql`, `test-money.sql`, `test-bonus.sql`. Each check
prints PASS or FAIL. Never run the test files in Supabase.

`bonus.sql` adds the first-time top-up bonuses to a database that already has `credits.sql` (a new database gets them from `credits.sql`).

`activity.sql` adds what the admin's Generations page reads (run it after `money.sql` and `bonus.sql`).
