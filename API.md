# Scale Metrics HTTP API

All paths below are relative to the website origin. Use JSON with `Content-Type: application/json` and a 32 KiB request limit. Responses use `Cache-Control: no-store`. Admin calls use the browser session cookie. State-changing cross-site browser requests are rejected.

## Public routes

| Method and path | Input | Success |
| --- | --- | --- |
| GET /api/health | None | 200 with `database: true` after a database read |
| GET /api/config | None | 200 with the public Google client ID and `adminConfigured` flag |
| GET /api/catalog | None | 200 with an array of published services, projects and reviews. Public fields include `_id, kind, name, message` and applicable `objective, result, image, rating` |
| POST /api/contact | Enquiry or quotation fields below | 201 with `ok: true`. Quotations include a private `key` |

### Request a quotation

```json
{
  "kind": "quotation",
  "name": "Riya Dev",
  "email": "riya@example.org",
  "company": "Copper Finch",
  "service": "Paid Advertising",
  "budget": 30000,
  "timeline": "6 weeks",
  "message": "Promote our catalogue to independent design stores."
}
```

Name requires 2–200 characters, email up to 254 and message 5–4,000. The default kind is `enquiry`. Enquiries can omit service, company, budget and timeline. Quotations require all four. Service must match a published title. Company and timeline have limits of 120 and 80 characters. Monetary values are integer rupees from 1 to 100,000,000. Strings are trimmed.

### Client page

The confirmation screen builds `/track.html#<key>`. The browser reads the fragment and sends the 64-character lowercase hexadecimal key only in JSON bodies. Keep it private. No email is sent.

| POST path | JSON fields | Result |
| --- | --- | --- |
| /api/track | `key` | 200 with reference, project summary, status, offer flag, revision, order flag and any available price, proposal, note or moderation status |
| /api/track/accept | `key, revision` | 201. Atomically accept the current offer and insert a linked order. Copy the ISO revision from the latest tracking response |
| /api/track/review | `key, name, message, rating` | 201. One draft per completed order. Public name 2–80, message 5–1,000 and whole rating 1–5 |

The order uses the agreed amount and proposal. It starts at New. An accepted quotation keeps its order reference. Refresh status to see progress, completion and publication.

## Session routes

| Method and path | Purpose |
| --- | --- |
| POST /api/auth/google | Send `credential` from Google Identity Services. Verify the audience and verified email, check the allowlist, regenerate the session and return the email |
| GET /api/auth/me | Return the signed-in administrator email, or 401 |
| POST /api/logout | Destroy the session and clear the cookie |

The `sm.sid` cookie uses HttpOnly, SameSite=Strict and a one-hour maximum age. Secure is enabled in production. The session store uses the MongoDB `sessions` collection with an expiry index.

## Admin routes

The following routes require an active allowlisted session. Use the MongoDB document ID for `:id`. Send the most recently read `updatedAt` as `revision` when changing an existing record so a stale editor can be detected.

| Method and path | Body or purpose | Result |
| --- | --- | --- |
| GET /api/admin | All six modules, newest first | 200 array, private keys omitted |
| POST /api/admin | `kind` and module-specific fields | 201 record |
| PUT /api/admin/:id | Editable fields and optional revision, same kind | 200 updated record |
| DELETE /api/admin/:id | Remove an eligible record | 200. Linked orders and their source quotations are protected. Removing a review also clears its order pointer |
| POST /api/admin/:id/offer | `amount` and `proposal` of 5–1,500 characters for an open quotation | 200. Status becomes Offered |
| POST /api/admin/:id/withdraw | Withdraw a pending offer to revise it | 200. Clears the proposal and price, returns to In progress |
| POST /api/admin/:id/link | Retrieve or generate the client key for a quote or order | 200 with `key`. Linked orders use their quotation key |

Admin-created records take `name`, `message` and an optional initial `status`. The UI supplies all fields for an edit.

| Kind | Additional fields and permitted states |
| --- | --- |
| enquiry | Optional email, company and service. New, In progress or Completed |
| quotation | Email, company, service, timeline, budget. New or In progress. Offer and acceptance use their own actions. Completed is retained for archive entries |
| order | Company, service, timeline, amount and optional email. New, In progress or Completed. Linked orders accept only status and optional `note` up to 500 characters. Completed linked orders stay closed |
| service | Draft or Published |
| portfolio | Objective and result up to 350 characters each. Image is `textiles`, `cycle` or `print`. Draft or Published |
| review | Integer rating 1–5. Draft or Published. A moderator preserves the submitted name, text and rating when changing visibility |

## Errors and recovery

Most errors include an `error` string. For example, an invalid email returns HTTP 400 with `{"error":"Enter an email address such as name@example.com."}`. The health endpoint instead reports `database: false` and a code on database failure.

| HTTP | Meaning and next action |
| --- | --- |
| 400 or 413 | Correct the fields, format or body size before retrying |
| 401 or 403 | Sign in with an authorised account on the same origin |
| 404 | The record or client link is invalid or unavailable |
| 409 | Reload the record. Check the current offer revision, order state or existing review before acting |
| 429 | Wait for the request limit to reset. Contact allows 20 per 10 minutes, tracking 90 per 10 minutes and login 10 per 15 minutes per IP per running instance |
| 500 or 503 | Check configuration and database health. A failed request must not be treated as confirmed |
