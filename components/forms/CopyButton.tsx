'use client';

import { useState } from 'react';

/** Copies a link. Falls back to a hidden text area where the clipboard API is not allowed (plain http, old browsers). */
export function CopyButton({ text, label = 'نسخ الرابط', className = 'btn w sm' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setDone(true);
    window.setTimeout(() => setDone(false), 2500);
  }

  return (
    <button type="button" className={className} onClick={copy}>
      {done ? 'نُسخ الرابط' : label}
      <span className="vh" role="status">
        {done ? 'نُسخ الرابط' : ''}
      </span>
    </button>
  );
}
