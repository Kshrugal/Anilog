// Steam's owned-games response contains names and IDs, not genre tags.
// Prefer exact release IDs (including localized titles). Unidentified games stay out.
const known = new Set([
  1902690,511680,622220,1372280,411370,1687950,2161700,1113000,
  524220,1113560,1790600,349040,678950,1449850,601150,1091500,
  582010,1446780,883710,1196590,
]);

// Match anchored franchise names, never arbitrary keywords like "anime", "fate" or "art".
const series = [
  'Fate Extella','Fate Samurai Remnant','Fate Extra','Melty Blood','Tsukihime','Type Moon',
  'Dragon Ball','Dragonball','Naruto','Boruto','One Piece','One Punch Man','Bleach','Yu Gi Oh','Yugioh',
  'Demon Slayer Kimetsu no Yaiba','Kimetsu no Yaiba','Jujutsu Kaisen','Attack on Titan','A O T 2',
  'My Hero Academia','My Hero One s Justice','My Hero Ultra Rumble','JoJo s Bizarre Adventure',
  'Hunter x Hunter','Black Clover','Fairy Tail','Tokyo Ghoul','Sword Art Online','Accel World',
  'Digimon','Mobile Suit Gundam','Gundam','SD Gundam','New Gundam Breaker','Super Robot Wars',
  'Captain Tsubasa','Haikyu','Inazuma Eleven','Saint Seiya','The Seven Deadly Sins','Sailor Moon',
  'Made in Abyss','Spy x Family','Chainsaw Man','Shin Chan','Doraemon','Little Witch Academia',
  'Re Zero','Konosuba','Kono Subarashii','That Time I Got Reincarnated as a Slime','Danmachi',
  'Is It Wrong to Try to Pick Up Girls in a Dungeon','The Quintessential Quintuplets',
  'Miss Kobayashi s Dragon Maid','The Rising of the Shield Hero','Hatsune Miku','Project DIVA',
  'Steins Gate','Chaos Head','Chaos Child','Robotics Notes','Higurashi','Umineko','Clannad','Nekopara',
  'Danganronpa','Utawarerumono','Muv Luv','The Legend of Heroes','Trails in the Sky',
  'Persona 3','Persona 4','Persona 5','Shin Megami Tensei','Catherine Classic','Devil May Cry',
  'Nier Automata','Nier Replicant','Final Fantasy','Tales of Arise','Tales of Zestiria','Tales of Symphonia',
  'Tales of Vesperia','God Eater','Scarlet Nexus','Ni no Kuni','Dragon Quest','Monster Hunter',
  'Ace Attorney','Phoenix Wright','The Great Ace Attorney','Professor Layton','Resident Evil',
  'Cyberpunk 2077','Granblue Fantasy','Azur Lane','Blue Archive','Umamusume','Uma Musume',
  'Arknights','Genshin Impact','Honkai','Atelier Ryza','Neptunia','Hyperdimension Neptunia',
  'Blazblue','Guilty Gear','Under Night In Birth','The Idolmaster','Love Live','Touhou',
  'ドラゴンボール','ワンピース','鬼滅の刃','進撃の巨人','遊戯王','機動戦士ガンダム','ペルソナ',
];
const normalize = title => String(title || '').replace(/[™®©]/g,'').normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// Require a complete franchise name and exclude store extras.
// Longest match wins so explanations remain useful for more specific series.
const prefixes = series.map(name => ({ name, key: normalize(name) })).sort((a,b) => b.key.length - a.key.length);
export function steamGameReason(row) {
  if (known.has(row.appId)) return 'Verified Steam app ID';
  const title = normalize(row.title);
  if (/\b(?:demo|trial version|playtest|soundtrack|artbook|art book|wallpaper|original score|season pass|dlc)\b/.test(title)) return '';
  const match = prefixes.find(({key}) => title === key || title.startsWith(key + ' ') ||
    (/\P{ASCII}/u.test(key) && title.startsWith(key)));
  return match ? 'Series match · ' + match.name : '';
}

export const animeGame = row => Boolean(steamGameReason(row));
