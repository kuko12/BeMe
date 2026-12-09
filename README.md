# Notefy — Visual Studio Code Workspace

This workspace includes both the **Flutter mobile app** (`flutter_app/lib/main.dart`) and the **full-stack TypeScript/React web app + Gemini AI backend** (`server.ts`, `src/`).

## Opening in VS Code

1. Open the root folder in **Visual Studio Code**.
2. Install the recommended extensions prompted by `.vscode/extensions.json` (`Flutter`, `Dart`, `Tailwind CSS IntelliSense`, `ESLint`).
3. Create a `.env` file from `.env.example` and set `GEMINI_API_KEY` for AI note analysis and voice transcription.

## Running the AI Backend & Web App

```bash
npm install
npm run dev
```

Or press **F5** in VS Code and select **Run Web App & AI Server**.

## Running the Flutter App (`flutter_app`)

From `flutter_app/` (or via **Terminal → Run Task → Flutter: Bootstrap Platform Folders**):

```bash
cd flutter_app
flutter create .
flutter pub get
flutter run
```

Then press **F5** in VS Code and select **Run Flutter App (main.dart)**.
