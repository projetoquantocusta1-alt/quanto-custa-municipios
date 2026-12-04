/* Fornecedores nacional (CE + SP). Junta, no navegador, os resumos compactos de cada estado
   (docs/dados/forn_empresas.json de cada repositório, mesmo domínio). Só empresas (PJ com CNPJ). */
(() => {
"use strict";
const $ = s => document.querySelector(s);
const FONTES = [
  { uf: "CE", url: "dados/forn_empresas.json" },
  { uf: "SP", url: "../quanto-custa-municipios-sp/dados/forn_empresas.json" },
];
const PASSO = 50;

const E = { empresas: [], filtradas: [], limite: PASSO, ufs: [], cidades: 0, atualizado: null };

/* ------- formatação ------- */
function semAcento(s) { return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
function brlMil(mil) {                       // valor em R$ mil -> texto curto
  const v = mil * 1000;
  if (v >= 1e9) return "R$ " + (v / 1e9).toFixed(2).replace(".", ",") + " bi";
  if (v >= 1e6) return "R$ " + (v / 1e6).toFixed(2).replace(".", ",") + " mi";
  if (v >= 1e3) return "R$ " + (v / 1e3).toFixed(0) + " mil";
  return "R$ " + v.toFixed(0);
}
function num(n) { return (n || 0).toLocaleString("pt-BR"); }
function esc(s) { return (s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function fmtCnpj(raiz) {                      // 8 dígitos -> XX.XXX.XXX/….
  const d = String(raiz || "").padStart(8, "0");
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/…`;
}

/* ------- carregar e juntar ------- */
async function carregar() {
  const porRaiz = new Map();
  const ufs = [], atualizados = [];
  let cidadesTotal = 0;
  for (const f of FONTES) {
    let d;
    try { const r = await fetch(f.url, { cache: "no-cache" }); if (!r.ok) throw 0; d = await r.json(); }
    catch { continue; }                      // estado ainda sem arquivo: ignora
    ufs.push(f.uf);
    if (d.atualizado) atualizados.push(d.atualizado);
    const cidadesUf = new Set();
    for (const e of d.empresas || []) {
      let x = porRaiz.get(e.d);
      if (!x) { x = { d: e.d, n: e.n || "", total: 0, nnotas: 0, cidades: [], anos: {} }; porRaiz.set(e.d, x); }
      if ((e.n || "").length > x.n.length) x.n = e.n;
      x.nnotas += e.nn || 0;
      if (e.anos) for (const [y, v] of Object.entries(e.anos)) x.anos[y] = (x.anos[y] || 0) + v;
      for (const [cidade, mil, nn] of e.c || []) {
        x.cidades.push({ cidade, uf: f.uf, mil, n: nn });
        x.total += mil;
        cidadesUf.add(cidade + "/" + f.uf);
      }
    }
    cidadesTotal += cidadesUf.size;
  }
  E.empresas = [...porRaiz.values()];
  for (const x of E.empresas) x.cidades.sort((a, b) => b.mil - a.mil);
  E.empresas.sort((a, b) => b.total - a.total);
  E.ufs = ufs;
  E.cidades = cidadesTotal;
  E.atualizado = atualizados.sort().slice(-1)[0] || null;
}

/* ------- render ------- */
function kpis() {
  const totalMil = E.empresas.reduce((s, e) => s + e.total, 0);
  const itens = [
    ["Total a fornecedores", brlMil(totalMil), `empresas, ${E.ufs.join(" e ")}`],
    ["Empresas", num(E.empresas.length), "com CNPJ, acima de R$ 100 mil"],
    ["Cidades", num(E.cidades), E.ufs.join(" e ")],
    ["Estados", num(E.ufs.length), "com dados nota a nota"],
  ];
  $("#kpis").innerHTML = itens.map(([r, v, s]) =>
    `<div class="kpi"><span class="rot">${r}</span><span class="val">${v}</span><small>${esc(s)}</small></div>`).join("");
}

function linhaEmpresa(e, i) {
  const estados = [...new Set(e.cidades.map(c => c.uf))];
  const ondeRot = e.cidades.length === 1
    ? `${esc(e.cidades[0].cidade)} <span class="uf-tag uf-${e.cidades[0].uf}">${e.cidades[0].uf}</span>`
    : `${e.cidades.length} cidades · ${estados.join(" e ")}`;
  return `<tr class="emp" data-i="${i}" aria-expanded="false">
      <td class="num">${i + 1}</td>
      <td><span class="seta">▸</span> <span class="emp-nome">${esc(e.n || "(sem nome)")}</span><br><span class="emp-doc">CNPJ ${fmtCnpj(e.d)}</span></td>
      <td>${ondeRot}</td>
      <td class="num">${brlMil(e.total)}</td>
    </tr>`;
}

function render() {
  const L = E.filtradas.slice(0, E.limite);
  if (!L.length) {
    $("#tab").innerHTML = "";
    $("#vazio").hidden = false;
    $("#vazio").textContent = E.empresas.length
      ? "Nenhuma empresa encontrada com esse nome ou CNPJ."
      : "Não foi possível carregar os dados agora. Tente recarregar a página.";
    $("#mais").hidden = true;
    return;
  }
  $("#vazio").hidden = true;
  $("#tab").innerHTML =
    `<thead><tr><th class="num">#</th><th>Empresa</th><th>Onde recebeu</th><th class="num">Total recebido</th></tr></thead>
     <tbody>${L.map((e, k) => linhaEmpresa(e, E.filtradas.indexOf(e))).join("")}</tbody>`;
  $("#mais").hidden = E.filtradas.length <= E.limite;
}

// detalhe (maiores notas) carregado sob demanda, fatiado pelos 2 primeiros dígitos do CNPJ
const CACHE = new Map();
async function fatia(pref) {
  if (CACHE.has(pref)) return CACHE.get(pref);
  const p = (async () => {
    try { const r = await fetch(`dados/forn_det/${pref}.json`, { cache: "no-cache" }); if (!r.ok) throw 0; return await r.json(); }
    catch { return {}; }
  })();
  CACHE.set(pref, p);
  return p;
}

function graficoAnos(anos) {
  const ys = Object.keys(anos).sort();
  if (ys.length < 2) return "";
  const max = Math.max(...ys.map(y => anos[y])) || 1;
  const barras = ys.map(y => {
    const h = Math.max(3, Math.round(100 * anos[y] / max));
    return `<div class="ano-col"><div class="ano-barra" style="height:${h}%" title="${y}: ${brlMil(anos[y])}"></div><span class="ano-rot">${y.slice(2)}</span></div>`;
  }).join("");
  return `<div class="bloco"><h4>Por ano <small>empenhado · Ceará</small></h4><div class="ano-graf">${barras}</div></div>`;
}

function notasHTML(lista) {
  if (!lista || !lista.length)
    return `<p class="sem-notas">As notas uma a uma só estão disponíveis no Ceará (TCE-SP não publica cada nota).</p>`;
  return lista.map(([mil, data, cidade, orgao, hist]) =>
    `<div class="nota">
       <div class="nota-topo"><span class="nota-val">${brlMil(mil)}</span>
         <span class="nota-meta">${data ? data.split("-").reverse().join("/") : ""} · ${esc(cidade)}</span></div>
       <div class="nota-org">${esc(orgao || "")}</div>
       ${hist ? `<div class="nota-hist">${esc(hist)}…</div>` : ""}
     </div>`).join("");
}

async function expandir(tr) {
  const i = +tr.dataset.i, e = E.filtradas[i];
  if (!e) return;
  const aberto = tr.getAttribute("aria-expanded") === "true";
  document.querySelectorAll('#tab .det').forEach(x => x.remove());
  document.querySelectorAll('#tab .emp[aria-expanded="true"]').forEach(x => x.setAttribute("aria-expanded", "false"));
  if (aberto) return;
  tr.setAttribute("aria-expanded", "true");
  const estados = [...new Set(e.cidades.map(c => c.uf))];
  const cidadesHTML = e.cidades.map(c =>
    `<div class="cid-linha"><span class="cid-nome">${esc(c.cidade)} <span class="uf-tag uf-${c.uf}">${c.uf}</span></span>
       <span class="cid-val">${brlMil(c.mil)} <small>· ${num(c.n)} notas</small></span></div>`).join("");
  const tr2 = document.createElement("tr");
  tr2.className = "det";
  tr2.innerHTML = `<td></td><td colspan="3"><div class="det-cx">
      <div class="det-stats"><b>${brlMil(e.total)}</b> no total · ${num(e.nnotas)} notas · ${e.cidades.length} ${e.cidades.length === 1 ? "cidade" : "cidades"} · ${estados.join(" e ")}</div>
      ${graficoAnos(e.anos || {})}
      <div class="bloco"><h4>Maiores notas</h4><div class="notas-area" id="na-${e.d}">carregando…</div></div>
      <div class="bloco"><h4>Onde recebeu <small>soma de todos os anos</small></h4>${cidadesHTML}</div>
    </div></td>`;
  tr.after(tr2);
  // carrega as maiores notas da fatia correspondente
  const mapa = await fatia(e.d.slice(0, 2));
  const area = document.getElementById("na-" + e.d);
  if (area) area.innerHTML = notasHTML(mapa[e.d]);
}

function buscar() {
  const q = semAcento($("#q").value.trim());
  const digitos = q.replace(/\D/g, "");
  if (!q) { E.filtradas = E.empresas; $("#lista-titulo").textContent = "Maiores fornecedores"; }
  else {
    E.filtradas = E.empresas.filter(e =>
      semAcento(e.n).includes(q) || (digitos.length >= 3 && e.d.includes(digitos)));
    $("#lista-titulo").textContent = `Resultados (${num(E.filtradas.length)})`;
  }
  E.limite = PASSO;
  render();
}

/* ------- início ------- */
async function iniciar() {
  await carregar();
  if (!E.empresas.length) { render(); return; }
  kpis();
  E.filtradas = E.empresas;
  render();
  const quando = E.atualizado ? E.atualizado.split("-").reverse().join("/") : "";
  $("#atualizado").textContent = quando ? "Atualizado em " + quando : "";
  $("#rodape-fonte").innerHTML =
    `Fontes: <b>TCE-CE</b> (Ceará, nota a nota) e <b>TCE-SP</b> (São Paulo, empenhos). Valores somando todos os anos desde 2017, sem correção pela inflação. Só empresas com CNPJ e total acima de R$ 100 mil. ${quando ? "Atualizado em " + quando + "." : ""}`;
  const spCidades = E.empresas.length ? E.cidades : 0;
  const ag = $("#ag-cidades"); if (ag) ag.textContent = "as cidades já prontas";
}

/* eventos */
$("#q").addEventListener("input", buscar);
$("#tab").addEventListener("click", e => { const tr = e.target.closest(".emp"); if (tr) expandir(tr); });
$("#mais").addEventListener("click", () => { E.limite += PASSO; render(); });
const abrir = $("#abrir-menu"), menu = $("#menu"), veu = $("#veu");
if (abrir) abrir.addEventListener("click", () => { menu.classList.add("aberto"); veu.hidden = false; });
if (veu) veu.addEventListener("click", () => { menu.classList.remove("aberto"); veu.hidden = true; });

iniciar();
})();
