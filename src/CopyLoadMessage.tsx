import { useState } from 'react';
import { Copy } from 'lucide-react';

export function CopyLoadMessage({ value }: { value: string }) {
  const [status, setStatus] = useState<'copied' | 'manual' | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }

  return <>
    <button type="button" className="button secondary" onClick={() => void copy()}><Copy size={17}/>Copy WhatsApp message</button>
    {status === 'copied' && <p className="copy-load-status" role="status">Copied. Paste the message into WhatsApp.</p>}
    {status === 'manual' && <label className="copy-load-status field">
      <span>Copy this message, then paste it into WhatsApp.</span>
      <textarea rows={4} value={value} readOnly onFocus={event => event.target.select()}/>
    </label>}
  </>;
}
