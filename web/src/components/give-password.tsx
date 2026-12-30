import { Copy, KeyRound } from '@/components/pictures';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, useConfirm } from '@/components/ui/overlays';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { phoneText } from '@/lib/utils';

/** Makes a password for someone who signs in with their email or phone number. It is shown once, for the office to pass on. */
export function GivePassword({ of, id, name }: { of: 'providers' | 'customers' | 'owners'; id: string; name: string }) {
  const t = useT(), confirm = useConfirm(), [made, setMade] = useState<{ phone: string | null; email: string | null; password: string } | null>(null);
  const give = useAction(() => api.post(`/admin/${of}/${id}/password`), { onSuccess: setMade });
  const copy = () => (navigator.clipboard?.writeText([made!.email, made!.phone, made!.password].filter(Boolean).join('\n')) ?? Promise.reject()).then(() => toast.success(t('Copied')), () => toast.error(t('Could not copy. Please write it down.')));
  return <><Button variant="outline" onClick={() => confirm({ title: t('Give {name} a new password?', { name }), body: t('They sign in with their email or phone number and this password. An old password stops working and their devices are signed out.'), confirm: t('Give password'), run: () => give.mutateAsync(undefined) })}><KeyRound />{t('Sign-in password')}</Button>
    {made && <Dialog open onClose={() => setMade(null)} title={t('Password for {name}', { name })} description={t('Tell only this person. It is not shown again. They can change it in their profile.')} footer={<><Button variant="outline" onClick={copy}><Copy />{t('Copy')}</Button><Button onClick={() => setMade(null)}>{t('Done')}</Button></>}>
      <dl className="space-y-3 rounded-lg bg-canvas px-4 py-4">{made.email && <div><dt className="text-xs text-muted">{t('Email')}</dt><dd className="select-all break-all text-lg font-semibold">{made.email}</dd></div>}{made.phone && <div><dt className="text-xs text-muted">{t('Phone number')}</dt><dd className="tnum text-lg font-semibold">{phoneText(made.phone)}</dd></div>}<div><dt className="text-xs text-muted">{t('Password')}</dt><dd className="select-all font-mono text-lg font-semibold">{made.password}</dd></div></dl></Dialog>}</>;
}
