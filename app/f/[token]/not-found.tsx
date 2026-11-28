import Link from 'next/link';
import { Logo } from '@/components/SiteChrome';
import { loadContact } from '@/lib/site';
import '../../surveys.css';

export default async function FormNotFound() {
  const contact = await loadContact();
  return (
    <div className="fp">
      <header className="fp-top">
        <div className="fp-wrap">
          <Logo mark="yellow" />
        </div>
      </header>
      <main className="fp-wrap fp-main" id="main">
        <div className="card fp-msg">
          <h1>الرابط غير صحيح</h1>
          <p>لم نجد نموذجاً بهذا الرابط. تأكد من أنك فتحت الرابط كاملاً كما وصلك.</p>
          <p className="mute">
            للاستفسار تواصل مع إدارة المدرسة على{' '}
            <a className="linkbtn" href={contact.whatsapp} target="_blank" rel="noopener noreferrer">
              واتساب
            </a>
            ، أو عُد إلى{' '}
            <Link className="linkbtn" href="/">
              الصفحة الرئيسية
            </Link>
            .
          </p>
        </div>
      </main>
    </div>
  );
}
