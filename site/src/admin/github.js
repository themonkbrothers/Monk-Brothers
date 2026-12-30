// Reads and saves store.json in the shop's GitHub repo. GitHub itself checks the token on every
// request, so nobody can save without a valid one, whatever they do to this page.
import { DEMO, DEMO_PHOTOS } from '../store.js';

// The token "demo" works only under `npm run dev`: it saves in this browser and never contacts GitHub.
// import.meta.env.DEV is false in a build, so none of this reaches the website.
export const isDemo = (token) => import.meta.env.DEV && token === 'demo';

const REPO = 'themonkbrothers/Monk-Brothers';
const SOURCE = { path: 'site/public/store.json', branch: 'main' }; // goes into the next build
const LIVE = { path: 'store.json', branch: 'gh-pages' }; // what the website serves now

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function call(token, path, init = {}) {
  let res;
  try {
    res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
      ...init,
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
    });
  } catch {
    throw new ApiError(0, 'Could not reach GitHub. Check your internet connection and try again.');
  }
  if (res.ok) return res.json();
  const said = (await res.json().catch(() => ({}))).message || '';
  if (res.status === 401) throw new ApiError(401, 'This token is not valid. It may have expired or been deleted.');
  if (res.status === 429 || /rate limit/i.test(said)) throw new ApiError(429, 'GitHub is limiting requests right now. Wait a few minutes and try again.');
  if (res.status === 403) throw new ApiError(403, 'This token can’t save changes. It needs “Contents: Read and write” on the Monk-Brothers repository.');
  throw new ApiError(res.status, `GitHub returned an error (${res.status}${said ? ': ' + said : ''}).`);
}

const encode = (text) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(''));
const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

async function read(token, { path, branch }) {
  try {
    const f = await call(token, `/contents/${path}?ref=${branch}`);
    return { sha: f.sha, text: decode(f.content) };
  } catch (e) {
    if (e.status === 404) return { sha: undefined, text: null }; // not created yet
    throw e;
  }
}
async function write(token, { path, branch }, content, sha, message = 'Update store settings from the admin page') {
  const body = JSON.stringify({ message, content, branch, sha });
  const r = await call(token, `/contents/${path}`, { method: 'PUT', body });
  return r.content.sha;
}

/** Checks the token and returns the saved settings. */
export async function open(token) {
  if (isDemo(token)) return { sha: 'demo', data: JSON.parse(localStorage.getItem(DEMO)) ?? (await (await fetch('../store.json')).json()) };
  if (import.meta.env.DEV) localStorage.removeItem(DEMO); // real token: stop showing demo settings
  const repo = await call(token, '');
  if (!repo.permissions?.push) throw new ApiError(403, 'The GitHub account behind this token can’t edit the Monk-Brothers repository.');
  const f = await read(token, SOURCE);
  return { sha: f.sha, data: f.text ? JSON.parse(f.text) : null };
}

/** Adds one new photo ({ path, content: base64 }) to both branches, before the settings that show it. */
export async function upload(token, { path, content, type }) {
  if (isDemo(token)) {
    const all = JSON.parse(localStorage.getItem(DEMO_PHOTOS) || '{}');
    all[path] = `data:${type};base64,${content}`;
    try {
      localStorage.setItem(DEMO_PHOTOS, JSON.stringify(all));
    } catch {
      throw new ApiError(0, 'Demo mode has no room for more photos. With your real token they are stored on GitHub.');
    }
    return;
  }
  for (const spot of [{ path: 'site/public/' + path, branch: SOURCE.branch }, { path, branch: LIVE.branch }])
    try {
      await write(token, spot, content, undefined, 'Add a product photo from the admin page');
    } catch (e) {
      // every photo has its own file name, so "already there" means an earlier try got this far
      if (!(e.status === 422 && /sha/i.test(e.message))) throw e;
    }
}

/** Saves to the source branch, then to the live site. */
export async function save(token, data, sha) {
  if (isDemo(token)) {
    localStorage.setItem(DEMO, JSON.stringify(data));
    return sha;
  }
  const text = JSON.stringify(data, null, 2) + '\n';
  let next;
  try {
    next = await write(token, SOURCE, encode(text), sha);
  } catch (e) {
    if (e.status === 409 || e.status === 422)
      throw new ApiError(409, 'Someone else saved changes after you opened this page. Reload to get them, then make your changes again.');
    throw e;
  }
  try {
    const live = await read(token, LIVE);
    await write(token, LIVE, encode(text), live.sha);
  } catch (e) {
    // the source is saved; pressing Save again finishes the job
    const err = new ApiError(e.status, `Not live yet: the settings were stored, but the website update failed. Press Save again. ${e.message}`);
    err.sha = next;
    throw err;
  }
  return next;
}
