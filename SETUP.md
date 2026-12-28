# Scale Metrics setup

## Environment variables
Configure these in Vercel for Production, Preview, and Development as appropriate:
- MONGO_URI: MongoDB Atlas connection string.
- SESSION_SECRET: random secret with at least 32 characters.
- GOOGLE_CLIENT_ID: OAuth 2.0 Web client ID from Google Cloud.
- ADMIN_EMAILS: comma-separated list of exact Google email addresses allowed into the admin dashboard.
- NODE_ENV=production in production.

Never commit .env or share secrets in screenshots.

## Google OAuth
In Google Cloud Console, configure an OAuth 2.0 Client ID of type Web application. Add the deployed site origin to Authorized JavaScript origins. The admin page uses Google Identity Services and posts the ID token to /api/auth/google. The server verifies its signature, audience, verified-email flag, and allowlisted email before creating an admin session. No client secret is used by this ID-token flow.

After changing Vercel environment variables, redeploy the production deployment.

## Admin dashboard
Open /admin.html. The dashboard supports enquiries, quotations, orders, services, portfolio entries, and reviews. All admin APIs require an authenticated, allowlisted Google account. Records are stored in MongoDB.

## Local development
Use Node.js 20+ and run `npm ci`. Copy `.env.example` to `.env`, configure the variables, then run `npm run check`, `npm test` and `npm start`. The tests simulate database failures and Google identities without using production services.

## Checking a deployment
Open `/api/health`. A 200 response with `{"database":true}` means the app can read its records. A 503 response includes a diagnostic code.

- `DB_AUTH_FAILED` means Atlas rejected the database login. Check the cluster and database user in the production MONGO_URI. Encode the username and password individually as URI components exactly once. Atlas normally authenticates its database users against `admin`.
- `DB_ACCESS_DENIED` means the database user needs access to the selected database. Use the `readWrite` role on `scale_metrics`. The app uses that database when the URI has no database path.
- `DB_CONFIG` indicates a missing or invalid connection string. `DB_UNAVAILABLE` indicates another connection or database error. Check the function log and the Atlas cluster and network settings.

The contact form confirms delivery only after MongoDB acknowledges the write. To verify the full flow, submit a test message and check its contents in the admin dashboard. The public page can load even if the database is unavailable.

## Optional demo data
The Scale Metrics AAT site already has a sample dataset. Normal builds do not import it. To populate another demo database, configure `MONGO_URI` for a MongoDB replica set or Atlas cluster. Start the app and open the homepage once to load the four standard services. Run `npm run seed:demo` from the project directory to add 30 fictional records in a single transaction.

The import includes eight enquiries, six quotations, six orders, four additional services, three portfolio projects and three sample reviews. One review is published and two are drafts. The public catalog includes only published services, projects and reviews. Search the dashboard for `example.com` to find the fictional client records, or search for a company name to follow its enquiry, quotation and order.

The script checks the inserted records before committing. It skips the batch if any of its original record IDs are present, preserving edits and individual deletions. Removing every sample record allows a fresh manual import.
