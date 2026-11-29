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

Chosen for the criteria and for a three-minute arc (loss, insight, mastery). One game carries the first minute: the player loses, clicks the button the extension put on the game page, and Rook finds the line they missed.

| Beat                                                                            | Proves                                                                  | Status                                                                                                         |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Explore with Rook** on the finished Lichess game                              | The hook: ChessCue lives where the player already plays                 | Ready. The extension adds the button only once the game is over.                                               |
| The side panel replays "You lost to Sam" and stops on the moment                | Stockfish on the device; no import step                                 | Ready. Pick a side once if asked.                                                                              |
| Calculate it: see the whole line in your head, say it, then Stockfish checks it | The skill of calculation; the board stays still until the line is given | Ready. Nano only splits the spoken words into moves.                                                           |
| Today: another game, unlabeled; Rook answers a careless move on the board       | Not drilling; show-don't-tell                                           | Ready.                                                                                                         |
| "Is anything of mine in danger?"                                                | Nano reads words on the device                                          | Ready. Tag: "Gemini Nano understood · threats". "What's he threatening?" is answered by code and shows no tag. |
| Why does it work? and the referee                                               | Flash in the cloud, checked                                             | Ready. Tag: "Gemini Flash · checked against the board".                                                        |
| Import by username, Reading your games                                          | The whole history, read on the device                                   | Ready. Lichess, Chess.com or PGN.                                                                              |
| Wi-Fi off: Blindfold by voice                                                   | Offline hybrid; Nano reads moves                                        | Ready. The end screen names which reader read each move.                                                       |
| Rook Review: "Is the c6 knight pinned?"                                         | Ask about any game, answers drawn                                       | On `rook-pin-review`; cuttable.                                                                                |
| Continue with Google in the side panel                                          | Firebase Auth in Chrome; sync shown only if verified                    | Ready.                                                                                                         |
| A star lights; Profile, How Rook thinks                                         | Progress from attempt records; the architecture                         | Ready.                                                                                                         |

Leave out: races, CPU Elo and placement, the full report, opening storyboards, rank path, the classic screens.

## 4. Changes made for the demo

Both are product changes, kept in ChessCue's voice, and useful after the hackathon:

1. **The checked why is labelled.** When Flash's explanation passes the fact check, Rook's bubble shows "Gemini Flash · checked against the board", as open answers already did. Stepping off that frame clears it. Viewers can now tell the cloud's checked words from Rook's own captions.
2. **Profile shows how Rook thinks.** Three rows with live state: Stockfish (on this device, ready), Gemini Nano (on this device through Firebase AI Logic: ready, not downloaded, or not in this browser, with the cloud reading words instead), and Gemini Flash (cloud through Firebase AI Logic: online, offline, or off in this build). It is the architecture slide, inside the product, true on every judge's machine.

3. **Tell Rook what to work on.** On Today the player can say "I don't know what to practise" or "I'm so bad at calculating". Code reads clear wording; otherwise Gemini Nano (the cloud where Chrome has none) chooses one of seven destinations from a closed list, and code acts. Rook answers with a position from the player's own games that fits, and Today's card becomes it. Offline, a model's reading is confirmed first.
4. **The app shares the film's sky.** Celebrations burst into glints around a lit star, Sky's newest star ignites, long waits trace chess-piece constellations behind Rook, and the ranks are constellation badges.

Recommended before filming, not done here: merge `rook-pin-review`; deploy the PWA with the Firebase environment and App Check site key; record on a Chrome profile with Nano downloaded (`chrome://on-device-internals`).

## 5. Storyboard (3:00): a conversation with Rook

Rook is the player's companion. They talk the way you would to a coach who knows your games (“I don't know what to practise.” “I'm so bad at calculating.”), the app changes as Rook answers, and every Rook line is the text the app shows him saying in that state. Two voices, no narrator; the tech story rides on the callouts. The line Rook brings back in shot 8 is from the game lost in shot 1.

Format: record the Chrome window at 16:9, 1920×1080 and 60 fps. Keep the actual Lichess game visible on the left and the native ChessCue side panel at about 400 px on the right. The first shot starts with the side panel closed. Every subsequent shot stays in Chrome. Rook acts inside the side panel, the player's words appear in the ask bar, and his answers appear in his bubble.

| #   | Time      | Dialogue                                                                                                                                                                                                                                                                                                                                                        | What the app does                                                                                                                                                                    | Callout                                                |
| --- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| 1   | 0:00–0:10 | _A real Lichess game ends in a loss. Hold on the board as the result and Explore with Rook appear._<br>**Player:** Again…<br>_Clicks Explore with Rook._                                                                                                                                                                                                        | The extension adds the button only once the game is over.                                                                                                                            |                                                        |
| 2   | 0:10–0:24 | _Chrome opens the native side panel next to the Lichess board. Rook appears inside the panel._<br>**Player:** Rook, what did I miss?<br>**Rook:** You played Kxd1. Something stronger was here.                                                                                                                                                                 | The game replays itself over the evaluation graph and stops at move 6.                                                                                                               | **STOCKFISH · ON DEVICE**                              |
| 3   | 0:24–0:36 | **Player:** Not just this one. Read all my games.<br>**Rook:** Stockfish checks every move on your device. You can leave; I'll keep going.                                                                                                                                                                                                                      | Import by username; Reading your games traces a constellation behind Rook; “1 moment found so far” sparkles.                                                                         |                                                        |
| 4   | 0:36–0:50 | **Player:** Morning, Rook. I don't know what to practise.<br>**Rook:** Let's start with this one from your game vs Ahmed. Something here is worth a second look.                                                                                                                                                                                                | Today: the card becomes a position from their games, unlabeled. Tag: “Rook understood · something to practise”.                                                                      | **ROOK PICKS FROM YOUR OWN GAMES**                     |
| 5   | 0:50–1:02 | _The player plays Rf2._<br>**Rook:** I answer Ne4. After Rf2 I'm winning. Something much stronger was here.                                                                                                                                                                                                                                                     | Rook answers on the board with the reply that refutes it.                                                                                                                            |                                                        |
| 6   | 1:02–1:19 | **Player:** Wait. Is anything of mine in danger?<br>**Rook:** If it were my move, I could take your pawn on e5, your pawn on c3 or your pawn on f6, and I could check with Ng3+.                                                                                                                                                                                | Tag: “Gemini Nano understood · threats”; arrows to every loose piece.                                                                                                                | **GEMINI NANO · ON DEVICE · PREFER_ON_DEVICE**         |
| 7   | 1:19–1:42 | **Player:** Let me try again… Queen takes g5. Why does that work?<br>**Rook:** Qxg5+ wins the free pawn on g5 with check while attacking the undefended knight on d2. Even if Black defends with Kh8, you have Qg7#.                                                                                                                                            | Tag: “Gemini Flash · checked against the board”. Keep the real feedback label visible beside the checked line in the side panel.                                                     | **GEMINI FLASH · CLOUD · CHECKED AGAINST THE BOARD**   |
| 8   | 1:42–2:16 | **Player:** Honestly, I'm so bad at calculating.<br>**Rook:** Then let's calculate. Here's a line from your game vs Sam: give me both sides before you play.<br>**Player:** (eyes on a still board) Bishop takes f7, check… king e7… knight d5. Mate.<br>**Rook:** Is this your line? Bxf7+, Ke7, Nd5#.<br>**Player:** That's my line.<br>**Rook:** Calculated. | The game from the opening comes back. The board stays still until the line is given; then the arrows draw 1, 2, 3 and Stockfish checks every move. The Knight constellation follows. | **SEE IT FIRST · NANO HEARS IT · STOCKFISH CHECKS IT** |
| 9   | 2:16–2:30 | **Player:** No signal… Let's play blind.<br>**Player:** King's pawn, two squares up.<br>**Rook:** You played e4. I play e6.                                                                                                                                                                                                                                     | Offline pill; Blindfold hides the board; Nano reads the words, Rook asks “I heard e4. Play it?”, and the player taps **Play e4** before Rook replies e6.                             | **NO NETWORK · STILL UNDERSTOOD**                      |
| 10  | 2:30–2:42 | **Player:** How am I doing?<br>_Sky: the newest star ignites with slow rays._<br>**Player:** Can you come with me?<br>_Continue with Google in Chrome and return to the same Sky._                                                                                                                                                                              | The Sky shows progress derived from attempts. The account flow opens and returns within Chrome.                                                                                      | **FIREBASE AUTH**                                      |
| 11  | 2:42–2:52 | **Rook:** In your own game you found “Attack two targets”. Next time it shows up, you'll know what to look for.                                                                                                                                                                                                                                                 | Open the recap after the next position in the same side panel; the star lights.                                                                                                      |                                                        |
| 12  | 2:52–3:00 | **Rook:** Bring me one of your games and I'll find the moments worth a second look.<br>**Rook:** Every miss is a cue.                                                                                                                                                                                                                                           | Hold on the real Lichess board and ChessCue side panel. Use the visible app and model labels for the close. If using performed voices, credit them over the browser shot.            |                                                        |

Shot 8 uses the approved performed line. Keep the Chrome recording on the board while that line plays and reveal the app’s actual prompt afterward.

Today answers “I don't know what to practise” and “I'm so bad at calculating” (added for this film): code reads clear wording, Gemini Nano picks from a closed list of destinations otherwise, and Rook brings a position from the player's own games. Rook's replies in shots 7 and 9 come from live engines (Flash's wording, the CPU's moves); keep what he actually says. Rook Review (“Is the c6 knight pinned?”) is on `rook-pin-review` and can replace shot 10's first half if merged.

### The two voices

- **The player.** A club player in their late twenties or thirties: natural, a little self-deprecating, curious. Close mic, dry room, never announcer-ish. In shot 3 the pauses are the point: they are thinking.
- **Rook.** Warm, unhurried and quietly wry; an older, resonant voice with the calm of stone. Short sentences, a smile under them, never patronising. Treatment: a little low-mid warmth, a short stone-room reverb (about 0.6 s, 8 % wet), and a faint octave-up shimmer at −24 dB on the first word of each line, landing with his lantern glow.
- **Honesty.** In the app Rook reads aloud with the browser's voice; the film's Rook is performed. Say so in the end card's small print. Use a voice actor or a licensed voice with consent.
- **Rook's animated voice.** Record each Rook line as its own file, then render him speaking it: `node demo/motion/render.mjs --voice rook-03.wav`. Use the motion kit to rehearse timing. The film uses the Rook motion visible in the captured side panel and keeps performed lines on the dialogue track.

## 6. Direction, motion and music

**Picture.** Follow one player through a real Lichess loss, the extension handoff, and the next time the missed position comes back. Keep the Lichess board and ChessCue side panel in frame. Let Rook's bubble land before cutting (about 1.5 s per caption). Record real browser activity and live engine and model responses. Use the app's own feedback labels as the technical proof. Any editorial callout sits in the margin over the same browser shot.

**Motion system.**

- Palette and type from the app: jade for on-device, brass for cloud, ivory for Stockfish, coral only for the rejection. Newsreader for titles, DM Sans for labels.
- Callouts: a 1 px brass leader line from the UI element to an uppercase label in the margin, in for 8 frames, held, then out. Never cover the board.
- Push-ins: at most 115 %, eased, on the board only.
- Checked explanation (shot 7) shows the actual Flash label over the verified line.
- Offline (shot 9) shows ChessCue's real offline indicator.
- Progress (shots 10 and 11) uses the animation visible in Sky and the recap.

**Music brief.** About 96 BPM, warm felt piano over a soft analog pad, with a chess clock as the rhythm bed. Shape: clock alone, silence on the click (0:00) → piano with the panel (0:12) → the clock through the thinking, a pulse under the arrows (0:28) → strings lift at the why (1:20) → back to the clock offline (2:16) → full return (2:30) → resolve on the star (2:42) → single note (2:58). Library search terms: "minimal felt piano hopeful", "ambient piano focus", "lofi study piano". Use a track whose licence allows YouTube and Devpost.

**Mix.** Two voices over the music: −16 LUFS integrated, music ducked 8 to 10 dB under either voice, and the player panned a touch left of Rook so the conversation has space.

## 6a. Motion kit

Motion references for rehearsals. Capture the effects shipped in the extension for the film and keep the Chrome window visible. Source: `demo/motion/motion-kit.html` (open it in a browser to preview every asset live) and `demo/motion/render.mjs` (renders identical frames to video at 60 fps).

| Asset                                              | Length   | Rehearsal reference                                             |
| -------------------------------------------------- | -------- | --------------------------------------------------------------- |
| `observatory-swipe`                                | 1.8 s    | Observatory transition timing                                   |
| `title-dome`                                       | 7 s      | Brand and title motion                                          |
| `constellation-knight`, `-rook`, `-queen`, `-king` | 5 s each | The constellation motif used around Rook and in Sky             |
| `star-ignite`                                      | 3.2 s    | Star reveal timing                                              |
| `board-to-sky`                                     | 4.6 s    | Board and Sky visual relationship                               |
| `sparkle-burst`                                    | 1.8 s    | Celebration timing                                              |
| `sparkle-field-loop`                               | 4 s loop | Sky ambience                                                    |
| `callout-*`                                        | 3 s each | Stockfish, Nano, Flash, calculation, offline and account labels |

The kit exports previews, black-background layers and luma mattes for motion review. The demo edit uses the captured Chrome window as its picture track.

## 7. Recording checklist

1. Chrome desktop 139 or later, a fresh profile, Nano downloaded (`chrome://on-device-internals` shows the model ready). Profile → How Rook thinks should read "Gemini Nano · Ready".
2. Build the extension with the Firebase environment and the judges' App Check token; load `extension/dist`. Confirm one live "Why does it work?" shows the Flash tag.
3. Choose a real finished Lichess loss with a missed short forcing line. Use the same game and the same player side for the opening review and shot 8. The Légal's-mate game in `tests/e2e/board-first/calculate.spec.ts` is a rehearsal fixture. If the filmed game differs, use its real moves and Rook's recorded answer.
4. Record the opening from the real Lichess game until the side panel stops at the missed move. Keep this handoff in one continuous window recording.
5. For shot 3, start from a fresh import state so the progress is visible. Keep Lichess open next to the side panel. For shot 10, use the real Chrome account flow.
6. Hide bookmarks, turn on Do Not Disturb and record the Chrome window at 100% zoom with the side panel about 400 px wide. For shot 9, use a real network disconnect and show the result inside Chrome. Cut wasted time while keeping each visible interaction and its result together.
7. After filming, revoke the App Check debug token used for recording; the judges' token stays.

## 8. Devpost copy

**Tagline.** A chess coach that never lies about chess: Stockfish decides, Gemini explains, and the board checks every word.

**Inspiration.** Club players lose the same way for years. Engines give the answer without the seeing; chatbots give fluent explanations with invented chess.

**What it does.** Import your games from Lichess, Chess.com or a PGN, and Stockfish reads them on your device for the moments that mattered. ChessCue brings those positions back, unlabeled, and Rook coaches you through them on the board. Spot it: find the one move you missed. Calculate it: see the whole forcing line in your head and say it, your moves and the replies, before a piece moves; Stockfish checks every move. Tell Rook what you want to work on, or ask about a position, typed or spoken; he brings a position from your games or answers by drawing on the board. Play a blindfold game by voice. Everything works offline, and signing in with Google syncs your games and progress across devices. Each idea you find lights a star in your sky. It runs as a PWA and as a Chrome extension: when a game ends on Lichess or Chess.com, an Explore with Rook button appears on the page and opens that game in the side panel.

**How we built it.** Firebase AI Logic hybrid inference, routed by job. Reading the player's words uses `PREFER_ON_DEVICE`: Gemini Nano on the device, the cloud where Chrome has no Nano. Explanations use `ONLY_IN_CLOUD` with Gemini Flash, because Nano invented chess facts in testing. Stockfish 19 lite and chess.js run in a worker and decide every move. Before any Gemini sentence reaches the player, code checks it against a Stockfish fact packet and rejects moves, pieces, counts and claims the packet does not support. Firebase Authentication and Firestore sync games and attempt records, local-first, and App Check protects the project. React, TypeScript, Zod at every boundary, IndexedDB, Vite PWA, Chrome Manifest V3.

**Challenges.** Making a language model useful in chess without letting it decide chess. Measuring before routing: blind-graded scorecards decided which model does which job.

**Accomplishments.** In testing, Flash gave the true reason in 16 of 20 positions with no false claim, against 8 of 20 for code-only text. Rook keeps working with no network. Seven live Flash requests cost about $0.009 in total.

**What's next.** Measure unaided skill transfer (the target is a 10-point lift), and bring Rook Review to every imported game.

## 9. Optional: a blind frontier baseline

Worth adding only if it can be measured honestly before the freeze. The claim it would support: a frontier model alone, without the board, is slower, costs more and states false chess, while ChessCue's split is cheaper, faster and checked.

- **Same set, same graders.** The 20 positions and two blind graders behind the why scorecard (`research_notes/why-explanations`).
- **Arms.** (a) a frontier model given only the FEN and the game move; (b) the same model given the FEN and Stockfish's best move; (c) ChessCue: Flash with the fact packet, after the checker; (d) code captions alone.
- **Measures.** True answer with the real reason, false claims, median and p90 latency, and cost per explanation at published prices.
- **How to show it.** One 6-second overlay in shot 6 and a table on Devpost. If the frontier arm is accurate, the story becomes cost, latency, privacy and offline, which still favours ChessCue.
- **Rules.** The hackathon's Firebase AI Logic requirement applies to the app. A baseline run is an offline evaluation; say so on Devpost.
