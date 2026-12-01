import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { deleteDoc, doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { agencyId, firestore } from './firebase';
import { pushApplicationKey } from './pushConfig';

export function PhoneReminders({ uid }: { uid: string }) {
  const supported = typeof window !== 'undefined' && 'Notification' in window
    && 'serviceWorker' in navigator && 'PushManager' in window;
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!supported || !firestore || Notification.permission !== 'granted') return;
    let alive = true;
    const reference = doc(firestore, 'agencies', agencyId, 'pushDevices', uid);
    void getDocFromServer(reference).then(snapshot => {
      if (alive) setEnabled(snapshot.exists());
    }).catch(() => {});
    return () => { alive = false; };
  }, [uid, supported]);

  async function toggle() {
    if (!firestore || !supported || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const reference = doc(firestore, 'agencies', agencyId, 'pushDevices', uid);
      if (enabled) {
        await deleteDoc(reference);
        setEnabled(false);
        setMessage('Phone reminders are off.');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Allow Pshycowork notifications in your phone or browser settings, then try again.');
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) throw new Error('Reopen Pshycowork, then try again.');
      const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: pushApplicationKey,
      });
      const { endpoint, keys } = subscription.toJSON();
      if (!endpoint || !keys?.auth || !keys.p256dh) throw new Error('Could not read this phone’s notification subscription.');
      await setDoc(reference, { endpoint, auth: keys.auth, p256dh: keys.p256dh, updatedAt: serverTimestamp() });
      setEnabled(true);
      setMessage('Phone reminders are on.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not change phone reminders.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel settings-card">
    <h2>Phone reminders</h2>
    <p>Get hourly profit updates and due-cheque reminders at 7, 8, 9, and 10 a.m. Sri Lanka time.</p>
    {supported
      ? <button type="button" className={enabled ? 'button secondary' : 'button primary'} disabled={busy} onClick={() => void toggle()}>
        {enabled ? <BellOff size={17}/> : <Bell size={17}/>}
        {enabled ? 'Turn off phone reminders' : 'Enable phone reminders'}
      </button>
      : <p>Open Pshycowork in a browser that supports notifications. On iPhone, add it to the Home Screen and open it from there.</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
