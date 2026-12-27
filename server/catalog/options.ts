/**
 * Choices offered for each kind. The phrase of a chosen item goes into the prompt.
 * Every item without a `size` needs a sample picture in web/public/samples/options; a test checks that.
 */
import type { KindId, OptionGroup, Picks } from '../../shared/types.ts';

export const OPTIONS: Record<KindId, OptionGroup[]> = {
  prop: [
    {
      id: 'material',
      name: 'Material',
      items: [
        { id: 'wood', name: 'Wood', phrase: 'made mainly of wood' },
        { id: 'metal', name: 'Metal', phrase: 'made mainly of metal' },
        { id: 'stone', name: 'Stone', phrase: 'made mainly of carved stone' },
        { id: 'fabric', name: 'Fabric', phrase: 'made mainly of soft fabric' },
        { id: 'ceramic', name: 'Ceramic', phrase: 'made mainly of glazed ceramic' },
        { id: 'leather', name: 'Leather', phrase: 'made mainly of leather' },
        { id: 'wicker', name: 'Wicker', phrase: 'made mainly of thick woven wicker' },
      ],
    },
    {
      id: 'condition',
      name: 'Condition',
      items: [
        { id: 'new', name: 'Brand new', phrase: 'brand new and clean' },
        { id: 'used', name: 'Used', phrase: 'gently used with light wear on the edges' },
        {
          id: 'weathered',
          name: 'Weathered',
          phrase: 'old and weathered, chipped edges and repairs',
        },
      ],
    },
  ],
  building: [
    {
      id: 'type',
      name: 'Building type',
      items: [
        { id: 'house', name: 'House', phrase: 'a home' },
        { id: 'shop', name: 'Shop', phrase: 'a shop with a wide display window and an awning' },
        { id: 'tower', name: 'Tower', phrase: 'a tower, clearly taller than wide' },
        { id: 'mill', name: 'Mill', phrase: 'a mill with four thick sails' },
        { id: 'barn', name: 'Barn', phrase: 'a barn with large double doors' },
        { id: 'inn', name: 'Inn', phrase: 'an inn' },
        { id: 'workshop', name: 'Workshop', phrase: 'a workshop' },
        { id: 'bridge', name: 'Bridge', phrase: 'a short bridge instead of a house' },
      ],
    },
    {
      id: 'storeys',
      name: 'Storeys',
      items: [
        { id: '1', name: 'One', phrase: 'single storey', height: 4 },
        { id: '2', name: 'Two', phrase: 'two storeys', height: 6.5 },
        { id: '3', name: 'Three', phrase: 'three storeys', height: 9.5 },
      ],
    },
    {
      id: 'roof',
      name: 'Roof',
      items: [
        { id: 'tile', name: 'Clay tile', phrase: 'steep clay tile roof' },
        { id: 'thatch', name: 'Thatch', phrase: 'thick rounded thatched roof' },
        { id: 'wood', name: 'Wood', phrase: 'wooden shingle roof' },
        { id: 'slate', name: 'Slate', phrase: 'grey slate roof' },
        { id: 'flat', name: 'Flat terrace', phrase: 'flat roof terrace with a low parapet' },
        { id: 'dome', name: 'Dome', phrase: 'domed roof' },
      ],
    },
    {
      id: 'walls',
      name: 'Walls',
      items: [
        { id: 'plaster', name: 'Plaster', phrase: 'plaster walls' },
        { id: 'wood', name: 'Wood', phrase: 'wooden plank walls' },
        { id: 'stone', name: 'Stone', phrase: 'fieldstone walls' },
        { id: 'brick', name: 'Brick', phrase: 'brick walls' },
        {
          id: 'timber-frame',
          name: 'Timber frame',
          phrase: 'plaster walls with exposed timber framing',
        },
      ],
    },
    {
      id: 'extras',
      name: 'Extras',
      multi: true,
      items: [
        { id: 'chimney', name: 'Chimney', phrase: 'a stubby chimney' },
        { id: 'porch', name: 'Porch', phrase: 'a front porch with thick posts' },
        { id: 'balcony', name: 'Balcony', phrase: 'a small balcony' },
        { id: 'ivy', name: 'Ivy', phrase: 'dense ivy clumps hugging one corner' },
        { id: 'flower-boxes', name: 'Flower boxes', phrase: 'flower boxes under the windows' },
        { id: 'stairs', name: 'Outside stairs', phrase: 'an outside staircase' },
        { id: 'lantern', name: 'Lantern', phrase: 'a chunky lantern beside the door' },
      ],
    },
  ],
  character: [
    {
      id: 'age',
      name: 'Age',
      items: [
        { id: 'child', name: 'Child', phrase: 'a child', height: 1.2 },
        { id: 'young', name: 'Young', phrase: 'a young adult' },
        { id: 'middle-aged', name: 'Middle-aged', phrase: 'middle-aged' },
        { id: 'elderly', name: 'Elderly', phrase: 'elderly' },
      ],
    },
    {
      id: 'build',
      name: 'Build',
      items: [
        { id: 'slim', name: 'Slim', phrase: 'slim build' },
        { id: 'average', name: 'Average', phrase: 'average build' },
        { id: 'large', name: 'Large', phrase: 'large sturdy build' },
        { id: 'short', name: 'Short and chubby', phrase: 'short and chubby build', height: 1.4 },
      ],
    },
    {
      id: 'expression',
      name: 'Expression',
      items: [
        { id: 'cheerful', name: 'Cheerful', phrase: 'a cheerful smile' },
        { id: 'calm', name: 'Calm', phrase: 'a calm friendly expression' },
        { id: 'grumpy', name: 'Grumpy', phrase: 'a grumpy frown' },
        { id: 'determined', name: 'Determined', phrase: 'a determined look' },
      ],
    },
  ],
  icon: [
    {
      id: 'outline',
      name: 'Outline',
      items: [
        { id: 'none', name: 'None', phrase: '' },
        {
          id: 'sticker',
          name: 'Sticker',
          phrase: 'with a thick clean white sticker outline around the whole silhouette',
        },
        {
          id: 'dark',
          name: 'Dark line',
          phrase: 'with a bold dark outline around the whole silhouette',
        },
      ],
    },
    {
      id: 'angle',
      name: 'Angle',
      items: [
        { id: 'three-quarter', name: 'Three-quarter', phrase: 'seen at a three-quarter angle' },
        { id: 'front', name: 'Front', phrase: 'seen straight from the front' },
        { id: 'top', name: 'Top', phrase: 'seen from directly above' },
      ],
    },
    {
      id: 'rarity',
      name: 'Rarity',
      items: [
        { id: 'common', name: 'Common', phrase: 'plain humble everyday version' },
        { id: 'rare', name: 'Rare', phrase: 'finely crafted version with silver details' },
        {
          id: 'legendary',
          name: 'Legendary',
          phrase: 'legendary ornate version with gold details and a glowing gem',
        },
      ],
    },
  ],
  texture: [
    {
      id: 'surface',
      name: 'Surface',
      items: [
        { id: 'stone', name: 'Stone', phrase: 'stone surface' },
        { id: 'wood', name: 'Wood', phrase: 'wood surface' },
        { id: 'soil', name: 'Soil', phrase: 'soil surface' },
        { id: 'grass', name: 'Grass', phrase: 'short grass surface' },
        { id: 'sand', name: 'Sand', phrase: 'sand surface' },
        { id: 'brick', name: 'Brick', phrase: 'brick surface' },
        { id: 'fabric', name: 'Fabric', phrase: 'fabric surface' },
        { id: 'metal', name: 'Metal', phrase: 'metal plate surface' },
      ],
    },
    {
      id: 'pattern',
      name: 'Pattern',
      items: [
        { id: 'fine', name: 'Fine', phrase: 'small dense pattern with many repeats' },
        { id: 'medium', name: 'Medium', phrase: 'medium sized pattern' },
        { id: 'large', name: 'Large', phrase: 'large pattern with only a few big elements' },
      ],
    },
    {
      id: 'state',
      name: 'State',
      items: [
        { id: 'dry', name: 'Dry and clean', phrase: 'dry and clean' },
        { id: 'mossy', name: 'Mossy', phrase: 'with moss in the gaps' },
        { id: 'snowy', name: 'Snowy', phrase: 'with patches of snow' },
        { id: 'cracked', name: 'Cracked', phrase: 'cracked and worn' },
      ],
    },
  ],
  picture: [
    {
      id: 'aspect',
      name: 'Aspect',
      items: [
        { id: 'square', name: 'Square', phrase: '', size: [1024, 1024] },
        { id: 'landscape', name: 'Landscape', phrase: '', size: [1344, 768] },
        { id: 'portrait', name: 'Portrait', phrase: '', size: [768, 1344] },
      ],
    },
    {
      id: 'light',
      name: 'Light',
      items: [
        { id: 'daylight', name: 'Daylight', phrase: 'bright clear daylight' },
        { id: 'sunset', name: 'Sunset', phrase: 'warm golden hour light' },
        { id: 'night', name: 'Night', phrase: 'night scene with moonlight and warm lamps' },
        { id: 'mist', name: 'Misty', phrase: 'soft morning mist' },
        { id: 'stormy', name: 'Stormy', phrase: 'dramatic stormy light' },
      ],
    },
    {
      id: 'framing',
      name: 'Framing',
      items: [
        { id: 'wide', name: 'Wide view', phrase: 'wide establishing shot' },
        { id: 'medium', name: 'Medium', phrase: 'medium shot' },
        { id: 'close-up', name: 'Close-up', phrase: 'close-up shot' },
        { id: 'birds-eye', name: "Bird's-eye", phrase: "bird's-eye view" },
      ],
    },
  ],
};

export interface ResolvedPicks {
  picks: Picks;
  phrases: string[];
  height?: number;
  size?: [number, number];
}

/** Drops choices that do not exist and collects what the rest mean for the prompt, the height and the picture size. */
export function resolvePicks(kind: KindId, picks: Picks = {}): ResolvedPicks {
  const resolved: ResolvedPicks = { picks: {}, phrases: [] };
  for (const group of OPTIONS[kind]) {
    const wanted = [picks[group.id] ?? []].flat().map(String);
    const matching = group.items.filter(item => wanted.includes(item.id));
    const chosen = group.multi ? matching : matching.slice(0, 1);
    if (!chosen[0]) continue;
    resolved.picks[group.id] = group.multi ? chosen.map(item => item.id) : chosen[0].id;
    for (const item of chosen) {
      if (item.phrase) resolved.phrases.push(item.phrase);
      resolved.height = item.height ?? resolved.height;
      resolved.size = item.size ?? resolved.size;
    }
  }
  return resolved;
}
