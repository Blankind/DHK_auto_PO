import { fmt } from "./excel";

// Report PNG: satu baris per DN per item. Dibagi beberapa halaman agar tidak melewati batas ukuran canvas.
const COLS = [
  { h: "Cost Center", w: 200, v: (r) => r.cost_center || "-" },
  { h: "No. Dokumen", w: 250, v: (r) => r.dn },
  { h: "Customer", w: 220, v: (r) => r.customer },
  { h: "Nama Item", w: 340, v: (r) => r.item_name || r.item_code },
  { h: "Qty", w: 110, n: true, v: (r) => `${fmt(r.qty)} ${r.uom}` },
  { h: "Stok Toko", w: 130, n: true, v: (r) => (r.target_stock == null ? "-" : `${fmt(r.target_stock)} ${r.stock_uom}`) },
  { h: "Stok Gudang", w: 130, n: true, v: (r) => (r.source_stock == null ? "-" : `${fmt(r.source_stock)} ${r.stock_uom}`) },
];
const PAD = 10, LINE = 18, PER_PAGE = 80, M = 24, TOP = 100;
const font = (bold, size = 13) => `${bold ? "bold " : ""}${size}px Arial, sans-serif`;

// pecah teks agar muat di lebar kolom (kata yang terlalu panjang dipotong per karakter)
function wrap(ctx, text, max) {
  const lines = [];
  let cur = "";
  for (const word of String(text).split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(next).width <= max) { cur = next; continue; }
    if (cur) lines.push(cur);
    cur = "";
    for (const ch of word) {
      if (ctx.measureText(cur + ch).width > max) { lines.push(cur); cur = ""; }
      cur += ch;
    }
  }
  lines.push(cur);
  return lines;
}

function drawPage(rows, info, page, pages) {
  const width = COLS.reduce((a, c) => a + c.w, 0) + M * 2;
  const canvas = document.createElement("canvas");
  let ctx = canvas.getContext("2d");
  ctx.font = font(false);
  const body = rows.map((r) => {
    const cells = COLS.map((c) => wrap(ctx, c.v(r), c.w - PAD * 2));
    return { r, cells, h: Math.max(...cells.map((x) => x.length)) * LINE + 12 };
  });
  // kelompokkan baris berurutan per DN: nomor dokumen jadi 1 sel gabungan
  const groups = [];
  for (const b of body) {
    const g = groups[groups.length - 1];
    if (g && g[0].r.dn === b.r.dn) g.push(b);
    else groups.push([b]);
  }
  const height = TOP + 32 + body.reduce((a, b) => a + b.h, 0) + 44;
  const scale = 2; // tajam saat di-zoom
  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.textBaseline = "top";
  const box = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  const text = (t, x, y, { bold, size, color = "#1c2430", right } = {}) => {
    ctx.font = font(bold, size);
    ctx.fillStyle = color;
    ctx.textAlign = right ? "right" : "left";
    ctx.fillText(t, x, y);
  };

  box(0, 0, width, height, "#ffffff");
  text("Report Delivery Note & Stok Cabang", M, 20, { bold: true, size: 20 });
  text(`Toko: ${info.target}  |  Gudang: ${info.source || "-"}`, M, 52, { bold: true });
  text(`Data diambil: ${info.time}  |  ${info.dnCount} DN, ${info.rowCount} baris`, M, 72, { color: "#5b6676" });
  text(`Halaman ${page}/${pages}`, width - M, 20, { color: "#5b6676", right: true });

  const row = (y, cells, opt) => {
    let x = M;
    COLS.forEach((c, i) => {
      cells[i].forEach((t, j) => text(t, c.n ? x + c.w - PAD : x + PAD, y + 7 + j * LINE, { ...opt, right: c.n }));
      x += c.w;
    });
  };
  const line = (x, y) => box(x, y - 1, width - M - x, 1, "#c9d1dc");

  let y = TOP;
  box(M, y, width - M * 2, 32, "#e8eef7");
  row(y, COLS.map((c) => [c.h]), { bold: true });
  y += 32;
  line(M, y);
  const first = COLS[0].w;
  const merged = first + COLS[1].w;
  // teks tebal di tengah sel gabungan (horizontal & vertikal)
  const center = (lines, x, w, top, h) => {
    ctx.font = font(true);
    ctx.fillStyle = "#1c2430";
    ctx.textAlign = "center";
    lines.forEach((t, j) => ctx.fillText(t, x + w / 2, top + (h - lines.length * LINE) / 2 + 2 + j * LINE));
  };
  groups.forEach((g, n) => {
    const top = y;
    const h = g.reduce((a, b) => a + b.h, 0);
    if (n % 2) box(M, top, width - M * 2, h, "#f5f6f8"); // warna selang-seling per DN
    g.forEach((b, i) => {
      row(y, [[], [], ...b.cells.slice(2)]);
      y += b.h;
      if (i < g.length - 1) line(M + merged, y);
    });
    center(g[0].cells[1], M + first, COLS[1].w, top, h);
    if (n < groups.length - 1) line(M + first, y);
  });
  // cost center: 1 sel gabungan untuk semua DN milik toko yang sama
  let ccTop = TOP + 32, ccY = ccTop;
  groups.forEach((g, n) => {
    ccY += g.reduce((a, b) => a + b.h, 0);
    const next = groups[n + 1];
    if (next && next[0].r.cost_center === g[0].r.cost_center) return;
    box(M, ccTop, first, ccY - ccTop, "#ffffff");
    center(g[0].cells[0], M, first, ccTop, ccY - ccTop);
    line(M, ccY);
    ccTop = ccY;
  });
  line(M, y);
  box(M + first, TOP, 1, y - TOP, "#c9d1dc");
  box(M + merged, TOP, 1, y - TOP, "#c9d1dc");
  text("Stok Toko & Stok Gudang = stok saat data diambil (belum dihitung qty mutasi). Item sama di beberapa DN menampilkan stok yang sama.", M, y + 16, { size: 12, color: "#5b6676" });
  return canvas;
}

export async function exportPng(rows, info) {
  // toko yang sama berkumpul; urutan DN di dalamnya tetap
  rows = [...rows].sort((a, b) => (a.cost_center || "").localeCompare(b.cost_center || ""));
  // 1 DN tidak dipotong antar halaman, kecuali barisnya sendiri melebihi 1 halaman
  const chunks = [[]];
  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (j < rows.length && rows[j].dn === rows[i].dn) j++;
    let page = chunks[chunks.length - 1];
    if (page.length && page.length + (j - i) > PER_PAGE) chunks.push((page = []));
    for (; i < j; i++) {
      if (page.length >= PER_PAGE) chunks.push((page = []));
      page.push(rows[i]);
    }
  }
  const pages = chunks.length;
  const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).replace(/\D/g, "").slice(0, 12);
  for (let i = 0; i < pages; i++) {
    const canvas = drawPage(chunks[i], { ...info, rowCount: rows.length }, i + 1, pages);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
    if (!blob) throw new Error("Gagal membuat PNG");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `report-dn-${stamp}${pages > 1 ? `-hal${i + 1}` : ""}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
}
