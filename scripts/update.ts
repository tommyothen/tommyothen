// Refreshes the live parts of the README. Run with `pnpm run update`.
// Each section stands alone: if one source is down, that section keeps its last
// good content, the others still update, and the run exits red.

import { readFile, writeFile } from 'node:fs/promises';
import { homelabSvg } from './homelab.ts';
import { ageOn, escapeHtml, plainText, replaceSection } from './readme.ts';

const LOGIN = 'tommyothen';
const BIRTHDAY = '2001-08-05';
const ANILIST_USER = 'DaSushiAsian';
const README = 'README.md';
const FAVOURITES_SVG = 'assets/anilist.svg';
const HOMELAB_SVG = 'assets/homelab.svg';
/** Pushed here once a day by a timer on Ariadne, from the homelab repo. */
const HOMELAB_DATA = 'data/homelab.json';

/** Always shown in "Working On", in this order. */
const PINNED = ['glowberry-mc/glowberry', 'tommyothen/stroopy', 'tommyothen/uwu.land'];
const RELEASE_COUNT = 3;
const PR_COUNT = 5;

async function graphql<T>(url: string, query: string, variables: Record<string, unknown>, token?: string) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const body = (await response.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length || !body.data) throw new Error(`${url}: ${body.errors?.[0]?.message ?? 'no data'}`);
  return body.data;
}

type Release = { tagName: string; url: string; publishedAt: string };
type Repo = {
  name: string;
  url: string;
  description: string | null;
  pushedAt: string;
  isPrivate: boolean;
  latestRelease: Release | null;
};
type PullRequest = { title: string; number: number; url: string; mergedAt: string; repository: { name: string } };
type GitHub = {
  user: { repositories: { nodes: Repo[] } };
  recent: { nodes: PullRequest[] };
} & Record<`pin${number}`, Repo | null>;

async function fetchGitHub(now: Date) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const pins = PINNED.map((repo, i) => {
    const [owner, name] = repo.split('/');
    return `pin${i}: repository(owner: "${owner}", name: "${name}") { ...repo }`;
  });
  const data = await graphql<GitHub>(
    'https://api.github.com/graphql',
    `query ($login: String!, $merged: String!) {
      user(login: $login) {
        repositories(first: 100, privacy: PUBLIC, isFork: false, ownerAffiliations: OWNER, orderBy: { field: PUSHED_AT, direction: DESC }) {
          nodes { ...repo }
        }
      }
      recent: search(type: ISSUE, first: 50, query: $merged) {
        nodes { ... on PullRequest { title number url mergedAt repository { name } } }
      }
      ${pins.join('\n')}
    }
    fragment repo on Repository {
      name url description pushedAt isPrivate
      latestRelease { tagName url publishedAt }
    }`,
    { login: LOGIN, merged: `author:${LOGIN} is:pr is:public merged:>=${since} sort:updated-desc` },
    token,
  );
  const pinned = PINNED.map((repo, i) => {
    const found = data[`pin${i}`];
    // Never print a repo that has since gone private.
    if (!found || found.isPrivate) throw new Error(`${repo} is not a public repo`);
    return found;
  });
  return { pinned, repos: [...pinned, ...data.user.repositories.nodes], recent: data.recent };
}

type Media = {
  title: { romaji: string };
  averageScore: number | null;
  genres: string[];
  startDate: { year: number | null };
  episodes: number | null;
  description: string | null;
  coverImage: { medium: string };
};

async function fetchFavourites() {
  const { User } = await graphql<{ User: { favourites: { anime: { nodes: Media[] } } } }>(
    'https://graphql.anilist.co',
    `query ($name: String!) {
      User(name: $name) {
        favourites { anime(perPage: 4) { nodes {
          title { romaji } averageScore genres startDate { year } episodes description(asHtml: false) coverImage { medium }
        } } }
      }
    }`,
    { name: ANILIST_USER },
  );
  const { nodes } = User.favourites.anime;
  if (!nodes.length) throw new Error('AniList returned no favourites');
  return nodes;
}

const date = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });

const link = (href: string, text: string) => `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;

type GitHubData = Awaited<ReturnType<typeof fetchGitHub>>;

function aboutSection(now: Date) {
  const about = {
    name: 'Tommy Othen',
    age: ageOn(BIRTHDAY, now),
    studying: 'MSc Software Engineering, Cardiff University',
    interests: ['Programming', 'Homelabbing', 'Making Things', 'Games'],
    learning: ['PCB Design', '3D Printing'],
  };
  // One key per line, with arrays kept on that line.
  const lines = Object.entries(about).map(
    ([key, value]) => `  "${key}": ${Array.isArray(value) ? `[${value.map((v) => JSON.stringify(v)).join(', ')}]` : JSON.stringify(value)}`,
  );
  return `\`\`\`json\n{\n${lines.join(',\n')}\n}\n\`\`\``;
}

function projectsSection({ pinned }: GitHubData) {
  const rows = pinned.map(
    (r) => `  <tr><td>${link(r.url, r.name)}</td><td>${escapeHtml(r.description ?? '')}</td><td>${date(r.pushedAt)}</td></tr>`,
  );
  return `<table>\n  <tr><th>Project</th><th>What it is</th><th>Last push</th></tr>\n${rows.join('\n')}\n</table>`;
}

function pullRequestsSection({ recent }: GitHubData) {
  if (!recent.nodes.length) return '<p>Nothing merged in the last 30 days.</p>';
  const items = recent.nodes
    .toSorted((a, b) => b.mergedAt.localeCompare(a.mergedAt))
    .slice(0, PR_COUNT)
    .map((pr) => `  <li>${link(pr.url, `${pr.repository.name}#${pr.number}`)} ${escapeHtml(pr.title)}</li>`);
  return `<ul>\n${items.join('\n')}\n</ul>`;
}

function releasesSection({ repos }: GitHubData) {
  const releases = new Map(repos.flatMap((r) => (r.latestRelease ? [[r.latestRelease.url, { ...r.latestRelease, repo: r.name }]] : [])));
  const items = [...releases.values()]
    .toSorted((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, RELEASE_COUNT)
    .map((r) => `  <li>${link(r.url, `${r.repo} ${r.tagName}`)}, ${date(r.publishedAt)}</li>`);
  return items.length ? `<ul>\n${items.join('\n')}\n</ul>` : '<p>No releases yet.</p>';
}

/** GitHub blocks remote images inside an SVG, so covers are inlined. */
async function dataUri(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const type = response.headers.get('content-type') ?? 'image/jpeg';
  return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`;
}

const ICONS = {
  video: '<rect x="1" y="4" width="9" height="8" rx="1"/><path d="M10 7l5-2v6l-5-2"/>',
  calendar: '<rect x="2" y="3" width="12" height="11" rx="1"/><path d="M2 6.5h12M5 1v3M11 1v3"/>',
  thumb: '<path d="M5 7l3-6c2 0 2 2 1.5 4.500H14l-1 8H5zM2 7h3v7H2z"/>',
  play: '<circle cx="8" cy="8" r="6.500"/><path d="M6.500 5.500v5l4-2.500z"/>',
  tag: '<path d="M2 2h6l6 6-6 6-6-6z"/><circle cx="5" cy="5" r="0.800"/>',
};
const fact = (icon: keyof typeof ICONS, text: string | number) =>
  `<span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="14" height="14">${ICONS[icon]}</svg>${escapeHtml(String(text))}</span>`;

async function favouritesSvg(media: Media[]) {
  const row = 106;
  const items = await Promise.all(
    media.map(async (m) => {
      const facts = [
        fact('video', 'Anime'),
        m.startDate.year && fact('calendar', m.startDate.year),
        m.averageScore && fact('thumb', `${m.averageScore}%`),
        m.episodes && fact('play', `${m.episodes} episodes`),
      ].filter(Boolean);
      return `<div class="item"><img src="${await dataUri(m.coverImage.medium)}" alt=""/><div>
<div class="title">${escapeHtml(m.title.romaji)}</div>
<div class="facts">${facts.join('')}</div>
<div class="facts">${fact('tag', m.genres.slice(0, 4).join(', '))}</div>
<div class="blurb">${escapeHtml(plainText(m.description ?? ''))}</div></div></div>`;
    }),
  );
  const height = 40 + media.length * row;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${height}" viewBox="0 0 640 ${height}">
<style>
.root{font:14px/19px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;color:#777}
.heading{font-size:18px;line-height:32px;color:#0366d6;margin-bottom:6px}
.item{display:flex;gap:12px;height:${row}px}
.item>img{width:62px;height:92px;object-fit:cover;border-radius:5px;flex:none}
.item>div{min-width:0}
.title{font-size:16px;color:#58a6ff}
.facts{display:flex;gap:16px}
.facts span{display:flex;align-items:center;gap:5px}
.facts svg{fill:none;stroke:#777;stroke-width:1.300}
.blurb{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
</style>
<foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" class="root"><div class="heading">Favourite anime</div>
${items.join('\n')}
</div></foreignObject>
</svg>
`;
}

const updatedSection = (now: Date) =>
  `<i>This README is updated automatically through GitHub Actions</i>\n<br/>\n<i>Last updated: ${date(now.toISOString())}, ${now.toLocaleTimeString('en-GB', { timeZone: 'UTC', timeStyle: 'short' })} UTC · Checks every 6 hours</i>`;

async function main() {
  const now = new Date();
  const before = await readFile(README, 'utf8');
  const svgBefore = await readFile(FAVOURITES_SVG, 'utf8').catch(() => '');
  let readme = replaceSection(before, 'ABOUT', aboutSection(now));
  let svg = svgBefore;
  const homelabBefore = await readFile(HOMELAB_SVG, 'utf8').catch(() => '');
  let homelab = homelabBefore;

  const sources = {
    GitHub: async () => {
      const data = await fetchGitHub(now);
      let next = replaceSection(readme, 'PROJECTS', projectsSection(data));
      next = replaceSection(next, 'PULL_REQUESTS', pullRequestsSection(data));
      readme = replaceSection(next, 'RELEASES', releasesSection(data));
    },
    AniList: async () => {
      svg = await favouritesSvg(await fetchFavourites());
    },
    Homelab: async () => {
      homelab = homelabSvg(await readFile(HOMELAB_DATA, 'utf8'));
    },
  };
  for (const [name, update] of Object.entries(sources)) {
    try {
      await update();
    } catch (error) {
      console.error(`${name} failed, keeping its last content:`, error);
      process.exitCode = 1;
    }
  }

  // The timestamp alone is never worth a commit.
  if (readme === before && svg === svgBefore && homelab === homelabBefore) return console.log('Nothing changed.');
  await writeFile(FAVOURITES_SVG, svg);
  await writeFile(HOMELAB_SVG, homelab);
  await writeFile(README, replaceSection(readme, 'UPDATED', updatedSection(now)));
  console.log('README updated.');
}

await main();
