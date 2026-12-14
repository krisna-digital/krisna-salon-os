import { useRef, useState } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'
import { uploadPublic, publicUrl } from '@/lib/storage'
import { useToast } from '@/hooks/useToast'
import { errMsg } from '@/lib/errors'
import { Button } from './Button'

export function ImageUpload({ salonId, folder, value, onChange, label = 'Unggah gambar', round }: { salonId: string; folder: string; value: string | null; onChange: (path: string | null) => void; label?: string; round?: boolean }) {
  const ref = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false); const toast = useToast()
  const url = publicUrl(value)
  return (
    <div className="flex items-center gap-3">
      <div className={`grid size-16 shrink-0 place-items-center overflow-hidden border border-line bg-surface2 ${round ? 'rounded-full' : 'rounded-lg'}`}>
        {url ? <img src={url} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5 text-faint" />}
      </div>
      <div className="flex flex-wrap gap-2">
        <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
          setBusy(true)
          try { onChange(await uploadPublic(salonId, f, folder)) } catch (err) { toast.push('error', errMsg(err)) } finally { setBusy(false) }
        }} />
        <Button size="sm" variant="outline" onClick={() => ref.current?.click()} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}{label}</Button>
        {value && <Button size="sm" variant="ghost" onClick={() => onChange(null)}><X className="size-4" />Hapus</Button>}
      </div>
    </div>
  )
}
