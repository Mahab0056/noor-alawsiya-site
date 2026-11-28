import { normalizePhone } from './form-rules';
import { formatDateTime, type FormKind } from './forms-rules';

/**
 * Sending a form's link over WhatsApp. The site sends nothing itself: wa.me opens a chat on the admin's
 * phone with the message ready, and the admin decides whether to press send. No WhatsApp API and no cost.
 */

export const SCHOOL = 'مدرسة نور الأوصياء للدراسات القرآنية';

/** An Iraqi mobile number in the international form wa.me wants (9647XXXXXXXXX), or null if it is not one. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const local = phone ? normalizePhone(phone) : null; // 07XXXXXXXXX
  return local ? `964${local.slice(1)}` : null;
}

/** wa.me with a prepared message; without a number WhatsApp asks whom to send it to. */
export function whatsappLink(number: string | null, text: string): string {
  return `https://wa.me/${number ?? ''}?text=${encodeURIComponent(text)}`;
}

export type InviteTo = { name: string; guardian: boolean } | null;

/** The invitation: who it is from, what to fill in, the link, and the closing time when there is one. Nothing private. */
export function formMessage(form: { kind: FormKind; title: string; closesAt: Date | null }, url: string, to: InviteTo = null): string {
  const ask = form.kind === 'exam' ? `نرجو أداء امتحان «${form.title}»` : `نرجو الإجابة عن استبيان «${form.title}»`;
  const whom = to ? (to.guardian ? `ولي أمر الطالب ${to.name}` : `الطالب ${to.name}`) : null;
  const lines = [
    'السلام عليكم ورحمة الله وبركاته،',
    whom ? `من ${SCHOOL} إلى ${whom}:` : `من ${SCHOOL}:`,
    `${ask} على هذا الرابط:`,
    url,
  ];
  if (form.closesAt) lines.push(`آخر موعد: ${formatDateTime(form.closesAt)}.`);
  return lines.join('\n');
}
