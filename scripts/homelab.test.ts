import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homelabSvg } from './homelab.ts';

test('an offline server and missing readings still draw', () => {
  const svg = homelabSvg(
    JSON.stringify({
      updated: '2026-12-30',
      machines: [
        { name: 'Zeus', up: false },
        { name: 'Ariadne', up: true, uptimeText: '8d', cpu: null, mem: 30, memText: '1.2 / 3.9 GB', disk: null, diskText: null },
      ],
    }),
  );
  assert.match(svg, /offline/);
  assert.match(svg, /1\.2 \/ 3\.9 GB/);
  assert.doesNotMatch(svg, /null|undefined|NaN/);
});

test('malformed data is refused, so the last image stays', () => {
  assert.throws(() => homelabSvg('{"machines":[]}'), /malformed/);
});
