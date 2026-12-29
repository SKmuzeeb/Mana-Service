import { LogOut } from 'lucide-react';
import { FormProvider } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { FormField } from '@/components/form-field';
import { Picker } from '@/components/pickers';
import { workBody, WorkField, type Work as Hours } from '@/components/schedule';
import { Button } from '@/components/ui/button';
import { DetailSkeleton, ErrorState, Rating, Stars } from '@/components/ui/display';
import { Input, NumberInput, SwitchRow, Textarea } from '@/components/ui/fields';
import { api } from '@/lib/api';
import { useAction, useApiForm, useGet, useList } from '@/lib/hooks';
import { useI18n, useT } from '@/lib/i18n';
import type { Ref } from '@/lib/types';
import { date, phoneText } from '@/lib/utils';
import { PasswordForm } from '@/public/password-form';
import { email } from '@/public/sign-in';
import { useSession } from '@/public/session';
import { useTitle } from '@/public/shell';
import { AccountNotice } from '~/components/job-bits';
import { Offers } from '~/components/offer';
import { MyReports } from '~/components/report';
import type { Me, MyReview } from '~/lib/types';

const box = 'rounded-panel border p-5 sm:p-6';
export default function Profile() {
  const t = useT(), { signOut } = useSession<Me>(), go = useNavigate(), { data: me, error, refetch } = useGet<Me>('/provider/me'); useTitle(t('Profile'));
  if (error && !me) return <div className="wrap py-10"><ErrorState error={error} retry={() => refetch()} /></div>;
  if (!me) return <div className="wrap py-10"><DetailSkeleton /></div>;
  return <div className="wrap max-w-[720px] pt-8 md:pt-10"><div className="flex items-end justify-between gap-4"><div className="min-w-0"><h1 className="text-[28px] font-semibold leading-tight tracking-tight">{me.fullName}</h1><p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted"><span className="tnum">{phoneText(me.phone)}</span>{me.ratingCount > 0 && <Rating value={me.ratingAvg} count={me.ratingCount} />}<span>{t('{n} jobs done', { n: me.stats.completed })}</span></p></div><Button variant="outline" onClick={() => signOut().then(() => go('/'))}><LogOut />{t('Sign out')}</Button></div>
    <AccountNotice me={me} /><div className="mt-6 space-y-6">{['approved', 'active', 'inactive'].includes(me.status) && <Taking me={me} />}<Reviews /><Offers me={me} className={box} /><MyReports className={box} /><Work me={me} /><Details me={me} /></div><PasswordForm /><p className="mt-8 text-center text-sm"><Link to="/delete-account" className="text-muted hover:text-danger">{t('Delete account')}</Link></p></div>;
}
function Taking({ me }: { me: Me }) {
  const t = useT(), save = useAction((active: boolean) => api.post('/provider/me/activity', { active }), { success: (_r, on) => (on ? 'You are taking new jobs' : 'New jobs are paused') });
  return <section className={box}><SwitchRow label={t('Take new jobs')} hint={t('Turn this off when you are away. Jobs you already have stay with you.')} checked={save.isPending ? save.variables : me.status !== 'inactive'} disabled={save.isPending} onChange={(on) => save.mutate(on)} /></section>;
}
function Reviews() {
  const t = useT(), list = useList<MyReview>('/provider/reviews', '?pageSize=20').data?.data;
  if (!list?.length) return null;
  return <section className={box}><h2 className="text-lg font-semibold">{t('What customers say')}</h2><ul className="mt-3 divide-y">{list.map((r) => <li key={r.id} className="py-3 text-sm"><div className="flex items-center justify-between gap-3"><Stars value={r.rating} /><time className="text-xs text-muted">{date(r.createdAt)}</time></div>{r.comment && <p className="mt-1.5">{r.comment}</p>}<p className="mt-1 text-xs text-muted">{r.customerName} · {r.serviceName}</p></li>)}</ul></section>;
}
function Work({ me }: { me: Me }) {
  const t = useT(), f = useApiForm<{ areaIds: Ref[]; availability: Hours; travelKm: number }>(null, { travelKm: me.travelKm, areaIds: me.areas.map((a) => ({ id: a.id, name: a.name, hint: a.place ?? undefined })), availability: { any: me.anyTime, slots: me.availability } }, (v) => api.patch('/provider/me', { areaIds: v.areaIds.map((a) => a.id), ...workBody(v.availability), travelKm: v.travelKm }), { success: 'Changes saved', onSuccess: () => f.form.reset(f.form.getValues()) });
  return <FormProvider {...f.form}><form onSubmit={f.onSubmit} noValidate className={`${box} space-y-5`}><h2 className="text-lg font-semibold">{t('Where and when you work')}</h2>
    <FormField name="travelKm" label={t('How far do you travel?')} hint={t('Jobs farther than this never ring.')}>{(x, a) => <NumberInput {...a} value={x.value} onChange={x.onChange} min={5} max={200} suffix="km" />}</FormField>
    <FormField name="areaIds" label={t('Areas')} hint={`${t('Choose a whole district or mandal, or single villages and towns.')} ${t('These help when a village has no position on our map.')}`}>{(x, a) => <Picker {...a} source="area" multiple value={x.value} onChange={x.onChange} placeholder={t('Add an area')} />}</FormField>
    <FormField name="availability" label={t('Working hours')}>{(x) => <WorkField value={x.value} onChange={x.onChange} />}</FormField><Button type="submit" loading={f.pending} disabled={!f.form.formState.isDirty}>{t('Save changes')}</Button></form></FormProvider>;
}
const details = z.object({ fullName: z.string().trim().min(1, 'Enter your name').max(100), email, experienceYears: z.number({ error: 'Enter whole years' }).int('Enter whole years').min(0).max(70, 'Enter 70 or less'), bio: z.string().max(1000, 'Keep this under 1,000 characters'), address: z.string().max(300), location: z.any() });
function Details({ me }: { me: Me }) {
  const { t, lang } = useI18n(), { setUser } = useSession<Me>(), f = useApiForm<{ fullName: string; email: string; experienceYears: number; bio: string; address: string; location: Ref | null }>(details, { fullName: me.fullName, email: me.email ?? '', experienceYears: me.experienceYears, bio: me.bio, address: me.address, location: me.locationId ? { id: me.locationId, name: me.place ?? '' } : null },
    ({ location, ...v }) => api.patch<Me>('/provider/me', { ...v, locationId: location?.id ?? null, language: lang }), { success: 'Changes saved', onSuccess: (m: Me) => { setUser(m); f.form.reset(f.form.getValues()); } });
  return <FormProvider {...f.form}><form onSubmit={f.onSubmit} noValidate className={`${box} space-y-4`}><h2 className="text-lg font-semibold">{t('Your details')}</h2>
    <FormField name="fullName" label={t('Your name')} required>{(x, a) => <Input {...a} {...x} autoComplete="name" />}</FormField><FormField name="email" label={t('Email')} required hint={t('You can sign in with this. If you forget your password, the code comes here.')}>{(x, a) => <Input {...a} {...x} type="email" autoComplete="email" />}</FormField>
    <FormField name="experienceYears" label={t('Years of experience')}>{(x, a) => <NumberInput {...a} value={x.value} onChange={x.onChange} min={0} max={70} />}</FormField><FormField name="bio" label={t('About your work')}>{(x, a) => <Textarea {...a} {...x} rows={3} />}</FormField>
    <FormField name="location" label={t('Village, town or city')}>{(x, a) => <Picker {...a} source="place" value={x.value} onChange={x.onChange} placeholder={t('Search by name or PIN code')} />}</FormField><FormField name="address" label={t('House number and street')}>{(x, a) => <Input {...a} {...x} autoComplete="street-address" />}</FormField>
    <Button type="submit" loading={f.pending} disabled={!f.form.formState.isDirty}>{t('Save changes')}</Button></form></FormProvider>;
}
