import {
  DEFAULT_SEEK_AND_FIND_SETTINGS,
  SEEK_DIFFICULTIES,
  SEEK_MODES,
  SEEK_SPEED_SECONDS,
  SEEK_THEME_DEFINITIONS,
  SEEK_THEMES,
  seekAndFindSettingsSchema,
  type SeekAndFindSettings,
  type SeekDifficulty,
  type SeekMode,
  type SeekThemeChoice,
} from "@whizard/game-core";
import { useEffect, useState } from "react";
import { Icon } from "../../ui/Icon";
import { ProCheckoutDialog } from "../../ui/ProGate";
import { SettingRow, SettingSelect } from "../../ui/SettingSelect";

export function parseSeekSettings(raw: unknown): SeekAndFindSettings {
  const parsed = seekAndFindSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_SEEK_AND_FIND_SETTINGS;
}

export const seekModeName = (m: SeekMode) => (m === "classic" ? "Classic" : "Speed");

export const seekThemeName = (t: SeekThemeChoice) =>
  t === "random" ? "Random" : t === "workshop" ? "Workshop" : "Vault";

export const seekDifficultyName = (d: SeekDifficulty) =>
  d === "easy" ? "Easy" : d === "medium" ? "Medium" : "Hard";

export function seekSettingsSummary(settings: SeekAndFindSettings): string {
  const roomName =
    settings.theme === "random" ? "Random room" : SEEK_THEME_DEFINITIONS[settings.theme].name;
  const base = `${roomName} · ${seekModeName(settings.mode)} · ${seekDifficultyName(settings.difficulty)}`;
  return settings.mode === "speed" ? `${base} · ${settings.timeLimitSeconds}s` : base;
}

export interface SeekAccessInfo {
  tier: "pro" | "trial" | "locked";
  trialsUsed: number;
  trialsRemaining: number;
  trialsMax: number;
  trialSeconds: number;
}

export function useSeekAccess(): SeekAccessInfo | null {
  const [info, setInfo] = useState<SeekAccessInfo | null>(null);
  useEffect(() => {
    let guestId = "";
    try {
      guestId = localStorage.getItem("whizard.guest") ?? "";
    } catch {
      // Ignore storage failures
    }
    const qs = guestId ? `?guestId=${encodeURIComponent(guestId)}` : "";
    let alive = true;
    fetch(`/api/games/seek-and-find/access${qs}`, { credentials: "include" })
      .then((res) => (res.ok ? (res.json() as Promise<SeekAccessInfo>) : null))
      .then((data) => {
        if (alive && data) setInfo(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return info;
}

export function SeekAccessBanner({ roomCode }: { roomCode: string }) {
  const access = useSeekAccess();
  const [checkout, setCheckout] = useState(false);

  if (!access) return null;

  return (
    <>
      <div className={`seek-pro-banner tier-${access.tier}`}>
        <span className="seek-pro-badge">
          <Icon name="crown" size={14} fill /> Pro
        </span>
        <span className="seek-pro-text">
          {access.tier === "pro"
            ? "Pro active — unlimited full 3D hunts."
            : access.tier === "trial"
              ? `Free trial: ${access.trialsRemaining} of ${access.trialsMax} left (${access.trialSeconds}s preview each, host or guest).`
              : `All ${access.trialsMax} free trials used — Subscribe to Pro to keep playing.`}
        </span>
        {access.tier !== "pro" && (
          <button type="button" className="seek-pro-cta" onClick={() => setCheckout(true)}>
            Upgrade
          </button>
        )}
      </div>
      {checkout && (
        <ProCheckoutDialog
          title="Unlock Seek & Find 3D"
          returnTo={`/room/${roomCode}`}
          onClose={() => setCheckout(false)}
        >
          Explore full randomized 3D rooms with friends, unlimited matches, and no trial timer.
        </ProCheckoutDialog>
      )}
    </>
  );
}

export function SeekSettingsRows({
  settings,
  canEdit,
  onChange,
  roomCode,
}: {
  settings: SeekAndFindSettings;
  canEdit: boolean;
  onChange: (next: SeekAndFindSettings) => void;
  roomCode: string;
}) {
  const set = <K extends keyof SeekAndFindSettings>(key: K, value: SeekAndFindSettings[K]) =>
    onChange({ ...settings, [key]: value });

  return (
    <>
      <SeekAccessBanner roomCode={roomCode} />
      <SettingRow icon="games" id="seek-mode" label="Game Mode">
        <SettingSelect
          id="seek-mode"
          label="Game Mode"
          value={settings.mode}
          disabled={!canEdit}
          options={SEEK_MODES.map((m) => ({ value: m, label: seekModeName(m) }))}
          onChange={(v) => set("mode", v as SeekMode)}
        />
      </SettingRow>
      <SettingRow icon="search" id="seek-theme" label="3D Room">
        <SettingSelect
          id="seek-theme"
          label="3D Room"
          value={settings.theme}
          disabled={!canEdit}
          options={SEEK_THEMES.map((t) => ({ value: t, label: seekThemeName(t) }))}
          onChange={(v) => set("theme", v as SeekThemeChoice)}
        />
      </SettingRow>
      <SettingRow icon="star" id="seek-level" label="Level">
        <SettingSelect
          id="seek-level"
          label="Level"
          value={settings.difficulty}
          disabled={!canEdit}
          options={SEEK_DIFFICULTIES.map((d) => ({ value: d, label: seekDifficultyName(d) }))}
          onChange={(v) => set("difficulty", v as SeekDifficulty)}
        />
      </SettingRow>
      {settings.mode === "speed" && (
        <SettingRow icon="clock" id="seek-time" label="Time Limit">
          <SettingSelect
            id="seek-time"
            label="Time Limit"
            value={String(settings.timeLimitSeconds)}
            disabled={!canEdit}
            options={SEEK_SPEED_SECONDS.map((s) => ({
              value: String(s),
              label: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
            }))}
            onChange={(v) =>
              set("timeLimitSeconds", Number(v) as (typeof SEEK_SPEED_SECONDS)[number])
            }
          />
        </SettingRow>
      )}
    </>
  );
}
