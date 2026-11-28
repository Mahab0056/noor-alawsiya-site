'use server';

import { cookies } from 'next/headers';
import { getDb } from '@/lib/db';
import { ATTEMPT_COOKIE, REFUSAL_TEXT, startAttempt, submitResponse, type PublicResult } from '@/lib/form-public';
import type { FieldErrors, RawAnswers } from '@/lib/forms-rules';
import { clientIp, currentStudent } from '@/lib/session';

// Public actions: anyone with the link may call them. Everything is checked again on the server.

const text = (form: FormData, name: string, max = 200) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.slice(0, max) : '';
};

function answersFrom(form: FormData): RawAnswers {
  const answers: RawAnswers = {};
  for (const key of new Set(form.keys())) {
    if (!/^q\d{1,15}$/.test(key) || Object.keys(answers).length >= 80) continue;
    const all = form.getAll(key).filter((v): v is string => typeof v === 'string').slice(0, 20).map((v) => v.slice(0, 2100));
    answers[key] = all.length > 1 ? all : all[0];
  }
  return answers;
}

const signedIn = async () => {
  const s = await currentStudent();
  return s ? { id: s.id, fullName: s.fullName, phone: s.phone } : null;
};

export type RunnerState = { errors?: FieldErrors; message?: string; result?: PublicResult } | undefined;

export async function submitFormAction(_prev: RunnerState, form: FormData): Promise<RunnerState> {
  const token = text(form, 'token', 80);
  const outcome = await submitResponse(await getDb(), token, {
    name: text(form, 'name', 120),
    phone: text(form, 'phone', 30),
    answers: answersFrom(form),
    ip: await clientIp(),
    secret: (await cookies()).get(ATTEMPT_COOKIE)?.value,
    auto: text(form, 'auto', 2) === '1',
    student: await signedIn(),
  });
  if (outcome.ok) return { result: outcome.result };
  return { errors: outcome.errors, message: REFUSAL_TEXT[outcome.reason] };
}

export async function startExamAction(_prev: RunnerState, form: FormData): Promise<RunnerState> {
  const token = text(form, 'token', 80);
  const outcome = await startAttempt(await getDb(), token, { name: text(form, 'name', 120), phone: text(form, 'phone', 30), ip: await clientIp(), student: await signedIn() });
  if (!outcome.ok) return { errors: outcome.errors, message: REFUSAL_TEXT[outcome.reason] };
  // Setting the cookie re-renders the page, which then shows the questions and the clock.
  (await cookies()).set(ATTEMPT_COOKIE, outcome.secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/f/${token}`,
    expires: new Date(outcome.deadline.getTime() + 10 * 60_000),
  });
  return {};
}
