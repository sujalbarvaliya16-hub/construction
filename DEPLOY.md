# Going live: Supabase + Render + Vercel

```
Browser (Vercel: React app)  ──HTTPS──▶  Render (Node API, /server)  ──SSL──▶  Supabase Postgres
        VITE_API_URL                        DATABASE_URL, APP_PASSWORD             table: app_rows
```

- **Supabase** holds the data. The backend creates its table (`app_rows`) on first start, so no SQL needs to be run.
- **Render** runs the backend in the `server/` folder. Only Render knows the database password.
- **Vercel** serves the app. The browser only knows the Render address.
- People open the app with one shared **app password** (`APP_PASSWORD`).

---

## 1. Supabase (already created)

Project ref: `zdamwrruxlhefvctwrbr` · Region: `ap-northeast-1`

Use the **Session pooler** connection string. Render only has IPv4, and Supabase's direct connection (`db.<ref>.supabase.co`) is IPv6-only, so the direct one will not work from Render.

```
postgresql://postgres.zdamwrruxlhefvctwrbr:[PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres
```

**Special characters in the password must be encoded:** `@` → `%40`, `#` → `%23`, `/` → `%2F`, `:` → `%3A`, `?` → `%3F`.

The Supabase **publishable** and **secret** API keys are **not used** by this setup. Do not put them in Vercel.

## 2. Render (backend)

1. Render → **New → Blueprint** → pick the GitHub repo. It reads `render.yaml`.
   (Or **New → Web Service**: Root Directory `server`, Build `npm install`, Start `npm start`, Health check `/api/health`.)
2. Fill in the environment variables:

| Variable | Value | What it is |
|---|---|---|
| `DATABASE_URL` | the session pooler string above, with your password | Where the database is |
| `APP_PASSWORD` | a strong password you choose | Password people type to open the app |
| `AUTH_SECRET` | long random text (Blueprint generates it) | Signs the login tokens |
| `CORS_ORIGIN` | `https://<your-app>.vercel.app` | Which website may call the API |
| `TOKEN_DAYS` | `30` | Days a login stays valid |
| `NODE_VERSION` | `20` | Node.js version on Render |

3. Deploy. Open `https://<service>.onrender.com/api/health`. It should show `{"ok":true,"store":"postgres"}`.

> On the free plan, Render sleeps after 15 minutes without use. The first open after that takes about 30–60 seconds.

## 3. Vercel (frontend)

The Vercel project (`shriji-construction`) belongs to **Saroj's** Vercel account, but the GitHub repo lives on **`sujalbarvaliya16-hub`**. Vercel's free plan **blocks Git deploys from a different account**, so we switch Vercel's own Git deploy **off** (that is the `"git": {"deploymentEnabled": false}` line in `vercel.json`) and let a **GitHub Actions workflow** (`.github/workflows/deploy-vercel.yml`) deploy to Vercel using **Saroj's Vercel token** instead.

> ⚠️ **Do not use Vercel's "Import Git Repository" button (Add New → Project → import the repo).** That is the cross-account path the free plan blocks. The steps below are the working path.

**One-time setup**

1. **Create the token in Saroj's Vercel:** Vercel → **Account Settings → Tokens** → **Create**. Give it a name, scope it to the **team that owns the project** (the team in the workflow's `VERCEL_ORG_ID`), then copy it now — a token is a secret password that lets the workflow act on Saroj's account, and it is shown only once.
2. **Add it to GitHub as a repo secret named `VERCEL_TOKEN`:** open the repo → **Settings → Secrets and variables → Actions → New repository secret** → name `VERCEL_TOKEN`, paste the token. A "secret" is a value GitHub stores encrypted and hides from logs. Or use the GitHub CLI:

   ```powershell
   gh secret set VERCEL_TOKEN --repo sujalbarvaliya16-hub/construction
   ```

3. **Set the app's environment variables in the Vercel project** (Project → Settings → Environment Variables, production):

| Variable | Value |
|---|---|
| `VITE_DATA_SOURCE` | `api` |
| `VITE_API_URL` | `https://<service>.onrender.com` (no slash at the end) |

4. **Nothing else to add:** `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are already written into the workflow — they are IDs, **not** secrets, so they do not go in GitHub.
5. **Deploy:** push to `main`, or open **Actions → Deploy to Vercel → Run workflow**. The job runs `vercel pull` → `vercel build --prod` → `vercel deploy --prebuilt --prod`. If the `VERCEL_TOKEN` secret is missing, the job **skips with a warning** instead of failing.
6. **Connect the two halves:** copy the Vercel address the job prints into Render's `CORS_ORIGIN`, then redeploy Render.

## 4. First login

Open the Vercel address and type the `APP_PASSWORD`. On a new, empty database the app loads the demo data once.
To load real data instead, go to Settings → Backup / Restore and import a backup file.

## Run on this computer

```powershell
cd server; npm install; npm run dev      # backend on http://localhost:4100 (reads server/.env)
npm run dev:api                          # frontend using that backend (reads .env.api)
npm run dev                              # frontend with browser-only demo data
```

## Full forms

| Short | Full form | Meaning here |
|---|---|---|
| ENV | Environment variable | A setting given to the app from outside the code (passwords, addresses) |
| API | Application Programming Interface | The backend address the app sends data to |
| URL | Uniform Resource Locator | A web address |
| DB | Database | Where the data is stored (Supabase Postgres) |
| SQL | Structured Query Language | Language used to talk to the database |
| CORS | Cross-Origin Resource Sharing | Rule that lets only your Vercel site call the backend |
| SSL / TLS | Secure Sockets Layer / Transport Layer Security | Encryption between the backend and the database |
| HTTPS | Hypertext Transfer Protocol Secure | Encrypted web traffic |
| IPv4 / IPv6 | Internet Protocol version 4 / 6 | Two kinds of internet addresses |
| VITE_ | (Vite prefix) | Only variables starting with `VITE_` reach the browser; never put secrets in them |
| RLS | Row Level Security | Supabase rule that blocks direct public access to the table |
| JWT / token | JSON Web Token (here: a signed login token) | Proof that you logged in, kept in the browser |
| Node | Node.js | JavaScript runtime that runs the backend |
| PORT | Network port | The number the backend listens on (Render sets it) |

## Cache on each device

The app keeps a copy of the data on each computer or phone (IndexedDB in the browser).
- Add, edit and delete show at once and are saved on the device first. Only that one change is then sent to Render → Supabase.
- Screens read from the device copy. The server is checked in the background (at most once a minute per table, and when you come back to the tab), so changes made by others appear on their own.
- Without internet, changes wait on the device and are sent in order when the connection is back. The sidebar shows "All changes saved", "Saving…" or how many changes are waiting.


## Roles (Admin and one more)

- **Admin** sees everything, including Settings. It signs in with `APP_PASSWORD`, or with a new password the admin chooses in Settings. `APP_PASSWORD` keeps working as a spare key.
- The **second role** (called "Staff" until you rename it) signs in with its own password. The admin sets that password (and can change their own) and picks the modules it can open in **Settings → Roles & access**. No new environment variable is needed: the password is stored on the server as a salted hash.
- The second role can read and add entries in its modules, but the server refuses changes to company settings, whole-table restores and the password itself.
- Anyone who knew the old login still works as Admin. Everybody signs in again once after this update.

 
