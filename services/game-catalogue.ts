import { rankTitles } from './title-search';

export type GameTitle = {
  id: string;
  mediaType: 'game';
  title: string;
  imageUrl?: string;
  bannerUrl?: string;
  steamAppId?: number;
  synonyms?: string[];
  franchise?: string;
  universe?: string;
  platforms?: string;
  synopsis?: string;
};

type GameDetails = Omit<GameTitle, 'id' | 'title' | 'mediaType' | 'steamAppId'>;
const typeMoon = { universe: 'TYPE-MOON' };
const fate = { ...typeMoon, franchise: 'Fate' };
const melty = { ...typeMoon, franchise: 'MELTY BLOOD' };
const steamAssetRoot = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps';

const steamArtwork: Record<number, GameDetails> = {
  367520: { imageUrl: 'https://cdn.cloudflare.steamstatic.com/steam/apps/367520/library_600x900.jpg', bannerUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/367520/3c3489495136b26b34f8a9543c7f5645b99d388c/header.jpg' },
  1086940: { imageUrl: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1086940/library_600x900.jpg', bannerUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1086940/48a2fcbda8565bb45025e98fd8ebde8a7203f6a0/header.jpg' },
  620: { imageUrl: 'https://cdn.cloudflare.steamstatic.com/steam/apps/620/library_600x900.jpg', bannerUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/faffc0f560786e2f05104a8d2fac837c6969bf13/header.jpg' },
  292030: { imageUrl: 'https://cdn.cloudflare.steamstatic.com/steam/apps/292030/library_600x900.jpg', bannerUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/292030/4b5b1ba5061b8a992cc69ac58b4245434edb4296/header.jpg' },
  1091500: { imageUrl: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1091500/library_600x900.jpg', bannerUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/e9047d8ec47ae3d94bb8b464fb0fc9e9972b4ac7/header.jpg' },
  1030300: { imageUrl: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1030300/library_600x900.jpg', bannerUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1030300/825cc71ed73a41c2c172be2ed8c4d970838a4720/header.jpg' },
  1449850: { imageUrl: 'https://cdn.cloudflare.steamstatic.com/steam/apps/1449850/library_600x900.jpg', bannerUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1449850/c3f87e2374fab93f9f05661493bdf4e43ea70776/header.jpg' },
  477160: { imageUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/477160/9258286b309480a3ce438c07cb51fadf3ea2f1d1/header_alt_assets_27.jpg', bannerUrl: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/477160/9258286b309480a3ce438c07cb51fadf3ea2f1d1/header_alt_assets_27.jpg' },
};

function steam(id: number, title: string, details: GameDetails = {}): GameTitle {
  const asset = `${steamAssetRoot}/${id}`;
  return {
    id: `game:steam:${id}`, mediaType: 'game', title, steamAppId: id,
    imageUrl: `${asset}/library_600x900.jpg`, bannerUrl: `${asset}/header.jpg`, ...steamArtwork[id], ...details,
  };
}

function other(id: string, title: string, details: GameDetails): GameTitle {
  return { id: `game:catalogue:${id}`, mediaType: 'game', title, ...details };
}

// Starter catalogue. Steam entries use their store AppID and direct artwork URLs.
const titles: GameTitle[] = [
  steam(1902690, 'Fate/Samurai Remnant', { ...fate, platforms: 'PC · PlayStation · Switch',
    synopsis: 'An action RPG set in Edo, where swordsman Miyamoto Iori and Saber fight in a new Holy Grail War.' }),
  other('fate-grand-order', 'Fate/Grand Order', { ...fate, platforms: 'iOS · Android', synonyms: ['FGO'],
    synopsis: 'A turn-based mobile RPG about traveling across history with summoned Heroic Spirits.' }),
  steam(511680, 'Fate/EXTELLA: The Umbral Star', { ...fate, platforms: 'PC · PlayStation · Switch' }),
  steam(622220, 'Fate/EXTELLA LINK', { ...fate, platforms: 'PC · PlayStation · Switch' }),
  other('fate-extra', 'Fate/EXTRA', { ...fate, platforms: 'PSP',
    synopsis: 'A dungeon RPG built around duels between Servants in the Moon Cell.' }),
  other('fate-extra-ccc', 'Fate/EXTRA CCC', { ...fate, platforms: 'PSP' }),
  steam(1372280, 'MELTY BLOOD: TYPE LUMINA', { ...melty, platforms: 'PC · PlayStation · Xbox · Switch',
    synopsis: 'A fast 2D fighting game featuring characters from the world of Tsukihime.' }),
  steam(411370, 'MELTY BLOOD Actress Again Current Code', melty),
  steam(1687950, 'Persona 5 Royal', { franchise: 'Persona', synonyms: ['P5R'] }),
  steam(2161700, 'Persona 3 Reload', { franchise: 'Persona', synonyms: ['P3R'] }),
  steam(1113000, 'Persona 4 Golden', { franchise: 'Persona', synonyms: ['P4G'] }),
  steam(524220, 'NieR:Automata', { franchise: 'NieR' }),
  steam(1113560, 'NieR Replicant ver.1.22474487139…', { franchise: 'NieR', synonyms: ['NieR Replicant'] }),
  steam(1245620, 'Elden Ring', { franchise: 'Elden Ring' }),
  steam(2622380, 'Elden Ring Nightreign', { franchise: 'Elden Ring' }),
  steam(1145360, 'Hades'),
  steam(367520, 'Hollow Knight', { franchise: 'Hollow Knight' }),
  steam(1030300, 'Hollow Knight: Silksong', { franchise: 'Hollow Knight', synonyms: ['Silksong'] }),
  steam(413150, 'Stardew Valley'),
  steam(1086940, "Baldur's Gate 3", { franchise: "Baldur's Gate", synonyms: ['BG3'] }),
  steam(72850, 'The Elder Scrolls V: Skyrim', { franchise: 'The Elder Scrolls', synonyms: ['Skyrim'] }),
  steam(220, 'Half-Life 2', { franchise: 'Half-Life' }),
  steam(620, 'Portal 2', { franchise: 'Portal' }),
  steam(292030, 'The Witcher 3: Wild Hunt', { franchise: 'The Witcher' }),
  steam(1091500, 'Cyberpunk 2077'),
  steam(3240220, 'Grand Theft Auto V Enhanced', { franchise: 'Grand Theft Auto', synonyms: ['GTA 5', 'GTA V'] }),
  steam(582010, 'Monster Hunter: World', { franchise: 'Monster Hunter' }),
  steam(1446780, 'Monster Hunter Rise', { franchise: 'Monster Hunter' }),
  steam(1790600, 'Dragon Ball: Sparking! ZERO', { franchise: 'Dragon Ball' }),
  steam(349040, 'Naruto Shippuden: Ultimate Ninja Storm 4', { franchise: 'Naruto', synonyms: ['Storm 4'] }),
  steam(678950, 'Dragon Ball FighterZ', { franchise: 'Dragon Ball', synonyms: ['DBFZ'] }),
  steam(1049410, 'Superliminal'),
  steam(1817070, 'Marvel’s Spider-Man Remastered', { franchise: 'Spider-Man' }),
  steam(1850570, 'Death Stranding Director’s Cut', { franchise: 'Death Stranding' }),
  steam(1593500, 'God of War', { franchise: 'God of War' }),
  steam(105600, 'Terraria'),
  steam(252490, 'Rust'),
  steam(1092790, 'Inscryption'),
  steam(504230, 'Celeste'),
  steam(553420, 'TUNIC'),
  steam(1449850, 'Yu-Gi-Oh! Master Duel', { franchise: 'Yu-Gi-Oh!' }),
  steam(601150, 'Devil May Cry 5', { franchise: 'Devil May Cry', synonyms: ['DMC5'] }),
  steam(883710, 'Resident Evil 2', { franchise: 'Resident Evil', synonyms: ['RE2', 'Resident Evil 2 Remake'] }),
  steam(1196590, 'Resident Evil Village', { franchise: 'Resident Evil', synonyms: ['RE8', 'Resident Evil 8'] }),
  steam(1971870, 'Mortal Kombat 1', { franchise: 'Mortal Kombat' }),
  steam(477160, 'Human Fall Flat'),
];

// Keep discovery independent of the order in which titles were added.
export const gameCatalogue = titles.sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true, sensitivity: 'base' }));
const catalogueById = new Map(gameCatalogue.map(game => [game.id, game]));

export function gameTitle(id: string, title: string): GameTitle {
  const known = catalogueById.get(id);
  if (known) return known;
  const steamId = /^game:steam:([1-9]\d*)$/.exec(id)?.[1];
  return steamId ? steam(Number(steamId), title) : { id, title, mediaType: 'game' };
}

export function searchGames(term: string) {
  if (term.trim().length < 2) return [];
  // Search franchise names and common abbreviations alongside the title.
  return rankTitles(term, gameCatalogue.map(game => ({ ...game, synonyms: [
    ...(game.synonyms || []), ...[game.franchise, game.universe].filter(Boolean),
  ] }))).filter(result => result.score >= 73).map(result => result.title);
}
