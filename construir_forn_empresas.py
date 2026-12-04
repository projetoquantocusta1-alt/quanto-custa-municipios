"""Resumo de EMPRESAS (fornecedores PJ) do Ceará, para a página nacional de fornecedores.

Lê docs/dados/f/<sim>/<ano>.json (nota a nota do TCE-CE), soma por empresa (raiz do CNPJ)
em cada cidade e por ano, e guarda também as maiores notas de cada empresa (com histórico).
Grava um arquivo compacto:

    docs/dados/forn_empresas.json
    { "uf":"CE", "fonte":"TCE-CE", "atualizado":"AAAA-MM-DD",
      "empresas":[ {"d":raiz,"n":nome,"t":total_mil,"nc":n_cidades,"nn":n_notas,
                    "anos":{"2017":mil,...}, "c":[["Cidade",mil,n],...],
                    "mn":[[valor_mil,"AAAA-MM-DD","Cidade","Órgão","histórico"],...]}, ... ] }

Só EMPRESAS (PJ com CNPJ). Pessoa física fica de fora (privacidade e consistência com SP).
Valores em R$ mil. A página une este arquivo com o do SP no navegador.
"""
import json
import datetime
import re
from collections import defaultdict
from pathlib import Path

RAIZ = Path(__file__).parent
DADOS = RAIZ / "docs" / "dados"
F = DADOS / "f"
SAIDA = DADOS / "forn_empresas.json"
DET = DADOS / "forn_det"       # detalhe (maiores notas) fatiado por CNPJ, carregado sob demanda
MAX_CIDADES = 200   # CE tem no máx. 184 cidades
MAX_NOTAS = 4       # maiores notas guardadas por empresa
HIST = 70           # tamanho máx. do histórico de cada nota
PISO_MIL = 100.0    # ignora empresas com total < R$ 100 mil (preserva 99,6% do valor)


def nomes_por_sim() -> dict[str, str]:
    r = json.loads((DADOS / "resumo.json").read_text(encoding="utf-8"))
    return {m["sim"]: m["nome"].title() for m in r["municipios"]}


def _limpa(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())[:HIST]


def main():
    nomes = nomes_por_sim()
    # raiz -> {n, cid:{cidade:[total,n]}, anos:{ano:total}, notas:[(valor,data,cidade,orgao,hist)]}
    emp: dict[str, dict] = {}
    cidades_feitas = 0
    for pasta in sorted(F.iterdir()) if F.exists() else []:
        if not pasta.is_dir():
            continue
        cidade = nomes.get(pasta.name, pasta.name)
        for arq in sorted(pasta.glob("*.json")):
            try:
                d = json.loads(arq.read_text(encoding="utf-8"))
            except Exception:
                continue
            cols = d.get("colunas") or []
            try:
                iN, iC, iT, iV, iNo = (cols.index(k) for k in ("nome", "cnpj", "tipo", "valor", "notas"))
                iMn = cols.index("maiores_notas")
            except ValueError:
                continue
            ano = str(d.get("ano") or arq.stem)
            orgs = d.get("orgaos") or {}
            for ln in d.get("linhas", []):
                if ln[iT] != "PJ":
                    continue
                cnpj = "".join(ch for ch in str(ln[iC] or "") if ch.isdigit())
                if len(cnpj) < 8:
                    continue
                raiz = cnpj[:8]
                e = emp.get(raiz)
                if e is None:
                    e = emp[raiz] = {"n": "", "cid": defaultdict(lambda: [0.0, 0]),
                                     "anos": defaultdict(float), "notas": []}
                nm = (ln[iN] or "").strip()
                if nm and len(nm) > len(e["n"]):
                    e["n"] = nm
                valor = float(ln[iV] or 0)
                nnotas = int(ln[iNo] or 0)
                e["cid"][cidade][0] += valor
                e["cid"][cidade][1] += nnotas
                e["anos"][ano] += valor
                for nt in (ln[iMn] or []):
                    try:
                        e["notas"].append((float(nt[4] or 0), nt[0], cidade, orgs.get(nt[1], nt[1]), _limpa(nt[5])))
                    except (IndexError, TypeError, ValueError):
                        continue
        cidades_feitas += 1

    empresas = []
    shards: dict[str, dict] = defaultdict(dict)   # "XX" -> {raiz: [maiores notas]}
    for raiz, e in emp.items():
        total = round(sum(v[0] for v in e["cid"].values()) / 1000, 1)   # R$ mil
        if total < PISO_MIL:
            continue
        cids = sorted(e["cid"].items(), key=lambda kv: -kv[1][0])[:MAX_CIDADES]
        nn = sum(v[1] for v in e["cid"].values())
        anos = {a: round(v / 1000, 1) for a, v in sorted(e["anos"].items()) if v > 0}
        empresas.append({
            "d": raiz, "n": e["n"], "t": total, "nc": len(e["cid"]), "nn": nn,
            "anos": anos,
            "c": [[c, round(v[0] / 1000, 1), v[1]] for c, v in cids],
        })
        notas = sorted(e["notas"], key=lambda x: -x[0])[:MAX_NOTAS]
        if notas:
            shards[raiz[:2]][raiz] = [[round(v / 1000, 1), dt, cd, og, hi] for v, dt, cd, og, hi in notas]
    empresas.sort(key=lambda x: -x["t"])

    out = {"uf": "CE", "fonte": "TCE-CE",
           "atualizado": datetime.date.today().isoformat(), "empresas": empresas}
    SAIDA.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # detalhe (maiores notas) fatiado pelos 2 primeiros dígitos do CNPJ — carregado só ao clicar
    if DET.exists():
        for p in DET.glob("*.json"):
            p.unlink()
    DET.mkdir(parents=True, exist_ok=True)
    for pref, mapa in shards.items():
        (DET / f"{pref}.json").write_text(json.dumps(mapa, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    det_kb = sum(p.stat().st_size for p in DET.glob("*.json")) / 1024
    print(f"CE: {cidades_feitas} cidades, {len(empresas)} empresas -> {SAIDA.name} "
          f"({SAIDA.stat().st_size/1024:.0f} KB) + {len(shards)} fatias de notas ({det_kb:.0f} KB)")


if __name__ == "__main__":
    main()
