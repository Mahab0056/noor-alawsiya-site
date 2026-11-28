'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Logo } from '@/components/Logo';
import { contactOf, DEFAULT_CONTENT } from '@/lib/content-schema';

// Built-in contact details: this page shows when something failed, maybe the database, so it reads nothing from it.
const CONTACT = contactOf(DEFAULT_CONTENT);

/** Shown instead of a blank page when a page fails, e.g. while the database cannot be reached. */
export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="auth" id="main">
      <div className="card box">
        <Logo />
        <h1>تعذّر عرض هذه الصفحة الآن</h1>
        <p className="sub">حدث خلل مؤقت في الموقع. حاول بعد قليل، أو تواصل مع إدارة المدرسة مباشرة.</p>
        <button className="btn k" type="button" onClick={() => retry()}>
          حاول مرة أخرى
        </button>
        <p className="alt">
          <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer">
            واتساب المدرسة
          </a>
          {' · '}
          <a className="num" href={CONTACT.phoneHref}>
            {CONTACT.phone}
          </a>
        </p>
        <p className="alt">
          <Link href="/">العودة إلى الرئيسية</Link>
        </p>
      </div>
    </main>
  );
}
