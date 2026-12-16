// ========================================
// CERTIFICATE RENDER — dipakai bersama oleh
// admin/admin-sertifikat.html dan unduh-sertifikat.html
//
// Kanvas 1240 x 1754 px (diukur dari desain Canva).
// x = geser ke kanan, y = geser ke bawah.
// Untuk menggeser elemen, ubah angkanya sedikit (5 - 10 px).
// ========================================

const CERT_SCRIPT_SRC = document.currentScript ? document.currentScript.src : window.location.href;
const TEMPLATE_URL = new URL('../img/template-sertifikat.png', CERT_SCRIPT_SRC).href;

const LAYOUT = {
    canvasWidth: 1240,
    canvasHeight: 1754,
    nomorSurat:  { x: 113, y: 412, size: 34, weight: '600', color: '#7a6b6e', align: 'left', maxWidth: 680 },
    namaPenulis: { x: 118, y: 594, size: 60, minSize: 36, weight: '800', color: '#7a6b6e', align: 'left', maxWidth: 670 },
    cover:       { x: 805, y: 113, w: 369, h: 495, radius: 34, borderWidth: 6, borderColor: '#85707a' },
    paragraf:    { x: 113, y: 699, size: 32, minSize: 22, weight: '600', color: '#7a6b6e', maxWidth: 700, lineHeightRatio: 1.53, maxBottom: 1020 },
    tanggalKota: { x: 113, y: 1069, size: 32, weight: '800', color: '#7a6b6e', align: 'left' },
    qr:          { x: 830, y: 679, w: 327, h: 344 },
    qrcbnLabel:  { x: 990, y: 1073, size: 36, weight: '800', color: '#7a6b6e', align: 'center' },
    qrcbnNilai:  { x: 990, y: 1128, size: 32, weight: '800', color: '#7a6b6e', align: 'center' }
};

function formatDateID(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Gambar disimpan sementara supaya pembuatan ZIP banyak penulis lebih cepat
const _certImageCache = new Map();
function loadImage(src) {
    if (!_certImageCache.has(src)) {
        const p = new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Gagal memuat gambar: ' + src));
            img.src = src;
        });
        p.catch(() => _certImageCache.delete(src));
        _certImageCache.set(src, p);
    }
    return _certImageCache.get(src);
}

// Memecah teks menjadi baris-baris sesuai lebar maksimum
function wrapLines(ctx, text, maxWidth) {
    const words = String(text).split(' ');
    const lines = [];
    let line = '';
    for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width > maxWidth && line) {
            lines.push(line);
            line = w;
        } else {
            line = test;
        }
    }
    if (line) lines.push(line);
    return lines;
}

function roundedRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

async function renderCertificateCanvas(data) {
    // Pastikan font sudah siap sebelum menggambar
    await Promise.all([
        document.fonts.load('600 32px Inter'),
        document.fonts.load('800 32px Inter')
    ]);

    const templateImg = await loadImage(TEMPLATE_URL);
    const coverImg = data.coverUrl ? await loadImage(data.coverUrl) : null;
    const qrImg = data.qrUrl ? await loadImage(data.qrUrl) : null;

    const canvas = document.createElement('canvas');
    canvas.width = LAYOUT.canvasWidth;
    canvas.height = LAYOUT.canvasHeight;
    const ctx = canvas.getContext('2d');

    ctx.drawImage(templateImg, 0, 0, canvas.width, canvas.height);

    // ---- Cover buku (dipotong mengikuti kotak, sudut membulat, ada bingkai)
    if (coverImg) {
        const { x, y, w, h, radius, borderWidth, borderColor } = LAYOUT.cover;
        ctx.save();
        roundedRectPath(ctx, x, y, w, h, radius);
        ctx.clip();
        const imgRatio = coverImg.width / coverImg.height;
        const boxRatio = w / h;
        let dw, dh, dx, dy;
        if (imgRatio > boxRatio) { dh = h; dw = h * imgRatio; dx = x - (dw - w) / 2; dy = y; }
        else { dw = w; dh = w / imgRatio; dx = x; dy = y - (dh - h) / 2; }
        ctx.drawImage(coverImg, dx, dy, dw, dh);
        ctx.restore();

        ctx.save();
        roundedRectPath(ctx, x + borderWidth / 2, y + borderWidth / 2, w - borderWidth, h - borderWidth, radius);
        ctx.lineWidth = borderWidth;
        ctx.strokeStyle = borderColor;
        ctx.stroke();
        ctx.restore();
    }

    // ---- QR / barcode (dipasang utuh, tidak terpotong)
    if (qrImg) {
        const { x, y, w, h } = LAYOUT.qr;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, w, h);
        const s = Math.min(w / qrImg.width, h / qrImg.height);
        const dw = qrImg.width * s;
        const dh = qrImg.height * s;
        ctx.drawImage(qrImg, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    }

    // ---- Teks satu baris
    function drawText(cfg, text) {
        ctx.font = `${cfg.weight} ${cfg.size}px Inter, Arial, sans-serif`;
        ctx.fillStyle = cfg.color;
        ctx.textAlign = cfg.align;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(text, cfg.x, cfg.y, cfg.maxWidth);
    }

    // ---- Nama penulis: otomatis mengecil jika terlalu panjang
    function drawFitText(cfg, text) {
        let size = cfg.size;
        ctx.textAlign = cfg.align;
        ctx.fillStyle = cfg.color;
        ctx.textBaseline = 'alphabetic';
        while (size > cfg.minSize) {
            ctx.font = `${cfg.weight} ${size}px Inter, Arial, sans-serif`;
            if (ctx.measureText(text).width <= cfg.maxWidth) break;
            size -= 2;
        }
        ctx.font = `${cfg.weight} ${size}px Inter, Arial, sans-serif`;
        ctx.fillText(text, cfg.x, cfg.y, cfg.maxWidth);
    }

    // Buang awalan "NO:" jika admin ikut mengetiknya di form
    const nomorBersih = String(data.nomorSurat).replace(/^\s*no\s*[:.]\s*/i, '');
    drawText(LAYOUT.nomorSurat, `NO: ${nomorBersih}`);
    drawFitText(LAYOUT.namaPenulis, data.namaPenulis.toUpperCase());

    // ---- Paragraf (otomatis mengecil jika judul sangat panjang)
    const P = LAYOUT.paragraf;
    const paras = [
        `sebagai penulis pada buku yang berjudul “${data.judulBuku}” dengan nomor buku:`,
        `${data.qrcbnIsbn} yang diterbitkan oleh CV KARYAKATA PUBLISHING tahun ${data.tahunTerbit}.`
    ];
    let size = P.size;
    let lines = [];
    while (true) {
        ctx.font = `${P.weight} ${size}px Inter, Arial, sans-serif`;
        lines = paras.flatMap(t => wrapLines(ctx, t, P.maxWidth));
        const lastY = P.y + (lines.length - 1) * size * P.lineHeightRatio;
        if (lastY <= P.maxBottom || size <= P.minSize) break;
        size -= 1;
    }
    ctx.fillStyle = P.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    lines.forEach((ln, i) => ctx.fillText(ln, P.x, P.y + i * size * P.lineHeightRatio));

    drawText(LAYOUT.tanggalKota, `Gorontalo, ${data.tanggalKeluar}`);
    drawText(LAYOUT.qrcbnLabel, 'QRCBN');
    drawText(LAYOUT.qrcbnNilai, data.qrcbnIsbn);

    return canvas;
}

async function canvasToPdfBlob(canvas) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'px', format: [canvas.width, canvas.height] });
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, canvas.width, canvas.height);
    return pdf.output('blob');
}

// ---- Helper tingkat tinggi (dipakai halaman admin & halaman publik) ----

function safeFileName(text) {
    return String(text).replace(/[\\/:*?"<>|]+/g, '').trim().replace(/\s+/g, '_');
}

// Mengubah data baris batch (b) + baris penulis (a) menjadi data untuk render
function makeCertificateData(b, a) {
    return {
        nomorSurat: b.nomor_surat,
        namaPenulis: a.nama_lengkap,
        judulBuku: b.judul_buku,
        qrcbnIsbn: b.qrcbn_isbn,
        tahunTerbit: new Date(b.tanggal_terbit).getFullYear(),
        tanggalKeluar: formatDateID(b.tanggal_terbit),
        coverUrl: b.cover_url,
        qrUrl: b.qr_url
    };
}

async function downloadCertificatePdf(b, a) {
    const canvas = await renderCertificateCanvas(makeCertificateData(b, a));
    const blob = await canvasToPdfBlob(canvas);
    saveAs(blob, `Sertifikat-${safeFileName(a.nama_lengkap)}.pdf`);
}

async function downloadCertificateZip(b, authors, onProgress) {
    const zip = new JSZip();
    const used = new Set();
    for (let i = 0; i < authors.length; i++) {
        const a = authors[i];
        if (onProgress) onProgress(i + 1, authors.length);
        const canvas = await renderCertificateCanvas(makeCertificateData(b, a));
        const blob = await canvasToPdfBlob(canvas);
        let name = `Sertifikat-${safeFileName(a.nama_lengkap)}`;
        if (used.has(name)) name += `_${safeFileName(a.kode_unik || i + 1)}`;
        used.add(name);
        zip.file(`${name}.pdf`, blob);
    }
    const content = await zip.generateAsync({ type: 'blob' });
    saveAs(content, `Sertifikat-${safeFileName(b.judul_buku)}.zip`);
}