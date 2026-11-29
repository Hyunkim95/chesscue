# #BuildHybridAI demo plan

The pitch, the beats, the three-minute storyboard and the recording checklist for the ChessCue submission. The visual storyboard with real app frames is published separately; this file is the source of truth for the team.

## 1. What the hackathon asks for

Sources: the Devpost overview and rules, read through search summaries (the Devpost host was not reachable from the build session). Confirm the deadline and prize list on the rules page before submitting.

| Requirement                                                                                                         | ChessCue                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deadline: 30 November 2026, 5:00 pm EST (2:00 pm PT, 22:00 UTC)                                                     | Commits pushed after the deadline are not judged. Freeze `board-first-redesign` (with `rook-pin-review` merged) a few hours earlier.                             |
| All AI inference through Firebase AI Logic                                                                          | Yes. Nano and Flash both run through `firebase/ai` (`infrastructure/ai/cloud-gemini.ts`, `question-routers.ts`). The player-key path was removed on 28 November. |
| Web (Chrome) entry uses Gemini Nano via Firebase AI Logic                                                           | `PREFER_ON_DEVICE` for reading the player's words; `ONLY_ON_DEVICE` for mate-motif and lesson wording.                                                           |
| App Check required; a debug token is accepted                                                                       | Enforced. The judges' extension build carries a registered debug token (`CHESSCUE_JUDGES_APP_CHECK_TOKEN`, extension builds only).                               |
| Working demo, public repo with a licence, video up to 3 minutes, text                                               | Apache-2.0 repo, PWA and unpacked extension, this storyboard, the Devpost copy in §8.                                                                            |
| Judging (as summarised): hybrid implementation, design and completeness, impact, quality and creativity of the idea | §2 is written to score on each: routing by job, a finished board-first loop, learning from your own games, and a validator between Gemini and the player.        |

## 2. The pitch

**One line.** ChessCue is a chess coach that never lies about chess: Stockfish decides, Gemini explains, and the board checks every word.

**The problem.** Engines tell club players the best move but not how to see it next time. Chatbots explain fluently and invent chess facts. Players lose the same way for years.

**The idea.** Take the positions that mattered from the player's own games, unlabeled, and coach them on the board. Rook, the coach, answers by drawing on the board, one sentence at a time.

**The hybrid story: hybrid by job, not by fallback.** Most hybrid apps use the cloud as a fallback for the device. ChessCue gives each model the job it measured best at, and puts a referee between Gemini and the player.

| Job                                     | Where it runs                                             | Why                                                                                                                                             |
| --------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Decide what is true                     | Stockfish 19 lite and chess.js, in a worker on the device | Chess facts must be exact, offline and free.                                                                                                    |
| Understand what the player means        | Gemini Nano, `PREFER_ON_DEVICE` through Firebase AI Logic | Short, private and instant; works offline. Nano routed 28/30 questions. Where Chrome has no Nano, Firebase sends the same request to the cloud. |
| Explain why a move works                | Gemini Flash, `ONLY_IN_CLOUD` through Firebase AI Logic   | Needs reasoning. Flash gave the true reason in 16 of 20 positions with no false claim; code-only text managed 8 of 20.                          |
| Decide whether the explanation is shown | Code: `validate-why.ts` against a Stockfish fact packet   | Any move, piece, count or "forced" not in the packet is rejected, and Rook keeps his own checked caption.                                       |

The models choose words and intent; they never choose moves, evaluations or progress. Offline, Stockfish and Nano keep the loop whole. Seven live Flash requests in testing cost about $0.009 in total; most turns cost nothing because they never leave the device.

**Three phrases to repeat:** "from your own games", "on your device first", "checked against the board".

## 3. What to show, and what to leave out

Chosen for the criteria and for a three-minute arc (loss, insight, mastery). Every feature that carries the pitch gets its own beat: your own games in, coaching on the board, calculation, offline and blindfold, and sync.

| Beat                                          | Proves                                                       | Status                                                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Lichess game, ChessCue in Chrome's side panel | Real-world fit, Chrome extension                             | Ready (`Practise this game`).                                                                                                          |
| Import games by username, Reading your games  | "From your own games"; Stockfish on the device               | Ready. Lichess and Chess.com by username, full history, PGN; analysis runs locally and shows "N moments found so far".                 |
| Today: a position from your own game          | The idea; not drilling                                       | Ready. Import real games before filming so Today says "Your game vs …".                                                                |
| Wrong move, Rook answers on the board         | Stockfish on device, show-don't-tell                         | Ready.                                                                                                                                 |
| "Is anything of mine in danger?"              | Nano reads words on the device                               | Ready. Tag: "Gemini Nano understood · threats". Use this wording: "what's he threatening?" is answered by code and shows no model tag. |
| Why does it work? and the referee             | Flash in the cloud, checked                                  | Ready. Tag: "Gemini Flash · checked against the board" (added for the demo). The rejection is shown as a motion overlay.               |
| Calculate it: say the whole line              | Calculation; Nano splits speech, Stockfish checks every move | Ready. A missed short forcing line from your game comes back as Calculate it.                                                          |
| Wi-Fi off: Blindfold by voice                 | Offline hybrid; Nano reads moves                             | Ready. The end screen names which reader read each move.                                                                               |
| Rook Review: "Is the c6 knight pinned?"       | Ask about any game, answers drawn                            | On `rook-pin-review`; merge before filming. Cuttable if not merged.                                                                    |
| Continue with Google, then the phone          | Firebase Auth and Firestore sync, local-first                | Ready. Games and training progress follow the player to another device.                                                                |
| A star lights; Profile, How Rook thinks       | Progress from attempt records; the architecture              | Ready (How Rook thinks added for the demo).                                                                                            |

Leave out: races, CPU Elo and placement, the full report, opening storyboards, rank path, the classic screens.

## 4. Changes made for the demo

Both are product changes, kept in ChessCue's voice, and useful after the hackathon:

1. **The checked why is labelled.** When Flash's explanation passes the fact check, Rook's bubble shows "Gemini Flash · checked against the board", as open answers already did. Stepping off that frame clears it. Viewers can now tell the cloud's checked words from Rook's own captions.
2. **Profile shows how Rook thinks.** Three rows with live state: Stockfish (on this device, ready), Gemini Nano (on this device through Firebase AI Logic: ready, not downloaded, or not in this browser, with the cloud reading words instead), and Gemini Flash (cloud through Firebase AI Logic: online, offline, or off in this build). It is the architecture slide, inside the product, true on every judge's machine.

Recommended before filming, not done here: merge `rook-pin-review`; deploy the PWA with the Firebase environment and App Check site key; record on a Chrome profile with Nano downloaded (`chrome://on-device-internals`).

## 5. Storyboard (3:00)

Format: 16:9, 1920×1080 at 60 fps master, browser with the side panel at about 400 px. Captions burned in. Voice-over, one narrator: the player. About 240 words, so every board moment can breathe.

| #   | Time      | Picture                                                                                                                                                                                                                                                                                                        | Voice-over                                                                                                                                                                                              | Motion and sound                                                                                                                                 |
| --- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | 0:00–0:08 | Lichess, end of a lost game. The knight lands; the queen falls.                                                                                                                                                                                                                                                | "I've lost this game before. Not this exact game. This exact mistake."                                                                                                                                  | Slow push-in on the knight. A chess clock ticks; nothing else.                                                                                   |
| 2   | 0:08–0:22 | The ChessCue side panel slides in. Games → Import games by username → Lichess name → **Reading your games…** "Game 2 of 5 · vs Ahmed · 1 moment found so far. Stockfish checks every move on your device."                                                                                                     | "So I give ChessCue my games. All of them, straight from Lichess. Stockfish reads them on my device and finds the moments that mattered."                                                               | Piano enters on the click. Callout: **STOCKFISH · ON DEVICE**. The progress bar fills on the beat.                                               |
| 3   | 0:22–0:36 | Today: a position from that game, no label. A careless move; Rook replies on the board: "Something much stronger was here."                                                                                                                                                                                    | "No labels, no spoilers. I play a move; Stockfish answers on the board."                                                                                                                                | The reply arrow draws itself.                                                                                                                    |
| 4   | 0:36–0:52 | Type "Is anything of mine in danger?" The bubble: "Gemini Nano understood · threats", arrows to every loose piece. An **Ask Flash** chip appears.                                                                                                                                                              | "When I ask in my own words, Gemini Nano reads them on my device, through Firebase AI Logic. It only works out what I meant. The answer comes from the board."                                          | Brass leader line from the tag to **GEMINI NANO · ON DEVICE · PREFER_ON_DEVICE**.                                                                |
| 5   | 0:52–1:12 | Solve. **Why does it work?** Two sentences tagged "Gemini Flash · checked against the board". Overlay: a second sentence, "…leaves you 12 points ahead", struck through.                                                                                                                                       | "When I find it, I want to know why. That needs a bigger brain, so Firebase sends it to Gemini Flash in the cloud. And Rook checks every move, piece and number against Stockfish before I see a word." | Label **GEMINI FLASH · CLOUD · ONLY_IN_CLOUD**. Strings lift; a soft thud on the strike-through.                                                 |
| 6   | 1:12–1:38 | Today: **Calculate it** · "There's a line here. Give me your moves and his replies before you play." The player taps the mic and says "bishop takes f7 check, king e7, knight d5 mate". Numbered arrows 1, 2, 3 draw on the board: "Is this your line? Bxf7+, Ke7, Nd5#." **Check my line** → "Calculated ✨". | "Some moments need more than one move. So I calculate: I say the whole line out loud. Nano splits my words into moves, code reads every one, and Stockfish checks the line before I touch a piece."     | Each numbered arrow lands on a beat. Callout: **NANO SPLITS · CODE READS · STOCKFISH CHECKS**.                                                   |
| 7   | 1:38–2:04 | Wi-Fi off at the OS; the pill flips to **Offline**. Play → Blindfold: board hidden. Spoken: "the king's pawn, two squares up"; Rook offers e4, the player confirms; Rook says his reply aloud. Peek 3 s. End: the board is revealed with "Moves read by ChessCue … by Gemini Nano".                            | "Then I lose signal. Nothing breaks. I can even play blindfold, by voice. Stockfish is local, Nano is local, and Rook still understands me."                                                            | Music drops to the clock alone. 10 % desaturation. Callout: **NO NETWORK · STILL UNDERSTOOD**.                                                   |
| 8   | 2:04–2:18 | Back online. Games: a replay paused after Bb5. Spoken: "Is the c6 knight pinned?" Rook outlines b5, c6, d7 and e8: the d7 pawn blocks the line; Nce7 is legal.                                                                                                                                                 | "Any game, I can pause and ask. Every claim is drawn on the board."                                                                                                                                     | Squares outline in sequence. Cut this shot if `rook-pin-review` is not merged, and give its time to shots 6 and 9.                               |
| 9   | 2:18–2:34 | Profile → **Cross-device sync** → Continue with Google. Cut to a phone with the ChessCue PWA: the same games, the same sky.                                                                                                                                                                                    | "Everything lives on my device first. When I sign in with Google, Firebase syncs my games and progress to my phone."                                                                                    | Split screen laptop and phone; a jade pulse travels between them. Callout: **FIREBASE AUTH · FIRESTORE · APP CHECK**.                            |
| 10  | 2:34–2:48 | Celebration card. Board-to-sky dissolve; the idea's star lights. Profile, **How Rook thinks**.                                                                                                                                                                                                                 | "Every idea I find lights a star. Stockfish decides. Nano listens. Flash explains. The board checks."                                                                                                   | Chime on the star. Each How-Rook-thinks row lights with its word.                                                                                |
| 11  | 2:48–3:00 | End card over the night sky.                                                                                                                                                                                                                                                                                   | "ChessCue. Learn from your own games."                                                                                                                                                                  | **ChessCue** · Built with Firebase AI Logic, Auth and Firestore · Gemini Nano on device · Gemini Flash in the cloud · Stockfish. One piano note. |

## 6. Direction, motion and music

**Director's note.** A calm chess observatory, not a product montage. One protagonist, a club player who keeps losing the same way. The board is always the largest thing on screen; cut away from it only for the single diagram. Let Rook's bubble land before the next cut (about 1.5 s per caption). Real app, real Stockfish, real Nano: no mocked UI in the film. Where a frame needs a callout, add it in the edit, not in the app.

**Motion system.**

- Palette and type from the app: jade for on-device, brass for cloud, ivory for Stockfish, coral only for the rejection. Newsreader for titles, DM Sans for labels.
- Callouts: a 1 px brass leader line from the UI element to an uppercase label in the margin, in for 8 frames, held, then out. Never cover the board.
- Push-ins: at most 115 %, eased, on the board only.
- The diagram (shot 6): three horizontal lanes, a packet glyph travelling to a gate, ticks per checked token, a strike-through for the rejected sentence.
- Offline (shot 7): Wi-Fi icon toggles, a 10 % desaturation that lifts on reconnect.
- Board-to-sky (shot 9): squares shrink to points and rearrange into the constellation; the found idea's point ignites.

**Music brief.** About 96 BPM, warm felt piano over a soft analog pad, with a chess clock as the rhythm bed. Shape: clock alone (0:00) → piano (0:08) → gentle lift with strings at the why (0:52) → pulse under Calculate it (1:12) → back to the clock at offline (1:38) → full return (2:04) → resolve on the star (2:34) → single note (2:58). Library search terms: "minimal felt piano hopeful", "ambient piano focus", "lofi study piano". Use a track whose licence allows YouTube and Devpost.

**Voice.** First person, conversational, unhurried. Record in a quiet room; −16 LUFS integrated for the mix, music ducked 8 to 10 dB under the voice.

## 7. Recording checklist

1. Chrome desktop 139 or later, a fresh profile, Nano downloaded (`chrome://on-device-internals` shows the model ready). Profile → How Rook thinks should read "Gemini Nano · Ready".
2. Build the extension with the Firebase environment and the judges' App Check token; load `extension/dist`. Confirm one live "Why does it work?" shows the Flash tag.
3. Import the player's real Lichess games (or `demo/rook-hybrid/*.pgn` from `rook-pin-review`) and let analysis finish, so Today opens on "Your game vs …". For shot 2, film a second, fresh profile so "Reading your games…" is live. For shot 6 you need a game with a missed short forcing line (Today then serves Calculate it); the Légal's-mate game in `tests/e2e/board-first/calculate.spec.ts` is a known-good example.
4. For shot 9, sign in with Google on the laptop first, then open the deployed PWA on the phone with the same account and let it sync before filming.
5. Hide bookmarks and extensions, turn on Do Not Disturb, 100 % zoom, side panel at about 400 px.
6. Record each beat separately at 60 fps, with three takes each. For shot 7, switch Wi-Fi off at the OS level, not in DevTools, so the pill and Nano are both genuine.
7. After filming, revoke the App Check debug token used for recording; the judges' token stays.

## 8. Devpost copy

**Tagline.** A chess coach that never lies about chess: Stockfish decides, Gemini explains, and the board checks every word.

**Inspiration.** Club players lose the same way for years. Engines give the answer without the seeing; chatbots give fluent explanations with invented chess.

**What it does.** Import your games from Lichess, Chess.com or a PGN, and Stockfish reads them on your device for the moments that mattered. ChessCue brings those positions back, unlabeled, and Rook coaches you through them on the board. Spot it: find the one move you missed. Calculate it: say, type or play out the whole forcing line, and Stockfish checks every move. Ask in your own words, typed or spoken; Rook answers by drawing on the board. Play a blindfold game by voice. Everything works offline, and signing in with Google syncs your games and progress across devices. Each idea you find lights a star in your sky. It runs as a PWA and in Chrome's side panel next to Lichess and Chess.com.

**How we built it.** Firebase AI Logic hybrid inference, routed by job. Reading the player's words uses `PREFER_ON_DEVICE`: Gemini Nano on the device, the cloud where Chrome has no Nano. Explanations use `ONLY_IN_CLOUD` with Gemini Flash, because Nano invented chess facts in testing. Stockfish 19 lite and chess.js run in a worker and decide every move. Before any Gemini sentence reaches the player, code checks it against a Stockfish fact packet and rejects moves, pieces, counts and claims the packet does not support. Firebase Authentication and Firestore sync games and attempt records, local-first, and App Check protects the project. React, TypeScript, Zod at every boundary, IndexedDB, Vite PWA, Chrome Manifest V3.

**Challenges.** Making a language model useful in chess without letting it decide chess. Measuring before routing: blind-graded scorecards decided which model does which job.

**Accomplishments.** In testing, Flash gave the true reason in 16 of 20 positions with no false claim, against 8 of 20 for code-only text. Rook keeps working with no network. Seven live Flash requests cost about $0.009 in total.

**What's next.** Measure unaided skill transfer (the target is a 10-point lift), and bring Rook Review to every imported game.

## 9. Optional: a blind frontier baseline

Worth adding only if it can be measured honestly before the freeze. The claim it would support: a frontier model alone, without the board, is slower, costs more and states false chess, while ChessCue's split is cheaper, faster and checked.

- **Same set, same graders.** The 20 positions and two blind graders behind the why scorecard (`research_notes/why-explanations`).
- **Arms.** (a) a frontier model given only the FEN and the game move; (b) the same model given the FEN and Stockfish's best move; (c) ChessCue: Flash with the fact packet, after the checker; (d) code captions alone.
- **Measures.** True answer with the real reason, false claims, median and p90 latency, and cost per explanation at published prices.
- **How to show it.** One 6-second overlay in shot 5 and a table on Devpost. If the frontier arm is accurate, the story becomes cost, latency, privacy and offline, which still favours ChessCue.
- **Rules.** The hackathon's Firebase AI Logic requirement applies to the app. A baseline run is an offline evaluation; say so on Devpost.
