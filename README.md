# Scale Metrics

[Website](https://scalemetricsaat.vercel.app/) · [Studio](https://scalemetricsaat.vercel.app/admin.html) · [Setup and tests](SETUP.md) · [API](API.md)

A responsive digital marketing agency application for a Web Technologies project. Visitors can browse projects and approved reviews, ask a rule-based guide for a service recommendation, send an enquiry or request a quote.

## Try the workflow

1. Ask the guide about paid ads. Select **Quote for this service**. Enter a fictional contact, company, budget in rupees, timeline and goals.
2. Open **View quotation** and bookmark the private link. Anyone with that link can view the project, accept the offer and review the finished order. Keep the URL out of screenshots and recordings.
3. In a second tab, sign in with an allowlisted Google account. Open **Quotations**, find the request, choose **Prepare offer** and set the price and scope.
4. Refresh the client page and accept. In the studio, refresh **Orders**, edit the linked order, add a progress note and then mark it completed.
5. Use the client page to leave a rating and review. Under **Reviews**, check the draft and choose **Publish**. Reload the homepage to see it. The studio can hide the review again.

## Implementation

- Semantic HTML, compiled Tailwind utilities, custom CSS and browser JavaScript. Three page entry points cover the public site, the private project page and the admin studio.
- Express on Node.js serves static files and same-origin JSON routes. Mongoose stores records in MongoDB. Google Identity Services and server sessions protect the studio.
- MongoDB transactions link quotations to orders and completed orders to moderated feedback. Use a replica set or Atlas.
- Analytics show six months of enquiry and quotation counts and the top five requested services. Each request with a selected service counts once. Totals update when data loads or the operator refreshes.
- The GitHub production branch is `main`. Vercel directs requests to `index.js`. Site metadata and the sitemap target the primary deployment.

## Demo boundaries

Contacts, seeded customers and illustrative campaign outcomes are examples. Project visuals use generated illustrations. No payment processor or email delivery is connected. The customer receives a reusable link on screen. Admins can retrieve that link for manual sharing. Use only fictional data for classroom demonstrations.

Run `npm run css` after changing Tailwind classes and commit the resulting `public/tw.css`. Serving the application does not require a CSS build step.
