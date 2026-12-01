import { useEffect, useRef } from 'react';
import { Delete } from 'lucide-react';

const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

export function PinKeypad({ length, disabled, onKey }: {
  length: number;
  disabled: boolean;
  onKey: (key: string) => void;
}) {
  const keypad = useRef<HTMLDivElement>(null);
  useEffect(() => { keypad.current?.focus({ preventScroll: true }); }, []);

  return <div className="pin-keypad" role="group" aria-label="Owner PIN keypad" tabIndex={-1} ref={keypad}>
    <div className="pin-indicators" role="status" aria-label={`${length} of 6 digits entered`}>
      {Array.from({ length: 6 }, (_, index) => <span key={index} aria-hidden="true" data-filled={index < length}/>)}
    </div>
    <div className="pin-keys">
      {digits.map(digit => <button key={digit} type="button" className="pin-key" disabled={disabled} onClick={() => onKey(digit)}>{digit}</button>)}
      <button type="button" className="pin-key pin-delete" aria-label="Delete last digit" disabled={disabled} onClick={() => onKey('Backspace')}><Delete size={22} aria-hidden="true"/></button>
    </div>
  </div>;
}
