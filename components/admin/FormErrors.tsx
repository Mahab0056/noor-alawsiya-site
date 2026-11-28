/** The line above a form that failed: what went wrong as a whole, or a pointer to the marked fields. */
export function FormErrors({ errors }: { errors: Record<string, string> }) {
  const keys = Object.keys(errors);
  if (!keys.length) return null;
  return (
    <p className="alert bad" role="alert">
      {errors.form ?? (keys.length === 1 ? errors[keys[0]] : 'لم يُحفظ شيء. صحّح الحقول المعلّمة بالأحمر ثم احفظ مرة أخرى.')}
    </p>
  );
}
