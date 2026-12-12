# Deploying DAB UP on Vercel

- Use the Vite framework preset, repository root, and `dist` output.
- Connect Postgres and set `DATABASE_URL` (or `POSTGRES_URL`) for the environments you deploy. Use a separate database or database branch for previews.
- Set a stable, private `DABUP_SESSION_SECRET` of at least 32 characters in each environment. Reuse that environment's secret across redeployments.
- Open `/api/health` on the preview. Test registration, email/password sign-in, session restore, and logout before promoting the deployment.
- If existing accounts are stored in a legacy `.data/dabup-db.json`, restore that verified backup into the `dabup_state` row before taking traffic. Existing files need a separate import into `dabup_uploads`. The first connection initializes an empty database if there is no state row.
- Configure the Vercel hostname as an authorized domain in Firebase Authentication for Google sign-in.
- Password reset and email verification through email are unavailable on hosted deployments until a real email delivery flow is configured. The development-only code previews are disabled on the hosted API.
- Vercel limits the function request body. This deployment uses a 4 MiB JSON limit and stores uploads in Postgres. Larger uploads will need a separate direct upload implementation.
