import type { ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button } from './Button'

export function Modal({ open, onClose, title, description, children, footer, wide }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="dlg-overlay fixed inset-0 z-50 bg-black/45" />
        <Dialog.Content aria-describedby={undefined}
          className={cn('dlg-content fixed z-50 flex max-h-[92dvh] flex-col border border-line bg-surface shadow-xl outline-none',
            'inset-x-0 bottom-0 rounded-t-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0"><Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>{description && <Dialog.Description className="mt-0.5 text-[13px] text-muted">{description}</Dialog.Description>}</div>
            <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Tutup"><X className="size-4" /></Button></Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="safe-bottom flex flex-col-reverse gap-2 border-t border-line px-5 py-3 sm:flex-row sm:justify-end">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function ConfirmModal({ open, onClose, onConfirm, title, text, confirmLabel = 'Ya, lanjutkan', danger, busy }: { open: boolean; onClose: () => void; onConfirm: () => void | Promise<void>; title: string; text: ReactNode; confirmLabel?: string; danger?: boolean; busy?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={() => void onConfirm()}>{confirmLabel}</Button></>}>
      <div className="text-sm text-muted">{text}</div>
    </Modal>
  )
}
