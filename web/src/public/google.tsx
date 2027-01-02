import { useEffect, useRef, useState } from 'react';
import { FormProvider } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { GoogleButton, Or } from '@/components/google-button';
import { Logo } from '@/components/logo';
import { Picker } from '@/components/pickers';
import { Button } from '@/components/ui/button';
import { Input, NumberInput } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useApiForm } from '@/lib/hooks';
import { useI18n, useT } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { friendCode, keepFriend } from './friend';
import { useSession, type Newcomer, type Proof } from './session';
import { KindPick, type Kind } from './kind';
import { useConfig, useTitle } from './shell';
import { Frame, phone, PhoneField, useNext, type useStep } from './sign-in';

/** Our Android apps. Google refuses to open inside them, so they send people to the phone's browser and back. */
const inApp = / ManaApp\//.test(navigator.userAgent), SECRET = 'seva-google-secret';
/** The copy from Google Play has its own id, and so has the one from our website. The Dev and QA copies in Google Play come last. */
const APP_IDS = { customer: ['com.homiwell.app', 'com.manaservices.app', 'com.homiwell.app.dev', 'com.homiwell.app.qa'], provider: ['com.homiwell.provider', 'com.manaservices.provider', 'com.homiwell.provider.dev', 'com.homiwell.provider.qa'] };
/** Opens the app. When that copy is not on the phone, the browser goes to `missing` instead. */
const opens = (app: string, pass: string, missing?: string) => missing ? `intent://signin?google=${encodeURIComponent(pass)}#Intent;scheme=${app};package=${app};S.browser_fallback_url=${encodeURIComponent(missing)};end` : `${app}://signin?google=${encodeURIComponent(pass)}`;
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
async function openBrowser() {
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
  localStorage.setItem(SECRET, secret);
  const challenge = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))));
  location.assign(`${import.meta.env.BASE_URL}google?challenge=${challenge}`); // the app opens this address in the browser
}

type Step = ReturnType<typeof useStep>;
export function useGoogle(step: Step) {
  const { google } = useSession(), { lang } = useI18n(), next = useNext(), [params, setParams] = useSearchParams();
  const [found, setFound] = useState<{ proof: Proof; newcomer: Newcomer } | null>(null), [busy, setBusy] = useState(false), used = useRef(false);
  const submit = async (proof: Proof) => {
    setBusy(true); step.setError('');
    try { const n = await google(proof, lang); if (n) setFound({ proof, newcomer: n }); else next(); } catch (e) { step.setError((e as Error).message); } finally { setBusy(false); }
  };
  useEffect(() => { // back from the browser, inside an Android app
    const pass = params.get('google'), secret = localStorage.getItem(SECRET);
    if (!pass || used.current) return;
    used.current = true; localStorage.removeItem(SECRET);
    setParams((p) => { p.delete('google'); return p; }, { replace: true });
    if (secret) void submit({ pass, secret }); else step.setError('Google sign-in did not work. Please try again.');
  }, [params]); // eslint-disable-line
  return { busy, submit, newcomer: found?.newcomer, proof: found?.proof };
}
type Google = ReturnType<typeof useGoogle>;

export function GoogleSignIn({ google, or }: { google: Google; or?: boolean }) {
  const t = useT(), id = useConfig()?.googleClientId;
  if (!id) return null;
  return <div className={or ? 'mb-5 space-y-5' : ''}>
    {inApp ? <Button type="button" variant="outline" size="lg" className="w-full" loading={google.busy} onClick={() => void openBrowser()}><G />{t('Continue with Google')}</Button>
      : <GoogleButton clientId={id} onCredential={(credential) => void google.submit({ credential })} />}
    {or && <Or />}
  </div>;
}
const G = () => <svg viewBox="0 0 48 48" className="size-5" aria-hidden><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>;

/** First visit of a provider with Google: we still need a phone number, because the office and customers call them. */
export function NewcomerForm({ google, step }: { google: Google; step: Step }) {
  const { t, lang } = useI18n(), { audience, joinWithGoogle } = useSession(), next = useNext(), provider = audience === 'provider', c = useConfig();
  const schema = z.object({ kind: provider ? z.any().refine(Boolean, 'Choose service work or deliveries') : z.any(), fullName: z.string().trim().min(1, 'Enter your name').max(100), phone, place: provider ? z.any().refine(Boolean, 'Choose your village, town or city') : z.any(), experienceYears: z.number().int('Enter whole years').min(0).max(70, 'Enter 70 or less').nullable(), inviteCode: z.string() });
  const { form, onSubmit, pending } = useApiForm<{ kind: Kind | null; fullName: string; phone: string; place: Ref | null; experienceYears: number | null; inviteCode: string }>(schema, { kind: null, fullName: google.newcomer!.name, phone: '', place: null, experienceYears: null, inviteCode: friendCode() }, (v) => step.run(async () => {
    await joinWithGoogle(google.proof!, { fullName: v.fullName, phone: v.phone, locationId: v.place?.id ?? null, language: lang, ...(provider ? { kind: v.kind, experienceYears: v.experienceYears ?? 0 } : audience === 'customer' ? { inviteCode: v.inviteCode.trim() || null } : {}) }); keepFriend(''); next();
  }), { success: undefined });
  return <Frame title={t('One more step')} intro={t('Signed in as {email}. Add your mobile number so we can reach you about bookings.', { email: google.newcomer!.email })} error={step.error} foot={<>{t('Already have an account?')} <button type="button" className="font-medium text-brand hover:underline" onClick={() => location.assign(`${import.meta.env.BASE_URL}sign-in`)}>{t('Sign in')}</button></>}>
    <FormProvider {...form}><form onSubmit={onSubmit} noValidate className="space-y-4">
      {provider && <FormField name="kind" label={t('What work will you do?')} hint={t('After you are approved, only our Admin can change this.')} required>{(f) => <KindPick value={f.value} onChange={f.onChange} />}</FormField>}
      <FormField name="fullName" label={t('Your name')} required>{(f, a) => <Input {...a} {...f} autoComplete="name" />}</FormField><PhoneField />
      <FormField name="place" label={t('Your village, town or city')} required={provider}>{(f, a) => <Picker {...a} source="place" value={f.value} onChange={f.onChange} placeholder={t('Search by name or PIN code')} />}</FormField>
      {provider && <FormField name="experienceYears" label={t('Years of experience')}>{(f, a) => <NumberInput {...a} value={f.value} onChange={f.onChange} min={0} max={70} />}</FormField>}
      {audience === 'customer' && !!c?.inviteReward && <FormField name="inviteCode" label={t('Invite code (optional)')} hint={t('If a friend sent you one.')}>{(f, a) => <Input {...a} {...f} maxLength={12} autoCapitalize="characters" autoComplete="off" />}</FormField>}
      <Button type="submit" size="lg" className="w-full" loading={pending}>{t(provider ? 'Send application' : 'Create account')}</Button></form></FormProvider></Frame>;
}

/** Opened in the phone's browser by an Android app. After Google answers, it hands a pass back to the app. */
export function GooglePage() {
  const t = useT(), { audience, authPath } = useSession(), id = useConfig()?.googleClientId, [params] = useSearchParams(), [back, setBack] = useState(''), [error, setError] = useState('');
  const ids = APP_IDS[audience as 'customer'], mine = ids.find((x) => x === params.get('app')); // older apps do not say which copy they are
  useTitle(t('Continue with Google'));
  const challenge = params.get('challenge') ?? '';
  const go = (to: string) => { setBack(to); location.href = to; };
  useEffect(() => { // the first copy was not there, so this is for the other one. What follows # never reaches a server.
    const pass = /^#pass=([\w.-]+)$/.exec(location.hash)?.[1];
    if (pass) { history.replaceState(history.state, '', location.pathname + location.search); go(opens(ids[1]!, pass)); }
  }, []); // eslint-disable-line
  const done = async (credential: string) => {
    setError('');
    try { const { pass } = await api.post<{ pass: string }>(`${authPath}/google/pass`, { credential, challenge }); go(mine ? opens(mine, pass) : opens(ids[0]!, pass, `${location.origin}${location.pathname}${location.search}#pass=${pass}`)); } catch (e) { setError((e as Error).message); }
  };
  return <div className="wrap flex justify-center py-16"><div className="w-full max-w-sm space-y-6 rounded-[14px] border bg-white p-8 text-center"><div className="flex justify-center"><Logo height={96} /></div>
    <h1 className="text-xl font-semibold">{t(back ? 'You are signed in' : 'Continue with Google')}</h1>
    {error && <p role="alert" className="rounded-lg bg-danger-soft px-3.5 py-3 text-sm text-danger">{t(error)}</p>}
    {back ? <Button asChild size="lg" className="w-full"><a href={back}>{t('Return to the app')}</a></Button> : <><p className="text-sm text-muted">{t('Choose your Google account. You will then return to the app.')}</p>{id && <GoogleButton clientId={id} onCredential={(c) => void done(c)} />}</>}
  </div></div>;
}
