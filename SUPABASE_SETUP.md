# CrystalForge Supabase setup

CrystalForge uses Supabase Auth and PostgreSQL for accounts and private user data. The browser uses only the publishable key; the optional secret key stays in the FastAPI process and is used only for confirmed account deletion.

## Configure the project

1. Create a Supabase project and copy its Project URL and publishable key.
2. Copy `.env.example` to `.env` in the CrystalForge project root and replace the placeholders. Keep `.env` private; it is ignored by Git.
3. In the Supabase SQL Editor, run [`supabase/migrations/202611160001_user_accounts.sql`](supabase/migrations/202611160001_user_accounts.sql). It creates profile, preference, sign-in activity, saved-material, prediction, generated-report, and activity tables with RLS policies and a private avatar bucket.
4. In Supabase **Authentication → URL Configuration**, set the local Site URL to `http://localhost:5173` and add `http://localhost:5173/**` to the redirect URL allow list. This permits the app's post-login redirect to return to the originally requested private route. Add your production origin with the equivalent path wildcard before deployment.
5. To enable Google and GitHub buttons, configure each provider under **Authentication → Sign In / Providers** with that provider's OAuth client credentials. Add the Supabase callback URL shown in the provider settings to the Google/GitHub OAuth app.
6. Restart both local servers after setting `.env`. The frontend reads the `VITE_` values; FastAPI reads the same root `.env` plus `SUPABASE_SECRET_KEY`.

For production, add the production app URLs to Supabase's redirect allow list, set matching deployment environment variables, and use a server-only Supabase secret key for account deletion. Never prefix that secret with `VITE_`.

If `SUPABASE_SECRET_KEY` is omitted, sign-in and user data still work; account deletion returns a clear configuration error until the server key is configured.
