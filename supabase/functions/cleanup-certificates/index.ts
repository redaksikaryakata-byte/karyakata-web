import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const BUCKET = 'certificate-assets'

// Ambil nama file dari URL storage. Mengembalikan null jika URL bukan milik bucket ini
// (misalnya link Google Drive), supaya tidak salah hapus.
function storagePathFromUrl(url: string | null): string | null {
  if (!url) return null
  const marker = `/${BUCKET}/`
  const idx = url.indexOf(marker)
  if (idx === -1) return null
  const path = url.slice(idx + marker.length).split('?')[0]
  return path ? decodeURIComponent(path) : null
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const now = new Date().toISOString()

    const { data: expiredBatches, error: batchErr } = await supabase
      .from('certificate_batches')
      .select('id, cover_url, qr_url, ebook_url')
      .lt('expires_at', now)
    if (batchErr) throw batchErr

    const { data: expiredAuthors, error: authorErr } = await supabase
      .from('certificate_authors')
      .select('id')
      .lt('expires_at', now)
    if (authorErr) throw authorErr

    const filesToRemove: string[] = []
    for (const b of expiredBatches || []) {
      for (const url of [b.cover_url, b.qr_url, b.ebook_url]) {
        const path = storagePathFromUrl(url)
        if (path) filesToRemove.push(path)
      }
    }
    if (filesToRemove.length > 0) {
      const { error: rmErr } = await supabase.storage.from(BUCKET).remove(filesToRemove)
      if (rmErr) throw rmErr
    }

    if ((expiredAuthors || []).length > 0) {
      const { error: delAuthorErr } = await supabase
        .from('certificate_authors')
        .delete()
        .lt('expires_at', now)
      if (delAuthorErr) throw delAuthorErr
    }

    const { count: deletedBatches, error: delBatchErr } = await supabase
      .from('certificate_batches')
      .delete({ count: 'exact' })
      .lt('expires_at', now)
    if (delBatchErr) throw delBatchErr

    return new Response(
      JSON.stringify({
        ok: true,
        deleted_batches: deletedBatches || 0,
        deleted_authors: (expiredAuthors || []).length,
        deleted_files: filesToRemove.length,
        ran_at: now,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: String(err) }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    )
  }
})