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

    // 1. Ambil data yang sudah kedaluwarsa
    const { data: expired, error: exErr } = await supabase
      .from('haki_submissions')
      .select('*')
      .lt('expires_at', now)
    if (exErr) throw exErr

    if (!expired || expired.length === 0) {
      return new Response(
        JSON.stringify({ ok: true, archived: 0, deleted: 0, files: 0, ran_at: now }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      )
    }

    let totalFiles = 0

    // 2. Arsipkan ke haki_archive, lalu hapus berkas & baris
    for (const item of expired) {
      // Arsip
      await supabase.from('haki_archive').insert([{
        kode: item.kode,
        nama_klien: item.nama_klien,
        judul_karya: item.judul_karya,
        tanggal_pengajuan: item.created_at,
        tanggal_selesai: item.updated_at,
        jumlah_pencipta: Array.isArray(item.pencipta) ? item.pencipta.length : 0
      }])

      // Kumpulkan file untuk dihapus
      const files: string[] = []
      const extractPath = (url: string | null) => {
        if (!url) return null
        const parts = url.split('/haki-files/')
        return parts.length > 1 ? decodeURIComponent(parts[1]) : null
      }

      const bk = extractPath(item.berkas_karya_url)
      if (bk) files.push(bk)
      const sp = extractPath(item.surat_pernyataan_url)
      if (sp) files.push(sp)
      const st = extractPath(item.sertifikat_url)
      if (st) files.push(st)

      if (Array.isArray(item.pencipta)) {
        item.pencipta.forEach((p: any) => {
          const ktp = extractPath(p.ktp_url)
          if (ktp) files.push(ktp)
        })
      }

      if (files.length > 0) {
        await supabase.storage.from('haki-files').remove(files)
        totalFiles += files.length
      }

      await supabase.from('haki_submissions').delete().eq('id', item.id)
    }

    return new Response(
      JSON.stringify({
        ok: true,
        archived: expired.length,
        deleted: expired.length,
        files: totalFiles,
        ran_at: now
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