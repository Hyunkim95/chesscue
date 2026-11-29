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
| **Explore with Rook** on the game-over page of Chess.com or Lichess             | The hook: ChessCue lives where the player already plays                 | Ready. The extension adds the button only once the game is over.                                               |
| The side panel replays "You lost to Sam" and stops on the moment                | Stockfish on the device; no import step                                 | Ready. Pick a side once if asked.                                                                              |
| Calculate it: see the whole line in your head, say it, then Stockfish checks it | The skill of calculation; the board stays still until the line is given | Ready. Nano only splits the spoken words into moves.                                                           |
| Today: another game, unlabeled; Rook answers a careless move on the board       | Not drilling; show-don't-tell                                           | Ready.                                                                                                         |
| "Is anything of mine in danger?"                                                | Nano reads words on the device                                          | Ready. Tag: "Gemini Nano understood · threats". "What's he threatening?" is answered by code and shows no tag. |
| Why does it work? and the referee                                               | Flash in the cloud, checked                                             | Ready. Tag: "Gemini Flash · checked against the board".                                                        |
| Import by username, Reading your games                                          | The whole history, read on the device                                   | Ready. Lichess, Chess.com or PGN.                                                                              |
| Wi-Fi off: Blindfold by voice                                                   | Offline hybrid; Nano reads moves                                        | Ready. The end screen names which reader read each move.                                                       |
| Rook Review: "Is the c6 knight pinned?"                                         | Ask about any game, answers drawn                                       | On `rook-pin-review`; cuttable.                                                                                |
| Continue with Google, then the phone                                            | Firebase Auth and Firestore sync, local-first                           | Ready.                                                                                                         |
| A star lights; Profile, How Rook thinks                                         | Progress from attempt records; the architecture                         | Ready.                                                                                                         |

Leave out: races, CPU Elo and placement, the full report, opening storyboards, rank path, the classic screens.

## 4. Changes made for the demo

Both are product changes, kept in ChessCue's voice, and useful after the hackathon:

1. **The checked why is labelled.** When Flash's explanation passes the fact check, Rook's bubble shows "Gemini Flash · checked against the board", as open answers already did. Stepping off that frame clears it. Viewers can now tell the cloud's checked words from Rook's own captions.
2. **Profile shows how Rook thinks.** Three rows with live state: Stockfish (on this device, ready), Gemini Nano (on this device through Firebase AI Logic: ready, not downloaded, or not in this browser, with the cloud reading words instead), and Gemini Flash (cloud through Firebase AI Logic: online, offline, or off in this build). It is the architecture slide, inside the product, true on every judge's machine.

Recommended before filming, not done here: merge `rook-pin-review`; deploy the PWA with the Firebase environment and App Check site key; record on a Chrome profile with Nano downloaded (`chrome://on-device-internals`).

## 5. Storyboard (3:00): a conversation with Rook

Rook is the player's companion. The player speaks to him, the app changes state, and Rook answers. Two voices, no narrator: the player, and Rook. Every Rook line below is the text the app shows in his bubble for that state (in the app he reads it aloud), so the film never claims more than the product does. The tech story rides on the callouts.

Format: 16:9, 1920×1080 at 60 fps master, browser with the side panel at about 400 px. The player's words appear as they are recognised in the ask bar; Rook's are in his bubble, so no extra subtitles are needed.

| #   | Time      | Dialogue                                                                                                                                                                                                                                                                              | What the app does                                                                                                                                                                                                                                                              | Callout                                                |
| --- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| 1   | 0:00–0:10 | **Player:** Again. The same mistake.<br>_Clicks Explore with Rook under the site's review button._                                                                                                                                                                                    | Game over on the chess site; the extension's Explore with Rook button sits under the site's own review link.                                                                                                                                                                   |                                                        |
| 2   | 0:10–0:26 | **Player:** Rook… where did it go wrong?<br>_The side panel opens and replays the game over its evaluation graph, then stops at move 6._<br>**Rook:** You played Kxd1. Something stronger was here.<br>**Player:** Let me try it.                                                     | Replay stops on the moment; Try it opens it.                                                                                                                                                                                                                                   | **STOCKFISH · ON DEVICE**                              |
| 3   | 0:26–0:56 | **Rook:** There's a line here. Give me your moves and his replies before you play.<br>**Player:** (eyes on a still board) Bishop takes f7, check… king e7… knight d5. Mate.<br>**Rook:** Is this your line? Bxf7+, Ke7, Nd5#.<br>**Player:** That's my line.<br>**Rook:** Calculated. | The board stays still until the line is given; then the arrows draw 1, 2, 3 and Check my line runs Stockfish on every move. The Knight constellation follows.                                                                                                                  | **SEE IT FIRST · NANO HEARS IT · STOCKFISH CHECKS IT** |
| 4   | 0:56–1:08 | **Rook:** Take your time. Look for checks, captures and threats.<br>_The player plays Rf2._<br>**Rook:** I answer Ne4. After Rf2 I'm winning. Something much stronger was here.                                                                                                       | Today serves another position from their games, unlabeled; Rook answers the careless move on the board.                                                                                                                                                                        |                                                        |
| 5   | 1:08–1:22 | **Player:** Is anything of mine in danger?<br>**Rook:** If it were my move, I could take your pawn on e5, your pawn on c3 or your pawn on f6, and I could check with Ng3+.                                                                                                            | Tag: “Gemini Nano understood · threats”; arrows to every loose piece; an Ask Flash chip appears.                                                                                                                                                                               | **GEMINI NANO · ON DEVICE · PREFER_ON_DEVICE**         |
| 6   | 1:22–1:44 | **Player:** Let me try again.<br>_Plays Qxg5+. Done._<br>**Player:** Why does that work?<br>**Rook:** Qxg5+ gives check, and Black's only reply, Kh8, runs into Qg7 mate.                                                                                                             | Tag: “Gemini Flash · checked against the board”. Overlay: an unsupported sentence struck through.                                                                                                                                                                              | **GEMINI FLASH · CLOUD · ONLY_IN_CLOUD**               |
| 7   | 1:44–1:54 | **Player:** Read the rest of my games.<br>**Rook:** Stockfish checks every move on your device. You can leave; I'll keep going.                                                                                                                                                       | Import by username; Reading your games traces a constellation behind Rook; “1 moment found so far” sparkles.                                                                                                                                                                   |                                                        |
| 8   | 1:54–2:18 | **Player:** No signal… Let's play blind.<br>**Player:** King's pawn, two squares up.<br>**Rook:** You played e4. I play e5.<br>**Player:** Knight to f3.<br>**Rook:** You played Nf3. I play Nc6.                                                                                     | Offline pill; the board is hidden; Nano reads the words, Rook offers the move to confirm, then answers aloud. Peek 3 s.                                                                                                                                                        | **NO NETWORK · STILL UNDERSTOOD**                      |
| 9   | 2:18–2:30 | **Player:** Wait. Is the c6 knight pinned?<br>**Rook:** The bishop on b5 attacks Black's knight on c6, but the pawn on d7 blocks the line to e8. Nce7 is legal.                                                                                                                       | A replay paused after Bb5; b5, c6, d7 and e8 outline in turn. Needs rook-pin-review merged; cut if not.                                                                                                                                                                        |                                                        |
| 10  | 2:30–2:42 | **Player:** Same sky on my phone?<br>_Continue with Google. Cut to the phone: the same games, the same sky._                                                                                                                                                                          | Cross-device sync with Firebase Authentication and Firestore, local-first.                                                                                                                                                                                                     | **FIREBASE AUTH · FIRESTORE · APP CHECK**              |
| 11  | 2:42–2:52 | **Rook:** In your own game you found “Attack two targets”. Next time it shows up, you'll know what to look for.                                                                                                                                                                       | Recap; board-to-sky dissolve; the idea's star ignites.                                                                                                                                                                                                                         |                                                        |
| 12  | 2:52–3:00 | **Rook:** Bring me one of your games and I'll find the moments worth a second look.                                                                                                                                                                                                   | ChessCue · Stockfish decides · Gemini Nano listens on device · Gemini Flash explains in the cloud · every word checked against the board · built with Firebase AI Logic. Small print: Rook's voice performed for the film; in the app he reads aloud with the browser's voice. |                                                        |

Rook's replies in shots 6 and 8 come from live engines (Flash's wording, the CPU's moves); keep what he actually says and let his bubble match. Shot 9 needs `rook-pin-review` merged; if it is not, give its 12 s to shots 3 and 10.

### The two voices

- **The player.** A club player in their late twenties or thirties: natural, a little self-deprecating, curious. Close mic, dry room, never announcer-ish. In shot 3 the pauses are the point: they are thinking.
- **Rook.** Warm, unhurried and quietly wry; an older, resonant voice with the calm of stone. Short sentences, a smile under them, never patronising. Treatment: a little low-mid warmth, a short stone-room reverb (about 0.6 s, 8 % wet), and a faint octave-up shimmer at −24 dB on the first word of each line, landing with his lantern glow.
- **Honesty.** In the app Rook reads aloud with the browser's voice; the film's Rook is performed. Say so in the end card's small print. Use a voice actor or a licensed voice with consent.
- **Rook's animated voice.** Record each Rook line as its own file, then render him speaking it: `node demo/motion/render.mjs --voice rook-03.wav`. He pops in beside the panel, his lantern eyes glow with the loudness of the line, and each syllable sends a brass ripple of stars from his crown. The preview carries the audio; `-black.mp4` and `-matte.mp4` composite over the screen recording. Trim the pop-in and pop-out of middle lines so he stays docked between them.

## 6. Direction, motion and music

**Director's note.** A calm chess observatory, not a product montage. One protagonist, a club player who keeps losing the same way. The board is always the largest thing on screen; cut away from it only for the single diagram. Let Rook's bubble land before the next cut (about 1.5 s per caption). Real app, real Stockfish, real Nano: no mocked UI in the film. Where a frame needs a callout, add it in the edit, not in the app.

**Motion system.**

- Palette and type from the app: jade for on-device, brass for cloud, ivory for Stockfish, coral only for the rejection. Newsreader for titles, DM Sans for labels.
- Callouts: a 1 px brass leader line from the UI element to an uppercase label in the margin, in for 8 frames, held, then out. Never cover the board.
- Push-ins: at most 115 %, eased, on the board only.
- The diagram (shot 6): three horizontal lanes, a packet glyph travelling to a gate, ticks per checked token, a strike-through for the rejected sentence.
- Offline (shot 7): Wi-Fi icon toggles, a 10 % desaturation that lifts on reconnect.
- Board-to-sky (shot 9): squares shrink to points and rearrange into the constellation; the found idea's point ignites.

**Music brief.** About 96 BPM, warm felt piano over a soft analog pad, with a chess clock as the rhythm bed. Shape: clock alone, silence on the click (0:00) → piano with the panel (0:12) → the clock through the thinking, a pulse under the arrows (0:28) → strings lift at the why (1:20) → back to the clock offline (1:52) → full return (2:16) → resolve on the star (2:42) → single note (2:58). Library search terms: "minimal felt piano hopeful", "ambient piano focus", "lofi study piano". Use a track whose licence allows YouTube and Devpost.

**Mix.** Two voices over the music: −16 LUFS integrated, music ducked 8 to 10 dB under either voice, and the player panned a touch left of Rook so the conversation has space.

## 6a. Motion kit

Made for this film in ChessCue's own night-observatory look: whimsical, a little awe-struck, never in front of the board. Source: `demo/motion/motion-kit.html` (open it in a browser to preview every asset live) and `demo/motion/render.mjs` (renders identical frames to video at 60 fps).

| Asset                                              | Length   | Where it goes                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `observatory-swipe`                                | 1.8 s    | The transition. A star globe, far larger than the frame, rolls through with a brass rim, a jade aurora, fairy dust and a lens flare; piece constellations ride on it. Cut at 0.9 s, where it covers the frame. Use it three times at most: shot 3 → 4 ("the next day"), 7 → 8 (into offline), 10 → 11 (into the sky). |
| `title-dome`                                       | 7 s      | End card (shot 12): the celestial dome rises, star trails wheel overhead, the Rook and Knight constellations draw themselves, and the name lights letter by letter. Opaque.                                                                                                                                           |
| `constellation-knight`, `-rook`, `-queen`, `-king` | 5 s each | A piece traced in stars, its atlas figure and name glowing in. The Knight follows "Calculated ✨" in shot 3 (the line mates with Nd5#); the Rook introduces Rook in shot 2 or 11.                                                                                                                                     |
| `star-ignite`                                      | 3.2 s    | Shot 11: a constellation draws with a travelling spark and the found idea's star lights.                                                                                                                                                                                                                              |
| `board-to-sky`                                     | 4.6 s    | Shot 11: the board's squares lift into the sky, trailing dust, and the idea lights.                                                                                                                                                                                                                                   |
| `sparkle-burst`                                    | 1.8 s    | Shot 1 on the click of Explore with Rook, and shot 3 on "Calculated ✨". Move it onto the spot.                                                                                                                                                                                                                       |
| `sparkle-field-loop`                               | 4 s loop | Over Sky and the end card.                                                                                                                                                                                                                                                                                            |
| `callout-*`                                        | 3 s each | One per engine claim: Stockfish, Nano, Flash, calculate, offline, sync, rejected. Lower left; move each beside its subject.                                                                                                                                                                                           |

Compositing: every transparent asset comes as `<id>-black.mp4` for Screen or Add blend, and `<id>-matte.mp4` as a luma track matte where true transparency is needed (the swipe). `<id>.mp4` previews over the night background. For ProRes 4444 masters with alpha, run `MOTION_PRORES=1 node demo/motion/render.mjs` (about 100 MB per 2 s of the swipe).

## 7. Recording checklist

1. Chrome desktop 139 or later, a fresh profile, Nano downloaded (`chrome://on-device-internals` shows the model ready). Profile → How Rook thinks should read "Gemini Nano · Ready".
2. Build the extension with the Firebase environment and the judges' App Check token; load `extension/dist`. Confirm one live "Why does it work?" shows the Flash tag.
3. Import the player's real Lichess games (or `demo/rook-hybrid/*.pgn` from `rook-pin-review`) and let analysis finish, so Today opens on "Your game vs …". For shot 7, film a second, fresh profile so "Reading your games…" is live. Shots 1–3 need a finished game on the site with a missed short forcing line; the Légal's-mate game in `tests/e2e/board-first/calculate.spec.ts` is known-good (play it on the site against a friend or a bot so the game page has the button).
4. For shot 10, sign in with Google on the laptop first, then open the deployed PWA on the phone with the same account and let it sync before filming.
5. Hide bookmarks and extensions, turn on Do Not Disturb, 100 % zoom, side panel at about 400 px.
6. Record each beat separately at 60 fps, with three takes each. For shot 8, switch Wi-Fi off at the OS level, not in DevTools, so the pill and Nano are both genuine.
7. After filming, revoke the App Check debug token used for recording; the judges' token stays.

## 8. Devpost copy

**Tagline.** A chess coach that never lies about chess: Stockfish decides, Gemini explains, and the board checks every word.

**Inspiration.** Club players lose the same way for years. Engines give the answer without the seeing; chatbots give fluent explanations with invented chess.

**What it does.** Import your games from Lichess, Chess.com or a PGN, and Stockfish reads them on your device for the moments that mattered. ChessCue brings those positions back, unlabeled, and Rook coaches you through them on the board. Spot it: find the one move you missed. Calculate it: see the whole forcing line in your head and say it, your moves and the replies, before a piece moves; Stockfish checks every move. Ask in your own words, typed or spoken; Rook answers by drawing on the board. Play a blindfold game by voice. Everything works offline, and signing in with Google syncs your games and progress across devices. Each idea you find lights a star in your sky. It runs as a PWA and as a Chrome extension: when a game ends on Lichess or Chess.com, an Explore with Rook button appears on the page and opens that game in the side panel.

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
