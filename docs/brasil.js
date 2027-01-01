/* Página inicial dos municípios: o Brasil inteiro, com busca de cidade, mapa, maiores gastos e evolução.
   Dados prontos no portal (robo/cidades.py): municipios.json (resumo) e cidades.json (uma linha por cidade). */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const num = (v, d = 0) => v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const brl = v => v == null ? "—" : (v < 0 ? "−" : "") + "R$ " + num(Math.abs(Math.round(v)));
  const curto = v => {
    if (v == null) return "—";
    for (const [lim, um, mais, d] of [[1e12, "trilhão", "trilhões", 2], [1e9, "bilhão", "bilhões", 1], [1e6, "milhão", "milhões", 1]])
      if (Math.abs(v) >= lim) { const x = v / lim; return `R$ ${x.toLocaleString("pt-BR", { maximumFractionDigits: d })} ${Math.abs(x) < 2 ? um : mais}`; }
    return brl(v);
  };
  const mediana = v => { if (!v.length) return null; const s = v.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const PORTES = [["p1", "até 10 mil moradores", 0, 1e4], ["p2", "de 10 mil a 50 mil", 1e4, 5e4], ["p3", "de 50 mil a 100 mil", 5e4, 1e5], ["p4", "de 100 mil a 500 mil", 1e5, 5e5], ["p5", "mais de 500 mil", 5e5, Infinity]];
  const porte = c => PORTES.find(p => c.pop >= p[2] && c.pop < p[3]);
  // as quatro medidas: [nome, valor da cidade, formato, chave no resumo do estado, explicação]
  const MED = {
    camara_hab: ["Câmara, por habitante", c => c.camara && c.pop ? c.camara / c.pop : null, brl, "camara_hab", "tudo o que a câmara municipal gastou no ano, dividido pelos moradores"],
    camara_ver: ["Câmara, por vereador", c => c.camara && c.vereadores ? c.camara / c.vereadores : null, curto, "camara_ver", "tudo o que a câmara gastou no ano, dividido pelos vereadores (inclui servidores, assessores e o prédio; não é o salário)"],
    total_hab: ["Prefeitura e câmara, por habitante", c => c.total && c.pop ? c.total / c.pop : null, brl, "total_hab", "todo o gasto do município no ano (saúde, educação, obras, pessoal…), dividido pelos moradores. Gasto maior não é sinal de problema: pode ser mais serviço"],
    divida_pct: ["Dívida, em % da receita", c => c.divida_pct, v => num(v, 1) + "%", null, "o que a prefeitura deve, menos o que tem em caixa, comparado com a receita de um ano. O limite da lei é 120%"],
    nota: ["Nota das contas", c => c.nota, v => num(v) + " de 100", "nota", "se a prefeitura entrega as contas no prazo e se os números fecham. Não mede se o gasto foi bom ou honesto"],
  };
  let B = null, C = null, pedido = null, op = -1, lista = [], ordem = ["med", -1];
  const ficha = c => `?uf=${c.uf.toLowerCase()}&ano=${B ? B.ano : ""}#municipio/${encodeURIComponent(c.id)}`;
  const json = async u => { const r = await fetch(u, { cache: "no-cache" }); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); };
  function cidades() {
    return pedido || (pedido = json("../dados/cidades.json").then(d => {
      C = d.cidades.map(l => { const o = {}; d.colunas.forEach((k, i) => (o[k] = l[i])); o.q = norm(o.nome); return o; });
      return C;
    }).catch(e => { pedido = null; throw e; }));
  }
  const falhou = el => { el.innerHTML = `<p class="sub">A lista de cidades não abriu agora. Confira a internet e tente de novo, ou <a href="/cidades/">veja as cidades por estado</a>.</p>`; };

  /* ------------------------------------------------------------ busca */
  const campo = $("#br-q"), caixa = $("#br-lista");
  const fechar = () => { caixa.hidden = true; campo.setAttribute("aria-expanded", "false"); campo.removeAttribute("aria-activedescendant"); op = -1; };
  async function buscar() {
    const bruto = norm(campo.value);
    if (bruto.length < 2) return fechar();
    try { await cidades(); } catch (e) { caixa.hidden = false; return falhou(caixa); }
    if (norm(campo.value) !== bruto) return;                     // a pessoa continuou digitando
    // "santa rita pb" ou "santa rita paraiba": a última parte pode ser o estado
    const ufs = Object.entries(B?.estados || {}).map(([u, e]) => [u, norm(e.nome)]);
    let q = bruto, soUf = null;
    for (const [u, n] of ufs) for (const fim of [" " + u.toLowerCase(), " " + n]) if (bruto.endsWith(fim) && bruto.length > fim.length + 1) { q = bruto.slice(0, -fim.length).trim(); soUf = u; }
    const acha = (t, uf) => { const X = C.filter(c => !uf || c.uf === uf), ini = X.filter(c => (" " + c.q).includes(" " + t)); return ini.length || t.length < 4 ? ini : X.filter(c => c.q.includes(t)); };
    let L = acha(q, soUf);
    if (!L.length || soUf) L = [...new Set([...acha(bruto), ...L])];
    L.sort((a, b) => (b.q === q) - (a.q === q) || b.q.startsWith(q) - a.q.startsWith(q) || b.pop - a.pop);
    const est = ufs.filter(([u, n]) => n.startsWith(bruto) || u.toLowerCase() === bruto).map(([u]) => ({ estado: u }));
    lista = [...est, ...L.slice(0, 9)]; op = -1;
    caixa.innerHTML = lista.length ? lista.map((c, i) => `<button type="button" role="option" id="br-o${i}" aria-selected="false" data-i="${i}">` + (c.estado
      ? `<b>${esc(B.estados[c.estado].nome)}</b><span>ver as ${num(B.estados[c.estado].cidades)} cidades do estado</span>`
      : `<b>${esc(c.nome)} <i>${c.uf}</i></b><span>${num(c.pop)} moradores</span>`) + `</button>`).join("") + (L.length > 9 ? `<p class="sub">e mais ${num(L.length - 9)}: continue digitando</p>` : "")
      : `<p class="sub">Nenhuma cidade com esse nome. Confira a escrita.</p>`;
    if (/^(brasilia|distrito|df$)/.test(bruto)) caixa.insertAdjacentHTML("beforeend", `<p class="sub">Brasília não aparece porque o Distrito Federal não tem prefeitura nem câmara municipal.</p>`);
    caixa.hidden = false; campo.setAttribute("aria-expanded", "true");
  }
  function escolher(i) {
    const c = lista[i]; if (!c) return;
    fechar();
    if (c.estado) { location.href = "?uf=" + c.estado.toLowerCase(); return; }
    campo.value = `${c.nome} (${c.uf})`; abrir(c);
  }
  campo.addEventListener("focus", () => { cidades().catch(() => {}); if (campo.value) campo.select(); });
  campo.addEventListener("input", buscar);
  campo.addEventListener("keydown", e => {
    if (e.key === "Escape") return fechar();
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || caixa.hidden || !lista.length) return;
    e.preventDefault(); op = (op + (e.key === "ArrowDown" ? 1 : -1) + lista.length) % lista.length;
    $$("#br-lista button").forEach((b, i) => { b.setAttribute("aria-selected", String(i === op)); if (i === op) b.scrollIntoView({ block: "nearest" }); });
    campo.setAttribute("aria-activedescendant", "br-o" + op);
  });
  $("#br-form").addEventListener("submit", async e => { e.preventDefault(); if (caixa.hidden) await buscar(); escolher(Math.max(0, op)); });
  caixa.addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) escolher(+b.dataset.i); });
  document.addEventListener("click", e => { if (!e.target.closest("#br-form")) fechar(); });

  /* ------------------------------------------------------------ resumo da cidade escolhida */
  function comparar(c, k) {
    const [rot, f, fmt] = MED[k], v = f(c), p = porte(c);
    if (v == null) return "";
    const grupo = C.filter(x => porte(x) === p).map(f).filter(x => x != null), estado = C.filter(x => x.uf === c.uf).map(f).filter(x => x != null), br = C.map(f).filter(x => x != null);
    const L = [[c.nome, v, 1], [`Cidades ${p[1]}`, mediana(grupo)], [`${B.estados[c.uf].nome} (estado)`, mediana(estado)], ["Brasil", mediana(br)]], mx = Math.max(...L.map(x => x[1]));
    const pos = grupo.filter(x => x > v).length + 1;
    return `<div class="br-comp"><h3>${rot}</h3>${L.map(([n, x, eu]) => `<div class="br-barra${eu ? " eu" : ""}"><span>${esc(n)}</span><i><u style="width:${Math.max(1, 100 * x / mx).toFixed(1)}%"></u></i><b>${fmt(x)}</b></div>`).join("")}
      <p class="sub">${pos === 1 ? "É a que mais gasta" : `É a ${num(pos)}ª que mais gasta`} por habitante entre as ${num(grupo.length)} cidades ${p[1]}.</p></div>`;
  }
  function abrir(c) {
    const el = $("#br-cidade"), e = B.estados[c.uf], hab = MED.total_hab[1](c), ch = MED.camara_hab[1](c), cv = MED.camara_ver[1](c);
    const k = (r, v, o) => `<div class="kpi"><div class="rot">${r}</div><div class="val num">${v}</div><div class="obs">${o}</div></div>`;
    const sem = `o valor de ${B.ano} não foi entregue ou parece erro de preenchimento`;
    el.innerHTML = `<header><div><p class="selo">${esc(e.nome)}${c.capital ? " · capital" : ""}</p><h2 tabindex="-1">${esc(c.nome)}</h2><p class="sub">${num(c.pop)} moradores${c.vereadores ? ` · ${num(c.vereadores)} vereadores` : ""} · gastos de ${B.ano}, em valores de hoje</p></div>
        <a class="btn" href="${ficha(c)}">Ver a ficha completa</a></header>
      <div class="kpis">${k("Prefeitura e câmara", c.total ? curto(c.total) : "—", c.total ? `${brl(hab)} por habitante` : sem)}
        ${k("Só a câmara municipal", c.camara ? curto(c.camara) : "—", c.camara ? `${brl(ch)} por habitante${cv ? ` · ${curto(cv)} por vereador` : ""}` : c.total ? "valor zerado ou fora do padrão no relatório oficial" : sem)}
        ${k("Dívida da prefeitura", c.divida == null ? "—" : c.divida <= 0 ? "Sem dívida líquida" : curto(c.divida), c.divida == null ? "sem relatório de dívida" : c.divida <= 0 ? `tem em caixa mais do que deve (${c.divida_ano})` : `${num(c.divida_pct, 1)}% da receita de um ano (${c.divida_ano}) · limite: 120%`)}
        ${k("Nota das contas", c.nota == null ? "—" : `${num(c.nota)} de 100`, "entrega no prazo e números que fecham; não mede se o gasto foi bom")}</div>
      <div class="br-duas">${comparar(c, "camara_hab")}${comparar(c, "total_hab")}</div>
      <p class="sub">A comparação usa a cidade do meio de cada grupo (metade gasta mais, metade gasta menos). Cidade pequena costuma gastar mais por habitante, porque divide o custo fixo por menos gente.
        <a href="/indice/?aba=cidades&uf=${c.uf.toLowerCase()}">Ver a nota das cidades do estado</a> · <a href="?uf=${c.uf.toLowerCase()}">Comparar com outras cidades do estado</a></p>`;
    el.hidden = false;
    el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    el.querySelector("h2").focus({ preventScroll: true });
  }
  document.addEventListener("click", async e => {
    const a = e.target.closest("[data-cidade]"); if (!a) return;
    e.preventDefault(); await cidades().catch(() => {});
    const [uf, id] = a.dataset.cidade.split("/"), c = C && C.find(x => x.uf === uf && x.id === id);
    if (c && B) { campo.value = `${c.nome} (${c.uf})`; abrir(c); } else location.href = a.getAttribute("href");
  });

  /* ------------------------------------------------------------ números do país */
  function kpis() {
    const b = B.brasil, k = (r, v, o) => `<div class="kpi"><div class="rot">${r}</div><div class="val num">${v}</div><div class="obs">${o}</div></div>`;
    $("#br-kpis").innerHTML = k(`Prefeituras e câmaras em ${B.ano}`, curto(b.total), `soma de ${num(b.com_total)} das ${num(b.cidades)} cidades, em valores de hoje`)
      + k(`Só as câmaras em ${B.ano}`, curto(b.camaras), `soma de ${num(b.com_camara)} câmaras com valor confiável`)
      + k("Câmara, por vereador", curto(b.camara_ver), `no ano, na cidade do meio · ${num(b.vereadores)} vereadores no país`)
      + k("Câmara, por morador", brl(b.camara_hab), "no ano, na cidade do meio");
    $$(".br-ano").forEach(e => (e.textContent = B.ano));
  }

  /* ------------------------------------------------------------ mapa e tabela dos estados */
  const ROT = { AC: [58, 228], AL: [626, 240, 583, 233], AP: [336, 62], AM: [150, 150], BA: [500, 290], CE: [538, 160], DF: [446, 318, 409, 330], ES: [556, 404, 520, 392], GO: [370, 352], MA: [446, 168], MT: [282, 282], MS: [302, 412],
    MG: [452, 374], PA: [330, 140], PB: [626, 192, 590, 193], PR: [352, 478], PE: [626, 216, 572, 213], PI: [482, 196], RJ: [520, 452, 492, 433], RN: [626, 168, 585, 174], RS: [314, 584], RO: [168, 254], RR: [188, 56], SC: [364, 530], SP: [400, 446], SE: [626, 264, 573, 247], TO: [402, 228] };
  function estados() {
    const k = $("#br-med").value, [rot, , fmt, ch, exp] = MED[k], M = window.MAPA_BR, E = B.estados, vs = Object.values(E).map(e => e[ch]), mn = Math.min(...vs), mx = Math.max(...vs), tom = u => E[u] ? (E[u][ch] - mn) / (mx - mn || 1) : null;
    $("#br-med-exp").textContent = `${rot}: ${exp}. O valor do estado é o da cidade do meio.`;
    $("#br-mapa").innerHTML = `<svg viewBox="${M.viewBox}" role="group" aria-label="Mapa do Brasil: ${esc(rot)}, por estado">${Object.keys(M.ufs).map(u => { const t = tom(u), c = t == null ? [225, 228, 232] : [222 - 150 * t, 235 - 110 * t, 247 - 60 * t].map(Math.round);
      return `<path d="${M.ufs[u][1]}" data-uf="${u}" ${E[u] ? 'tabindex="0" role="link"' : ""} aria-label="${esc(M.ufs[u][0])}: ${E[u] ? fmt(E[u][ch]) : "sem prefeitura"}" style="fill:rgb(${c})"></path>`; }).join("")}
      ${Object.entries(ROT).map(([u, p]) => p.length > 2 ? `<line x1="${p[0] - 6}" y1="${p[1] - 4}" x2="${p[2]}" y2="${p[3]}" class="uf-linha"/>` : "").join("")}
      ${Object.entries(ROT).map(([u, p]) => `<text x="${p[0]}" y="${p[1]}" data-uf="${u}" aria-hidden="true" class="uf-rot${p.length > 2 ? " fora" : tom(u) > .62 ? " claro" : ""}">${u}</text>`).join("")}</svg>
      <div class="br-leg" aria-hidden="true"><span>${fmt(mn)}</span><i></i><span>${fmt(mx)}</span></div>`;
    dica(null);
    const col = [["nome", "Estado"], ["cidades", "Cidades", num], ["pop", "Moradores", num], [ch, rot, fmt]], [o, d] = ordem[0] in { nome: 1, cidades: 1, pop: 1 } ? ordem : [ch, ordem[1]];
    const L = Object.entries(E).sort(([, a], [, b]) => d * (o === "nome" ? a.nome.localeCompare(b.nome, "pt-BR") : a[o] - b[o]));
    $("#br-est").innerHTML = `<thead><tr>${col.map(([c, t], i) => `<th class="${i ? "num" : ""}" aria-sort="${o === c ? (d > 0 ? "ascending" : "descending") : "none"}"><button type="button" data-ord="${i === 3 ? "med" : c}">${t}${o === c ? (d > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("")}</tr></thead><tbody>`
      + L.map(([u, e]) => `<tr data-linha="${u}"><td><a href="?uf=${u.toLowerCase()}">${esc(e.nome)}</a></td>${col.slice(1).map(([c, , f]) => `<td class="num">${f(e[c])}</td>`).join("")}</tr>`).join("") + "</tbody>";
  }
  function dica(u) {
    const k = $("#br-med").value, e = u && B.estados[u];
    $("#br-dica").innerHTML = e ? `<b>${esc(e.nome)}</b>: ${MED[k][2](e[MED[k][3]])} · ${num(e.cidades)} cidades` : u === "DF" ? "<b>Distrito Federal</b>: não tem prefeitura nem câmara municipal" : "Passe o mouse ou toque num estado. Clique para abrir o painel dele.";
    $$("#br-est tr[data-linha]").forEach(t => t.classList.toggle("marcada", t.dataset.linha === u));
  }
  const mapa = $("#br-mapa");
  ["mouseover", "focusin"].forEach(ev => mapa.addEventListener(ev, e => { const u = e.target.dataset?.uf; if (u) dica(u); }));
  mapa.addEventListener("mouseleave", () => dica(null));
  const irUF = u => { if (u && B.estados[u]) location.href = "?uf=" + u.toLowerCase(); };
  mapa.addEventListener("click", e => irUF(e.target.dataset?.uf));
  mapa.addEventListener("keydown", e => { if (e.key === "Enter") irUF(e.target.dataset?.uf); });
  $("#br-med").onchange = () => { ordem = ["med", -1]; estados(); };
  $("#br-est").addEventListener("click", e => { const b = e.target.closest("[data-ord]"); if (!b) return; const o = b.dataset.ord; ordem = [o, ordem[0] === o ? -ordem[1] : o === "nome" ? 1 : -1]; estados(); });

  /* ------------------------------------------------------------ maiores gastos */
  let nLista = 10;
  async function maiores() {
    const el = $("#br-top");
    try { await cidades(); } catch (e) { return falhou(el); }
    const k = $("#br-t-med").value, g = $("#br-t-porte").value, u = $("#br-t-uf").value, [rot, f, fmt, , exp] = MED[k];
    const L = C.map(c => [c, f(c)]).filter(([c, v]) => v != null && v > 0 && (!u || c.uf === u) && (g === "todas" || (g === "capitais" ? c.capital : porte(c)?.[0] === g))).sort((a, b) => b[1] - a[1]), mx = L[0]?.[1];
    $("#br-t-exp").textContent = `${rot}: ${exp}.`;
    el.innerHTML = L.length ? L.slice(0, nLista).map(([c, v], i) => `<li><span class="pos">${i + 1}º</span><a href="${ficha(c)}" data-cidade="${c.uf}/${esc(c.id)}">${esc(c.nome)} <small>${c.uf} · ${num(c.pop)} moradores${k === "divida_pct" ? ` · ${c.divida_ano}` : ""}</small></a><i aria-hidden="true"><u style="width:${Math.max(1, 100 * v / mx).toFixed(1)}%"></u></i><b>${fmt(v)}</b></li>`).join("") : `<li class="sub">Nenhuma cidade com esse filtro.</li>`;
    $("#br-t-n").textContent = `${num(Math.min(nLista, L.length))} de ${num(L.length)} cidades`;
    $("#br-t-mais").hidden = L.length <= nLista;
  }
  ["#br-t-med", "#br-t-porte", "#br-t-uf"].forEach(s => ($(s).onchange = () => { nLista = 10; maiores(); }));
  $("#br-t-mais").onclick = () => { nLista += 20; maiores(); };

  /* ------------------------------------------------------------ evolução */
  function evolucao() {
    const S = B.serie, graf = (id, i, cor) => new Chart($(id), { type: "line", data: { labels: S.map(x => x[0]), datasets: [{ data: S.map(x => x[i]), borderColor: cor, backgroundColor: cor + "1a", fill: true, borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, tension: 0 }] },
      options: { maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { y: { beginAtZero: true, grid: { color: "#e6ebf0" }, ticks: { maxTicksLimit: 5, callback: v => brl(v) } }, x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => brl(c.parsed.y) + " por habitante" } } } } });
    graf("#br-g-cam", 1, "#2463A6"); graf("#br-g-tot", 2, "#2463A6");
    const a = S[0], z = S[S.length - 1], alta = i => num((z[i] / a[i] - 1) * 100) + "%";
    $("#br-g-cam-t").textContent = `De ${brl(a[1])} em ${a[0]} para ${brl(z[1])} em ${z[0]}: ${alta(1)} a mais, já descontada a inflação.`;
    $("#br-g-tot-t").textContent = `De ${brl(a[2])} em ${a[0]} para ${brl(z[2])} em ${z[0]}: ${alta(2)} a mais, já descontada a inflação.`;
    $("#br-serie-n").textContent = num(B.serie_cidades);
  }

  /* ------------------------------------------------------------ início */
  $$("[data-rolar]").forEach(b => (b.onclick = () => { $("#menu").classList.remove("aberto"); $("#veu").hidden = true; $(b.dataset.rolar).scrollIntoView({ behavior: "smooth", block: "start" }); }));
  $("#abrir-menu").onclick = () => { $("#menu").classList.add("aberto"); $("#veu").hidden = false; $("#abrir-menu").setAttribute("aria-expanded", "true"); };
  $("#veu").onclick = () => { $("#menu").classList.remove("aberto"); $("#veu").hidden = true; $("#abrir-menu").setAttribute("aria-expanded", "false"); };
  $$(".marca-sub, .topo-marca small").forEach(e => (e.textContent = "Prefeitos e vereadores · Brasil"));
  json("../dados/municipios.json").then(d => {
    B = d;
    $("#atualizado").textContent = `Atualizado em ${B.gerado_em.split("-").reverse().join("/")}`;
    $("#br-t-uf").insertAdjacentHTML("beforeend", Object.entries(B.estados).sort((a, b) => a[1].nome.localeCompare(b[1].nome, "pt-BR")).map(([u, e]) => `<option value="${u}">${esc(e.nome)}</option>`).join(""));
    kpis(); estados(); evolucao();
    const ver = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { ver.disconnect(); maiores(); } }, { rootMargin: "400px" }); ver.observe($("#br-top"));
  }).catch(() => falhou($("#br-kpis")));
})();
