# Notefy — Notepad & AI Alerts

Mobile-first notepad with AI voice-to-text transcription and proactive note notifications. Includes both a **Flutter mobile/desktop/web app** (`flutter_app/`) and a **full-stack Express + React/TypeScript AI backend & web app** (`server.ts`, `src/`).

## Prerequisites

- **Flutter SDK** `>= 3.47.0` (for `material_ui` and mobile/desktop/web builds)
- **Node.js** `>= 20` (for the Express Gemini AI server and web app)
- A **Gemini API key** (`GEMINI_API_KEY`)

## 1. Run the AI Backend & Web App

```bash
npm install
cp .env.example .env
# Edit .env and set GEMINI_API_KEY="your-key"
npm run dev
```

The AI server and web app run on `http://localhost:3000` (`GET /api/health`, `POST /api/transcribe`, `POST /api/analyze-notes`).

## 2. Run the Flutter App Locally

```bash
cd flutter_app
flutter create .
flutter pub get
flutter run
```

### Platform Microphone & Network Permissions

After running `flutter create .`, add the required permissions if you build for mobile:

- **Android** (`flutter_app/android/app/src/main/AndroidManifest.xml`, inside `<manifest>`):
  ```xml
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.RECORD_AUDIO" />
  ```
- **iOS / macOS** (`ios/Runner/Info.plist` and `macos/Runner/Info.plist`):
  ```xml
  <key>NSMicrophoneUsageDescription</key>
  <string>Notefy uses the microphone to transcribe voice notes.</string>
  ```

## 3. Publishing for Other Users

1. **Deploy the AI backend (`server.ts`):**
   Build and run in production with `GEMINI_API_KEY`, `NODE_ENV=production`, and optionally `CORS_ORIGIN`:
   ```bash
   npm install
   npm run build
   NODE_ENV=production npm start
   ```
2. **Build the Flutter app pointing to your live backend URL:**
   Pass `API_BASE_URL` at compile time so every user's app connects to your deployed server automatically without manual setup:
   ```bash
   cd flutter_app
   flutter build apk --release --dart-define=API_BASE_URL=https://your-backend-domain.com
   flutter build appbundle --release --dart-define=API_BASE_URL=https://your-backend-domain.com
   flutter build web --release --dart-define=API_BASE_URL=https://your-backend-domain.com
   ```
