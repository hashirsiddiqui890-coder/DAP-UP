# Deploying DAB UP on Vercel

- Use the Vite framework preset, repository root, and `dist` output.
- Connect Postgres and set `DATABASE_URL` (or `POSTGRES_URL`) for the environments you deploy. Use a separate database or database branch for previews.
- Set a stable, private `DABUP_SESSION_SECRET` of at least 32 characters in each environment. Reuse that environment's secret across redeployments.
- Open `/api/health` on the preview. Test registration, email/password sign-in, session restore, and logout before promoting the deployment.
- If existing accounts are stored in a legacy `.data/dabup-db.json`, restore that verified backup into the `dabup_state` row before taking traffic. Existing files need a separate import into `dabup_uploads`. The first connection initializes an empty database if there is no state row.
- Configure the Vercel hostname as an authorized domain in Firebase Authentication for Google sign-in.
- Configure a send-only `RESEND_API_KEY` and `DABUP_RESET_EMAIL_FROM` from a verified Resend domain, or set `BREVO_API_KEY` and `DABUP_BREVO_SENDER_EMAIL` to use a verified Brevo sender. Verify delivery to a separate inbox before announcing the feature. Resets invalidate existing sessions. Registration email verification remains unavailable on hosted deployments.
- Vercel limits the function request body. This deployment uses a 4 MiB JSON limit and stores uploads in Postgres. Larger uploads will need a separate direct upload implementation.
