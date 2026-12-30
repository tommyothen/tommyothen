// Draws the homelab table from the numbers the homelab pushes to data/homelab.json.

import { escapeHtml } from './readme.ts';

type Online = {
  up: true;
  name: string;
  uptimeText: string | null;
  /** Percentages, null when the exporter could not say. */
  cpu: number | null;
  mem: number | null;
  disk: number | null;
  /** "4.4 / 31 GB" */
  memText: string | null;
  diskText: string | null;
};
type Machine = Online | { up: false; name: string };
type Homelab = { updated: string; machines: Machine[] };

function parse(json: string): Homelab {
  const data = JSON.parse(json) as Partial<Homelab>;
  if (!data.updated || Number.isNaN(Date.parse(data.updated)) || !data.machines?.length) throw new Error('homelab data is malformed');
  return data as Homelab;
}

const BLUE = '#58a6ff';
const GREY = '#777';
const BLOCKS = 10;
const ROW = 26;

const text = (x: number, y: number, value: string, { fill = GREY, size = 14, end = false } = {}) =>
  `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}"${end ? ' text-anchor="end"' : ''}>${escapeHtml(value)}</text>`;

/** btop's green to yellow to red, by how far along the meter a block sits. */
const blockColour = (i: number) => `hsl(${Math.round(125 - (120 * i) / (BLOCKS - 1))} 60% 55%)`;

function meter(x: number, y: number, percent: number | null) {
  if (percent === null) return '';
  const filled = Math.min(BLOCKS, Math.max(1, Math.round((percent / 100) * BLOCKS)));
  return Array.from(
    { length: BLOCKS },
    (_, i) => `<rect x="${x + i * 9}" y="${y - 10}" width="7" height="10" fill="${i < filled ? blockColour(i) : '#777'}"${i < filled ? '' : ' opacity="0.300"'}/>`,
  ).join('');
}

function row(machine: Machine, y: number) {
  const name = text(0, y, machine.name, { fill: BLUE, size: 15 });
  if (!machine.up) return name + text(110, y, 'offline');
  return [
    name,
    text(110, y, machine.uptimeText ?? ''),
    meter(170, y, machine.mem),
    text(267, y, machine.memText ?? ''),
    meter(380, y, machine.disk),
    text(477, y, machine.diskText ?? ''),
    text(640, y, machine.cpu === null ? '' : `${machine.cpu}%`, { end: true }),
  ].join('');
}

export function homelabSvg(json: string) {
  const { updated, machines } = parse(json);
  const day = new Date(updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const height = 50 + machines.length * ROW;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${height}" viewBox="0 0 640 ${height}" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Helvetica,Arial,sans-serif">
${text(0, 20, day)}${text(110, 20, 'Up')}${text(170, 20, 'Memory')}${text(380, 20, 'Disk')}${text(640, 20, 'CPU', { end: true })}
${machines.map((machine, i) => row(machine, 48 + i * ROW)).join('\n')}
</svg>
`;
}
