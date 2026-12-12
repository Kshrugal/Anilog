export type SteamPlaytimeMode = 'steam' | 'manual' | 'additional';
export type SteamPlaytime = {
  steamId: string;
  minutes: number;
  mode: SteamPlaytimeMode;
  manualMinutes: number;
};

export const maxPlaytimeMinutes = 6_000_000;
export const totalSteamPlaytime = (source: SteamPlaytime) => Math.min(maxPlaytimeMinutes,
  source.mode === 'manual' ? source.manualMinutes : source.minutes + (source.mode === 'additional' ? source.manualMinutes : 0));

export function mergeSteamPlaytime(steamId: string, minutes: number, previous?: SteamPlaytime, existingMinutes = 0): SteamPlaytime {
  if (previous?.steamId === steamId) return { ...previous, minutes };
  return { steamId, minutes, mode: existingMinutes > 0 ? 'manual' : 'steam', manualMinutes: existingMinutes };
}
