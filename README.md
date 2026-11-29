# ChessCue

**Every miss is a cue.**

ChessCue turns your completed chess games into practice positions. Import a game, replay what happened, and work through the moments you missed with Rook. It runs in the Chrome side panel and as a web app.

## What you can do

- Import completed games from Lichess, Chess.com, or PGN. Review and replay saved games with on-device Stockfish analysis.
- Retry a decision, find a threat, or give Rook a full line to check in Calculate. Ask for practice on a specific tactic, such as forks, to open a matching position from your games or the installed puzzle library.
- Play rated games without assistance, practise a focus against Rook in an unrated game, or play blindfold using text or supported voice input.
- Open Sky to see the ideas you spotted and played, revisit the game that earned a star, and find what to practise next.

Saved games, on-device analysis, and the installed puzzle library are available offline after setup. Network access is needed for new account imports, cloud explanations, and optional account sync.

## Run locally

Use Node.js 24 or later and pnpm 11 or later.

```bash
pnpm install
pnpm dev --host 127.0.0.1
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173).

## Desktop Chrome extension

Run `pnpm build:extension`, open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**. Select `extension/dist`. Click the ChessCue toolbar icon to open the side panel.

On a finished Lichess or Chess.com game, **Explore with Rook** opens the game in the side panel. Choose the side to review when prompted. The extension has its own local game history.

`pnpm test:extension` builds the extension and runs its browser tests.

## How coaching works

Stockfish runs in a Web Worker and chess.js checks legal moves. Deterministic playbooks handle feedback, progression, and difficulty. ChessCue can play and review games using these local paths without Firebase.

When Firebase AI Logic is configured, some requests prefer Gemini Nano on the device for interpreting the player's words, with a cloud route where needed. Deeper explanations use the cloud and are checked against board facts. Local coaching remains available when a model is unavailable or its answer fails validation. See the [AI routing guide](docs/AI_ROUTING.md).

### Firebase AI Logic setup

1. Create or select a Firebase project and register a Web app.
2. In Firebase AI Logic, choose the Gemini Developer API and complete its guided setup.
3. Register a score-based reCAPTCHA Enterprise key for your hosted domain in Web App Check, then enforce App Check for Firebase AI Logic.
4. Copy `.env.example` to `.env.local` and fill in the public Firebase Web configuration.
5. For local development only, set `VITE_FIREBASE_APP_CHECK_DEBUG=true`, load the app, and register the printed debug token in the Firebase console. Never commit the token.
6. Use Chrome desktop 139 or later with the Prompt API enabled to demonstrate on-device inference.

See the [Firebase hybrid Web setup](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started).

### App Check for the judges' extension

Chrome extensions cannot pass the hosted site's reCAPTCHA attestation. A private judges' build can use an approved App Check debug token. Put the UUID in `.env.local` as `CHESSCUE_JUDGES_APP_CHECK_TOKEN`, register it under **Firebase Console → App Check → Apps → web app → Manage debug tokens**, and share that build only with the judges. Keep the token out of Git and revoke it after judging.

## Verify

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
pnpm test:e2e --project=chromium
```

The Firestore rules integration suite additionally requires Java 21 and the Firebase emulator.

## License

Apache-2.0. See [LICENSE](LICENSE).

Third-party components retain their own licenses. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Shared PGN collection

Importing a completed PGN contributes the entire score to the shared collection. Past private imports are included only if someone submits them again. New offline submissions upload when ChessCue is open and connected.

Enable Anonymous in Firebase Authentication for guest submissions. Deploy the Firestore rules and configure the existing Sync puzzle library workflow with `LIBRARY_FIREBASE_PROJECT`, `GCP_WORKLOAD_IDENTITY_PROVIDER` and `LIBRARY_FIRESTORE_SERVICE_ACCOUNT`. Its publisher needs Firestore document read, create and delete access. Each run archives up to 25 submissions, records mate-in-one opportunities for coaching research and publishes eligible unrated puzzles with source replays. Submission mining runs independently of Gemini.

## Account sync

Account uses Google sign-in and displays the provider name and email. Enable Google in Firebase Authentication, authorize the hosting domain, and deploy the repository's Firestore rules for the target project. Hosting allows the configured ChessCue Firebase auth iframe and the Google popup. Set the auth iframe origin in `firebase.json` when targeting another project.

Run the two-browser account journey and SLO-007 emulator workload with Java 21 and Chromium installed:

```sh
pnpm exec firebase emulators:exec --only auth,firestore --project demo-chesscue-account 'VITE_ACCOUNT_EMULATORS=true pnpm exec playwright test tests/e2e/account'
```

For Google sign-in in the side panel, create a **Chrome Extension** OAuth client in the Google Cloud project that backs Firebase Auth. Use the ChessCue extension ID shown at `chrome://extensions` as its Item ID. Set the resulting client ID in `VITE_CHROME_EXTENSION_GOOGLE_CLIENT_ID`, rebuild and reload ChessCue. The next sign-in from Social uses Chrome’s Google prompt and returns to the current race.
