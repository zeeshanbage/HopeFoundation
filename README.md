# HOPE FOUNDATION — Offline Donation Register App

A completely offline Android application for **HOPE FOUNDATION** to maintain monthly donation records across **10 independent registers**, **12 monthly sheets per register**, and **100 donor columns per month**, backed by transactional local **SQLite** storage.

## Tech Stack

Aligned with the existing Android React Native + Expo stack:
- **React Native** `0.85.3` / **Expo** `56.0.12` / **React** `19.2.3` / **TypeScript** `~6.0.3`
- **Native Android SQLite & Storage Access Framework Module**: `android/app/src/main/java/com/hopefoundation/register/HopeStorageModule.kt`
  - Uses Android's built-in `SQLiteOpenHelper` with Write-Ahead Logging (WAL) and atomic transactions.
  - Uses Android Storage Access Framework (`ACTION_CREATE_DOCUMENT` / `ACTION_OPEN_DOCUMENT`) for offline CSV/Excel and JSON backup export/restore with zero cloud or internet permissions.
- **UI**: Mobile-first Blue, White, and Subtle Green theme (`src/theme/theme.ts`), `@expo/vector-icons`, `react-native-safe-area-context`.

## Features

1. **Splash Screen & Branding**: Custom HOPE FOUNDATION logo on both the native splash screen, in-app splash screen, and dashboard header.
2. **10 Independent Registers**: `Register 1` through `Register 10` on the home dashboard with live Indian currency (`₹`) totals and active month counts.
3. **12 Monthly Sheets per Register**: `January` through `December`, each stored independently.
4. **100 Donor Columns with Expandable Visibility**:
   - Displays 1 Serial Number column (`S.No.`) + 100 horizontally scrollable donor columns (`Donor 1`–`Donor 100`).
   - Initially displays **30 donor columns**; clicking **`+`** reveals the next 30 columns (`30 → 60 → 90 → 100`) without resetting any entered data.
5. **Prominent TOTAL Row Above `"+"` Button**:
   - Positioned above the donation table and above the `"+"` button.
   - Immediately sums all 100 donor amounts (including hidden columns `31–100`) in Indian currency format (`₹1,25,000`).
6. **Copy Forward**:
   - Copies all 100 donor values (including hidden columns) from the current month to the next month in the same register (`January → February ... November → December`).
   - Disabled for December; asks confirmation and warns clearly if the destination month already contains data; automatically opens the next month after copying.
7. **New Blank Sheet**:
   - Resets only the selected month to 100 empty donor values after confirmation, updating the total to `₹0`.
8. **Backup, CSV/Excel Export & Restore**:
   - Export full `.json` backup or Excel-compatible UTF-8 BOM `.csv` to device storage.
   - Restore from `.json` backup files or quick local snapshots with validation and overwrite confirmation.

## Project Structure

```text
HopeFoundation/
├── App.tsx
├── index.js
├── app.json
├── package.json
├── src/
│   ├── components/
│   │   ├── BackupRestoreModal.tsx
│   │   ├── ConfirmDialog.tsx
│   │   ├── HopeLogo.tsx
│   │   └── SplashScreen.tsx
│   ├── screens/
│   │   ├── DashboardScreen.tsx
│   │   └── MonthlyRegisterScreen.tsx
│   ├── services/
│   │   └── StorageService.ts
│   ├── theme/
│   │   └── theme.ts
│   ├── types/
│   │   └── donation.ts
│   └── utils/
│       └── donationUtils.ts
├── __tests__/
│   ├── donationUtils.test.ts
│   └── AppIntegration.test.tsx
└── android/
    └── app/src/main/java/com/hopefoundation/register/
        ├── HopeStorageModule.kt
        ├── MainActivity.kt
        └── MainApplication.kt
```

## Replacing the Logo

- In-app emblem: update `src/components/HopeLogo.tsx`.
- Android launcher icons & splash screen: replace `mipmap-*/ic_launcher.png`, `mipmap-*/ic_launcher_round.png`, and `drawable-*/splashscreen_logo.png` under `android/app/src/main/res/`.

## Verification & Build Instructions

### Run TypeScript Check and Tests
```sh
npm run typecheck
npm test
```

### Build Release Android APK
Prerequisites:
- **JDK 17** (`JAVA_HOME` configured)
- **Android SDK** (`ANDROID_HOME` configured, SDK 36 & Build Tools 35/36)
- **Node.js >= 22**

```sh
cd android
./gradlew assembleRelease
```

On Windows:
```powershell
cd android
.\gradlew.bat assembleRelease
```

The compiled APK will be generated at:
`android/app/build/outputs/apk/release/app-release.apk`

