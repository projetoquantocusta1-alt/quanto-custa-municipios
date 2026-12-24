/* "Todos os municípios": ranking nacional só da dívida.
   Busca o divida.json de cada estado (o robô de cada repositório publica o seu) e junta tudo numa lista só.
   Só a aba Dívida faz sentido aqui; as outras pedem para escolher um estado. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semAcento = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const num = v => v == null ? "—" : v.toLocaleString("pt-BR");
  const brl = v => v == null || isNaN(v) ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const curto = v => {
    if (v == null || isNaN(v)) return "—";
    const a = Math.abs(v), s = v < 0 ? "−" : "";
    if (a >= 1e9) return `${s}R$ ${(a / 1e9).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} bi`;
    if (a >= 1e6) return `${s}R$ ${(a / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
    if (a >= 1e3) return `${s}R$ ${(a / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`;
    return `${s}R$ ${a.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
  };

  const UF = { ac: "Acre", al: "Alagoas", ap: "Amapá", am: "Amazonas", ba: "Bahia", ce: "Ceará", go: "Goiás", ma: "Maranhão", mt: "Mato Grosso", ms: "Mato Grosso do Sul", pa: "Pará", pb: "Paraíba", pe: "Pernambuco", pi: "Piauí", rn: "Rio Grande do Norte", ro: "Rondônia", rr: "Roraima", se: "Sergipe", sp: "São Paulo", to: "Tocantins", mg: "Minas Gerais", rs: "Rio Grande do Sul", pr: "Paraná", es: "Espírito Santo", rj: "Rio de Janeiro", sc: "Santa Catarina" };
  const caminho = u => u === "ce" ? "dados/divida.json" : `../quanto-custa-municipios-${u}/dados/divida.json`;

  const E = { ano: null, lim: 25, ord: ["dcl", -1], mun: [] };

  function kpis(itens) {
    $("#d-kpis").innerHTML = itens.map(([rot, val, obs]) => `<div class="kpi"><div class="rot">${esc(rot)}</div><div class="val num">${val}</div>${obs ? `<div class="obs">${esc(obs)}</div>` : ""}</div>`).join("");
  }

  async function carregar() {
    const res = await Promise.all(Object.keys(UF).map(async u => {
      try {
        const r = await fetch(caminho(u), { cache: "no-store" });
        if (!r.ok) return [];
        const d = await r.json();
        return (d.municipios || []).map(m => ({ ...m, uf: u }));
      } catch (e) { return []; }
    }));
    E.mun = res.flat();
    // anos disponíveis = união de todos os por_ano (ou do ano único, nos dados antigos)
    const anos = new Set();
    E.mun.forEach(m => { if (m.por_ano) Object.keys(m.por_ano).forEach(a => anos.add(a)); else if (m.ano) anos.add(String(m.ano)); });
    const lista = Array.from(anos).sort().reverse();
    if (!lista.length) { semDados(); return; }
    E.ano = lista[0];
    $("#f-ano").innerHTML = lista.map(a => `<option value="${a}">${a}</option>`).join("");
    $("#f-ano").value = E.ano;
    render();
  }

  function semDados() {
    $("#d-kpis").innerHTML = "";
    $("#d-tab").innerHTML = `<tbody><tr><td class="vazio">A dívida dos municípios ainda está sendo coletada pelos robôs. Volte em algumas horas.</td></tr></tbody>`;
    $("#d-mais").hidden = true;
  }

  function linhaDoAno(m, ano) {
    const pa = (m.por_ano && m.por_ano[ano]) || (String(m.ano) === ano ? [m.dcl, m.pct_dcl, m.populacao, m.fechado ? 1 : 0] : null);
    if (!pa) return null;
    const dcl = pa[0], pct = pa[1], pop = pa[2];
    return { id: m.sim || m.ibge, uf: m.uf, nome: m.nome, dcl, pct_dcl: pct, populacao: pop, fechado: !!pa[3],
             porHab: pop && dcl != null ? dcl / pop : null,
             acima: (pct || 0) > 120, alerta: (pct || 0) > 108 && (pct || 0) <= 120 };
  }

  function render() {
    const ano = String(E.ano);
    const ms = E.mun.map(m => linhaDoAno(m, ano)).filter(Boolean);
    if (!ms.length) { semDados(); return; }
    const acima = ms.filter(r => r.acima).length, alerta = ms.filter(r => r.alerta).length;
    const somaDcl = ms.reduce((s, r) => s + (r.dcl > 0 ? r.dcl : 0), 0);
    const estados = new Set(ms.map(r => r.uf)).size;
    kpis([
      ["Dívida líquida somada", curto(somaDcl), `${num(ms.length)} prefeituras · ${estados} estados · ${ano}`],
      ["Acima do teto legal", String(acima), acima ? `passaram de 120% da receita em ${ano}` : `nenhuma em ${ano}`],
      ["Em alerta", String(alerta), "perto do teto (108% da receita ou mais)"],
    ]);
    const q = semAcento($("#d-busca") ? $("#d-busca").value : ""), [k, d] = E.ord;
    const L = ms.filter(r => !q || semAcento(r.nome).includes(q) || semAcento(UF[r.uf]).includes(q) || r.uf.includes(q))
      .slice().sort((a, b) => d * ((a[k] == null ? -1e18 : a[k]) - (b[k] == null ? -1e18 : b[k])) || a.nome.localeCompare(b.nome, "pt-BR"));
    const vis = L.slice(0, E.lim), n1 = n => n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    const selo = r => r.acima ? '<span class="dv-selo dv-acima">acima</span>' : r.alerta ? '<span class="dv-selo dv-alerta">alerta</span>' : '<span class="dv-selo dv-ok">ok</span>';
    const th = (k2, t, nu) => `<th class="${nu ? "num" : ""}" data-kd="${k2}" style="cursor:pointer">${t}${k === k2 ? (d < 0 ? " ▼" : " ▲") : ""}</th>`;
    $("#d-tab").innerHTML = `<thead><tr><th class="num">#</th>${th("nome", "Município")}<th>UF</th>${th("populacao", "População", 1)}${th("dcl", "Dívida líquida", 1)}${th("porHab", "Por habitante", 1)}${th("pct_dcl", "% da receita", 1)}<th>Situação (ano)</th></tr></thead><tbody>${
      vis.map((r, i) => `<tr><td class="num sub">${i + 1}</td><td><a class="link-dep" href="?uf=${r.uf}#municipio/${r.id}">${esc(r.nome)}</a></td><td class="sub">${r.uf.toUpperCase()}</td><td class="num">${r.populacao != null ? num(r.populacao) : "—"}</td><td class="num">${curto(r.dcl)}</td><td class="num">${r.porHab != null ? brl(r.porHab) : "—"}</td><td class="num">${r.pct_dcl != null ? n1(r.pct_dcl) + "%" : "—"}</td><td>${selo(r)} <span class="sub">${ano}${r.fechado ? "" : " parcial"}</span></td></tr>`).join("") || `<tr><td colspan="8" class="vazio">Nada encontrado.</td></tr>`}</tbody>`;
    $("#d-mais").hidden = L.length <= E.lim;
  }

  function montarPagina() {
    // cabeçalho e textos: nacional
    document.title = "Dívida das prefeituras do Brasil — Quanto Custa";
    const h = $('.pagina[data-pag="divida"] h2'); if (h) h.textContent = "Dívida das prefeituras — todos os estados com dados";
    const sub = $('.pagina[data-pag="divida"] .marca-sub, .marca-sub'); // não aplicável
    $$(".marca-sub, .topo-marca small").forEach(el => { el.textContent = "Prefeituras · Brasil"; });
    // filtros que não se aplicam ao ranking nacional somem
    $$(".segmentacoes label").forEach(l => { if (l.querySelector("#f-mun") || l.querySelector("#f-ipca")) l.hidden = true; });
    $("#aviso") && ($("#aviso").hidden = true);
    // menu: só a dívida; as outras abas pedem para escolher um estado
    $$('.menu nav button[data-pag]').forEach(b => { if (b.dataset.pag !== "divida") b.hidden = true; });
    $$(".pagina").forEach(p => p.classList.toggle("ativa", p.dataset.pag === "divida"));
    const btn = $('.menu nav button[data-pag="divida"]'); if (btn) btn.setAttribute("aria-current", "page");
    semDados();
  }

  // eventos
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-kd]");
    if (t) { const k = t.dataset.kd; E.ord = E.ord[0] === k ? [k, -E.ord[1]] : [k, k === "nome" ? 1 : -1]; E.lim = 25; render(); }
  });
  const fa = $("#f-ano"); if (fa) fa.onchange = e => { E.ano = e.target.value; E.lim = 25; render(); };
  const db = $("#d-busca"); if (db) db.oninput = () => { E.lim = 25; render(); };
  const dm = $("#d-mais"); if (dm) dm.onclick = () => { E.lim += 30; render(); };
  // selo de atualização
  const at = $("#atualizado"); if (at) at.textContent = "Dívida consolidada líquida (RGF, Anexo 2) de cada prefeitura, pelo SICONFI/Tesouro Nacional.";

  montarPagina();
  carregar();
})();
