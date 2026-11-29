# Gemini routing for ChessCue

Chess.js establishes legality and board facts. Stockfish supplies candidate moves, evaluations, and checked continuations. ChessCue applies those facts to feedback, practice, and mastery. Gemini helps the player reason about the evidence. The pilot target is a 10 percentage-point lift in unaided skill transfer. The Review and Practice service objective is a complete verified explanation within 20 seconds (SLO-013).

## Cloud routing and billing

The current app routes Flash through Firebase AI Logic on the configured ChessCue project, using the Gemini Developer API. Eligible requests on a Spark project can use Google's free tier. Linking a Cloud Billing account puts Gemini Developer API calls on pay-as-you-go pricing. Verify the target project before a live demo or benchmark. [Firebase AI Logic pricing](https://firebase.google.com/docs/ai-logic/pricing?api=dev)

## Route by task

| Route                                  | Use it for                                                                                                                                                                                                                                                                                                                         | Fallback                                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Local rules and Stockfish              | Legal moves, attacks, comparisons, scoring, practice updates, and rendering or replaying checked lines. A question with a concrete board answer can use this route directly.                                                                                                                                                       | Show the verified part of the line or state what ChessCue could verify.                               |
| Gemini Nano via `ONLY_ON_DEVICE`       | Interpret a short learner answer, select an evidence-backed hint or question, and adapt wording for one position. Give Nano a small set of checked facts and an answer schema.                                                                                                                                                     | Keep the board playable and use the checked explanation or an authored prompt.                        |
| Gemini Flash through Firebase AI Logic | Explicitly requested archive research, synthesis across several games, or a deeper explanation that benefits from more context. Uses the configured Firebase project and its Gemini Developer API pricing. Send only the evidence needed for the task. Replay retrieved games and validate the output against the cited positions. | Offline or on an unavailable route or rejection: keep the local or saved verified material available. |

Cloud can improve synthesis and retrieval. A stronger model still needs checked evidence to explain chess. If ChessCue can establish only that Stockfish prefers one move, show the comparison and describe which consequence the search established.

## Why the best move is good: Flash phrases a checked packet

Online, after a moment is solved or shown, "Why does it work?" opens on the point with two sentences from Gemini 3.8 Flash. Code first builds a reason packet with chess.js and Stockfish (`domain/analysis/why-packet.ts`): what the move takes and who can take back, pins and their pinning piece, what the move attacks or lines up, its threat if the opponent could pass, the top three defences, a recapture and the other way to take back, and what the game move allowed. Counts are the player's balance as fragments such as "3 points ahead". `domain/analysis/validate-why.ts` rejects moves, pieces and counts not in the packet, a wrong pinning piece, and "unstoppable", "forced" or "free" without support. Offline or when the cloud route fails, times out or returns an unsupported claim, the code caption stays. The whole answer must arrive within SLO-013's 20 seconds.

Evidence, 28 November 2026 (`research_notes/why-explanations/scorecard.md`, 20 positions, two blind model graders): Flash gave a true answer with the real reason in 16 of 20 positions and no false claim. Code-only text scored 8 of 20 and Flash-Lite 7 of 20, with 3 false. Nano was not measured for this task.

## Who reads a typed question (owner decision, 28 November 2026)

Each task goes to the model measured to do it, and Rook says plainly when that model is missing; models never switch silently.

| The player asks                            | Read by                                                                                               | Why                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| A question naming a move ("why not Qxg5?") | Code                                                                                                  | Notation is read without a model                                            |
| A clear question in words ("any hints?")   | Gemini Nano, then Flash when Nano is missing or has no answer                                         | Nano routed 28/30 (research_notes/rook-intent-spike)                        |
| A threat question                          | Code's threat scan                                                                                    | Checked on the board                                                        |
| An open question ("what's going on here?") | Gemini Flash through Firebase AI Logic                                                                | Reasoning Nano cannot do                                                    |
| Spot the danger, picking a hint            | Gemini Nano                                                                                           | A choice from a list code built                                             |
| A Calculate line in words                  | Code reads every move; Firebase AI Logic hybrid (Nano first) only cuts unpunctuated speech into parts | Nano split 14/20 spoken lines exactly, 0 wrong, with code checking each cut |

Every answer's label names the model. After a question Nano read, an "Ask Flash" chip re-reads it with Flash when the cloud route is available. When the needed route is unavailable, Rook offers the checked local response or a clear fallback.

## Calculate it: Nano cuts speech, code reads moves (owner decision, 29 November 2026)

In a Calculate puzzle the player says their whole line. Code splits punctuated text and reads each part as one legal move on the board as it changes. Speech recognition returns little punctuation, so when code cannot read every part, the hybrid reader cuts the words into one part per move, tagged as the player's move, an expected reply or a comment. A cut counts only when every part copies the player's words and code reads each part to exactly one legal move; otherwise the reader is asked again, up to five times. The model never names a move.

Evidence, 29 November 2026 (20 spoken-style lines from 10 KPI positions, Chrome 158, regular profile): Nano choosing moves from the legal list read 5/20 lines; Nano filling a piece, square and capture form read 5-8/20; rules read 14/20 punctuated lines but 0/20 without punctuation; Nano cutting unpunctuated speech, verified by code with up to five tries, read 14/20 exactly with no wrong line (median 4 s). One free-text request froze Chrome's on-device model until restart, so every call has an 8 s timeout and bounded output, a request with no answer is not retried, and offline without Nano the reader is not asked.

## Open questions: Flash from the board's facts

Position-guidance questions such as “What am I looking for?” go straight to Flash while the player is solving. A follow-up about a move already discussed can use the local board when a specific defender is verified. Nano continues to read bounded requests such as “Can I have a hint?” If Flash is unavailable or the answer fails verification, Rook says he could not answer from the checked position.

Online, an open question ("what's going on here?", "what's the plan?") that no chip or move answers goes to Gemini 3.8 Flash while the player is solving. Code sends a position packet (`domain/analysis/position-packet.ts`): the material, the moment's goal, what Rook threatens (minus any threat on the answer's squares) and the approach, never a move for the player. `validate-why.ts` checks the answer against it. Once solved or shown, the same question opens the "Why does it work?" story instead. Evidence, 28 November 2026 (`research_notes/reasoning-answers/scorecard.md`, 20 positions, two blind graders, round 3): 18/20 true with the real reason, 0 false, 0 giving the answer away. "Why not X?" stays with the board's own storyboard: Flash scored 0/20 there with 8 false, the storyboard 16/20.

## Use Nano for a single teaching turn

The Firebase Web SDK exposes Nano as a single-turn generation route with structured text output. ChessCue owns the transcript and sends a bounded window of relevant turns when needed. This supports an ongoing conversation without assuming the SDK maintains native multi-turn chat. Include the exact position and the evidence behind the current claim. A compact prompt avoids context-window pressure and leaves room for a grounded answer. [Firebase hybrid Web capabilities](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) · [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api)

A useful contract returns an intent label, a checked evidence ID, and optionally one short reflection question. Validate all three. Structured output checks the response shape. ChessCue still validates chess claims by replaying the board or matching known evidence. Reject unsupported moves, squares, and evaluations. An engine preference alone does not establish a causal explanation.

For example, after Qa4 or Qd2, Chess.js can show that both moves save the white queen. It can also show that Black’s Qa5 gives check after Qa4 and that the queen on d2 blocks the line to e1. For a follow-up of “why?”, render that difference directly. Nano can use the learner’s explanation to choose what to ask next. Repeating Stockfish’s preference gives the player no additional evidence.

While solving a Moment, a hint request immediately after a question about a move uses that move on the same board. When Chess.js verifies a defender can take the piece without coming out behind in the immediate exchange, Rook points to that defender and leaves the board at the original position. The hint counts as help and keeps the solution covered. A hint without a usable move or defence still offers the usual scan.

## Account for device and privacy limits

- Check availability on the actual Chrome profile. Initialize Nano after a user gesture. Model installation depends on the browser and device, and the first download can take minutes. Keep cold-start, unsupported, offline, and failed-validation paths usable. [Firebase hybrid Web setup](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started)
- Use the SDK’s `inferenceSource` for provenance. An on-device response confirms the route. Model generation requires separate version evidence. [Firebase inference configuration](https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options)
- Firebase Web’s Nano path accepts text and supported inline images and returns text. It does not provide audio input, speech synthesis, or model tool calls on that path. The Rook demo uses browser speech recognition and narration. Sending a transcript to Nano, switching speech recognition online, and sending a transcript to Gemini Cloud are separate routing decisions. [Firebase Web route limits](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started#features_not_yet_supported_for_on-device_inference)

Compare Nano with the same checked evidence and deterministic coaching as a baseline. Record factual correctness, complete explanations within the existing time limit, and unaided performance on new positions. For a Cloud route, use the same measures and verify what the extra context or tools improved. For route verification, use a real Chrome profile and confirm the inference source. A stubbed model checks UI behavior.

## Today practice and navigation

The `today-practice` playbook (v2) reads the same text from chat or browser speech recognition. Clear requests route locally. When a model is needed, the router accepts only a registered intent or no match. The app checks the current game evidence, the offline puzzle pack, and the available destination before opening the screen or board directly. Fork practice prefers verified missed positions, then positions from lines the player played well. A missing action gets a direct reply. Offline model interpretations require confirmation when the action is available. The input is restored when routing reaches its 12-second deadline, and closing the sheet or leaving Today cancels the turn.

## Position questions in Review

Pause a board-first game replay to ask Rook about the position shown. Typed questions and browser speech transcripts share the same handler. Pin questions can refer to any named or selected piece. When more than one reference fits, Rook asks the player to identify the square. For an absolute pin, it can show which moves stay on the line, whether the piece can take the attacker, and why leaving the line may expose the king. Chess.js checks the alignment and legal moves. The answer controls its own board marks, and a pawn or proof move opens a temporary variation. Back to comparison returns from a checked line to the position where the question was asked, including a temporary preview. A follow-up on the same board keeps the comparison available. Reset to replay restores the recorded position and ply. Resume or leave the replay to discard the variation and any pending speech.

The Ruy Lopez fixture uses the initial position through 3.Bb5. Both black knights can go to e7, so the verified SAN for the c6 knight is `Nce7`. After `d6`, White can castle kingside to demonstrate the pin on Black's turn. Black then has no legal move from c6. No model or engine search is needed for these facts.

### Teaching playbooks

| Playbook                  | What Rook checks                                                                                                                                                                                                   | What the player sees                                                                                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test a claim              | Resolve the piece and verify the relationship or find a legal counterexample on the displayed board. Check captures and immediate recaptures. Count repeated positions along the saved game and current variation. | A checked claim and supporting marks. Rook explains a pinned attacker or shows a checked recapture, while keeping the board on the question’s position.                                                                 |
| Explain or compare a move | Explain a visible effect of the last move. For a comparison, resolve the named alternative from the earlier board, or let Stockfish find a candidate. Search the pair together at the same root, budget and depth. | A checked continuation for each move, including the later payoff when it is supported. A follow-up can jump to a verified step from either line. The player can view either line and reset to the recorded replay.      |
| Coach an exercise         | During Spot the Danger, Nano matches proposed answers to checked facts. Flash reads the broader exercise intent when Nano has no match and the player is online. Match answers to the exercise’s checked facts.    | A hint or explanation can be shown without crediting an answer. Direct controls work offline when a typed request is unclear. A verified paraphrase advances directly. A completion after help is recorded as assisted. |

### General chess concepts

The Review reference covers pins, forks, outposts, open and half-open files, and stalemate. Each entry has a definition, an example, a distinction from a similar case, and a check the player can apply on another board. Flash resolves informal requests and follow-ups to an entry and view. Explicit definitions for registered aliases work offline. Concept answers leave the replay or preview position in place.

### Online pin follow-up spike

When local routing cannot resolve a question in paused Review, Gemini Flash through the app's existing Firebase AI Logic adapter receives the words, the displayed FEN and replay ply, the selection, and the preceding turn. The structured result requests a pin check, a capture check, a repetition check, a move explanation, a comparison, a step in a checked comparison, a concept explanation, or a clarification. Chess.js checks the requested square, alignment and legal moves. Code writes the response and shows the associated marks. The original position stays open while the request runs. Playback, a board edit, a new question or leaving Review cancels the pending answer. Repetition uses the recorded history up to the branch point plus every verified preview move, keeping side to move, castling rights, and legal en passant rights in the position comparison. The cloud request has a 10-second deadline. Offline and unavailable-model paths use the local result.

For a move explanation, the model identifies the last displayed move as the subject. Chess.js replays that move and checks what it achieved. A rook on an open file highlights the file and any clear line. A half-open file highlights the opposing pawn that remains and marks an attack only when the board supports one. The answer gives the visible benefit. A claim about which move is stronger needs a comparable engine search. If the player clearly asks about the consequence of one move, Flash can identify that move on the first request. Stockfish scores the pair and Rook uses the checked explanation for the requested line when available. When the focus is unclear and both a stronger move’s payoff and a weaker move’s refutation are checked, Flash can select the explanation that answers the player’s question. This optional request can use up to eight seconds within the 20-second comparison budget. The original checked answer remains the fallback. The model can resolve a follow-up to a numbered step from either checked line. Out-of-range steps leave both the board and available comparison lines intact.

The browser tests intercept the online adapter at its HTTP boundary. Stockfish runs locally for both comparison paths. The same Qb1 and Qg7# comparison is tested as a choice before moving and as a question after the player has moved. Capture questions verify a queen recapture and a pinned knight without playing the move. A separate rook fixture checks a legal slide, a legal capture of the pinner, and a sideways move blocked by the pin. They check the exact d7 objection, a paraphrase, an incorrect square returned by the model, a delayed reply after playback, and the variation and rewind. These tests verify app behavior with supplied model decisions.

### Ruy Lopez replay check

Before integration, pausing after 3.Bb5 displayed the replay caption and offered no Ask Rook input. After integration, the offline extension gave these answers at 320 and 420 px.

| Player                          | Rook                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Is the c6 knight pinned?        | The bishop on b5 attacks Black’s knight on c6, but the pawn on d7 blocks the line to e8. Nce7 is legal. |
| What if that pawn moves to d6?  | After d6, d7 is empty and the knight on c6 shields the king on e8.                                      |
| Can the knight jump away now?   | It was White to move. After O-O, Black has no legal move from c6.                                       |
| Go back to before the pawn move | Back before the pawn move.                                                                              |

The browser test also drives the speech handler with simulated transcripts and checks that a late transcript cannot answer on the next replay position.

### Hybrid demo rehearsal

1. Import the [Ruy Lopez replay](../demo/rook-hybrid/review.pgn) and choose White. Pause after Bb5, ask the pin question above, and preview d6.
2. On that preview, ask “Should White castle or retreat the bishop to a4 here?” Open the castling line and ask what White achieved. Rook shows both castling moves on the board. “Back to comparison” keeps the pawn on d6 and restores White’s king to e1. “Reset to replay” puts the pawn back on d7.
3. Online, import the [knight comparison replay](../demo/rook-hybrid/compare-knight.pgn) as White. Pause after Na7 and ask “Please show what goes wrong after Na7, compared with Nc7+.” Choose **See Na7**, then **Next comparison move** to see `Rxa7`. **Back to comparison** restores the knight on a7.
4. With Chrome’s local model available, go offline and import the [Spot the Danger replay](../demo/rook-hybrid/spot-the-danger.pgn) as Black. Choose **Move 13: a chance you missed**, then **Try it**. Type “White’s knight is threatening my queen on e6.” Rook marks the checked threat and offers **Find a safe move** without a tap on the queen. Choose it, play Bb4+, then select **Done ✓** to complete the practice turn.
5. In a fresh offline Blindfold game, type “the king’s pawn, two squares up” and confirm the e4 offer.

The Review rehearsal ran at 320 and 420 px with live Stockfish and simulated Flash responses. The Spot the Danger replay was imported and analyzed in the unpacked extension from a clean history. On-device Nano accepted the threat description with Chrome offline, and Bb4+ completed the practice turn. The Blindfold rehearsal also ran with live offline Nano. Live Flash interpretation was verified separately. A live teaching-focus attempt reached the previous four-second deadline, and the checked fallback appeared.

### Live Flash comparison check

One approved synthetic comparison used Gemini 3.8 Flash on `chesscue-hybrid-ai-2026` with a cap of two requests. The first attempt returned HTTP 401 because the verification harness omitted the Firebase App Check debug-token host. After correcting the harness, Flash returned HTTP 200 and chose `b5c7` as the alternative to `Na7`. The app showed the checked `Nc7+` fork in 6.9 seconds, kept the recorded board in place, and replayed Black’s `Rxa7` on the weaker line on request. The successful request reported 1,136 total tokens. Both permitted requests were used, so the subsequent teaching-focus request was held.

A separately approved request replayed the verified interpretation locally and forwarded only the teaching-focus request. Review reached its four-second teaching timeout and showed the checked fallback in 4.9 seconds. Closing the verification session after the fallback interrupted observation of the pending HTTP response, so there is no verified live focus decision from that run. The teaching request can now use up to eight seconds within the existing 20-second end-to-end limit. A simulated response delayed by 4.5 seconds verifies that the app can accept the later choice.

The unpacked Chrome extension now verifies the comparison with one live Flash request. Flash selected `b5c7` and the played line. In 6.9 seconds Rook showed that `Rxa7` takes the undefended knight after `Na7`. Both lines were available for replay, and **Back to comparison** restored the question's board. An earlier run of the same turn took 4.9 seconds.

A live follow-up about the Ruy Lopez diagonal exposed a mismatch between the model prompt and the accepted response. Flash identified the knight on c6 and included its type, which the parser rejected. The app now accepts the optional type and checks it against the piece on the displayed square. On the same follow-up, Rook identified the d7 blocker, highlighted the four relevant squares, and showed that `Nce7` was legal in 4.4 seconds. The half-open-file question also took 4.4 seconds, with the replay kept at the same ply.

Seven live requests under the $5 approval, including diagnosis and retests, reported 11,161 input tokens and 156 output tokens. The estimated inference cost was $0.009 at the published November 2026 Standard rates. [Gemini Developer API pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.8-flash)

### Offline Nano explanation probe

Chrome 158 was offline after its on-device model was ready. Five one-sentence prompts supplied verified board facts and asked Nano to explain or abstain. Nano correctly explained the pin after `d6` and the open d-file after `Rd1`. It answered “Unknown” for an unsupported forced win, omitted the half-open distinction in another answer, and incorrectly said `Nce7` blocked the bishop’s line in the original pin position. The five responses took 3.1 to 4.7 seconds. This was a direct Chrome Prompt API probe. The extension’s existing Firebase AI Logic reading paths are verified separately.

A second offline probe let Nano choose whether a supplied pin explanation answered each of seven follow-ups. Five decisions were correct, one timed out at eight seconds, and one incorrectly used the knight’s explanation for a question about a rook. Keep Nano on language interpretation for the demo. Spot the Danger matches the learner’s words to a supplied checked fact. In Blindfold, the model selects from legal moves compatible with any stated two-square advance. A model selection is shown for confirmation before applying it. Explicit moves read by ChessCue continue to play on submission.
