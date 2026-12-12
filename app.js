"use strict";
/* Grup Bilet Asistanı — tüm işlemler tarayıcıda yapılır, veri hiçbir sunucuya gönderilmez. */

const VARSAYILAN_MESAJ =
  "Merhaba,\n\n{mac} maçı için bilet talebiniz alınmıştır.\n" +
  "Biletlerin tanımlanabilmesi için Passo hesabınızda yeterli bakiye bulunması gerekmektedir. " +
  "Ayrıca e-bilet geçerlilik sürenizin maç gününü kapsadığını kontrol ediniz.\n\nTeşekkürler";
const KOLONLAR = [
  ["ad", "Ad Soyad"], ["araci", "Aracı"], ["tc", "TC"], ["tel", "Telefon"],
  ["mail", "E-posta"], ["uye", "Üye No"], ["not", "Not"],
];
const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- depolama
const depo = {
  al(k, v) { try { const x = localStorage.getItem("gba_" + k); return x === null ? v : JSON.parse(x); } catch { return v; } },
  koy(k, v) { localStorage.setItem("gba_" + k, JSON.stringify(v)); },
  sil(k) { localStorage.removeItem("gba_" + k); },
};
const ayar = Object.assign({ mac: "", dernek: "", imza: "", kulup: "", mesaj: VARSAYILAN_MESAJ, hedef: "app" }, depo.al("ayar", {}));
let kisiler = depo.al("kisiler", []);
let gonderildi = new Set(depo.al("gonderildi", []));
const ayarKaydet = () => depo.koy("ayar", ayar);
let otoZaman;
const listeKaydet = () => {
  depo.koy("kisiler", kisiler); depo.koy("gonderildi", [...gonderildi]);
  const el = document.getElementById("oto-kayit");
  if (el) { el.textContent = "✓ Kaydedildi " + new Date().toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }); clearTimeout(otoZaman); otoZaman = setTimeout(() => (el.textContent = "✓ Değişiklikler bu tarayıcıya otomatik kaydedilir."), 4000); }
};

// ---------------------------------------------------------------- yardımcılar
const trKucuk = (s) => String(s ?? "").replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase("tr-TR");
const trBuyuk = (s) => String(s ?? "").toLocaleUpperCase("tr-TR");
const rakam = (s) => String(s ?? "").replace(/\D/g, "");
const bosluk = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const ilkHarfBuyuk = (s) => s ? trBuyuk(s[0]) + trKucuk(s.slice(1)) : "";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function telefonNorm(p) {
  let d = rakam(p);
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("5")) d = "90" + d;
  else if (d.length === 11 && d.startsWith("05")) d = "9" + d;
  return d;
}
function telefonGuzel(d) {
  if (d.startsWith("90") && d.length === 12) { const x = d.slice(2); return `0${x.slice(0, 3)} ${x.slice(3, 6)} ${x.slice(6, 8)} ${x.slice(8)}`; }
  return d ? "+" + d : "";
}
function tcGecerli(t) {
  t = rakam(t);
  if (t.length !== 11 || t[0] === "0") return false;
  const d = [...t].map(Number);
  const tek = d[0] + d[2] + d[4] + d[6] + d[8], cift = d[1] + d[3] + d[5] + d[7];
  if (d[9] !== (((tek * 7 - cift) % 10) + 10) % 10) return false;
  return d[10] === d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
}
function isimAyir(ham) {
  const s = bosluk(ham);
  const i = s.indexOf("(");
  if (i < 0) return [s, ""];
  return [bosluk(s.slice(0, i)), bosluk(s.slice(i + 1).replace(/\)/g, ""))];
}
function adSoyadAyir(adSoyad) {
  const p = bosluk(adSoyad).split(" ").filter(Boolean);
  return p.length > 1 ? [p.slice(0, -1).join(" "), p[p.length - 1]] : [p[0] || "", ""];
}
function kolonBul(cols, anahtarlar, haric = []) {
  for (const a of anahtarlar) for (const c of cols) {
    const k = trKucuk(c);
    if (k.includes(a) && !haric.some((h) => k.includes(h))) return c;
  }
  return null;
}

// ---------------------------------------------------------------- okuma
function csvParse(metin) {
  metin = metin.replace(/^﻿/, "");
  const satirlar = []; let satir = [], alan = "", tirnak = false;
  for (let i = 0; i < metin.length; i++) {
    const c = metin[i];
    if (tirnak) {
      if (c === '"') { if (metin[i + 1] === '"') { alan += '"'; i++; } else tirnak = false; }
      else alan += c;
    } else if (c === '"') tirnak = true;
    else if (c === "," || c === ";") {
      // ; ayraçlı Türkçe Excel CSV'lerini de destekle (başlık satırına göre karar)
      if (c === ";" && !csvParse.noktaliVirgul) { alan += c; continue; }
      if (c === "," && csvParse.noktaliVirgul) { alan += c; continue; }
      satir.push(alan); alan = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && metin[i + 1] === "\n") i++;
      satir.push(alan); satirlar.push(satir); satir = []; alan = "";
    } else alan += c;
  }
  if (alan !== "" || satir.length) { satir.push(alan); satirlar.push(satir); }
  return satirlar;
}
function csvOku(metin) {
  const ilkSatir = metin.split(/\r?\n/, 1)[0];
  csvParse.noktaliVirgul = (ilkSatir.match(/;/g) || []).length > (ilkSatir.match(/,/g) || []).length;
  return csvParse(metin);
}
function hucreMetni(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (v instanceof Date) return v.toLocaleString("tr-TR");
    if (v.richText) return v.richText.map((r) => r.text).join("");
    if ("result" in v) return hucreMetni(v.result);
    if ("text" in v) return hucreMetni(v.text);
    return "";
  }
  return String(v);
}
async function xlsxOku(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets.find((w) => w.actualRowCount > 0) || wb.worksheets[0];
  const satirlar = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const s = [];
    for (let c = 1; c <= ws.columnCount; c++) s.push(hucreMetni(row.getCell(c).value));
    satirlar.push(s);
  });
  return satirlar;
}

function tabloHazirla(satirlar) {
  satirlar = satirlar.filter((s) => s.some((h) => bosluk(h)));
  if (!satirlar.length) throw new Error("Tablo boş.");
  const cols = satirlar[0].map(bosluk);
  const cAd = kolonBul(cols, ["ad soyad", "adı soyadı", "ad-soyad", "isim"]) ?? kolonBul(cols, ["ad"], ["adres", "zaman"]);
  const cTc = kolonBul(cols, ["kimlik", "tc", "t.c"]);
  const cTel = kolonBul(cols, ["telefon", "gsm", "cep", "tel"]);
  const cMail = kolonBul(cols, ["e-posta", "eposta", "mail"]);
  const cUye = kolonBul(cols, ["üye"]);
  const cAraci = kolonBul(cols, ["aracı", "araci"]);
  const cNot = kolonBul(cols, ["not"], ["numara", "no."]);
  const cDahil = kolonBul(cols, ["dahil"]);
  if (cAd === null) throw new Error("Ad Soyad sütunu bulunamadı. Sütun başlıkları: " + cols.join(", "));
  const ix = (c) => (c === null ? -1 : cols.indexOf(c));
  const [iAd, iTc, iTel, iMail, iUye, iAraci, iNot, iDahil] = [cAd, cTc, cTel, cMail, cUye, cAraci, cNot, cDahil].map(ix);
  const al = (s, i) => (i < 0 ? "" : bosluk(s[i]));
  const sonuc = [];
  for (const s of satirlar.slice(1)) {
    let [ad, araci] = isimAyir(al(s, iAd));
    if (iAraci >= 0 && al(s, iAraci)) araci = al(s, iAraci);
    if (!ad) continue;
    const tcHam = al(s, iTc);
    const m = tcHam.replace(/ /g, "").match(/\d{11}/);
    const tc = m ? m[0] : rakam(tcHam);
    const tcNot = m && tcHam.replace(/ /g, "") !== tc ? tcHam.replace(tc, "").replace(/^[\s()\-]+|[\s()\-]+$/g, "") : "";
    const not = [al(s, iNot), tcNot].filter(Boolean).join(" · ");
    const dahil = iDahil < 0 || !/^(hayır|hayir|false|0|x)$/i.test(al(s, iDahil));
    sonuc.push({ dahil, ad, araci, tc, tel: telefonGuzel(telefonNorm(al(s, iTel))), mail: al(s, iMail), uye: al(s, iUye), not });
  }
  return sonuc;
}

function sheetCsvUrl(link) {
  const m = link.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!m) return null;
  const g = link.match(/gid=(\d+)/);
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${g ? "&gid=" + g[1] : ""}`;
}

function listeYukle(yeni, kaynak) {
  kisiler = yeni; gonderildi = new Set(); listeKaydet(); hepsiniCiz();
  kutu("#liste-mesaj", "tamam", `${yeni.length} kişi yüklendi (${kaynak}).`);
}
function kutu(sec, tur, metin) {
  $(sec).innerHTML = metin ? `<div class="${tur === "hata" ? "hata-kutu" : "tamam-kutu"}">${esc(metin)}</div>` : "";
}

// ---------------------------------------------------------------- 1. Liste
const aktifler = () => kisiler.filter((k) => k.dahil && bosluk(k.ad));

function listeCiz() {
  $("#tablo thead").innerHTML = "<tr><th>#</th><th>Dahil</th>" + KOLONLAR.map(([, b]) => `<th>${b}</th>`).join("") + "<th></th></tr>";
  const tb = $("#tablo tbody");
  tb.innerHTML = "";
  kisiler.forEach((k, i) => {
    const tr = document.createElement("tr");
    if (!k.dahil) tr.className = "haric";
    tr.innerHTML = `<td class="no">${i + 1}</td><td class="dahil"><label class="dahil-et"><input type="checkbox" data-i="${i}" data-k="dahil" ${k.dahil ? "checked" : ""}><span>Dahil</span></label></td>` +
      KOLONLAR.map(([key, baslik]) => `<td class="${key}" data-etiket="${baslik}"><input data-i="${i}" data-k="${key}" value="${esc(k[key])}"${key === "tc" ? ' inputmode="numeric"' : key === "tel" ? ' inputmode="tel"' : key === "mail" ? ' inputmode="email"' : ""}></td>`).join("") +
      `<td class="islem"><button class="sil" data-sil="${i}" title="Satırı sil">✕<span> Sil</span></button></td>`;
    tb.appendChild(tr);
  });
  isaretleHatalar();
}
function isaretleHatalar() {
  document.querySelectorAll("#tablo tbody tr").forEach((tr, i) => {
    const k = kisiler[i];
    tr.querySelector("td.tc").classList.toggle("hata", k.dahil && !tcGecerli(k.tc));
    tr.querySelector("td.tel").classList.toggle("hata", k.dahil && !telefonNorm(k.tel));
  });
}
function kontrolCiz() {
  const a = aktifler();
  const sorunlar = [];
  for (const k of a) {
    if (!tcGecerli(k.tc)) sorunlar.push(`<b>${esc(k.ad)}</b>: TC numarası geçersiz görünüyor (${esc(k.tc) || "boş"})`);
    if (!telefonNorm(k.tel)) sorunlar.push(`<b>${esc(k.ad)}</b>: telefon yok`);
  }
  const tcler = {};
  for (const k of a) if (rakam(k.tc)) (tcler[rakam(k.tc)] ||= []).push(k.ad);
  for (const [tc, adlar] of Object.entries(tcler)) if (adlar.length > 1) sorunlar.push(`Aynı TC birden fazla kez: <b>${adlar.map(esc).join(", ")}</b> (${tc})`);
  $("#m-kisi").textContent = a.length;
  $("#m-tel").textContent = new Set(a.map((k) => telefonNorm(k.tel)).filter(Boolean)).size;
  $("#m-uyari").textContent = sorunlar.length;
  $("#m-uyari").parentElement.classList.toggle("var", sorunlar.length > 0);
  $("#r-liste").textContent = sorunlar.length || "";
  $("#uyarilar").innerHTML = sorunlar.length ? `<div class="uyari-kutu"><b>${sorunlar.length} uyarı</b><ul>${sorunlar.map((s) => `<li>${s}</li>`).join("")}</ul></div>` : "";
}

$("#tablo").addEventListener("input", (e) => {
  const t = e.target, i = +t.dataset.i, k = t.dataset.k;
  if (k === undefined || !kisiler[i]) return;
  kisiler[i][k] = t.type === "checkbox" ? t.checked : t.value;
  if (k === "dahil") t.closest("tr").classList.toggle("haric", !t.checked);
  listeKaydet(); isaretleHatalar(); kontrolCiz(); waCiz(); excelOnizle(); mailOlustur(false);
});
$("#tablo").addEventListener("click", (e) => {
  const i = e.target.dataset.sil;
  if (i === undefined) return;
  if (!confirm(`“${kisiler[i].ad || "Bu satır"}” listeden silinsin mi?`)) return;
  kisiler.splice(+i, 1); listeKaydet(); hepsiniCiz();
});
$("#satir-ekle").onclick = () => {
  kisiler.push({ dahil: true, ad: "", araci: "", tc: "", tel: "", mail: "", uye: "", not: "" });
  listeKaydet(); listeCiz(); kontrolCiz();
  const son = document.querySelectorAll('#tablo td.ad input'); son[son.length - 1]?.focus();
};
$("#link-yukle").onclick = async () => {
  const url = sheetCsvUrl($("#link").value);
  if (!url) return kutu("#liste-mesaj", "hata", "Geçerli bir Google Sheets linki değil.");
  kutu("#liste-mesaj", "tamam", "Yükleniyor…");
  try {
    const r = await fetch(url, { credentials: "omit" });
    const metin = await r.text();
    if (!r.ok || /^\s*<(!doctype|html)/i.test(metin)) throw new Error("erişim yok");
    listeYukle(tabloHazirla(csvOku(metin)), "Google Sheets");
  } catch (e) {
    kutu("#liste-mesaj", "hata", "Tablo okunamadı. Tablo herkese açık değilse ya Paylaş → “Bağlantıya sahip olan herkes görüntüleyebilir” yapın, ya da Dosya → İndir → .xlsx ile indirip sağdaki alandan yükleyin." + (e.message && e.message !== "erişim yok" && e.message !== "Failed to fetch" ? ` (${e.message})` : ""));
  }
};
$("#dosya").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const satirlar = f.name.toLowerCase().endsWith(".csv") ? csvOku(await f.text()) : await xlsxOku(await f.arrayBuffer());
    listeYukle(tabloHazirla(satirlar), f.name);
  } catch (err) {
    kutu("#liste-mesaj", "hata", "Dosya okunamadı: " + err.message);
  }
  e.target.value = "";
};

// ---------------------------------------------------------------- kayıtlı listeler
const kayitlariAl = () => depo.al("kayitlar", {});
function kayitlarCiz() {
  const k = kayitlariAl();
  const adlar = Object.keys(k).sort((a, b) => (k[b].tarih || "").localeCompare(k[a].tarih || ""));
  $("#kayitlar").innerHTML = adlar.length ? adlar.map((ad) =>
    `<li><span class="ad">${esc(ad)}<small>${k[ad].kisiler.length} kişi · ${new Date(k[ad].tarih).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}</small></span>` +
    `<button class="ikincil" data-ac="${esc(ad)}">Aç</button><button class="sil" data-kayit-sil="${esc(ad)}" title="Kaydı sil">✕</button></li>`).join("")
    : '<li class="bos">Henüz kayıtlı liste yok.</li>';
}
$("#kayit-kaydet").onclick = () => {
  const ad = bosluk($("#kayit-adi").value) || ayar.mac || new Date().toLocaleDateString("tr-TR");
  if (!kisiler.length) return kutu("#kayit-mesaj", "hata", "Kaydedilecek liste boş.");
  const k = kayitlariAl();
  if (k[ad] && !confirm(`“${ad}” adında bir kayıt var. Üzerine yazılsın mı?`)) return;
  k[ad] = { kisiler: JSON.parse(JSON.stringify(kisiler)), gonderildi: [...gonderildi], mac: ayar.mac, tarih: new Date().toISOString() };
  try { depo.koy("kayitlar", k); } catch { return kutu("#kayit-mesaj", "hata", "Tarayıcı hafızası doldu; eski kayıtlardan bazılarını silin."); }
  $("#kayit-adi").value = ad;
  kayitlarCiz(); kutu("#kayit-mesaj", "tamam", `“${ad}” kaydedildi (${kisiler.length} kişi).`);
};
$("#kayitlar").addEventListener("click", (e) => {
  const k = kayitlariAl();
  const ac = e.target.dataset.ac, sil = e.target.dataset.kayitSil;
  if (ac !== undefined && k[ac]) {
    if (kisiler.length && !confirm(`Ekrandaki liste kapatılıp “${ac}” açılsın mı? (Ekrandakini saklamak istiyorsanız önce kaydedin.)`)) return;
    kisiler = k[ac].kisiler; gonderildi = new Set(k[ac].gonderildi || []);
    if (k[ac].mac) { ayar.mac = k[ac].mac; $("#a-mac").value = ayar.mac; ayarKaydet(); }
    $("#kayit-adi").value = ac;
    listeKaydet(); hepsiniCiz(); kutu("#kayit-mesaj", "tamam", `“${ac}” açıldı (${kisiler.length} kişi).`);
  } else if (sil !== undefined && k[sil]) {
    if (!confirm(`“${sil}” kaydı silinsin mi? Bu geri alınamaz.`)) return;
    delete k[sil]; depo.koy("kayitlar", k); kayitlarCiz(); kutu("#kayit-mesaj", "", "");
  }
});
$("#kayit-indir").onclick = async () => {
  if (!kisiler.length) return kutu("#kayit-mesaj", "hata", "İndirilecek liste boş.");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Liste");
  ws.columns = [
    { header: "Dahil", key: "dahil", width: 8 }, { header: "Ad Soyad", key: "ad", width: 26 }, { header: "Aracı", key: "araci", width: 20 },
    { header: "TC", key: "tc", width: 14, style: { numFmt: "@" } }, { header: "Telefon", key: "tel", width: 16, style: { numFmt: "@" } },
    { header: "E-posta", key: "mail", width: 24 }, { header: "Üye No", key: "uye", width: 10 }, { header: "Not", key: "not", width: 40 },
  ];
  kisiler.forEach((k) => ws.addRow({ ...k, dahil: k.dahil ? "Evet" : "Hayır" }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  const ad = (bosluk($("#kayit-adi").value) || ayar.mac || "liste").replace(/[\\/:*?"<>|]/g, "-");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `Bilet Listesi - ${ad}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  kutu("#kayit-mesaj", "tamam", `İndirildi: ${a.download}`);
};

// ---------------------------------------------------------------- 2. WhatsApp
function waGruplar() {
  const g = new Map();
  for (const k of aktifler()) {
    const t = telefonNorm(k.tel);
    if (!t) continue;
    if (!g.has(t)) g.set(t, []);
    g.get(t).push(k);
  }
  return g;
}
function waCiz() {
  const g = waGruplar();
  const tb = $("#wa-tablo tbody");
  tb.innerHTML = "";
  $("#wa-bos").classList.toggle("gizli", g.size > 0);
  $("#wa-tablo").closest(".tablo-kutu").classList.toggle("gizli", g.size === 0);
  for (const [tel, ks] of g) {
    const ilk = ks[0];
    const hitap = ilkHarfBuyuk(((ks.length > 1 && ilk.araci) ? ilk.araci : ilk.ad).split(" ")[0]);
    const metin = ayar.mesaj.replaceAll("{ad}", hitap).replaceAll("{mac}", ayar.mac || "");
    const q = encodeURIComponent(metin);
    const url = ayar.hedef === "web" ? `https://web.whatsapp.com/send?phone=${tel}&text=${q}` : `whatsapp://send?phone=${tel}&text=${q}`;
    const tr = document.createElement("tr");
    const g2 = gonderildi.has(tel);
    if (g2) tr.className = "gonderildi";
    tr.innerHTML = `<td class="isaret"><label class="dahil-et"><input type="checkbox" data-tel="${tel}" ${g2 ? "checked" : ""}><span>Gönderildi</span></label></td>` +
      `<td class="kisiler">${ks.map((k) => esc(k.ad)).join(", ")}</td><td class="numara">${telefonGuzel(tel)}</td>` +
      `<td class="gonder"><a href="${esc(url)}" data-tel="${tel}" target="${ayar.hedef === "web" ? "wa" : "_self"}" rel="noopener">Gönder ↗</a></td>`;
    tb.appendChild(tr);
  }
  ilerleme(g);
}
function ilerleme(g = waGruplar()) {
  const n = [...g.keys()].filter((t) => gonderildi.has(t)).length;
  $("#ilerleme-cubuk").style.width = g.size ? (100 * n / g.size) + "%" : "0";
  $("#ilerleme-yazi").textContent = `${n} / ${g.size} gönderildi`;
  $("#r-wa").textContent = g.size - n || "";
}
function isaretle(tel, durum) {
  durum ? gonderildi.add(tel) : gonderildi.delete(tel);
  listeKaydet();
  document.querySelectorAll(`#wa-tablo input[data-tel="${tel}"]`).forEach((c) => { c.checked = durum; c.closest("tr").classList.toggle("gonderildi", durum); });
  ilerleme();
}
$("#wa-tablo").addEventListener("change", (e) => { if (e.target.dataset.tel) isaretle(e.target.dataset.tel, e.target.checked); });
$("#wa-tablo").addEventListener("click", (e) => { const a = e.target.closest("a[data-tel]"); if (a) isaretle(a.dataset.tel, true); });
$("#mesaj").addEventListener("input", (e) => { ayar.mesaj = e.target.value; ayarKaydet(); waCiz(); });
document.querySelectorAll('input[name="hedef"]').forEach((r) => r.addEventListener("change", (e) => { ayar.hedef = e.target.value; ayarKaydet(); waCiz(); }));

// ---------------------------------------------------------------- 3. Grup Excel
let yuklenenSablon = null; // ArrayBuffer
async function sablonAl() {
  if (yuklenenSablon) return yuklenenSablon;
  const kayitli = depo.al("sablon", null);
  if (kayitli) return Uint8Array.from(atob(kayitli), (c) => c.charCodeAt(0)).buffer;
  const r = await fetch("sablon.xlsx");
  if (!r.ok) throw new Error("Şablon bulunamadı. Kulübün Excel şablonunu yükleyin.");
  return r.arrayBuffer();
}
function sablonDurum() {
  $("#sablon-durum").innerHTML = yuklenenSablon ? 'Yüklenen şablon kullanılıyor. <button class="ikincil" id="sablon-varsayilan">Bu şablonu varsayılan yap</button>'
    : depo.al("sablon", null) ? 'Bu tarayıcıda kaydettiğiniz şablon kullanılıyor. <button class="ikincil" id="sablon-sifirla">Standart şablona dön</button>'
    : "Standart kulüp şablonu (GRUP BİLET TALEP DETAYLARI) kullanılıyor.";
}
$("#sablon-durum").addEventListener("click", (e) => {
  if (e.target.id === "sablon-varsayilan") {
    let s = ""; new Uint8Array(yuklenenSablon).forEach((b) => (s += String.fromCharCode(b)));
    try { depo.koy("sablon", btoa(s)); yuklenenSablon = null; } catch { alert("Şablon çok büyük, kaydedilemedi."); }
  } else if (e.target.id === "sablon-sifirla") depo.sil("sablon");
  sablonDurum();
});
$("#sablon").onchange = async (e) => { const f = e.target.files[0]; yuklenenSablon = f ? await f.arrayBuffer() : null; sablonDurum(); };

function baslikEslestir(ws) {
  for (let r = 1; r <= 15; r++) {
    const row = ws.getRow(r), degerler = {};
    row.eachCell({ includeEmpty: false }, (c, col) => { const v = trBuyuk(bosluk(hucreMetni(c.value))); if (v) degerler[col] = v; });
    if (!Object.values(degerler).some((v) => v.includes("SOYAD"))) continue;
    const h = {};
    for (const [col, v] of Object.entries(degerler)) {
      const c = +col;
      if (v.includes("SOYAD") && v.startsWith("AD")) h.adsoyad = c;
      else if (v.includes("SOYAD")) h.soyad = c;
      else if (["AD", "ADI", "İSİM"].includes(v) || (v.startsWith("AD") && !v.includes("ADRES"))) h.ad = c;
      else if (v.includes("KİMLİK") || v.includes("T.C") || v === "TC") h.tc = c;
      else if (v.includes("UYRUK")) h.uyruk = c;
      else if (v.includes("TELEFON") || v.includes("GSM")) h.tel = c;
      else if (v.includes("MAİL") || v.includes("MAIL") || v.includes("POSTA")) h.mail = c;
      else if (v.includes("ÜYE")) h.uye = c;
    }
    return [r, h];
  }
  throw new Error("Şablonda başlık satırı (AD / SOYAD) bulunamadı.");
}
function excelSatirlari() {
  const buyuk = $("#buyuk").checked, telYaz = $("#tel-yaz").checked, uyruk = $("#uyruk").value.trim();
  const f = buyuk ? trBuyuk : (s) => s;
  return aktifler().map((k) => {
    const [ad, soyad] = adSoyadAyir(k.ad);
    return { adsoyad: f(bosluk(k.ad)), ad: f(ad), soyad: f(soyad), tc: rakam(k.tc), not: bosluk(k.not), uyruk,
      tel: telYaz ? telefonGuzel(telefonNorm(k.tel)) : "", mail: bosluk(k.mail), uye: bosluk(k.uye) };
  });
}
async function excelDoldur() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await sablonAl());
  const ws = wb.worksheets[0];
  const [bas, h] = baslikEslestir(ws);
  const kolonlar = Object.values(h);
  const ilk = Math.min(...kolonlar);
  const siraKolonu = ilk > 1 ? ilk - 1 : null;
  for (let r = bas + 1; r <= ws.rowCount; r++) for (const c of kolonlar) { ws.getCell(r, c).value = null; }
  excelSatirlari().forEach((s, i) => {
    const r = bas + 1 + i;
    const yaz = (anahtar, deger, metin) => {
      if (!(anahtar in h) || !deger) return null;
      const c = ws.getCell(r, h[anahtar]); c.value = deger; if (metin) c.numFmt = "@"; return c;
    };
    yaz("adsoyad", s.adsoyad); yaz("ad", s.ad); yaz("soyad", s.soyad);
    const tc = yaz("tc", s.tc, true);
    if (tc && s.not) tc.note = s.not;
    yaz("uyruk", s.uyruk); yaz("tel", s.tel, true); yaz("mail", s.mail); yaz("uye", s.uye);
    if (siraKolonu) { const c = ws.getCell(r, siraKolonu); if (c.value === null || c.value === "") c.value = i + 1; }
  });
  return wb.xlsx.writeBuffer();
}
function dosyaAdi() { return `GRUP BİLET TALEP - ${(ayar.mac || "liste").replace(/[\\/:*?"<>|]/g, "-")}.xlsx`; }
$("#excel-indir").onclick = async () => {
  if (!aktifler().length) return kutu("#excel-mesaj", "hata", "Liste boş. Önce “Liste” sekmesinden başvuruları yükleyin.");
  try {
    const buf = await excelDoldur();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = dosyaAdi();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    kutu("#excel-mesaj", "tamam", `İndirildi: ${a.download} (${aktifler().length} kişi)`);
  } catch (e) {
    kutu("#excel-mesaj", "hata", "Excel hazırlanamadı: " + e.message);
  }
};
function excelOnizle() {
  const telYaz = $("#tel-yaz").checked;
  const inp = (i, alan, v, ek = "") => `<input data-i="${i}" data-alan="${alan}" value="${esc(v)}"${ek}>`;
  $("#onizleme tbody").innerHTML = excelSatirlari().map((s, i) =>
    `<tr><td class="no">${i + 1}</td><td data-etiket="Ad">${inp(i, "ad", s.ad)}</td><td data-etiket="Soyad">${inp(i, "soyad", s.soyad)}</td>` +
    `<td data-etiket="T.C. Kimlik No">${inp(i, "tc", s.tc, ` inputmode="numeric" title="${esc(s.not)}"`)}${s.not ? ' <small class="not-isaret">not</small>' : ""}</td><td data-etiket="Uyruk" class="duz">${esc(s.uyruk)}</td>` +
    `<td data-etiket="Telefon"${telYaz ? "" : ' class="bos-hucre"'}>${telYaz ? inp(i, "tel", s.tel, ' inputmode="tel"') : ""}</td><td data-etiket="Mail">${inp(i, "mail", s.mail, ' inputmode="email"')}</td><td data-etiket="Üye No">${inp(i, "uye", s.uye)}</td></tr>`).join("");
}
$("#onizleme").addEventListener("change", (e) => {
  const t = e.target, i = +t.dataset.i, alan = t.dataset.alan;
  const k = aktifler()[i];
  if (!k || !alan) return;
  if (alan === "ad" || alan === "soyad") {
    const [ad, soyad] = adSoyadAyir(k.ad);
    const yeni = alan === "ad" ? [t.value, soyad] : [ad, t.value];
    k.ad = bosluk(yeni.join(" "));
  } else k[alan] = t.value;
  listeKaydet(); listeCiz(); kontrolCiz(); waCiz(); excelOnizle(); mailOlustur(false);
});
["#buyuk", "#tel-yaz", "#uyruk"].forEach((s) => $(s).addEventListener("input", excelOnizle));
$("#tel-yaz").addEventListener("change", excelOnizle);

// ---------------------------------------------------------------- 4. Mail
let mailElleDegisti = false;
function mailOlustur(zorla) {
  if (mailElleDegisti && !zorla) return mailLinkleri();
  const a = aktifler();
  const notlar = a.filter((k) => bosluk(k.not)).map((k) => `- ${k.ad}: ${bosluk(k.not)}`);
  $("#konu").value = [ayar.mac ? `${ayar.mac} Maçı Grup Bilet Talebi` : "Grup Bilet Talebi", ayar.dernek].filter(Boolean).join(" – ");
  $("#govde").value =
    "Sayın Yetkili,\n\n" +
    `${ayar.dernek || "[Dernek Adı]"} olarak, ${ayar.mac || "[maç]"} karşılaşması için ${a.length} kişilik grup bilet talebimizi iletiyoruz.\n\n` +
    "Talep listemiz ekteki Excel dosyasında yer almaktadır. Listede ad-soyad, T.C. kimlik numarası ve uyruk bilgileri bulunmaktadır.\n\n" +
    (notlar.length ? "Ek notlar:\n" + notlar.join("\n") + "\n\n" : "") +
    "Talebimizin değerlendirilmesini rica eder, ilginiz için teşekkür ederiz.\n\n" +
    `Saygılarımızla,\n${ayar.imza || "[Ad Soyad]"}\n${ayar.dernek || "[Dernek Adı]"}`;
  mailElleDegisti = false;
  mailLinkleri();
}
function mailLinkleri() {
  const to = ayar.kulup, su = encodeURIComponent($("#konu").value), body = encodeURIComponent($("#govde").value);
  $("#gmail").href = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${su}&body=${body}`;
  $("#mailto").href = `mailto:${encodeURIComponent(to)}?subject=${su}&body=${body}`;
  $("#mail-uyari").classList.toggle("gizli", !!to);
}
["#konu", "#govde"].forEach((s) => $(s).addEventListener("input", () => { mailElleDegisti = true; mailLinkleri(); }));
$("#mail-yenile").onclick = () => mailOlustur(true);

// ---------------------------------------------------------------- ayarlar, sekmeler, başlangıç
for (const [id, k] of [["#a-mac", "mac"], ["#a-dernek", "dernek"], ["#a-imza", "imza"], ["#a-kulup", "kulup"]]) {
  $(id).value = ayar[k];
  $(id).addEventListener("input", (e) => { ayar[k] = e.target.value.trim(); ayarKaydet(); waCiz(); mailOlustur(false); });
}
$("#mesaj").value = ayar.mesaj;
document.querySelector(`input[name="hedef"][value="${ayar.hedef}"]`).checked = true;
$("#temizle").onclick = () => {
  if (!confirm("Bu tarayıcıdaki liste ve “gönderildi” işaretleri silinsin mi? (Ayarlar ve mesaj metni kalır.)")) return;
  kisiler = []; gonderildi = new Set(); depo.sil("kisiler"); depo.sil("gonderildi"); hepsiniCiz(); kutu("#liste-mesaj", "", "");
};
document.querySelectorAll(".sekme").forEach((b) => b.onclick = () => {
  document.querySelectorAll(".sekme").forEach((x) => x.classList.toggle("aktif", x === b));
  document.querySelectorAll(".sayfa").forEach((s) => s.classList.toggle("gizli", s.id !== "s-" + b.dataset.s));
  if (mobil.matches) scrollTo({ top: 0, behavior: "smooth" });
});
function hepsiniCiz() { listeCiz(); kontrolCiz(); waCiz(); excelOnizle(); mailOlustur(false); }
function ayarOzet() { $("#ayar-ozet").textContent = ayar.mac ? "· " + ayar.mac : ""; }
document.querySelectorAll("#ayar-detay input").forEach((i) => i.addEventListener("input", ayarOzet));
ayarOzet();
const mobil = matchMedia("(max-width: 820px)");
$("#ayar-detay").open = !(mobil.matches && ayar.mac);
mobil.addEventListener("change", (e) => { if (!e.matches) $("#ayar-detay").open = true; });
sablonDurum();
kayitlarCiz();
hepsiniCiz();
