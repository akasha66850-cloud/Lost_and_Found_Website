# 🔍 Lost & Found Item Management System

A full-stack **MERN** web application for managing lost and found items on a college campus. Students sign in with **Clerk**, report lost or found items with optional images, filter/search with server-side pagination, receive email notifications, and complete a verified two-sided handover workflow.

---

## 🛠 Tech Stack

| Layer      | Technology                                                                 |
|------------|----------------------------------------------------------------------------|
| Frontend   | React 18, Vite, React Router DOM v6, Axios, `@clerk/react` (Core 3)     |
| Backend    | Node.js, Express.js v4, `@clerk/express`                                 |
| Database   | MongoDB (Local / Atlas) + Mongoose                                         |
| Auth       | Clerk (session verification + MongoDB user sync) & JWT fallback            |
| Media      | Cloudinary + Multer (memory storage, 2 MB limit)                           |
| Email      | `nodemailer` (SMTP), Resend REST API, Console mode                       |
| Security   | `helmet`, `express-rate-limit`, `express-validator`, `express-mongo-sanitize`, `morgan` |
| Styling    | Vanilla CSS (`tokens.css` design system, per-component CSS, Lucide icons, Recharts) |

---

## 📁 Project Structure

```
lost-found-app/
├── backend/
│   ├── config/
│   │   └── cloudinary.js
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   ├── errorHandler.js
│   │   ├── rateLimiters.js
│   │   └── upload.js
│   ├── models/
│   │   ├── User.js
│   │   ├── Item.js
│   │   └── Claim.js
│   ├── routes/
│   │   ├── auth.js
│   │   ├── items.js
│   │   ├── claims.js
│   │   └── users.js
│   ├── scripts/
│   │   ├── mailTest.js
│   │   ├── migrateClaims.js
│   │   └── seedItems.js
│   ├── services/
│   │   ├── mailer.js
│   │   └── notifications.js
│   ├── templates/
│   │   └── emails/
│   │       └── claimTemplates.js
│   ├── tests/
│   │   ├── authReset.test.js
│   │   ├── claims.test.js
│   │   ├── dashboard.test.js
│   │   └── notifications.test.js
│   ├── utils/
│   │   ├── AppError.js
│   │   ├── buildItemQuery.js
│   │   ├── claimExpiry.js
│   │   └── cloudinaryUpload.js
│   ├── validators/
│   │   ├── authValidators.js
│   │   ├── claimValidators.js
│   │   ├── itemValidators.js
│   │   ├── paramValidators.js
│   │   └── validate.js
│   ├── .env.example
│   ├── server.js
│   └── package.json
├── frontend/
│   ├── public/
│   │   ├── campus-bg.jpg
│   │   └── psg-logo.png
│   ├── src/
│   │   ├── api/
│   │   │   └── axios.js
│   │   ├── components/
│   │   │   ├── AppLayout.jsx
│   │   │   ├── AuthPage.jsx
│   │   │   ├── ClaimModal.jsx
│   │   │   ├── ImageCapture.jsx
│   │   │   └── ui/
│   │   ├── context/
│   │   │   └── ToastContext.jsx
│   │   ├── pages/
│   │   │   ├── DashboardPage.jsx
│   │   │   ├── BrowseItemsPage.jsx
│   │   │   ├── ReportItemPage.jsx
│   │   │   ├── MyItemsPage.jsx
│   │   │   ├── MyClaimsPage.jsx
│   │   │   ├── ClaimsOnMyItemsPage.jsx
│   │   │   ├── NotificationsPage.jsx
│   │   │   └── AccountSettingsPage.jsx
│   │   ├── styles/
│   │   │   ├── tokens.css
│   │   │   └── global.css
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── App.css
│   ├── .env.example
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
└── README.md
```

---

## ⚙️ Installation & Setup

### Prerequisites
- Node.js v20+
- Local MongoDB (`127.0.0.1:27017`) **or** a MongoDB Atlas account
- A **Clerk** application (Publishable Key + Secret Key)
- A **Cloudinary** account (for item & proof image uploads)

### 1 — Backend Setup

```bash
cd backend
npm install
```

Copy `backend/.env.example` to `backend/.env` (gitignored) and fill in your values:

```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/lostfound
JWT_SECRET=replace_with_at_least_32_character_random_secret
JWT_EXPIRES_IN=1d
CLIENT_URL=http://localhost:5173,http://127.0.0.1:3000
CLERK_SECRET_KEY=sk_test_your_clerk_secret_key

CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

MAIL_TRANSPORT=console
MAIL_FROM=Lost & Found <noreply@lostfound.local>
MAIL_HOST=smtp.example.com
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USER=your_smtp_user
MAIL_PASS=your_smtp_password
RESEND_API_KEY=your_resend_api_key
MAIL_DEV_REDIRECT_TO=
MAIL_FALLBACK_TRANSPORT=
```

Start the backend:

```bash
npm start      # standard start
npm run dev    # development with nodemon
```

The backend runs at **http://localhost:5000**.

#### Useful Backend Scripts

```bash
npm test                                  # run all 17 tests against lostfound_test
npm run mail:test -- you@example.com      # send a diagnostic test email (blocked in prod)
npm run seed                              # insert ~60 sample items + demo claims
npm run seed:clear                        # remove all seeded items and claims
npm run migrate:claims                    # backfill legacy approved claims -> completed
```

### 2 — Frontend Setup

```bash
cd ../frontend
npm install
```

Copy `frontend/.env.example` to `frontend/.env` (gitignored):

```env
VITE_API_URL=http://localhost:5000
VITE_CLERK_PUBLISHABLE_KEY=pk_test_your_clerk_publishable_key
```

Start the frontend:

```bash
npm run dev
```

On Windows, if port `5173` returns `EACCES`, run:

```bash
npx vite --host 127.0.0.1 --port 3000
```

Open **http://127.0.0.1:3000/**.

---

## 🌐 API Endpoints

### Users & Preferences

| Method | Endpoint                  | Auth | Description                                       |
|--------|---------------------------|------|---------------------------------------------------|
| GET    | /api/users/me             | ✅    | Get synced MongoDB user profile                   |
| GET    | /api/users/me/preferences | ✅    | Get `emailNotifications` preference             |
| PATCH  | /api/users/me/preferences | ✅    | Update `emailNotifications` (boolean)           |

### Items

| Method | Endpoint                     | Auth | Description                                                                 |
|--------|------------------------------|------|-----------------------------------------------------------------------------|
| GET    | /api/items                   | ❌    | List items (`page`, `limit`, `type`, `status`, `location`, `dateFrom`, `dateTo`, `sort`) |
| GET    | /api/items/search?name=xyz   | ❌    | Indexed `$text` search with escaped regex fallback + filters              |
| GET    | /api/items/:id               | ❌    | Get item by ID (hides verification question/answer)                         |
| GET    | /api/items/:id/verification  | ✅    | Get only `verificationQuestion` for claiming                              |
| POST   | /api/items                   | ✅    | Create item (`multipart/form-data`, optional `image`)                   |
| PUT    | /api/items/:id               | ✅    | Update own `open` item (blocks verification edits once claimed)           |
| DELETE | /api/items/:id               | ✅    | Delete own item, its claims, and Cloudinary images                          |
| PATCH  | /api/items/:id/returned      | ✅    | **410 Gone** — replaced by `PATCH /api/claims/:id/confirm-handover`       |

### Claims

| Method | Endpoint                         | Auth | Description                                                   |
|--------|----------------------------------|------|---------------------------------------------------------------|
| POST   | /api/claims/item/:itemId         | ✅    | Submit `ownership` or `found_report` (+ optional `image`) |
| GET    | /api/claims/mine                 | ✅    | View own claims (owner contact shown only after approval)     |
| GET    | /api/claims/received             | ✅    | View claims on own items with trust signals & answer comparison |
| PATCH  | /api/claims/:id/approve          | ✅    | Owner approves claim (keeps other pending claims queued)      |
| PATCH  | /api/claims/:id/reject           | ✅    | Owner rejects pending claim                                   |
| PATCH  | /api/claims/:id/cancel           | ✅    | Claimant cancels pending claim                                |
| PATCH  | /api/claims/:id/confirm-handover | ✅    | Two-sided handover confirmation                               |
| PATCH  | /api/claims/:id/fail             | ✅    | Mark approved handover failed and reopen item                 |

All protected routes require `Authorization: Bearer <clerk-session-token>`.

---

## 🤝 Claim & handover workflow

1. **Posting:** `Found` items can include a private `verificationQuestion`, `verificationAnswer` (only visible to the owner), and `handoverPoint` (shared only after approval).
2. **Responding:**
   - On `Found` items, another signed-in user clicks **This is mine** (`kind: 'ownership'`), sees the `verificationQuestion` via `GET /api/items/:id/verification`, and submits an `answer` (10–300 chars) + optional `proofImage`.
   - On `Lost` items, another signed-in user clicks **I found this** (`kind: 'found_report'`) and submits `details` (10–500 chars) + optional `proofImage`.
   - Limits: max 2 claims per user per item, max 5 active `pending` claims per user overall, 14-day pending expiry.
3. **Review Queue:** Approving a claim atomically sets the item to `claimed` and sets a 7-day `handover.expiresAt`. Other `pending` claims stay in the queue rather than being auto-rejected.
4. **Two-Sided Handover:**
   - `Found` item: owner = holder, claimant = receiver.
   - `Lost` item: claimant (finder) = holder, owner = receiver.
   - Both sides confirm via `PATCH /api/claims/:id/confirm-handover`. When both timestamps exist, the claim becomes `completed` and the item becomes `returned`.
   - Either party can mark `PATCH /api/claims/:id/fail` while `approved`, which marks the claim `failed` and atomically reopens the item to `open`.
5. **Expiry:** Lazy expiry runs on `GET /api/claims/mine` and `GET /api/claims/received`, and an idempotent 30-minute `setInterval` sweep runs in `server.js`.

### TODO when notification / docs modules exist
- Emit in-app notifications (when a notification center / realtime module is added).
- Update `docs/swagger.js` schemas and endpoints when Swagger docs are added.

---

## 📧 Email notifications

Email notifications are sent fire-and-forget after claim/handover DB updates succeed, respecting each user's `emailNotifications` preference (`GET` / `PATCH /api/users/me/preferences`).

### Events

| Event | Recipient | Contents |
|---|---|---|
| `claim_received` | Item owner | Item name, claimant name (no email), kind, 200-char proof preview, dashboard link |
| `claim_approved` | Claimant | Item name, owner note, **owner name + email + handoverPoint**, 7-day deadline |
| `claim_on_hold` | Other pending claimants | On-hold notice only (no contact info, no identity of approved claimant) |
| `claim_rejected` | Claimant | Item name and owner note only |
| `handover_reminder` | Unconfirmed party/parties | Sent once when an `approved` handover is 5+ days old (`expiresAt <= now + 2d`) |
| `handover_failed` | Other party (or both on expiry) | Notice that handover failed and the item is open again |
| `handover_completed` | Both parties | Short confirmation that handover completed |

### Transports & Diagnostics
- **`console`** *(default)*: logs masked recipient + subject only, sends nothing.
- **`smtp`**: uses `nodemailer` with `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM`.
- **`resend`**: uses Node's built-in `fetch` with `RESEND_API_KEY` and `MAIL_FROM`.
- **Why Resend sandbox rejects other recipients:** `onboarding@resend.dev` can only deliver to the Resend account owner's email until a custom domain is verified.
- **Dev redirect (`MAIL_DEV_REDIRECT_TO`):** In non-production environments, redirects all outgoing mail to a single test address with `[to: <masked>]` prefixed to the subject. Ignored in production.
- **Fallback transport (`MAIL_FALLBACK_TRANSPORT=smtp|console`):** Retries once on definite rejections (`sandbox_restricted`, `invalid_sender`, `auth_failed`), never on `timeout`/`network`/`rate_limited`.
- **Diagnostic CLI:** Run `npm run mail:test -- you@example.com` inside `backend/` (blocked when `NODE_ENV=production`).
- **Deployment options:** Verify a domain with Resend, use another provider that supports sender verification (e.g. SMTP), or run `MAIL_TRANSPORT=console` (emails are logged only, not delivered).
- **Limitations:** No retry queue (emails are lost if the process exits mid-send), and no email-verification flow on legacy auth.

---

## 🔒 Security Notes

- Never commit `.env` to version control — both `backend/.gitignore` and `frontend/.gitignore` exclude `.env`.
- Set `CLIENT_URL` in `backend/.env` to your production frontend origin(s).
- `auth.js` enforces a 15-character minimum password length on legacy endpoints; configure the same minimum length in your Clerk Dashboard under **User & authentication → Password**.

---

## 📄 License

MIT License — free to use, modify, and distribute.


---

## 📊 SaaS Dashboard & Camera Capture

### New UI & Architecture
- **8 Protected Pages**:
  - `/dashboard`: Real-time MongoDB analytics (Total / Lost / Found / Returned stat cards, Lost vs Found donut chart, 3M/6M/12M monthly bar chart, status breakdown bars, recovery rate, recently reported items, recent handovers, top locations).
  - `/items`: Server-side paginated & filtered Browse All Items grid with details modal and Claim / Found-Report modal.
  - `/report`: Balanced two-column Report & Edit Item layout with **`<ImageCapture />`** (live device camera via `getUserMedia`, front/back switch, canvas JPEG resize ≤ 1600px, drag-and-drop upload), **Live preview** card, **Who sees what** privacy summary, and **Tips for a good report**.
  - `/my-items`: Manage your posted items with claim counts, Edit, and Delete confirmation.
  - `/my-claims`: Responsive table (mobile cards) tracking verification status, deadlines, owner contact after approval, and handover confirmation.
  - `/claims-on-my-items`: Pending claim queue comparing claimant answers beside your expected answer, handover confirmation panel, and recently completed handovers.
  - `/notifications`: Master and per-category email notification toggles.
  - `/settings`: Profile name editor, Clerk account management, and sign-out.
- **Navigation & Auth Polish**:
  - Collapsible dark navy sidebar (`AppLayout`) with pinned bottom **Logout** footer and mobile slide-out drawer.
  - Blurred campus auth backdrop (`AuthPage`) supporting Clerk password sign-in, sign-up, password reset, and `needs_second_factor` / `needs_client_trust` email verification.
- **New Backend Endpoints**:
  - `GET /api/dashboard/stats?months=3|6|12` (auth): MongoDB aggregations for analytics.
  - `GET /api/items/mine` (auth): Current user's items with `claimsReceivedCount` and `pendingClaimsCount`.
  - `PATCH /api/users/me` (auth): Update display name.

### Suggested Screenshots for GitHub / LinkedIn
1. **Analytics Dashboard (`/dashboard`)**: Stat cards, Lost vs Found donut, and monthly trend bar chart.
2. **Report an Item with Camera Capture (`/report`)**: Side-by-side Take Photo modal and drag-and-drop upload.
3. **Claims on My Items (`/claims-on-my-items`)**: Side-by-side verification answer comparison and two-sided handover panel.


---

## 📸 End-to-End Workflow Walkthrough

1. **Report an Item (Empty Form, Camera/Upload & Live Preview)**  
   ![Report an Item Empty](docs/screenshots/01-report-item-empty.jpg)

2. **Fill Item Details & Upload Photo**  
   ![Report an Item Filled](docs/screenshots/02-report-item-filled.jpg)

3. **Manage Posted Item in My Items**  
   ![My Items](docs/screenshots/03-my-items.jpg)

4. **Browse All Items & Search/Filter**  
   ![Browse All Items](docs/screenshots/04-browse-all-items.jpg)

5. **Locate Open Lost Item ("I found this")**  
   ![Browse Filtered Item](docs/screenshots/05-browse-filtered-item.png)

6. **Submit Found Report with Proof Photo**  
   ![Submit Claim Modal](docs/screenshots/06-submit-claim-modal.jpg)

7. **Owner Receives Email Notification (`New Found Report`)**  
   ![Email New Found Report](docs/screenshots/07-email-new-found-report.png)

8. **Owner Reviews Pending Claim & Proof Photo**  
   ![Claims on My Items Pending](docs/screenshots/08-claims-on-my-items-pending.png)

9. **Owner Approves the Claim**  
   ![Claims on My Items Approve](docs/screenshots/09-claims-on-my-items-approve.png)

10. **Finder Receives Approval Email with Owner Contact & 7-Day Deadline**  
    ![Email Claim Approved](docs/screenshots/10-email-claim-approved.png)

11. **Two-Sided Handover in Progress (Owner View)**  
    ![Handover In Progress Owner](docs/screenshots/11-handover-in-progress-owner.png)

12. **Finder Confirms Handover in My Claims**  
    ![My Claims Confirm Handover](docs/screenshots/12-my-claims-confirm-handover.png)

13. **Handover Completed Email (Owner Inbox)**  
    ![Email Handover Completed Owner](docs/screenshots/13-email-handover-completed-owner.png)

14. **Handover Completed Email (Finder Inbox)**  
    ![Email Handover Completed Finder](docs/screenshots/14-email-handover-completed-finder.png)

15. **Sample Item Photo Used in Demo**  
    ![Sample Item Watch](docs/screenshots/15-sample-item-watch.jpg)