import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupNearby, sameSpot, cheapestLabel, groupTitle } from '../src/mapGroups.js';

// A flat projection for tests: 1 degree = 1000 px.
const toPixel = (h) => ({ x: Number(h.longitude) * 1000, y: -Number(h.latitude) * 1000 });
const home = (id, lat, lng, min_price = '900') => ({ id, latitude: lat, longitude: lng, min_price });

test('pins that would overlap become one group; distant pins stay alone', () => {
  const homes = [home('a', 0, 0), home('b', 0, 0.02), home('c', 0.03, 0), home('far', 0, 1)];
  const groups = groupNearby(homes, toPixel, 56);
  assert.equal(groups.length, 2);
  const [near, far] = groups;
  assert.deepEqual(near.items.map(h => h.id), ['a', 'b', 'c']);
  assert.deepEqual(far.items.map(h => h.id), ['far']);
  assert.deepEqual(near.bounds, [[0, 0], [0.03, 0.02]]);
  assert.ok(Math.abs(near.lat - 0.01) < 1e-9 && Math.abs(near.lng - 0.02 / 3) < 1e-9, 'the group sits at the middle of its homes');
});

test('group keys do not depend on the order homes arrive in', () => {
  const homes = [home('b', 0, 0), home('a', 0, 0.01)];
  assert.equal(groupNearby(homes, toPixel)[0].key, groupNearby([...homes].reverse(), toPixel)[0].key);
});

test('zooming in (a bigger projection) splits a group apart', () => {
  const homes = [home('a', 0, 0), home('b', 0, 0.02)];
  assert.equal(groupNearby(homes, toPixel).length, 1);
  assert.equal(groupNearby(homes, h => ({ x: toPixel(h).x * 4, y: toPixel(h).y * 4 })).length, 2);
});

test('homes in one building are recognised, and labels use the cheapest known rent', () => {
  const [building] = groupNearby([home('a', -15.4, 28.3, '1200'), home('b', '-15.4', '28.3', null), home('c', -15.4, 28.3, '700')], toPixel);
  assert.ok(sameSpot(building));
  assert.equal(cheapestLabel(building.items), 'from K700');
  assert.equal(groupTitle(building), '3 homes here, from K700');
  assert.equal(cheapestLabel([home('x', 0, 0, null)]), null);
  assert.ok(!sameSpot(groupNearby([home('a', 0, 0), home('b', 0, 0.01)], toPixel)[0]));
});
