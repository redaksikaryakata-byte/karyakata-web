import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const now = new Date().toISOString()

    const { data: expiredBatches } = await supabase
      .from('certificate_batches')
      .select('id, cover_url, qr_url')
      .lt('expires_at', now)

    const { data: expiredAuthors } = await supabase
      .from('certificate_authors')
      .select('id')
      .lt('expires_at', now)

    const filesToRemove: string[] = []
    for (const b of expiredBatches || []) {
      for (const url of [b.cover_url, b.qr_url]) {
        if (url) {
          const path = url.split('/certificate-assets/').pop()
          if (path) filesToRemove.push(decodeURIComponent(path))
        }
      }
    }
    if (filesToRemove.length > 0) {
      await supabase.storage.from('certificate-assets').remove(filesToRemove)
    }

    if ((expiredAuthors || []).length > 0) {
      await supabase.from('certificate_authors').delete().lt('expires_at', now)
    }

    const { count: deletedBatches } = await supabase
      .from('certificate_batches')
      .delete({ count: 'exact' })
      .lt('expires_at', now)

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