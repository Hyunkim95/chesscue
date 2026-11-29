import { useState } from "react";
import amethystArt from "../../assets/brand/rank-amethyst.svg";
import copperArt from "../../assets/brand/rank-copper.svg";
import crownArt from "../../assets/brand/rank-crown.svg";
import jadeArt from "../../assets/brand/rank-jade.svg";
import sapphireArt from "../../assets/brand/rank-sapphire.svg";
import type { AchievementId, Progress } from "../../domain/progress/types";
import type { SavedImportUsernames } from "../../infrastructure/persistence/import-usernames";
import { Avatar, Pill, Toggle } from "../../shared/ui/primitives";
import {
  playSound,
  setSoundEffectsEnabled,
  soundEffectsEnabled,
} from "../../shared/ui/sound-effects";
import { achievementCopy, lockedAchievements } from "./achievement-copy";
import "./profile-screen.css";

// The rated ranks from src/domain/game/rank-path.ts.
export type RankName = "Copper" | "Jade" | "Sapphire" | "Amethyst" | "Crown";
export type SyncState = "signed-out" | "synced" | "syncing" | "error";

export interface ProfileScreenProps {
  readonly name: string;
  readonly avatarUrl?: string | undefined;
  readonly rank: { readonly name: RankName; readonly badgeUrl: string };
  readonly rating: number;
  // Rating change over the last 30 days.
  readonly ratingDelta: number;
  readonly nextRank:
    | { readonly name: RankName; readonly ratingNeeded: number }
    | undefined;
  readonly progress: Progress;
  readonly unitTitles: ReadonlyMap<string, string>;
  // In curriculum order; the keys are the stage ids.
  readonly stageTitles: ReadonlyMap<string, string>;
  readonly voice: { readonly enabled: boolean; readonly available: boolean };
  readonly onVoiceChange: (enabled: boolean) => void;
  readonly savedUsernames: SavedImportUsernames;
  readonly syncState: SyncState;
  readonly onOpenAccount: () => void;
  readonly onOpenSky: () => void;
  readonly onImportFrom: (site: ImportProvider) => void;
  // Where Rook's thinking runs on this browser right now.
  readonly thinking?: RookThinking | undefined;
}

// Gemini Nano in this browser: ready, still to download, absent, or not yet
// known.
export type NanoStatus = "checking" | "ready" | "downloadable" | "absent";

export interface RookThinking {
  readonly online: boolean;
  readonly nano: NanoStatus;
  // Firebase AI Logic is configured in this build.
  readonly cloud: boolean;
}

const RANKS: readonly { readonly name: RankName; readonly art: string }[] = [
  { name: "Copper", art: copperArt },
  { name: "Jade", art: jadeArt },
  { name: "Sapphire", art: sapphireArt },
  { name: "Amethyst", art: amethystArt },
  { name: "Crown", art: crownArt },
];
const SITES = [
  { id: "lichess", name: "Lichess" },
  { id: "chesscom", name: "Chess.com" },
] as const;
type ImportProvider = (typeof SITES)[number]["name"];

const SYNC_COPY: Record<SyncState, { readonly glyph: string; text: string }> = {
  "signed-out": {
    glyph: "○",
    text: "Not signed in. Your progress stays on this device.",
  },
  synced: { glyph: "✓", text: "Synced to your account" },
  syncing: { glyph: "↻", text: "Syncing…" },
  error: {
    glyph: "!",
    text: "Couldn't sync. Your progress is safe on this device.",
  },
};

// Design §3.7 Profile. Presentational: renders inside the tabs shell body.
export function ProfileScreen(props: ProfileScreenProps) {
  const { progress } = props;
  return (
    <div className="profile-screen">
      <div className="profile-screen__overview">
        <ProfileHead {...props} />
        <div className="profile-tiles">
          <div className="profile-tile">
            <b
              className={`profile-tile__value profile-tile__value--flame${progress.streak.current === 0 ? " profile-tile__value--dim" : ""}`}
            >
              <span aria-hidden="true">🔥 </span>
              {progress.streak.current}
            </b>
            <small>
              day streak ·{" "}
              <span className="profile-streak-best">
                best {String(progress.streak.best)}
              </span>
            </small>
          </div>
          <div className="profile-tile">
            <b className="profile-tile__value profile-tile__value--brass">
              {progress.xp}
            </b>
            <small>XP · level {String(progress.level)}</small>
          </div>
          <button
            type="button"
            className="profile-tile profile-tile--link"
            onClick={props.onOpenSky}
            aria-label={`${String(progress.ideas.length)} ideas spotted. Open your sky`}
          >
            <b className="profile-tile__value profile-tile__value--jade">
              {progress.ideas.length}
            </b>
            <small>
              ideas spotted <span aria-hidden="true">✦ ›</span>
            </small>
          </button>
        </div>
      </div>
      <div className="profile-screen__column">
        <RankPath
          current={props.rank.name}
          rating={props.rating}
          nextRank={props.nextRank}
        />
        <Achievements
          earned={progress.achievements}
          unitTitles={props.unitTitles}
          stageTitles={props.stageTitles}
        />
      </div>
      <div className="profile-screen__column profile-screen__preferences">
        {props.thinking && <HowRookThinks {...props.thinking} />}
        <Settings {...props} />
      </div>
    </div>
  );
}

function ProfileHead({
  name,
  avatarUrl,
  rank,
  rating,
  ratingDelta,
}: ProfileScreenProps) {
  return (
    <header className="profile-head">
      <Avatar
        name={name}
        imageUrl={avatarUrl}
        badgeUrl={rank.badgeUrl}
        size="lg"
      />
      <div className="profile-head__text">
        <h1 className="profile-head__name">{name}</h1>
        <p className="profile-head__rating">
          {rank.name} rank · rated <b>{rating}</b>
          {ratingDelta !== 0 && (
            <span
              className={`profile-head__delta${ratingDelta < 0 ? " profile-head__delta--down" : ""}`}
            >
              {" "}
              {ratingDelta > 0 ? "▲" : "▼"} {String(Math.abs(ratingDelta))} this
              month
            </span>
          )}
        </p>
      </div>
    </header>
  );
}

function RankPath({
  current,
  rating,
  nextRank,
}: {
  readonly current: RankName;
  readonly rating: number;
  readonly nextRank: ProfileScreenProps["nextRank"];
}) {
  const currentIndex = RANKS.findIndex(({ name }) => name === current);
  return (
    <section className="profile-section" aria-labelledby="profile-rank-path">
      <h2 className="profile-label" id="profile-rank-path">
        Rank path
      </h2>
      <ol className="profile-ranks">
        {RANKS.map(({ name, art }, index) => {
          const state =
            index < currentIndex
              ? "done"
              : index === currentIndex
                ? "current"
                : "ahead";
          return (
            <li
              key={name}
              className={`profile-ranks__item profile-ranks__item--${state}`}
              aria-current={state === "current" ? "step" : undefined}
            >
              <img className="profile-ranks__art" src={art} alt="" />
              <span className="profile-ranks__name">{name}</span>
            </li>
          );
        })}
      </ol>
      <p className="profile-rank-line">
        {nextRank === undefined ? (
          <>Crown is the top rank. You made it.</>
        ) : (
          <>
            {nextRank.name} at <b>{nextRank.ratingNeeded}</b> ·{" "}
            {String(Math.max(0, nextRank.ratingNeeded - rating))} rating points
            to go
          </>
        )}
      </p>
    </section>
  );
}

function Achievements({
  earned,
  unitTitles,
  stageTitles,
}: {
  readonly earned: readonly AchievementId[];
  readonly unitTitles: ReadonlyMap<string, string>;
  readonly stageTitles: ReadonlyMap<string, string>;
}) {
  const titles = { unitTitles, stageTitles };
  const locked = lockedAchievements(earned, [...stageTitles.keys()]);
  const items = [
    ...earned.map((id) => ({ id, locked: false })),
    ...locked.map((id) => ({ id, locked: true })),
  ];
  return (
    <section className="profile-section" aria-labelledby="profile-achievements">
      <h2 className="profile-label" id="profile-achievements">
        Achievements{" "}
        <span className="profile-label__count">
          {String(earned.length)} earned
        </span>
      </h2>
      <ul className="profile-achievements">
        {items.map(({ id, locked: isLocked }) => {
          const copy = achievementCopy(id, titles);
          return (
            <li
              key={id}
              className={`profile-achievement${isLocked ? " profile-achievement--locked" : ""}`}
            >
              <span className="profile-achievement__medal" aria-hidden="true">
                {isLocked ? <LockShape /> : copy.glyph}
              </span>
              <b className="profile-achievement__title">
                {isLocked && <span className="profile-hidden">Locked: </span>}
                {copy.title}
              </b>
              <small className="profile-achievement__line">
                {copy.description}
              </small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LockShape() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor" />
      <path
        d="M8 11V8a4 4 0 0 1 8 0v3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
      />
    </svg>
  );
}

type Tone = "on" | "off" | "wait";

const NANO_STATE: Record<NanoStatus, { readonly tone: Tone; text: string }> = {
  checking: { tone: "wait", text: "Checking…" },
  ready: { tone: "on", text: "Ready" },
  downloadable: { tone: "off", text: "Not downloaded" },
  absent: { tone: "off", text: "Not in this browser" },
};

// The three engines behind Rook and where each runs (docs/AI_ROUTING.md):
// Stockfish decides, Nano reads the player's words on the device, and the
// cloud model writes reasons that code checks against the board.
function HowRookThinks({ online, nano, cloud }: RookThinking) {
  const nanoState = NANO_STATE[nano];
  const nanoNote =
    nano === "ready" || nano === "checking"
      ? "Reads what you type or say, privately, even offline."
      : cloud && online
        ? "Online, Firebase reads your words in the cloud instead."
        : "Tap a chip or name a move, and Rook answers from the board.";
  const flash: { readonly tone: Tone; text: string } = !cloud
    ? { tone: "off", text: "Off in this build" }
    : online
      ? { tone: "on", text: "Online" }
      : { tone: "off", text: "Offline" };
  const rows = [
    {
      id: "stockfish",
      glyph: "♜",
      name: "Stockfish",
      where: "On this device",
      note: "Decides every move and line. Always works offline.",
      tone: "on",
      state: "Ready",
    },
    {
      id: "nano",
      glyph: "✦",
      name: "Gemini Nano",
      where: "On this device · Firebase AI Logic",
      note: nanoNote,
      tone: nanoState.tone,
      state: nanoState.text,
    },
    {
      id: "flash",
      glyph: "☁",
      name: "Gemini Flash",
      where: "Cloud · Firebase AI Logic",
      note:
        online && cloud
          ? "Writes why a move works. Each sentence is checked against the board first."
          : "Rook keeps to his own checked captions.",
      tone: flash.tone,
      state: flash.text,
    },
  ] as const;
  return (
    <section className="profile-section" aria-labelledby="profile-thinking">
      <h2 className="profile-label" id="profile-thinking">
        How Rook thinks
      </h2>
      <ul className="profile-settings">
        {rows.map((row) => (
          <li
            key={row.id}
            className={`profile-setting profile-engine profile-engine--${row.tone}`}
          >
            <span className="profile-setting__glyph" aria-hidden="true">
              {row.glyph}
            </span>
            <span className="profile-setting__text profile-engine__text">
              <span className="profile-engine__head">
                <b>{row.name}</b>
                <span className="profile-engine__state">
                  <i aria-hidden="true" />
                  {row.state}
                </span>
              </span>
              <small>{row.where}</small>
              <small className="profile-engine__note">{row.note}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Settings({
  voice,
  onVoiceChange,
  savedUsernames,
  syncState,
  onOpenAccount,
  onImportFrom,
}: ProfileScreenProps) {
  const sync = SYNC_COPY[syncState];
  const [sounds, setSounds] = useState(soundEffectsEnabled);
  return (
    <section
      className="profile-section profile-section--settings"
      aria-labelledby="profile-settings"
    >
      <h2 className="profile-label" id="profile-settings">
        Settings
      </h2>
      <ul className="profile-settings">
        <li className="profile-setting">
          <Toggle
            label="Sound effects"
            checked={sounds}
            onChange={(enabled) => {
              setSoundEffectsEnabled(enabled);
              setSounds(enabled);
              if (enabled) playSound("move");
            }}
          />
        </li>
        <li className="profile-setting profile-setting--voice">
          <Toggle
            label="Rook reads aloud"
            checked={voice.available && voice.enabled}
            disabled={!voice.available}
            onChange={onVoiceChange}
          />
          {!voice.available && (
            <small className="profile-setting__note">
              This browser has no voice for Rook yet.
            </small>
          )}
        </li>
        {SITES.map(({ id, name }) => {
          const username = savedUsernames[id];
          return (
            <li key={id} className="profile-setting">
              <span className="profile-setting__glyph" aria-hidden="true">
                ♟
              </span>
              {username ? (
                <span className="profile-setting__text profile-setting__account">
                  <small>{name}</small>
                  <b title={username}>{username}</b>
                </span>
              ) : (
                <span className="profile-setting__text profile-setting__text--quiet">
                  {name}
                </span>
              )}
              <Pill
                onClick={() => {
                  onImportFrom(name);
                }}
                aria-label={
                  username ? `Change ${name} name` : `Import from ${name}`
                }
              >
                {username ? "Change" : "Import"}
              </Pill>
            </li>
          );
        })}
        <li className={`profile-setting profile-setting--sync-${syncState}`}>
          <span className="profile-setting__glyph" aria-hidden="true">
            {sync.glyph}
          </span>
          <span className="profile-setting__text" role="status">
            {sync.text}
          </span>
          <Pill onClick={onOpenAccount}>Account settings</Pill>
        </li>
      </ul>
    </section>
  );
}
