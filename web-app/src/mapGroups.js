// Groups map pins that would overlap at the current zoom. Pure functions with no
// Leaflet import, so they can be tested in Node.
import { money } from './utils.js';

/** Pins closer than this many screen pixels are shown as one group. */
export const GROUP_RADIUS_PX = 56;

/**
 * Greedily groups items whose screen positions are within `radius` pixels.
 * `toPixel(item)` returns `{ x, y }` at the current zoom. A group's centre is the
 * average of its members, so it sits in the middle of the homes it stands for.
 */
export function groupNearby(items, toPixel, radius = GROUP_RADIUS_PX) {
  const groups = [];
  for (const item of items) {
    const { x, y } = toPixel(item);
    const near = groups.find(g => Math.hypot(g.x - x, g.y - y) <= radius);
    if (near) {
      near.items.push(item);
      const n = near.items.length;
      near.x += (x - near.x) / n;
      near.y += (y - near.y) / n;
    } else {
      groups.push({ items: [item], x, y });
    }
  }
  return groups.map(({ items: members }) => ({
    key: members.map(m => m.id).sort().join('|'),
    items: members,
    lat: members.reduce((sum, m) => sum + Number(m.latitude), 0) / members.length,
    lng: members.reduce((sum, m) => sum + Number(m.longitude), 0) / members.length,
    bounds: [
      [Math.min(...members.map(m => Number(m.latitude))), Math.min(...members.map(m => Number(m.longitude)))],
      [Math.max(...members.map(m => Number(m.latitude))), Math.max(...members.map(m => Number(m.longitude)))],
    ],
  }));
}

/** True when every home in the group is at the same spot (e.g. one building). */
export const sameSpot = (group) => group.items.every(m => Number(m.latitude) === Number(group.items[0].latitude) && Number(m.longitude) === Number(group.items[0].longitude));

/** "From K600" using the cheapest known rent, or null when none is known. */
export function cheapestLabel(items) {
  const prices = items.map(m => m.min_price).filter(v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))).map(Number);
  return prices.length ? `from ${money(Math.min(...prices))}` : null;
}

/** Screen-reader and tooltip text for a group pin. */
export function groupTitle(group) {
  const price = cheapestLabel(group.items);
  return `${group.items.length} homes here${price ? `, ${price}` : ''}`;
}
