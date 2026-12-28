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
Run npm install, configure .env, run npm run check, then npm start. Live deployment and database tests must be completed against your own configured services.
