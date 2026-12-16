# HOPE FOUNDATION — Donation Register App

An offline-first Android application for **HOPE FOUNDATION** with local **SQLite** storage and automatic **Supabase** PostgreSQL cloud sync.

## Features

1. **HOPE FOUNDATION Branding & App Icon**: Uses the official circular HOPE FOUNDATION logo across the Android launcher icon, splash screen, dashboard, and register views.
2. **Updatable Registers (Default 4)**: Starts with `Register 1`, `Register 2`, `Register 3`, and `Register 4`. Register names are editable and users can add or delete registers anytime.
3. **Dynamic Donor Entries Across 12 Months**:
   - Table displays sticky `Sr.No` + `Donor Name` and horizontally scrollable `Jan (₹)`–`Dec (₹)` columns.
   - Always maintains one empty trailing row at the bottom so new entries can be typed immediately without tapping an "Add Row" button.
   - Automatically paginates large registers (`30` entries initially, expanding in batches of `30`) while keeping the trailing empty row accessible and including hidden entries in totals.
4. **Totals, Copy Forward & New Sheet**:
   - Prominent **TOTAL** row above the table and expand button, plus per-month column totals in the table footer.
   - **Copy Forward**: copies selected month amounts across all donor rows to the next month (warns before overwriting existing data; disabled on December).
   - **New Sheet**: clears only the selected month's amounts after confirmation.
5. **Offline-First SQLite + Supabase Sync + CSV/JSON Backup**:
   - Works 100% offline via local Android SQLite (`HopeStorageModule.kt`).
   - Syncs automatically with Supabase (`hf_registers`, `hf_entries`) when online using `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY`.
   - Export to Excel/CSV (`.csv`) and backup/restore (`.json`) via Android Storage Access Framework or local snapshots.

## Verification & Build

```sh
npm run lint
npm run typecheck
npm test
```

GitHub Actions (`.github/workflows/android_build.yml`) injects `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from repository secrets into `.env` and builds/publishes the signed release APK on every push to `main`.
