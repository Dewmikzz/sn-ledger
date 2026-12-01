import { randomUUID } from 'node:crypto';
import webpush from 'web-push';
import { scheduledReminders } from '../src/pushSchedule';
import type { LedgerEvent, Shop } from '../src/domain';

type Settings = {
  project: string; agency: string; apiKey: string; refreshToken: string;
  vapid: { publicKey: string; privateKey: string };
};
type WireValue =
  | { stringValue: string } | { booleanValue: boolean } | { integerValue: string }
  | { doubleValue: number } | { nullValue: null } | { timestampValue: string }
  | { arrayValue: { values?: WireValue[] } } | { mapValue: { fields?: Record<string, WireValue> } };
type WireDoc = { name: string; fields?: Record<string, WireValue> };
type Subscription = { endpoint: string; auth: string; p256dh: string };

function decode(value: WireValue): unknown {
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decode);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields);
  return null;
}

function decodeFields(fields: Record<string, WireValue> = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decode(value)]));
}

function isPushEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    const providers = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
    return providers.includes(url.hostname) || url.hostname.endsWith('.push.apple.com') || url.hostname.endsWith('.notify.windows.com');
  } catch { return false; }
}

async function main() {
  const verify = process.argv.includes('--verify');
  const secret = process.env.SI_LEDGER_PUSH;
  if (!secret) throw new Error('The reminder sender secret is missing.');
  const settings = JSON.parse(secret) as Settings;
  if (settings.project !== 'ledger-e87fb' || settings.agency !== 'saman-indika') throw new Error('Unexpected reminder project.');
  const exchange = await fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(settings.apiKey), {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: settings.refreshToken }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!exchange.ok) throw new Error('Firebase sender authentication failed with status ' + exchange.status);
  const { id_token: token, user_id: user } = await exchange.json() as { id_token: string; user_id: string };
  if (user !== 'si-ledger-reminder-sender' || !token) throw new Error('Unexpected reminder sender identity.');
  const base = 'https://firestore.googleapis.com/v1/projects/' + settings.project + '/databases/(default)/documents/agencies/' + settings.agency;

  async function request<T>(path: string, method = 'GET', body?: object): Promise<T | null> {
    const response = await fetch(base + '/' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 404 && method === 'GET') return null;
    if (!response.ok) throw new Error('Reminder data request failed with status ' + response.status);
    return await response.json() as T;
  }

  async function list(path: string) {
    const result: WireDoc[] = [];
    let next;
    do {
      const search = new URLSearchParams({ pageSize: '200' });
      if (next) search.set('pageToken', next);
      const page: { documents?: WireDoc[]; nextPageToken?: string } = (await request(path + '?' + search)) ?? {};
      result.push(...(page.documents ?? []));
      next = page.nextPageToken;
    } while (next);
    return result;
  }

  const subscriptions = await list('pushDevices');
  if (process.argv.includes('--test')) {
    const eligible: Subscription[] = [];
    for (const doc of subscriptions) {
      const uid = encodeURIComponent(doc.name.split('/').at(-1)!);
      const profile = await request<WireDoc>('devices/' + uid);
      const subscription = decodeFields(doc.fields) as unknown as Subscription;
      if (profile && decodeFields(profile.fields).active === true && isPushEndpoint(subscription.endpoint)) {
        eligible.push(subscription);
      }
    }
    if (eligible.length !== 1) throw new Error('Test alerts require exactly one active phone subscription.');

    webpush.setVapidDetails('https://ledger.pshycolab.com/', settings.vapid.publicKey, settings.vapid.privateKey);
    const [{ endpoint, auth, p256dh }] = eligible;
    const batch = randomUUID().slice(0, 8);
    for (let number = 1; number <= 5; number++) {
      const id = `test-${batch}-${number}`;
      try {
        await webpush.sendNotification({ endpoint, keys: { auth, p256dh } }, JSON.stringify({
          id, title: `Pshycowork test ${number}/5`, body: 'Phone notification test.',
        }), { TTL: 300, urgency: 'high', topic: id, timeout: 12_000 });
      } catch (problem) {
        const status = (problem as { statusCode?: number }).statusCode;
        throw new Error(`Test stopped after ${number - 1} accepted alert(s). Push service ${status ? 'returned ' + status : 'did not respond successfully'}.`);
      }
      console.log(`Push service accepted test alert ${number}/5.`);
    }
    return;
  }
  if (!subscriptions.length && !verify) {
    console.log('No phones have enabled reminders.');
    return;
  }
  const [eventDocs, shopDocs] = await Promise.all([list('events'), list('shops')]);
  const events = eventDocs.map(entry => decodeFields(entry.fields) as unknown as LedgerEvent);
  const shops = shopDocs.map(entry => decodeFields(entry.fields) as unknown as Shop);
  const reminders = scheduledReminders(Date.now(), { shops, events, closes: [] });
  if (verify) {
    console.log('Authenticated, checked access to subscriptions and ledger data, and prepared reminder slots. No push sent.');
    return;
  }

  webpush.setVapidDetails('https://ledger.pshycolab.com/', settings.vapid.publicKey, settings.vapid.privateKey);
  let sent = 0;
  let errors = 0;
  for (const doc of subscriptions) {
    const uid = encodeURIComponent(doc.name.split('/').at(-1)!);
    const profile = await request<WireDoc>('devices/' + uid);
    if (profile && decodeFields(profile.fields).active !== true) continue;
    if (!profile) continue;
    const subscription = decodeFields(doc.fields) as unknown as Subscription;
    if (!isPushEndpoint(subscription.endpoint)) continue;
    const path = 'pushDelivery/' + uid;
    const previous = await request<WireDoc>(path);
    const delivered = decodeFields(previous?.fields);
    for (const reminder of reminders) {
      if (delivered[reminder.kind] === reminder.id) continue;
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint, keys: { auth: subscription.auth, p256dh: subscription.p256dh },
        }, JSON.stringify(reminder), { TTL: 45 * 60, urgency: 'high', topic: reminder.id.replaceAll(':', '-'), timeout: 12_000 });
      } catch (problem) {
        const status = (problem as { statusCode?: number }).statusCode;
        if (status !== 404 && status !== 410) errors++;
        continue;
      }
      delivered[reminder.kind] = reminder.id;
      await request<WireDoc>(path, 'PATCH', { fields: Object.fromEntries(
        Object.entries(delivered).map(([kind, id]) => [kind, { stringValue: id }]),
      ) });
      sent++;
    }
  }
  console.log('Push services accepted ' + sent + ' reminder(s).');
  if (errors) throw new Error(errors + ' push request(s) failed.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Reminder delivery failed.');
  process.exitCode = 1;
});
