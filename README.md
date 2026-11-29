# QuickBiz – Smart Business Card Scanner APP

<p align="center">
  <img src="mobile/assets/images/icon.png" alt="QuickBiz App Icon" width="120" height="120" style="border-radius: 24px;" />
</p>

<p align="center">
  <strong>An intelligent, offline-first mobile application that transforms physical business cards into structured digital contacts using on-device OCR, multi-field regex parsing, native address book integration, and secure cloud synchronization.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React_Native-0.81.5-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React Native" />
  <img src="https://img.shields.io/badge/Expo-SDK_54-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo" />
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Google_ML_Kit-Text_Recognition_v2-4285F4?style=flat-square&logo=google&logoColor=white" alt="Google ML Kit" />
  <img src="https://img.shields.io/badge/Node.js-20_LTS-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express-5.2-000000?style=flat-square&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/MongoDB-Atlas_Mongoose_9-47A248?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/Security-JWT_%2B_Bcrypt-FA520F?style=flat-square" alt="Security" />
</p>

---

## 🎯 Problem & Solution

### The Real-World Problem
Every day, professionals collect paper business cards at conferences, sales meetings, and networking events. Traditional business card management suffers from critical friction:
- **High Loss Rate**: Paper cards are easily misplaced, damaged, or discarded.
- **Tedious Manual Entry**: Manually typing names, phone numbers, emails, addresses, and job titles into phone address books is slow and error-prone.
- **Duplicate & Fragmented Data**: Repeated contacts create clutter without warning.
- **Zero Searchability**: Physical cards cannot be filtered by category (Client, Investor, Partner) or searched instantly by keywords.

### How QuickBiz Solves It
QuickBiz combines on-device machine learning with structured parsing and cloud synchronization:
1. **Sub-Second On-Device OCR**: Captures business cards with the camera and extracts raw text locally using Google ML Kit (no external API calls or latency).
2. **Deterministic Rule-Based Parser**: Automatically identifies names, job titles, companies, emails, phone numbers, websites, and addresses.
3. **Extraction Quality Scoring**: Calculates a confidence score (0–100%) so users know exactly which fields might need a quick check.
4. **Offline-First Storage**: Saves contacts locally in `AsyncStorage` immediately and queues updates for automatic synchronization when online.
5. **One-Tap Native Contact Sync**: Exports cards directly into the device's native address book via `expo-contacts`.

---

## ✨ Key Features

- 📸 **Camera Card Scanner**: Live camera viewfinder with card alignment frame, flash/torch toggle, camera flip, and capture review.
- ⚡ **On-Device ML Kit OCR**: Native text recognition running locally on the device using Google ML Kit Text Recognition v2 (`expo-mlkit-ocr`). Zero per-scan API cost and privacy-first text extraction.
- 🧠 **Smart Field Parser**: Rule-based categorization extracting:
  - Full Name (filtered against dictionary keywords & company suffixes)
  - Job Title / Designation (checked against 35+ executive & technical titles)
  - Company Name (recognized via legal suffixes and corporate keywords)
  - Multiple Phone Numbers (mobile, office, landline, fax categorization)
  - Multiple Email Addresses (strict RFC-compliant regex validation)
  - Physical / Office Address (street, building, PIN/ZIP code detection)
  - Websites & Portfolio URLs (domain normalization)
- 📊 **Quality Score Badge**: Visual 0–100% extraction quality score highlighting completeness.
- 🪪 **My Digital Card with QR Code**: Build your own offline-ready digital business card with custom accent themes, per-field QR sharing toggles (`officeAddress` and `note` default off), compact vCard 3.0 QR payload warnings (>600 / >1200 chars), bright full-screen wake-locked QR mode, cloud last-write-wins sync (`GET`/`PUT /api/auth/profile-card`), and image/vCard/text sharing.
- 📈 **On-Device Directory Insights & Analytics**: Local-only SVG charts for weekly scans (`8w` / `12w` / `26w`), week-over-week growth deltas, category/source breakdowns, top companies, top events (`metAt`), activity streaks, and data-quality drill-downs into Contacts.
- 📷 **QR Code & Digital Card Scanner**: Toggle QR mode on the live camera viewfinder to parse vCard 2.1/3.0/4.0, MECARD, and plain URL/email/phone QR codes with haptic feedback.
- 🖼️ **On-Device Card Thumbnails**: Optionally save compressed card photo thumbnails (max 800px, JPEG 0.7) locally under `cardImages/` without uploading images to the server, with full-screen zoom, replace/remove controls, orphan cleanup, and storage telemetry.
- 🔔 **Follow-Up Reminders**: Schedule local follow-up notifications (`Tomorrow 9am`, `In 3 days`, `Next week`, or custom date/time picker) synced cleanly with `Home > Upcoming follow-ups` and notification deep linking.
- ✅ **Bulk Select Actions**: Long-press contacts to multi-select for batched deletion (`POST /api/contacts/bulk-delete`), bulk category updates, and bulk CSV/vCard export while keeping search/filters intact.
- 📝 **Notes, Favorites, Custom Tags & Export**: Record `notes`, `metAt`, and `metDate`, favorite contacts, filter by up to 10 lowercase tags, sort contacts, auto-suggest categories, open WhatsApp/LinkedIn quick actions, and export `.vcf` / `.csv`.
- 👥 **Category Grouping**: Tag contacts as `Client`, `Recruiter`, `Investor`, `Developer`, `Business Partner`, `Customer`, `Friend`, or `Other`.
- 🔍 **Instant Text Search**: Live search across contact names, companies, designations, emails, phone numbers, notes, `metAt`, and tags.
- 📱 **Native Phone Contacts Integration**: Export scanned contacts directly into the device's native address book with one tap (`expo-contacts`).
- 🛡️ **Duplicate Collision Warning**: Server-side and client-side duplicate detection flagging matching emails or phones with an optional "Force Save / Overwrite" bypass.
- 🔄 **Offline-First Synchronization**: Fully functional without internet connection. Queues pending creates, updates, and deletes, syncing automatically upon network restoration.
- 🔐 **Secure JWT Auth & Password Reset**: User accounts with `bcryptjs` password hashing, `tokenVersion` session invalidation, rate-limited 6-digit email reset codes (with Nodemailer SMTP or non-production console fallback), and strict user data isolation.

---

## 🔄 Complete Application Flow

```mermaid
flowchart TD
    A[Launch QuickBiz App] --> B{Authenticated?}
    B -- No --> C[Sign In / Sign Up Screen]
    C -->|JWT Generated| D[Home Dashboard]
    B -- Yes --> D

    D --> E[Tap 'Scan Business Card']
    E --> F[Camera Capture Viewfinder]
    F -->|Capture Image| G[Google ML Kit OCR Engine]
    G -->|Raw Text Blocks| H[Contact Parser Service]
    H -->|Structured Contact + Quality Score| I[Review & Edit Screen]

    I --> J{User Confirms & Saves}
    J --> K[Local Storage AsyncStorage]
    J --> L{Save to Native Address Book?}
    L -- Yes --> M[expo-contacts API]
    L -- No --> N[Skip Native Sync]

    K --> O{Online & Connected?}
    O -- Yes --> P[Express REST API]
    P --> Q[(MongoDB Atlas Database)]
    O -- No --> R[Add to Offline Sync Queue]
    R -->|On Reconnect| P
```


## 🏗️ Backend Architecture

The QuickBiz backend is built with a simple, secure, and maintainable Node.js / Express architecture deployed to a cloud hosting environment:

```mermaid
graph LR
    subgraph Mobile Client
        A[React Native / Expo App]
    end

    subgraph Security Layer
        B[Helmet Security Headers]
        C[CORS Origin Filter]
        D[Express Rate Limiters]
        E[JWT Auth Middleware]
    end

    subgraph Express Application
        F[Auth Controller]
        G[Contact Controller]
        H[Auth Service]
        I[Contact Service]
    end

    subgraph Data Layer
        J[Mongoose ODM]
        K[(MongoDB Atlas Cluster)]
    end

    A -- REST HTTPS --> B
    B --> C --> D --> E
    E --> F & G
    F --> H --> J
    G --> I --> J
    J --> K
```

### Backend Responsibilities
- **Stateless Authentication**: Issues HMAC-SHA256 JWT tokens with 30-day expiration.
- **Request Rate Limiting**: Protects authentication endpoints (20 req/15 min) and contact operations (100 req/15 min) against abuse.
- **Strict Data Isolation**: Enforces query-level tenant isolation `{ userId: req.userId }` so users can never read, modify, or delete another user's data.
- **Automatic Cascading Deletions**: Deleting an account (`DELETE /api/auth/account`) automatically wipes all associated contacts from MongoDB.

---

## 📡 Offline-First & Sync Architecture

QuickBiz ensures that network loss never blocks productivity:
1. **Immediate Local Persistence**: Every card scan, edit, or deletion is committed immediately to the device's `AsyncStorage`.
2. **Pending Queue**: Operations that occur while offline receive `syncStatus: 'pending'`.
3. **Automatic Sync on Reconnect**: When network connectivity returns, `syncPendingContacts()` flushes queued creates, updates, and deletes to the server in chronological order.
4. **Login Reconciliation**: Upon logging in on a new device, `handleLoginSync()` merges local guest cards with the user's remote cloud database without creating duplicates.

---

## 🛠️ Technology Stack

| Layer | Technology | Version | Purpose |
|---|---|---|---|
| **Mobile Framework** | React Native | `0.81.5` | Cross-platform mobile foundation |
| **Tooling & Runtime**| Expo SDK | `~54.0.36` | Managed workflow, build tools & native plugins |
| **Language** | JavaScript / TypeScript | `ES2022` / `^5.5.4` | Mobile client in JS/JSX; backend API in TypeScript |
| **Navigation** | Expo Router | `~6.0.24` | File-based routing & tab navigation |
| **Camera** | `expo-camera` | `~17.0.10` | High-resolution viewfinder & image capture |
| **On-Device OCR** | `expo-mlkit-ocr` | `^0.2.7` | Google ML Kit Text Recognition v2 |
| **Native Contacts** | `expo-contacts` | `~15.0.11` | Device address book sync & export |
| **Local Storage** | `@react-native-async-storage` | `2.2.0` | Offline-first contact persistence |
| **Secure Storage** | `expo-secure-store` | `~15.0.8` | Encrypted JWT token storage on iOS/Android |
| **Haptics** | `expo-haptics` | `~15.0.8` | Tactile feedback on scan and buttons |
| **Backend Runtime** | Node.js | `20.x / 22.x` | High-performance asynchronous backend |
| **Web Server** | Express | `^5.2.1` | REST API routing and middleware |
| **Database ODM** | Mongoose | `^9.9.3` | Schema validation and MongoDB indexing |
| **Cloud Database** | MongoDB Atlas | `v7.0+` | Scalable cloud document database |
| **Authentication** | `jsonwebtoken` + `bcryptjs` | `^9.0` / `^3.0` | Stateless JWT sessions & password hashing |
| **API Security** | `helmet` + `cors` + `rate-limit` | `^8.3` / `^8.6` | HTTP protection, origin policy & anti-DDoS |

---

## 📂 Project Architecture

```
QuickBiz/
├── mobile/                        # React Native / Expo Application (JS/JSX)
│   ├── app/                       # Expo Router file-based screens
│   │   ├── (tabs)/                # Bottom Tab Navigation
│   │   │   ├── _layout.jsx        # Tab Bar Configuration
│   │   │   ├── index.jsx          # Home Dashboard (Stats & Actions)
│   │   │   ├── scan.jsx           # Camera OCR Scanner
│   │   │   ├── contacts.jsx       # Contact Directory & Search
│   │   │   └── settings.jsx       # Profile, Storage & Sync Settings
│   │   ├── _layout.jsx            # Root Navigator & Session Restoration
│   │   ├── index.jsx              # Splash Gate & Initial Route Selector
│   │   ├── auth.jsx               # Sign In & Sign Up Screen
│   │   ├── contact-details.jsx    # Single Contact Profile & Actions
│   │   ├── review.jsx             # OCR Extraction Review & Edit Form
│   │   ├── onboarding/index.jsx   # First-run Onboarding Carousel
│   │   └── permissions/index.jsx  # Camera & Contacts Permission Setup
│   ├── assets/                    # App icons, splash screens & assets
│   ├── components/                # Reusable UI Component System
│   │   └── ui/                    # Editorial Buttons, Badges, Headers, Rows
│   ├── constants/                 # Theme, Mistral AI Palette & Categories
│   ├── hooks/                     # Theme & Default Category Hooks
│   ├── services/                  # Business Logic & Core Services
│   │   ├── api.service.js         # REST API Client & Session Manager
│   │   ├── contact-parser.service.js # Regex & Keyword Parsing Engine
│   │   ├── contact.store.js       # Offline-first AsyncStorage & Sync Store
│   │   └── ocr.service.js         # Google ML Kit OCR Wrapper
│   ├── utils/                     # Normalization helpers
│   ├── app.json                   # Expo configuration & native build plugins
│   ├── eas.json                   # Expo Application Services build profiles
│   └── package.json               # Mobile dependencies and run scripts
├── server/                        # Express 5 + TypeScript + Mongoose 9 API
│   ├── src/
│   │   ├── config/                # MongoDB connection setup
│   │   ├── controllers/           # Auth & Contact HTTP controllers
│   │   ├── middleware/            # JWT auth & payload/ObjectId validators
│   │   ├── models/                # User & Contact Mongoose schemas
│   │   ├── routes/                # Express route definitions
│   │   ├── services/              # Auth & Contact business logic
│   │   ├── utils/                 # Server-side input normalizers
│   │   ├── app.ts                 # Security middleware, rate limits, error handler
│   │   └── server.ts              # Server bootstrap & DB connection
│   ├── tsconfig.json
│   └── package.json
├── scripts/
│   └── benchmark_ocr_parser.js    # 15-card OCR parser benchmark (105/105 gate)
├── .github/
│   └── workflows/
│       └── ci.yml                 # Automated CI Pipeline (Typecheck, Lint, Benchmark)
├── package.json                   # Workspace root package manifest
├── README_SCREENSHOTS.md          # 15-screen UI capture inventory
└── README.md                      # Project documentation
```

---

## 🚀 Installation & Setup

### Prerequisites
- **Node.js**: `v20.x` or `v22.x LTS` installed ([nodejs.org](https://nodejs.org))
- **Git**: Installed and configured
- **Expo CLI / EAS CLI**: (Optional for cloud builds) `npm install -g eas-cli`
- **Android Studio** (for Android Emulator) or **Xcode** (for iOS Simulator on macOS)

### 1. Clone the Repository
```bash
git clone https://github.com/devisingh2007/QuickBiz-Smart-Business-Card-Scanner-APP.git
cd QuickBiz-Smart-Business-Card-Scanner-APP
```

### 2. Install Dependencies
```bash
# Install backend and mobile dependencies
npm --prefix server install
npm --prefix mobile install
```

---

## 🔑 Environment Configuration

Create a `.env` file in the `server/` directory (see `server/.env.example`):

```env
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/quickbiz
JWT_SECRET=your-strong-random-secret
CORS_ORIGIN=http://localhost:8081

# Optional SMTP settings for 6-digit password reset emails
# (Omitted in non-production -> reset codes log to the server console)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
MAIL_FROM=QuickBiz <no-reply@quickbiz.app>
```

Create a `.env` file in the `mobile/` directory (see `mobile/.env.example`):

```env
# URL pointing to your QuickBiz backend REST API
EXPO_PUBLIC_API_URL=http://localhost:5000/api
```

> 💡 *For local development with an Android emulator, use `http://10.0.2.2:5000/api`. For an iOS simulator, use `http://localhost:5000/api`.*

---

## 🧪 Verification & CI

Run the automated checks locally (also executed on every `push` and `pull_request` by `.github/workflows/ci.yml`):

```bash
# Server TypeScript check
npm --prefix server run build -- --noEmit

# Mobile ESLint check
npm --prefix mobile run lint

# Feature unit tests (Export, Category Suggestion, QR Parser, Reminders, Bulk Store, Password Reset)
node --test scripts/test_features.js

# OCR Parser Benchmark (requires 105/105)
node scripts/benchmark_ocr_parser.js
```

---

## 📱 Running the App

### Expo Go vs. Expo Development Build
- **Expo Go**: Ideal only for basic UI layout preview. Native modules (`expo-mlkit-ocr`, `expo-notifications`, custom camera/barcode capabilities) require compiling a development build and will not operate natively in Expo Go.
- **Expo Development Build (Required for Full Features)**: Compiles native binaries including Google ML Kit OCR, camera/QR scanner, image manipulator, and local follow-up notifications (`npx expo run:android` or EAS dev client).

### Run on Android (Development Build)
```bash
# From workspace root or mobile/ directory:
npm --prefix mobile run android
```

### Run on iOS (macOS only)
```bash
npm --prefix mobile run ios
```

### Run in Expo Go / Web Preview
```bash
npm --prefix mobile run start
```

---



## 🛡️ Security & Privacy

1. **On-Device Data Processing**: Physical business card photos are processed locally on the phone using Google ML Kit. Images are never uploaded to unverified third-party cloud OCR providers.
2. **On-Device Analytics Only**: All weekly scan charts, category breakdowns, streaks, and quality insights are computed locally from the on-device contact store with zero third-party analytics SDKs or telemetry leaving the device.
3. **Selective Digital Card QR Sharing**: Your My Digital Card QR payload only encodes fields whose per-field `Include in QR` toggle is enabled (with `officeAddress` and `note` disabled by default).
4. **Strong Password Encryption**: Passwords are salted and hashed using `bcryptjs` with 10 rounds before touching MongoDB.
5. **Stateless JWT Tokens**: Authenticated sessions use cryptographically-signed JWTs stored in hardware-encrypted device storage (`expo-secure-store`).
6. **Strict Tenant Isolation**: All database operations query `{ userId }` matching the verified token payload, preventing horizontal privilege escalation.
7. **Anti-Brute Force Protection**: Express rate limiting restricts repeated login and registration requests to prevent credential stuffing.
8. **Input Sanitization**: Request parameters and payloads are validated with strict regular expressions and whitelist rules.

---

## 🎨 Design System & UI Aesthetics

QuickBiz features a custom **Editorial Design System** inspired by modern design language:

```
Warm Cream Canvas (#FFF8E0) ── Sunset Orange (#FA520F) ── Ink (#1F1F1F) ── Sunshine Yellow (#FFD06A)
```

- **Color Palette**:
  - **Primary**: Sunset Orange (`#FA520F`) for primary actions and active states.
  - **Surfaces**: Warm Cream (`#FFF8E0`, `#FFFAEB`) for cards and background panels.
  - **Typography**: Ink (`#1F1F1F`) for high-contrast, comfortable reading.
  - **Borders**: Hairline Soft (`#EDEDED`) with subtle elevation shadows.
- **Typography Hierarchy**:
  - **Headings & Display**: Editorial Serif (`Georgia` on iOS, `serif` on Android) for distinctive titles.
  - **Body & Controls**: Clean Geometric Sans-Serif (`System` / `sans-serif`) for crisp UI clarity.
- **Components**: Pre-built pill badges, avatar initials with pastel tint backgrounds, tactile buttons, and search inputs.

---

## 📱 App Screenshots

| 1. Sign In | 2. Home Dashboard | 3. Live Card Scanner | 4. Extracted Review |
|:---:|:---:|:---:|:---:|
| <img src="mobile/assets/images/Sign%20In.png" width="180" alt="Sign In Screen" /><br/>*User Authentication* | <img src="mobile/assets/images/Home%20Dashboard.png" width="180" alt="Home Dashboard" /><br/>*Stats & Quick Actions* | <img src="mobile/assets/images/Live%20Card%20Scanner.png" width="180" alt="Scanner View" /><br/>*Camera Alignment Guide* | <img src="mobile/assets/images/Extracted%20Review.png" width="180" alt="Review Screen" /><br/>*Quality Score & Edit* |

| 5. Contacts Directory | 6. Category Filtering | 7. Contact Profile | 8. Settings & Sync |
|:---:|:---:|:---:|:---:|
| <img src="mobile/assets/images/Contacts%20Directory.png" width="180" alt="Contacts Directory" /><br/>*Search & Grouping* | <img src="mobile/assets/images/Category%20Filtering.png" width="180" alt="Category Filter" /><br/>*Clients, Leads, Devs* | <img src="mobile/assets/images/Contact%20Profile.png" width="180" alt="Contact Profile" /><br/>*One-Tap Call & Email* | <img src="mobile/assets/images/Settings%20%26%20Sync.png" width="180" alt="Settings Screen" /><br/>*Cloud Sync & Storage* |

> 📷 *For the complete 15-screen inventory and high-resolution capture instructions, see [README_SCREENSHOTS.md](README_SCREENSHOTS.md).*

---

## ⚠️ Known Limitations

- **Image Quality**: OCR accuracy is directly dependent on camera focus, lighting, and absence of severe motion blur.
- **Stylized Fonts**: Extremely decorative or handwritten cursive scripts may require manual correction on the Review screen.
- **Native Binary Requirement**: Running on-device ML Kit OCR requires compiling a native build (`expo run:android` or EAS Build) rather than the standard Expo Go sandbox.

---

## 🔮 Future Roadmap

- [x] **vCard & CSV Export**: Bulk export of contacts into `.vcf` and `.csv` spreadsheets.
- [x] **QR Code Scanning**: Instant extraction of digital vCard / MECARD QR codes on business cards.
- [ ] **Multi-Language OCR**: Latin, Devanagari, Japanese, and Chinese character recognition models.
- [x] **Contact Notes & Tags**: Meeting notes, "Met at" event context, custom tags, and follow-up reminders.
- [ ] **NFC Card Sharing**: Tap-to-share digital profile between two QuickBiz devices.

---

## 🎬 Quick Demo Walkthrough

1. **Sign Up**: Launch the app and create an account with your email and password.
2. **Scan**: Tap the **Scan** tab, align a paper business card within the camera frame, and snap a photo.
3. **Review**: The on-device OCR extracts fields in ~500ms. Check the **Quality Score Badge**, edit any fields if desired, and select a Category.
4. **Save**: Tap **Save Contact**. The card is instantly saved locally, synced to your cloud account, and optionally added to your phone's address book.
5. **Search & Connect**: Find contacts instantly via search or category filters, and tap phone or email icons to initiate direct calls or compose messages.

---

## 🤝 Contributing

Contributions are welcome! To contribute:
1. **Fork** the repository.
2. Create a feature branch: `git checkout -b feature/amazing-feature`.
3. Commit your changes: `git commit -m "feat: add amazing feature"`.
4. Push to your branch: `git push origin feature/amazing-feature`.
5. Open a **Pull Request**.

---

## 📄 License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.

---

<p align="center">
  Built with ❤️ for seamless professional networking with <strong>QuickBiz</strong>.
</p>
