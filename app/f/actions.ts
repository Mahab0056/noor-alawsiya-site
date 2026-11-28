'use server';

import { cookies } from 'next/headers';
import { getDb } from '@/lib/db';
import { ATTEMPT_COOKIE, REFUSAL_TEXT, saveDraft, startAttempt, submitResponse } from '@/lib/form-public';
import { isFormToken } from '@/lib/forms';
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

/** Setting the cookie also re-renders the page, which then shows the running exam, or the result. */
async function keepSecret(token: string, secret: string, until: Date) {
  (await cookies()).set(ATTEMPT_COOKIE, secret, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: `/f/${token}`, expires: until });
}

const RESULT_MS = 30 * 86_400_000; // long enough to come back for the correct answers after the exam closes

export type RunnerState = { errors?: FieldErrors; message?: string } | undefined;

export async function submitFormAction(_prev: RunnerState, form: FormData): Promise<RunnerState> {
  const token = text(form, 'token', 80);
  const secret = (await cookies()).get(ATTEMPT_COOKIE)?.value;
  const outcome = await submitResponse(await getDb(), token, {
    name: text(form, 'name', 120),
    phone: text(form, 'phone', 30),
    answers: answersFrom(form),
    ip: await clientIp(),
    secret,
    auto: text(form, 'auto', 2) === '1',
    student: await signedIn(),
  });
  if (outcome.ok) {
    await keepSecret(token, outcome.secret, new Date(Date.now() + RESULT_MS));
    return {};
  }
  // Too late: whatever was saved has been handed in. Re-render, so the page shows the attempt as it now stands.
  if (outcome.reason === 'expired' && secret) await keepSecret(token, secret, new Date(Date.now() + RESULT_MS));
  return { errors: outcome.errors, message: REFUSAL_TEXT[outcome.reason] };
}

export async function startExamAction(_prev: RunnerState, form: FormData): Promise<RunnerState> {
  const token = text(form, 'token', 80);
  const outcome = await startAttempt(await getDb(), token, {
    name: text(form, 'name', 120),
    phone: text(form, 'phone', 30),
    ip: await clientIp(),
    student: await signedIn(),
    secret: (await cookies()).get(ATTEMPT_COOKIE)?.value,
  });
  if (!outcome.ok) return { errors: outcome.errors, message: REFUSAL_TEXT[outcome.reason] };
  await keepSecret(token, outcome.secret, new Date(outcome.deadline.getTime() + RESULT_MS));
  return {};
}

/** Autosave of a running timed attempt. Called by the page itself; the cookie names the attempt. */
export async function saveDraftAction(token: string, answers: Record<string, unknown>): Promise<boolean> {
  if (typeof token !== 'string' || !isFormToken(token) || !answers || typeof answers !== 'object') return false;
  const raw: RawAnswers = {};
  for (const [key, value] of Object.entries(answers).slice(0, 80)) {
    if (!/^q\d{1,15}$/.test(key)) continue;
    if (typeof value === 'string') raw[key] = value.slice(0, 2100);
    else if (Array.isArray(value)) raw[key] = value.filter((v): v is string => typeof v === 'string').slice(0, 20).map((v) => v.slice(0, 2100));
  }
  return saveDraft(await getDb(), token, (await cookies()).get(ATTEMPT_COOKIE)?.value, raw);
}

/** «إجابة جديدة باسم آخر»: forgets this browser's response, so someone else on the same device can answer. */
export async function newResponseAction(form: FormData) {
  const token = text(form, 'token', 80);
  if (!isFormToken(token)) return;
  (await cookies()).set(ATTEMPT_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: `/f/${token}`, maxAge: 0 });
}
