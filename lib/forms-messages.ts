import type { FormErrorCode } from './forms';

/** What the admin reads when the server refuses a change to a form. */
export const FORM_MESSAGE: Record<FormErrorCode, string> = {
  'not-found': 'لم نجد هذا النموذج أو هذا السؤال.',
  'too-many-forms': 'وصل عدد النماذج إلى الحد الأقصى. احذف نموذجاً قديماً لا إجابات عليه.',
  'too-many-items': 'الحد الأقصى ٦٠ سؤالاً في النموذج الواحد.',
  'no-items': 'أضف سؤالاً واحداً على الأقل قبل فتح النموذج.',
  'has-responses': 'لا يُحذف نموذج وصلت عليه إجابات. أغلقه بدلاً من ذلك.',
  'item-has-answers': 'على هذا السؤال إجابات، فلا يُحذف ولا يتغيّر نوعه. انسخ النموذج إذا احتجت تغييراً كبيراً.',
  locked: 'بعد وصول أول إجابة لا يتغيّر نوع النموذج ولا إخفاء الهوية.',
  course: 'اختر دورة من القائمة.',
  title: 'اكتب عنواناً من ٣ أحرف إلى ١٢٠ حرفاً.',
  invalid: 'قيمة غير صالحة.',
  student: 'هذا الطالب ليس من المقبولين في دورة النموذج.',
  'scored-locked': 'وصلت إجابات مسلَّمة على هذا الامتحان، فلا يُضاف سؤال بدرجة ولا يُحذف، ولا تتغيّر الدرجات، حتى لا تتغيّر نتائج من سلّم. للتعديل انسخ النموذج.',
  'options-locked': 'على هذا السؤال إجابات: يمكن تصحيح نص الخيار في مكانه أو إضافة خيارات في الآخر، ولا يُحذف خيار ولا يتغيّر ترتيب الخيارات.',
  'attempts-running': 'يمتحن طلاب الآن، فلا تتغيّر مدة الامتحان حتى تنتهي محاولاتهم.',
};

/** The message for a refusal passed back in the address (?e=<code>); anything else in that slot shows nothing. */
export const refusalText = (code: unknown) => (typeof code === 'string' && Object.hasOwn(FORM_MESSAGE, code) ? FORM_MESSAGE[code as FormErrorCode] : null);
