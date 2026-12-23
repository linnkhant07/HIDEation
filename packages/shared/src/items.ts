import type { Vec3 } from './contracts.js';

// Placeholder 3D shapes. The client builds a simple mesh for each one until a final model replaces it.
export type ItemShape = 'box' | 'package' | 'canister' | 'envelope';

export type ItemModel = Readonly<{
  shape: ItemShape;
  // Outer size in metres: width (x), height (y), depth (z). The item rests on its bottom face.
  size: Vec3;
  color: string;
  accent: string;
}>;

export type ItemType = Readonly<{
  id: string;
  name: string;
  description: string;
  // Placeholder inventory icon. Swap for an image path later.
  icon: string;
  // Relative chance of this item when a locker rolls an item. Higher is more common.
  weight: number;
  // Stackable items share one inventory row and show a quantity.
  stackable: boolean;
  model: ItemModel;
}>;

const size = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

// Every item a locker, drawer or cabinet can hold. Drawers and cabinets only roll items that fit inside (see storage.ts). Add a new entry here to add an item type.
export const ITEM_TYPES: readonly ItemType[] = [
  {
    id: 'cardboard-box',
    name: 'Cardboard Box',
    description: 'A small taped-up cardboard box.',
    icon: '📦',
    weight: 4,
    stackable: true,
    model: { shape: 'box', size: size(0.3, 0.22, 0.26), color: '#b08a57', accent: '#d9c59a' },
  },
  {
    id: 'small-package',
    name: 'Small Package',
    description: 'A wrapped parcel tied with string.',
    icon: '🎁',
    weight: 3,
    stackable: true,
    model: { shape: 'package', size: size(0.24, 0.12, 0.18), color: '#7d5a3c', accent: '#e8dcc0' },
  },
  {
    id: 'generic-object',
    name: 'Generic Object',
    description: 'A plain metal canister. Placeholder for a future item.',
    icon: '🥫',
    weight: 2,
    stackable: true,
    model: { shape: 'canister', size: size(0.14, 0.2, 0.14), color: '#8e9aa6', accent: '#d64f3c' },
  },
  {
    id: 'envelope',
    name: 'Envelope',
    description: 'A sealed paper envelope. Flat enough for a desk drawer.',
    icon: '✉️',
    weight: 3,
    stackable: true,
    model: { shape: 'envelope', size: size(0.24, 0.02, 0.16), color: '#e8dcc0', accent: '#b5483c' },
  },
];

const BY_ID = new Map(ITEM_TYPES.map(item => [item.id, item]));
export const itemType = (id: string): ItemType | undefined => BY_ID.get(id);

// Picks an item type with the given random number in [0, 1), weighted by ItemType.weight.
export function pickItemType(roll: number, items: readonly ItemType[] = ITEM_TYPES): ItemType {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let left = Math.min(Math.max(roll, 0), 0.999999) * total;
  for (const item of items) {
    left -= item.weight;
    if (left < 0) return item;
  }
  return items[items.length - 1];
}
