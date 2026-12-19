# Security Summary

**Reviewed Files**: 14 (`server.ts`, `src/middleware/auth.ts`, `src/lib/firebase.ts`, `src/lib/firebase-admin.ts`, `src/db/index.ts`, `src/db/schema.ts`, `src/db/users.ts`, `src/db/settings.ts`, `src/db/budget.ts`, `src/types/budget.ts`, `src/utils/excelParser.ts`, `src/utils/exporters.ts`, `src/components/UsersSettingsView.tsx`, `src/components/ImportExcelView.tsx`, `src/App.tsx`, `package.json`, `vite.config.ts`)
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| User Directory Exposure | `server.ts`, `src/components/UsersSettingsView.tsx` | `server.ts:155`, `UsersSettingsView.tsx:18` | Any signed-in user (`viewer` or `operator`) could query `GET /api/users` and retrieve all staff names, email addresses, roles, and login timestamps. | Medium | Fixed | Restricted `GET /api/users` with `requireRole(['admin'])` and updated the UI to only display the signed-in user's own profile when the user is not an Admin. |
| Cross-User Batch Tampering & Deletion | `server.ts`, `src/db/budget.ts`, `src/components/ImportExcelView.tsx` | `server.ts:312`, `server.ts:403`, `server.ts:448` | Any `operator` could append rows to, finalize, or delete another user's or Admin's import batch by passing its `batchId`, and malformed non-UUID IDs caused unhandled PostgreSQL `22P02` errors. | High | Fixed | Added UUID format validation (`isValidUuid`), `getImportBatchById` lookup (`404` if missing), and strict ownership checks (`importedByUserId === req.dbUser.id` or `admin`, else `403`), plus consistent year matching. |
| Least-Privilege Default Role | `src/db/users.ts` | `30` | Newly self-registered Google accounts after the first Admin defaulted to `operator`, granting immediate Excel database import/write access before Admin review. | Medium | Fixed | Changed the default role for subsequent new accounts to `viewer` (read-only) so an Admin must explicitly grant `operator` or `admin` privileges. |
| Admin Self-Demotion Lockout | `server.ts` | `197` | `PATCH /api/users/:id` prevented self-deactivation but allowed an Admin to downgrade their own role to `viewer` or `operator`, risking a zero-admin lockout. | Medium | Fixed | Blocked self-demotion when `req.dbUser.id === userId` and `role !== 'admin'`, and rejected unknown role values with HTTP `400`. |
| Unvalidated Import Numbers & Search Wildcards | `server.ts`, `src/db/budget.ts` | `server.ts:249`, `server.ts:341`, `budget.ts:43` | Invalid `jumlah` values were silently coerced to `0.00`, year bounds were unchecked above 2000, and `%` / `_` characters in `search` acted as unescaped SQL `ILIKE` wildcards. | Medium | Fixed | Enforced finite numeric validation on every `jumlah` cell (`400` on invalid numbers), bounded years to `2000–2100`, bounded `page`/`pageSize` against `NaN`, and escaped `\\`, `%`, and `_` in `ILIKE` search filters. |
| Production Headers, API Fallback & Node Start Compatibility | `server.ts`, `src/lib/firebase-admin.ts`, `package.json` | `server.ts:71`, `server.ts:651`, `firebase-admin.ts:5` | Unknown `/api/*` paths fell through to the SPA HTML response in production, security headers were missing, and `firebase-admin.ts` used an unattributed JSON import incompatible with native Node execution. | Low | Fixed | Added `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `trust proxy`, JSON `404`/`400`/`500` API handlers, `fs.readFileSync` config loading in `firebase-admin.ts`, and `"start": "node server.ts"` for Node 22 production runs. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Token Verification | `src/middleware/auth.ts`, `src/lib/firebase.ts`, `src/lib/firebase-admin.ts` | Every `/api/*` data endpoint (except `/api/health`) requires a valid Firebase ID token verified server-side via `adminAuth.verifyIdToken()`, and checks `dbUser.aktif` before proceeding. |
| Database Queries & Pool Stability | `src/db/budget.ts`, `src/db/users.ts`, `src/db/settings.ts`, `src/db/index.ts` | All PostgreSQL queries use Drizzle ORM parameterized builders (`eq`, `and`, `ilike`, tagged `sql`). Database credentials use discrete `SQL_*` environment variables on a singleton lazy pool without eager startup `connect()` probes. |
| Secret & Credential Handling | `.env.example`, `src/lib/firebase.ts`, `server.ts` | No private database passwords, service keys, or API secrets exist in client-side source code (`src/`). Only public Firebase Web client identifiers are bundled in `firebase-applet-config.json`. |
| XSS & DOM Rendering | `src/App.tsx`, `src/components/*` | All UI views use standard React JSX text binding with zero `dangerouslySetInnerHTML`, `innerHTML`, `eval()`, or dynamic script injection. |
| Excel & PDF Dependencies | `src/utils/excelParser.ts`, `src/utils/exporters.ts`, `package.json` | `bun audit` flagged `xlsx@0.18.5` (prototype pollution / ReDoS advisories; no newer patched version is published on the public npm registry) and `exceljs` / `esbuild` transitive advisories. In this app, `xlsx` runs strictly inside the authenticated user's browser on their uploaded file and never on the Express server, and `exceljs` is used solely to generate outbound `.xlsx` downloads. Recommended operational practice: only upload trusted SIPD/BPKAD Excel workbooks. |

### Production Readiness & Database Integrity Check
- **PostgreSQL Live Check**: Verified Cloud SQL (`asia-southeast1`) tables contain active production data (`1` admin user, `1` app settings record, `2` import batches, `4,181` budget line items in `anggaran_belanja`).
- **Build & Type Check**: Verified Vite production bundle (`npm run build`), TypeScript strict check (`tsc --noEmit`), and native Node `v22.24.0` backend module resolution (`node server.ts` compatibility).
- **Environment Checklist**: Ensure `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, and `NODE_ENV=production` are configured in the production deployment environment.

---

## PoC Verification

### 1. Unauthorized User Directory Access (`GET /api/users`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Check on User Listing Endpoint |
| Impact | Medium |
| Affected File | `server.ts:155` |
| Test Scenario | Authenticated non-admin (`viewer` or `operator`) sends `GET /api/users` with a valid Bearer ID token. |

#### How It Was Fixed
Added `requireRole(['admin'])` middleware to `GET /api/users`, and updated `UsersManagementView` (`src/components/UsersSettingsView.tsx:18`) so non-admin clients only render their own `currentUser` profile without issuing an unauthorized request.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/users` arrives with Bearer token for a `viewer` user | Enters `requireAuth` (`src/middleware/auth.ts:21`) |
| 2 | `adminAuth.verifyIdToken()` succeeds and loads `req.dbUser` with `role: 'viewer'` | Passes `requireAuth` |
| 3 | Middleware executes `requireRole(['admin'])` (`server.ts:158` -> `src/middleware/auth.ts:58`) | `!allowedRoles.includes('viewer')` evaluates true |
| 4 | Server returns HTTP `403` JSON `{ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' }` | **Blocked Safely** |

---

### 2. Cross-User Batch Manipulation & Malformed UUID Crash (`POST /api/import/batch`, `DELETE /api/batches/:id`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Resource Ownership Check & Invalid UUID Handling |
| Impact | High |
| Affected File | `server.ts:297-332`, `server.ts:443-462` |
| Test Scenario | Operator A sends `DELETE /api/batches/<admin-batch-uuid>` or sends `POST /api/import/batch` with `batchId: "not-a-uuid"`. |

#### How It Was Fixed
Added `isValidUuid()` validation before hitting PostgreSQL, queried the target batch via `getImportBatchById()`, verified batch existence (`404`), and verified `existingBatch.importedByUserId === req.dbUser.id || req.dbUser.role === 'admin'` (`403`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malformed `batchId: "not-a-uuid"` reaches `POST /api/import/batch` (`server.ts:298`) or `DELETE /api/batches/:id` (`server.ts:444`) | `isValidUuid()` returns `false`; returns HTTP `400` before touching PostgreSQL |
| 2 | Valid UUID belonging to Admin arrives from Operator A | `getImportBatchById()` returns Admin's batch (`importedByUserId: 1`) |
| 3 | Ownership guard at `server.ts:318` / `server.ts:454` compares `req.dbUser.role !== 'admin'` and `existingBatch.importedByUserId !== req.dbUser.id` | Condition matches (`1 !== 2`) and returns HTTP `403` |
| 4 | Database rows and batch metadata remain untouched | **Blocked Safely** |

---

### 3. Privilege Escalation via Default Self-Registration Role

#### Summary
| Field | Value |
|---|---|
| Issue Type | Over-Privileged Default Role on Account Creation |
| Impact | Medium |
| Affected File | `src/db/users.ts:30` |
| Test Scenario | A new external Google account signs in for the first time after the Admin account already exists. |

#### How It Was Fixed
Updated `getOrCreateUser()` in `src/db/users.ts` to assign `'viewer'` (read-only) rather than `'operator'` when `isFirstUser` is `false`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | New Google user completes Firebase sign-in and calls `GET /api/me` | `requireAuth` calls `getOrCreateUser()` (`src/middleware/auth.ts:41`) |
| 2 | `totalUsersResult` count is `>= 1` (`isFirstUser === false`) (`src/db/users.ts:21`) | Inserts new user with `role: 'viewer'` (`src/db/users.ts:30`) |
| 3 | User attempts `POST /api/import/start` | `requireRole(['admin', 'operator'])` at `server.ts:223` rejects with HTTP `403` |
| 4 | New user can only view permitted analytics until promoted by an Admin | **Handled Safely** |

---

### 4. Admin Self-Demotion Lockout (`PATCH /api/users/:id`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Self-Lockout Logic Flaw |
| Impact | Medium |
| Affected File | `server.ts:197` |
| Test Scenario | Sole Admin sends `PATCH /api/users/1` with `{ "role": "viewer" }`. |

#### How It Was Fixed
Added an explicit guard checking `req.dbUser?.id === userId && role !== undefined && role !== 'admin'` and returning HTTP `400`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin (`id: 1`) sends `PATCH /api/users/1` with `{ "role": "viewer" }` | Enters handler after `requireRole(['admin'])` (`server.ts:173`) |
| 2 | Role allowlist passes `'viewer'`, then self-demotion guard executes at `server.ts:197` | `req.dbUser?.id === 1 && 'viewer' !== 'admin'` is `true` |
| 3 | Server returns HTTP `400` (`Anda tidak dapat menurunkan hak akses admin akun Anda sendiri.`) without calling `updateUserById` | **Blocked Safely** |

---

### 5. Invalid Numeric Import Payload & Search Wildcard Escaping

#### Summary
| Field | Value |
|---|---|
| Issue Type | Silent Financial Data Corruption & Unescaped `ILIKE` Wildcards |
| Impact | Medium |
| Affected File | `server.ts:341`, `src/db/budget.ts:43` |
| Test Scenario | Crafted `POST /api/import/batch` sends `jumlah: "NaN"` or `GET /api/budget/rows?search=%%%%` |

#### How It Was Fixed
Rejected non-finite `jumlah` values in `POST /api/import/batch` with HTTP `400` instead of coercing to `'0.00'`, and escaped `\`, `%`, `_` plus capped `search` length at 120 characters in `buildFilterWhere`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request passes `rows: [{ ..., jumlah: "abc" }]` to `POST /api/import/batch` | Enters row validation loop at `server.ts:335` |
| 2 | `Number.isFinite(Number(row.jumlah))` fails at `server.ts:342` | Returns HTTP `400` immediately; no partial chunk is inserted |
| 3 | Request passes `?search=100%` to `GET /api/budget/rows` | `buildFilterWhere` escapes `%` to `\\%` (`src/db/budget.ts:43`) and binds via parameterized Drizzle `ilike()` |
| 4 | Financial integrity is preserved and wildcard scans are prevented | **Handled Safely** |
