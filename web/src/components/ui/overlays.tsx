import { CircleAlert, CircleCheck, pictureUrl, X } from '@/components/pictures';
import { AlertDialog as A, Dialog as D, DropdownMenu as M, Popover as P, Tooltip as T } from 'radix-ui';
import { createContext, use, useCallback, useState, type ReactNode } from 'react';
import { useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Field, Textarea } from './fields';

const veil = 'fixed inset-0 z-50 bg-[#2f7a5a]/30 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0';
const box = 'fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[14px] bg-white shadow-pop outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-97';

interface PanelProps { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string; /** Opens with this picture on a warm top, such as 'money'. */ art?: string }
/** The top of a popup: its photo, or an icon where we have none. */
const Banner = ({ art }: { art: string }) => pictureUrl(art) ? <div aria-hidden className="h-40 shrink-0 overflow-hidden rounded-t-[22px] bg-sand"><img src={pictureUrl(art)} alt="" className="size-full object-cover duration-300 animate-in zoom-in-105" /></div> : <div aria-hidden className="relative grid h-36 shrink-0 place-items-center overflow-hidden rounded-t-[22px] bg-sand"><span className="absolute size-80 rounded-full bg-white/40" /><span className="absolute size-56 rounded-full bg-white/40" /><span className="relative grid size-20 place-items-center rounded-full bg-white text-bronze shadow-card duration-300 animate-in zoom-in-75">{art === 'warning' ? <CircleAlert className="size-10" /> : <CircleCheck className="size-10" />}</span></div>;
const Head = ({ title, description }: { title: ReactNode; description?: ReactNode }) => { const t = useT(); return <div className="flex items-start justify-between gap-4 px-6 pb-4 pt-5"><div className="min-w-0"><D.Title className="text-base font-semibold">{title}</D.Title>{description ? <D.Description className="mt-1 text-sm text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}</div><D.Close asChild><Button variant="ghost" size="iconSm" aria-label={t('Close')} className="-mr-2 -mt-1"><X /></Button></D.Close></div>; };
const CloseCorner = () => { const t = useT(); return <D.Close asChild><Button variant="ghost" size="iconSm" aria-label={t('Close')} className="absolute right-3 top-3 rounded-full bg-white/80"><X /></Button></D.Close>; };
export function Dialog({ open, onClose, title, description, children, footer, className, art }: PanelProps) {
  return <D.Root open={open} onOpenChange={(o) => !o && onClose()}><D.Portal><D.Overlay className={veil} />
    <D.Content className={cn(box, 'max-w-lg', art && 'rounded-[22px]', className)}>{art ? <><Banner art={art} /><div className="px-6 pb-4 pt-5 text-center"><D.Title className="text-xl font-semibold">{title}</D.Title>{description ? <D.Description className="mt-1.5 text-sm text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}</div><CloseCorner /></> : <Head title={title} description={description} />}<div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>{footer && <div className="flex flex-wrap justify-end gap-2 border-t px-6 py-4">{footer}</div>}</D.Content></D.Portal></D.Root>;
}
/** Side panel for create and edit forms, so the list stays in view behind it. */
export function Sheet({ open, onClose, title, description, children, footer, className }: PanelProps) {
  return <D.Root open={open} onOpenChange={(o) => !o && onClose()}><D.Portal><D.Overlay className={veil} />
    <D.Content className={cn('fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col bg-white shadow-pop outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:inset-y-2 sm:right-2 sm:rounded-[14px]', className)}>
      <Head title={title} description={description} /><div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>{footer && <div className="flex flex-wrap justify-end gap-2 border-t px-6 py-4">{footer}</div>}</D.Content></D.Portal></D.Root>;
}

export function Tip({ label, children, side = 'top', disabled }: { label: ReactNode; children: ReactNode; side?: 'top' | 'right' | 'bottom' | 'left'; disabled?: boolean }) {
  if (disabled) return children;
  return <T.Root><T.Trigger asChild>{children}</T.Trigger><T.Portal><T.Content side={side} sideOffset={6} className="z-70 max-w-64 rounded-md bg-ink px-2.5 py-1.5 text-xs text-white animate-in fade-in-0">{label}</T.Content></T.Portal></T.Root>;
}
export function Popover({ trigger, children, align = 'end', className, open, onOpenChange }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'center' | 'end'; className?: string; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  return <P.Root open={open} onOpenChange={onOpenChange}><P.Trigger asChild>{trigger}</P.Trigger><P.Portal><P.Content align={align} sideOffset={6} collisionPadding={12} className={cn('z-60 rounded-panel border bg-white shadow-pop outline-none animate-in fade-in-0 zoom-in-98', className)}>{children}</P.Content></P.Portal></P.Root>;
}
export interface MenuItem { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; hidden?: boolean; checked?: boolean; separated?: boolean }
export function Menu({ trigger, items, align = 'end', header }: { trigger: ReactNode; items: MenuItem[]; align?: 'start' | 'end'; header?: ReactNode }) {
  const shown = items.filter((i) => !i.hidden);
  if (!shown.length) return null;
  return <M.Root modal={false}><M.Trigger asChild onClick={(e) => e.stopPropagation()}>{trigger}</M.Trigger><M.Portal><M.Content align={align} sideOffset={6} collisionPadding={12} onClick={(e) => e.stopPropagation()} className="z-60 min-w-48 rounded-[10px] border bg-white p-1 shadow-pop animate-in fade-in-0 zoom-in-98">
    {header}{shown.map((i) => <div key={i.label}>{i.separated && <M.Separator className="my-1 h-px bg-line" />}<M.Item onSelect={i.onSelect} className={cn('flex cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm outline-none data-[highlighted]:bg-hover [&_svg]:size-4 [&_svg]:text-muted', i.danger && 'text-danger data-[highlighted]:bg-danger-soft [&_svg]:text-danger', i.checked && 'font-medium text-brand')}>{i.icon}{i.label}</M.Item></div>)}
  </M.Content></M.Portal></M.Root>;
}
export const TooltipProvider = ({ children }: { children: ReactNode }) => <T.Provider delayDuration={250}>{children}</T.Provider>;

interface Ask { title: string; body?: ReactNode; /** A picture other than the usual warning or tick. */ art?: string; confirm: string; /** Label for backing out, where "Cancel" would be ambiguous. */ keep?: string; danger?: boolean; reason?: { label: string; required?: boolean; placeholder?: string }; run: (reason: string) => Promise<unknown> }
const ConfirmCtx = createContext<(a: Ask) => void>(null!);
/** One confirmation dialog for the app. It stays open, with a spinner, until the action finishes. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [reason, setReason] = useState(''), [missing, setMissing] = useState(false);
  const start = useCallback((a: Ask) => { setAsk(a); setReason(''); setMissing(false); setOpen(true); }, []);
  const go = async () => {
    if (ask!.reason?.required && !reason.trim()) return setMissing(true);
    setBusy(true);
    try { await ask!.run(reason.trim()); setOpen(false); } catch { /* the action has already shown the error */ } finally { setBusy(false); }
  };
  return <ConfirmCtx value={start}>{children}
    <A.Root open={open} onOpenChange={(o) => !busy && setOpen(o)}><A.Portal><A.Overlay className={veil} /><A.Content className={cn(box, 'max-w-md overflow-hidden rounded-[22px]')}>{ask && <Banner art={ask.art ?? (ask.danger ? 'warning' : 'done')} />}<div className="min-h-0 overflow-y-auto p-6 pt-5">
      <A.Title className="text-center text-xl font-semibold">{ask?.title}</A.Title><A.Description asChild><div className="mt-1.5 text-center text-sm text-muted">{ask?.body}</div></A.Description>
      {ask?.reason && <Field className="mt-4" label={ask.reason.label} required={ask.reason.required} error={missing && !reason.trim() ? 'This is required' : undefined}>{(a) => <Textarea {...a} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={ask.reason!.placeholder} />}</Field>}
      <div className="mt-6 grid grid-cols-2 gap-2.5 [&>button]:h-auto [&>button]:min-h-11 [&>button]:whitespace-normal [&>button]:py-2"><A.Cancel asChild><Button variant="outline" disabled={busy}>{ask?.keep ?? t('Cancel')}</Button></A.Cancel><Button variant={ask?.danger ? 'danger' : 'primary'} loading={busy} onClick={go}>{ask?.confirm}</Button></div>
    </div></A.Content></A.Portal></A.Root></ConfirmCtx>;
}
export const useConfirm = () => use(ConfirmCtx);
