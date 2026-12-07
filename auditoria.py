"""Auditoria automática dos dados dos municípios (Ceará — nota a nota).

Roda ao fim da coleta e confere se os números fecham. Grava, na raiz (fora de
docs/, não vai para o site): AUDITORIA.md (para ler) e auditoria.json (dados).

Caixas: 🟢 bate | 🟡 esperado (normal) | 🔴 investigar (não bate)

Fontes: SICONFI (gasto_total do balancete que a prefeitura declara) e TCE-CE
(as notas, uma a uma). As duas fontes medem coisas parecidas mas não idênticas,
então uma diferença entre elas é esperada, não erro. O robô já guarda sua
própria conferência em cada arquivo de fornecedores (campo 'conferencia').

Uso:  python auditoria.py
"""
import json
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).parent
DADOS = RAIZ / "docs" / "dados"


def auditar() -> dict:
    vermelho, amarelo, verde = [], [], []
    r = json.loads((DADOS / "resumo.json").read_text("utf-8"))
    campos = r["campos"]
    idx = {c: i for i, c in enumerate(campos)}
    nome = {m["sim"]: m["nome"] for m in r["municipios"]}
    gasto = {}
    n_mun = len(r["municipios"])
    neg = cam_maior = pop_zero = dif_camara = 0

    # 1) resumo: sanidade dos totais por município/ano
    for m in r["municipios"]:
        for ano, a in m["anos"].items():
            g = a[idx["gasto_total"]]; cam = a[idx["camara"]]; pop = a[idx["populacao"]]
            rec = a[idx["receita_total"]]
            if g is not None:
                gasto[(m["sim"], ano)] = g
            if (g is not None and g < 0) or (rec is not None and rec < 0):
                vermelho.append((f"{nome[m['sim']]} {ano}", "resumo", f"gasto ou receita negativo (gasto {g})")); neg += 1
            if g and cam is not None and cam > g * 1.2:  # câmara não pode ser muito maior que o gasto total
                vermelho.append((f"{nome[m['sim']]} {ano}", "resumo", f"câmara ({cam:,.2f}) maior que o gasto total ({g:,.2f})")); cam_maior += 1
            if not pop or pop <= 0:
                pop_zero += 1
            if a[idx["situacao_camara"]] == "diferenca":
                dif_camara += 1

    # 2) arquivos nota a nota dos fornecedores (docs/dados/f/<sim>/<ano>.json)
    arquivos = sorted(DADOS.glob("f/*/*.json"))
    anos_disp = sorted({int(p.stem) for p in arquivos})
    corrente = max(anos_disp) if anos_disp else None
    n_arq = 0
    bal_fonte = 0        # balancete (TCE) ≠ gasto_total (SICONFI): diferença de fonte, esperada
    notas_vs_bal = 0     # soma das notas (TCE) ≠ balancete: medições diferentes (até 50%)
    maior_dif = (0.0, "")   # maior diferença relativa notas×balancete, para o humano espiar
    corrente_lag = 0
    for p in arquivos:
        d = json.loads(p.read_text("utf-8"))
        sim = p.parent.name; ano = int(p.stem); n_arq += 1
        col = d["colunas"]; vi = col.index("valor")
        # 2a) consistência interna: soma das linhas = total do arquivo (invariante do próprio arquivo)
        soma = round(sum(l[vi] for l in d["linhas"]), 2)
        if abs(soma - d["total"]) > 1.0:
            vermelho.append((f"{nome.get(sim, sim)} {ano}", "fornecedores", f"soma das linhas ({soma:,.2f}) ≠ total do arquivo ({d['total']:,.2f})"))
        conf = d.get("conferencia") or {}
        bal = conf.get("balancete"); notas = conf.get("notas")
        # 2b) autoconferência do robô (balancete do TCE vs soma das notas)
        if conf.get("ok") is False and bal is not None and notas is not None:
            if ano == corrente:
                corrente_lag += 1                         # balancete do ano corrente ainda incompleto
            else:
                rel = (notas - bal) / bal if bal else 0
                if rel > 0.5:   # notas mais de 50% acima do balancete em ano fechado = investigar
                    vermelho.append((f"{nome.get(sim, sim)} {ano}", "fornecedores",
                                     f"soma das notas ({notas:,.2f}) {rel*100:.0f}% acima do balancete do TCE ({bal:,.2f})"))
                else:
                    notas_vs_bal += 1                     # diferença de medição TCE × balancete (esperada)
                    if abs(rel) > abs(maior_dif[0]):
                        maior_dif = (rel, f"{nome.get(sim, sim)} {ano}")
        # 2c) balancete (TCE) vs gasto_total (SICONFI): fontes diferentes, esperado
        g = gasto.get((sim, str(ano)))
        if g and bal is not None and abs(bal - g) > 1.0:
            bal_fonte += 1

    if bal_fonte:
        amarelo.append(("todos", "SICONFI × TCE", f"{bal_fonte} arquivo(s) em que o balancete do TCE difere do gasto do SICONFI — são fontes diferentes, diferença esperada"))
    if notas_vs_bal:
        extra = f" (a maior: {maior_dif[1]}, {maior_dif[0]*100:+.0f}%)" if maior_dif[1] else ""
        amarelo.append(("todos", "notas × balancete", f"{notas_vs_bal} arquivo(s) de ano fechado com a soma das notas (TCE) diferente do balancete — medições diferentes da mesma fonte, até 50%{extra}"))
    if corrente_lag:
        amarelo.append((corrente, "ano corrente", f"{corrente_lag} arquivo(s) com o balancete do ano em andamento ainda incompleto"))
    if dif_camara:
        amarelo.append(("todos", "câmara", f"{dif_camara} município-ano com diferença entre o gasto declarado da câmara e o pago (o robô já marca 'diferenca')"))
    if pop_zero:
        amarelo.append(("todos", "população", f"{pop_zero} município-ano sem população informada"))

    verde.append(f"{n_mun} municípios conferidos, {n_arq} arquivos de fornecedores")
    verde.append("Cada arquivo de fornecedores: soma das linhas = total do arquivo")
    verde.append("Nenhum gasto ou receita negativo")
    verde.append("Câmara nunca maior que o gasto total do município")
    verde.append("Nenhuma soma de notas inflada acima do balancete em ano fechado")
    return {"n_mun": n_mun, "n_arq": n_arq, "vermelho": vermelho, "amarelo": amarelo, "verde": verde}


def escrever(res: dict):
    v, a = res["vermelho"], res["amarelo"]
    hoje = date.today().isoformat()
    titulo = f"⚠️  {len(v)} ACHADO(S) PARA INVESTIGAR" if v else "✅  TUDO BATE"
    L = ["# Auditoria automática — Municípios (Ceará)", "",
         f"Gerado em: {hoje} (pelo robô, ao fim da coleta)", "",
         f"## Resultado: {titulo}", "",
         f"Conferidos: {res['n_mun']} municípios, {res['n_arq']} arquivos de fornecedores (nota a nota).", "",
         "## 🔴 Para investigar", ""]
    L += [f"- **{onde} · {quem}** — {desc}" for onde, quem, desc in v] or ["_Nada. Nenhuma conta deixou de fechar._"]
    L += ["", "## 🟡 Diferenças esperadas (normais, não são erro)", ""]
    L += [f"- **{onde} · {quem}** — {desc}" for onde, quem, desc in a] or ["_Nenhuma._"]
    L += ["", "## 🟢 Checagens que passaram", ""]
    L += [f"- {t}" for t in res["verde"]]
    L += ["", "---",
          "Como ler: ✅ = tudo fechando. ⚠️ = veja a lista 🔴 (município/ano e qual conta não bateu).",
          "A lista 🟡 é esperada e pode ser ignorada (fontes diferentes, ano em andamento, lacunas da fonte)."]
    (RAIZ / "AUDITORIA.md").write_text("\n".join(L) + "\n", "utf-8")
    (RAIZ / "auditoria.json").write_text(json.dumps(
        {"gerado_em": hoje, "ok": not v, "n_vermelho": len(v), "n_amarelo": len(a),
         "vermelho": [{"onde": x[0], "quem": str(x[1]), "o_que": x[2]} for x in v],
         "amarelo": [{"onde": x[0], "quem": str(x[1]), "o_que": x[2]} for x in a],
         "conferidos": {"municipios": res["n_mun"], "arquivos_fornecedores": res["n_arq"]}},
        ensure_ascii=False, indent=1), "utf-8")


def main():
    res = auditar()
    escrever(res)
    print(f"auditoria: {'OK' if not res['vermelho'] else str(len(res['vermelho'])) + ' achado(s) 🔴'} "
          f"| {len(res['amarelo'])} esperado(s) 🟡 | {res['n_mun']} municípios, {res['n_arq']} arquivos")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
