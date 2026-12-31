# Recall AI

**Local-first, offline-capable personal memory, universal capture, expense/reminder extraction, and grounded RAG chat mobile application built with React Native, Expo Dev Builds, SQLite + FTS5, and `aurx.ai`.**

---

## Architecture Overview

Recall AI enforces a **Local-First Source of Truth** and a strict **Transport Adapter Boundary**:

1. **Local-First SQLite (`expo-sqlite` + Drizzle ORM + FTS5):**
   - All captures, synthesized memories, extracted expenses (stored in integer minor units such as cents/paise), reminders, calendar events, memory graph links, chat history, and citations live in local SQLite (`src/db/schema.ts`).
   - Full-text search uses SQLite FTS5 (`memories_fts` with `tokenize = 'porter unicode61'`) and BM25 ranking for instant `< 50 ms` offline retrieval.
2. **Durable Sync Outbox (`sync_outbox` + `outboxProcessor.ts`):**
   - Captures are persisted locally first with UUIDv4 primary keys and SHA-256 idempotency keys (`sha256Checksum` computed from file bytes or `trimmedText` for text-only captures in `capturePipeline.ts`).
   - Background workers flush `extract_capture`, `upload_aurx_doc`, and `delete_aurx_doc` mutations with exponential backoff (`max_retries = 5` before `dead_letter`). Cloud uploads are strictly gated by explicit user consent (`cloudSyncConsent`).
3. **3-Tier AI Routing (`IAiService`):**
   - **Tier 1 (`AurxAiAdapter`):** Connects to `aurx.ai` (`/api/v1/chat/stream` SSE via `ReadableStream` + `TextDecoder`, `/api/v1/documents`, `/api/v1/health`) with a `15,000 ms` `AbortSignal` timeout.
   - **Tier 2 (Offline FTS5 Fallback):** When offline, on network/timeout errors, or when `aurx.ai` emits `retrieval_empty`, chat automatically falls back to local `memories_fts` BM25 matches labeled **`Offline Local Match`**.
   - **Tier 3 (`MockAiAdapter`):** Deterministic local SSE simulation and regex/heuristic receipt, reminder, and event extraction for zero-key offline development and testing.
4. **Human-in-the-Loop (HITL) & OWASP Guardrails:**
   - Pre-flight PII/credential redaction (`securityGuardrails.ts`) masks Luhn-valid card PANs, CVVs, SSNs, `aurx_live_*` tokens, `Bearer` headers, and `sk-*` keys before cloud requests.
   - Untrusted capture text is redacted, screened for prompt injection, XML-escaped, and wrapped in `<captured_document untrusted="true">` via `wrapUntrustedDocument()` in both `aurxAiAdapter.ts` and `aurxApi.ts`.
   - State-mutating actions (`verify_expense` with `confidence < 0.75`, `upload_aurx_doc`, `delete_aurx_doc`, `schedule_reminder_notification`, and `create_calendar_event`) are gated by `enqueueHitlCard` / `HitlApprovalCard` and executed via `executeHitlApproval`.
5. **Reliability & Release Hardening:**
   - Root `ErrorBoundary` (`src/app/ErrorBoundary.tsx`) wraps the application tree in `src/app/App.tsx`, and `BootstrapShell` renders `ErrorFallbackView` with a wired `retry` handler on `bootstrapError`.
   - `app.config.ts` explicitly sets `android.allowBackup: false`, `android.versionCode: 1`, and `ios.buildNumber: '1'`; `modules/recall-android-capture/android/build.gradle` enables `lintOptions { abortOnError true }`.

---

## Tech Stack & Module Structure

- **Framework:** React Native `0.88.2`, Expo `^58.1.3` (`expo-dev-client`), TypeScript (`strict: true`)
- **State & Networking:** Redux Toolkit + RTK Query (`aurxApi.ts`), `NetInfo` connectivity listener
- **Persistence:** `expo-sqlite`, `drizzle-orm`, `expo-secure-store`, `expo-file-system`
- **UI & Motion:** React Navigation (Native Stack + Bottom Tabs), `@shopify/flash-list`, `react-native-reanimated` (with `useReducedMotion()`), `lucide-react-native`
- **Validation & Testing:** Zod v4, Jest `30.x` (`jest-expo`), React Native Testing Library

```text
├── app.config.ts                     # Expo config, permissions, recall:// scheme, allowBackup: false
├── modules/
│   └── recall-android-capture/       # Local Expo Module (Kotlin) for Android ACTION_SEND Share Intent
│       └── android/                  # build.gradle, AndroidManifest.xml, RecallCaptureModule.kt, ShareIntentActivity.kt
├── src/
│   ├── app/                          # Root App, ErrorBoundary, navigation (linking, navigationGuard), bootstrap retry
│   ├── core/                         # Dark charcoal theme tokens, typography, motion, shared UI, utils
│   ├── db/                           # Drizzle schema, SQLite migrations, repositories
│   ├── features/                     # home, capture, timeline, chat, expenses, reminders, settings
│   ├── services/
│   │   ├── ai/                       # IAiService, Zod schemas, SSE parser, AurxAiAdapter, MockAiAdapter, guardrails
│   │   ├── storage/                  # SecureStore credentials, kv-store prefs, managed mediaFileStore
│   │   └── sync/                     # Outbox processor & NetInfo sync dispatcher
│   └── store/                        # Redux Toolkit store, slices, and aurxApi RTK Query slice
└── .github/workflows/ci.yml          # Typecheck + Jest and Android Gradle build on push/PR/dispatch
```

---

## Prerequisites & Local Setup

- **Node.js:** 20 LTS or newer
- **Package Manager:** npm
- **Native Tooling (for device/emulator builds):** Android Studio (SDK 35+, JDK 17) or Xcode (macOS for iOS)

```bash
# 1. Install dependencies
npm install

# 2. Verify TypeScript & Jest test suite
npm run typecheck
npm run test:ci

# 3. Generate native Android/iOS projects for dev client builds
npx expo prebuild
```

---

## `aurx.ai` & Mock Mode Configuration

Recall AI ships in **Mock Mode** by default so every feature works offline without external credentials.

To connect a live `aurx.ai` instance:
1. Open the **Settings** tab/modal (`SettingsAuthScreen` via the Home header gear icon).
2. Toggle **Mock Mode** off.
3. Enter your `aurx.ai` Base URL, API token (`aurx_live_*`), and optional Organization / Project IDs.
4. Tap **Test Health** (`/api/v1/health`) and optionally enable **Cloud Sync Consent** to allow `sync_outbox` document uploads.

Credentials are stored exclusively in `expo-secure-store` (never in SQLite or `AsyncStorage`).

---

## Scripts & Verification

| Script | Command | Purpose |
|---|---|---|
| Start Dev Client | `npm start` | Launch Metro bundler for `expo-dev-client` |
| Run Android | `npm run android` | Build & launch Android dev client |
| Run iOS | `npm run ios` | Build & launch iOS dev client |
| Typecheck | `npm run typecheck` | Run `tsc --noEmit` with strict TypeScript |
| Unit & Integration Tests | `npm run test:ci` | Run `jest --runInBand` across all suites |

Current `REL-01` verification status:
- `npm run typecheck`: **PASS**
- `npm run test:ci`: **PASS** (**13/13** suites, **61/61** tests)

---

## Deep Links & Android Share Intent

- **Deep Link Scheme (`recall://`):**
  - `recall://capture` → Opens `UniversalCaptureModal`
  - `recall://memory/:id` → Opens `MemoryDetailScreen`
  - `recall://chat/:sessionId` → Opens `AiChatScreen` on the target session
- **Android Share Intent (`modules/recall-android-capture`):**
  - Native Android module under `modules/recall-android-capture/android/` (`build.gradle` with `abortOnError true`, `src/main/AndroidManifest.xml`, `RecallCaptureModule.kt`, and `ShareIntentActivity.kt`).
  - `ShareIntentActivity` registers `ACTION_SEND` (`text/plain`, `image/*`, `application/pdf`) and `ACTION_SEND_MULTIPLE` (`image/*`), enforces scheme allowlisting (`content`, `file`, `http`, `https`) and length caps, and emits/stores payloads via `RecallCaptureModule`.
  - The JS bridge (`src/index.ts`) uses `requireOptionalNativeModule` from `expo-modules-core` with `EventSubscription`, validates payloads with Zod (`ShareIntentPayloadSchema`), and routes them into `UniversalCaptureModal`. Non-Android platforms resolve cleanly as a no-op.

---

## CI/CD

`.github/workflows/ci.yml` runs on every push and pull request to `main` (and `workflow_dispatch`):
- `verify`: `npm ci` → `npx tsc --noEmit` → `npx jest --runInBand`
- `android-build` (runs automatically after `verify` on every `push` to `main`, `pull_request` to `main`, and `workflow_dispatch`): `npx expo prebuild --platform android --non-interactive` → `./gradlew assembleRelease` with APK artifact upload. All 6 GitHub Actions references are pinned to 40-character commit SHAs with zero hardcoded secrets.
- `.gitignore` anchors root prebuild output to `/android/` so `modules/recall-android-capture/android/` stays tracked in Git.

---

## Remaining Store-Release Prerequisites

`REL-01` code verification is complete. External/user-owned items remaining before Google Play Console submission:
- Provision a release signing keystore (EAS Build or GitHub Actions Secrets + Gradle signing config).
- Add Play Store visual assets (`assets/` icon, adaptive icon, splash) and switch release CI to signed AAB (`bundleRelease`).
- Publish a Privacy Policy URL and complete Play Console Data Safety, Content Rating, and App Access disclosures.
- Optionally add ESLint (`npm run lint`), crash reporting (Sentry / Crashlytics), and R8 minification testing.
- Complete on-device Android QA (cold/warm share intents, permission denials, TalkBack, `fontScale`).
