/* Cota × Campanha — o lado investigativo. Lê o resultado SEGURO (sem CPF):
   empresas pagas pela cota parlamentar de um deputado que também receberam
   da campanha dele. Indício com fonte, NÃO é acusação.
   Clicar num deputado abre o detalhe: notas (data, valor, categoria, link),
   distribuição por mês e totais. */
(() => {
"use strict";
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const URL_DADOS = "dados/investigativo/cota_x_campanha.json";
const URL_DET = id => `dados/investigativo/det/${id}.json`;
const PASSO = 50;
const E = { todos: [], filtrados: [], limite: PASSO, ano: 2022 };

const semAcento = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const esc = s => (s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const brl = v => "R$ " + (v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = n => (n || 0).toLocaleString("pt-BR");
function brlCurto(v) {
  if (v >= 1e6) return "R$ " + (v / 1e6).toFixed(2).replace(".", ",") + " mi";
  if (v >= 1e3) return "R$ " + (v / 1e3).toFixed(0) + " mil";
  return "R$ " + (v || 0).toFixed(0);
}
function fmtCnpj(c) {
  c = String(c || "").padStart(14, "0");
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12, 14)}`;
}
const fotoLocal = id => `../quanto-custa-deputados/dados/fotos/${encodeURIComponent(id)}.jpg`;
const fotoCamara = id => `https://www.camara.leg.br/internet/deputado/bandep/${encodeURIComponent(id)}.jpg`;
// foto do site dos deputados (mesmo domínio); se faltar, tenta a Câmara; se faltar, some.
const imgFoto = (id, cls) => `<img class="${cls}" src="${fotoLocal(id)}" alt="" loading="lazy" `
  + `onerror="if(this.dataset.fb){this.classList.add('semfoto')}else{this.dataset.fb=1;this.src='${fotoCamara(id)}'}">`;
function dataBR(d) {
  if (!d) return "—";
  const p = d.split("-");
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : p[0];
}

async function carregar() {
  try { const r = await fetch(URL_DADOS, { cache: "no-cache" }); if (!r.ok) throw 0; return await r.json(); }
  catch { return null; }
}

function kpis(st) {
  const el = $("#kpis-cz"); if (!el) return;
  const linhas = [
    ["Deputados apontados", num(st.deputados_com_achado)],
    ["Empresas em comum", num(st.achados)],
    ["Cota envolvida", brlCurto(st.valor_cota_envolvido)],
    ["Deputados analisados", num(st.deputados_analisados)],
  ];
  el.innerHTML = linhas.map(([r, v]) =>
    `<div class="kpi"><span class="rot">${r}</span><span class="val">${v}</span></div>`).join("");
}

function citacao(dep, pt, uf, e, ano) {
  return `${e.emp} (CNPJ ${fmtCnpj(e.cnpj)}) recebeu ${brl(e.vc)} da cota parlamentar do deputado `
    + `${dep} (${pt}-${uf}) e ${brl(e.vk)} da campanha dele em ${ano}. `
    + `Indício a partir de dados oficiais (Câmara dos Deputados e TSE). Fonte: quantocustaum.com`;
}

function linha(a) {
  return `<tr>
    <td class="dep-cel">${imgFoto(a.id, "av")}<span class="dep-nome"><button class="lnk-dep" type="button" data-det-id="${esc(a.id)}">${esc(a.dep)}</button><small>${esc(a.pt)} · ${esc(a.uf)}</small></span></td>
    <td>${esc(a.emp)}<small>CNPJ ${fmtCnpj(a.cnpj)}</small></td>
    <td class="n">${brl(a.vc)}</td>
    <td class="n">${brl(a.vk)}</td>
    <td><button class="btn-copiar" type="button" data-t="${esc(citacao(a.dep, a.pt, a.uf, a, E.ano))}"
         title="Copiar citação com fonte, pronta para publicar"><span class="bc-ico" aria-hidden="true">&#10077;</span>Copiar citação</button></td>
  </tr>`;
}

function render() {
  const tab = $("#tab-cz"), vazio = $("#vazio-cz"), mais = $("#mais-cz");
  if (!tab) return;
  if (!E.filtrados.length) {
    tab.innerHTML = ""; vazio.hidden = false;
    vazio.textContent = "Nenhum achado para essa busca."; mais.hidden = true; return;
  }
  vazio.hidden = true;
  const arr = E.filtrados.slice(0, E.limite);
  tab.innerHTML = `<thead><tr><th>Deputado</th><th>Empresa</th>`
    + `<th class="n">Cota</th><th class="n">Campanha</th><th></th></tr></thead>`
    + `<tbody>${arr.map(linha).join("")}</tbody>`;
  mais.hidden = E.limite >= E.filtrados.length;
}

function filtrar(q) {
  q = semAcento(q.trim());
  E.filtrados = !q ? E.todos
    : E.todos.filter(a => semAcento(`${a.dep} ${a.pt} ${a.uf} ${a.emp} ${a.cnpj}`).includes(q));
  E.limite = PASSO; render();
}

/* ---------- detalhe (modal) ---------- */
function barrasMes(notas) {
  const m = {};
  for (const n of notas) { const ym = (n.d || "").slice(0, 7); if (ym.length === 7) m[ym] = (m[ym] || 0) + n.v; }
  const keys = Object.keys(m).sort();
  if (!keys.length) return "";
  const [y0, m0] = keys[0].split("-").map(Number);
  const [y1, m1] = keys[keys.length - 1].split("-").map(Number);
  const lista = []; let y = y0, mo = m0;
  while ((y < y1 || (y === y1 && mo <= m1)) && lista.length < 72) {
    const k = `${y}-${String(mo).padStart(2, "0")}`;
    lista.push([k, m[k] || 0]);
    mo++; if (mo > 12) { mo = 1; y++; }
  }
  const max = Math.max(...lista.map(x => x[1]), 1);
  const barras = lista.map(([k, v]) => {
    const h = Math.round(4 + (v / max) * 44);
    const [yy, mm] = k.split("-");
    return `<span class="mes-bar${v ? "" : " vazio"}" title="${mm}/${yy}: ${brl(v)}"><i style="height:${h}px"></i></span>`;
  }).join("");
  return `<div class="mes-bloco"><div class="mes-rot">distribuição por mês</div><div class="mes-chart">${barras}</div></div>`;
}

function blocoEmpresa(dep, pt, uf, e) {
  const notas = e.notas || [];
  const linhasNotas = notas.map(n =>
    `<tr><td>${dataBR(n.d)}</td><td>${esc(n.c)}</td><td class="n">${brl(n.v)}</td>`
    + `<td>${n.u ? `<a class="link-nota" href="${esc(n.u)}" target="_blank" rel="noopener">ver nota ↗</a>` : "—"}</td></tr>`).join("");
  return `<div class="det-emp">
    <div class="det-emp-top">
      <div><strong>${esc(e.emp)}</strong><small>CNPJ ${fmtCnpj(e.cnpj)}</small></div>
      <button class="btn-copiar" type="button" data-t="${esc(citacao(dep, pt, uf, e, E.ano))}" title="Copiar citação com fonte, pronta para publicar"><span class="bc-ico" aria-hidden="true">&#10077;</span>Copiar citação</button>
    </div>
    <div class="det-tot">
      <span class="t-cota">Cota <b>${brl(e.vc)}</b></span>
      <span class="t-camp">Campanha <b>${brl(e.vk)}</b></span>
      <span class="t-n">${num(notas.length)} nota(s) da cota</span>
    </div>
    ${barrasMes(notas)}
    ${notas.length ? `<div class="tabela-rolagem"><table class="ranking ranking-cz det-notas">
      <thead><tr><th>Data</th><th>Categoria</th><th class="n">Valor</th><th></th></tr></thead>
      <tbody>${linhasNotas}</tbody></table></div>` : ""}
  </div>`;
}

async function abrirDetalhe(id) {
  const ov = $("#modal-cz"), corpo = $("#modal-corpo");
  if (!ov || !corpo) return;
  corpo.innerHTML = `<p class="carregando">Carregando…</p>`;
  ov.hidden = false; document.body.classList.add("sem-rolagem");
  let d;
  try { const r = await fetch(URL_DET(id), { cache: "no-cache" }); if (!r.ok) throw 0; d = await r.json(); }
  catch { corpo.innerHTML = `<p class="carregando">Não foi possível carregar o detalhe.</p>`; return; }
  const empresas = (d.empresas || []).sort((a, b) => b.vc - a.vc);
  corpo.innerHTML = `
    <div class="det-head">
      <div class="det-id">
        ${imgFoto(id, "av-g")}
        <div><h3>${esc(d.dep)}</h3><small>${esc(d.pt)} · ${esc(d.uf)} · deputado federal</small></div>
      </div>
      <button class="det-fechar" type="button" aria-label="Fechar" data-fechar>✕</button>
    </div>
    <p class="det-aviso">Empresas pagas pela <b>cota</b> deste deputado que também receberam da <b>campanha</b> dele. Indício com fonte — <b>não é acusação</b>.</p>
    ${empresas.map(e => blocoEmpresa(d.dep, d.pt, d.uf, e)).join("")}`;
}

function fecharDetalhe() {
  const ov = $("#modal-cz"); if (!ov) return;
  ov.hidden = true; document.body.classList.remove("sem-rolagem");
}

function trocarView(ver) {
  $$(".pagina").forEach(p => p.classList.toggle("ativa", p.dataset.ver === ver));
  $$(".menu nav button[data-ver]").forEach(b =>
    b.setAttribute("aria-current", b.dataset.ver === ver ? "page" : "false"));
  window.scrollTo({ top: 0 });
}

async function main() {
  document.addEventListener("click", e => {
    const b = e.target.closest("button[data-ver]"); if (b) { trocarView(b.dataset.ver); return; }
    const dd = e.target.closest("[data-det-id]"); if (dd) { abrirDetalhe(dd.dataset.detId); return; }
    if (e.target.closest("[data-fechar]") || e.target.id === "modal-cz") { fecharDetalhe(); return; }
    const c = e.target.closest(".btn-copiar");
    if (c && navigator.clipboard) {
      navigator.clipboard.writeText(c.dataset.t);
      const o = c.innerHTML; c.classList.add("ok");
      c.innerHTML = '<span class="bc-ico" aria-hidden="true">&#10003;</span>Citação copiada!';
      setTimeout(() => { c.innerHTML = o; c.classList.remove("ok"); }, 1600);
    }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") fecharDetalhe(); });

  const d = await carregar();
  if (!d) {
    const v = $("#vazio-cz");
    if (v) { v.hidden = false; v.textContent = "Não foi possível carregar os dados agora."; }
    return;
  }
  E.ano = d.ano_campanha || 2022;
  E.todos = d.achados || [];
  E.filtrados = E.todos;
  kpis(d.stats || {});
  render();
  const q = $("#q-cz"); if (q) q.addEventListener("input", () => filtrar(q.value));
  const mais = $("#mais-cz"); if (mais) mais.addEventListener("click", () => { E.limite += PASSO; render(); });
}
document.addEventListener("DOMContentLoaded", main);
})();
