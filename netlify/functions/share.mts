// /api/share (issue #153): saving a recipe from Safari's share sheet, through an Apple Shortcut.
// The admin, signed in: GET says whether there's a private address, POST makes one (replacing any before) and returns
// its key, DELETE turns it off. POST /api/share/<key> is what the shortcut calls, with the page in it; the key is the
// only sign-in, and it can only add recipes (netlify/lib/share.ts). It answers in plain words, shown as the shortcut's
// notification, errors included.

import type { Config, Context } from '@netlify/functions';
import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { accountFrom, error, json } from '../lib/http';
import { photoUrl } from '../lib/recipes';
import { ReadError } from '../lib/read-recipe';
import { makeShareKey, removeShareKey, saveShared, sharedPage, shareKeyOwner, shareStatus, type StorePhoto } from '../lib/share';

const say = (text: string, status = 200) =>
  new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

const storePhoto: StorePhoto = async (body, type) => {
  const key = `${crypto.randomUUID()}.${type.slice('image/'.length).replace('jpeg', 'jpg')}`;
  await getStore('photos').set(key, body, { metadata: { type } });
  return photoUrl(key);
};

export default async (req: Request, context: Context) => {
  const { sql } = getDatabase();
  const key = context.params.key;

  if (key) {
    if (req.method !== 'POST') return say('This address is for the Save to Cookbook shortcut: set its method to POST.', 405);
    try {
      const owner = await shareKeyOwner(sql, key);
      if (owner === null) return say('This shortcut’s address doesn’t work any more. Copy a new one from Cookbook → Settings → Save from Safari.', 401);
      const page = sharedPage(await req.text());
      if (!page) return say('The shortcut didn’t send a web page. Check its steps in Cookbook → Settings → Save from Safari.', 400);
      return say(await saveShared(sql, owner, page, storePhoto));
    } catch (e) {
      if (e instanceof ReadError) return say(e.message, e.status);
      console.error(e);
      return say('Cookbook couldn’t save that page. Try again.', 500);
    }
  }

  const account = await accountFrom(req);
  if (account instanceof Response) return account;
  // reading recipes from links is the admin's for now (issue #146; step 3 of #153 opens it to everyone)
  if (!account.admin) return error(403, 'Only the cookbook’s owner can do that.');
  if (req.method === 'GET') return json(await shareStatus(sql, account.owner));
  if (req.method === 'POST') return json(await makeShareKey(sql, account.owner), 201);
  if (req.method === 'DELETE') {
    await removeShareKey(sql, account.owner);
    return new Response(null, { status: 204 });
  }
  return error(405, 'Not allowed.');
};

export const config: Config = { path: ['/api/share', '/api/share/:key'] };
