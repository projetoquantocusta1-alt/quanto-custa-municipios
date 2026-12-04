"""Resumo compacto de EMPRESAS (fornecedores PJ) do Ceará, para a página nacional de fornecedores.

Lê docs/dados/f/<sim>/<ano>.json (nota a nota do TCE-CE), soma por empresa (raiz do CNPJ)
em cada cidade, somando todos os anos, e grava um arquivo pequeno:

    docs/dados/forn_empresas.json
    { "uf":"CE", "fonte":"TCE-CE", "atualizado":"AAAA-MM-DD",
      "empresas":[ {"d":"07411531","n":"CAIXA ECONOMICA FEDERAL","c":[["Fortaleza",1234.5,26],...]}, ... ] }

Só EMPRESAS (PJ com CNPJ). Pessoa física fica de fora do índice nacional (privacidade e
consistência com SP). Valores em R$ mil. A página une este arquivo com o do SP no navegador.
"""
import json
import datetime
from collections import defaultdict
from pathlib import Path

RAIZ = Path(__file__).parent
DADOS = RAIZ / "docs" / "dados"
F = DADOS / "f"
SAIDA = DADOS / "forn_empresas.json"
MAX_CIDADES = 200  # lista de cidades por empresa (CE tem no máx. 184; só governamentais chegam perto)
PISO_MIL = 100.0   # ignora empresas com total < R$ 100 mil (corta a cauda; preserva 99,6% do valor)


def nomes_por_sim() -> dict[str, str]:
    r = json.loads((DADOS / "resumo.json").read_text(encoding="utf-8"))
    return {m["sim"]: m["nome"].title() for m in r["municipios"]}


def main():
    nomes = nomes_por_sim()
    # (raiz) -> {"n": nome, "cid": {cidade: [total, n]}}
    emp: dict[str, dict] = {}
    cidades_feitas = 0
    for pasta in sorted(F.iterdir()) if F.exists() else []:
        if not pasta.is_dir():
            continue
        cidade = nomes.get(pasta.name, pasta.name)
        # soma por raiz nesta cidade, somando todos os anos
        loc: dict[str, list] = defaultdict(lambda: [0.0, 0])   # raiz -> [total, n]
        nome_de: dict[str, str] = {}
        for arq in pasta.glob("*.json"):
            try:
                d = json.loads(arq.read_text(encoding="utf-8"))
            except Exception:
                continue
            cols = d.get("colunas") or []
            try:
                iN, iC, iT, iV, iNo = (cols.index(k) for k in ("nome", "cnpj", "tipo", "valor", "notas"))
            except ValueError:
                continue
            for ln in d.get("linhas", []):
                if ln[iT] != "PJ":
                    continue
                cnpj = "".join(ch for ch in str(ln[iC] or "") if ch.isdigit())
                if len(cnpj) < 8:
                    continue
                raiz = cnpj[:8]
                loc[raiz][0] += float(ln[iV] or 0)
                loc[raiz][1] += int(ln[iNo] or 0)
                nm = (ln[iN] or "").strip()
                if nm and (raiz not in nome_de or len(nm) > len(nome_de[raiz])):
                    nome_de[raiz] = nm
        for raiz, (total, n) in loc.items():
            if total <= 0:
                continue
            e = emp.setdefault(raiz, {"n": "", "cid": {}})
            if nome_de.get(raiz) and len(nome_de[raiz]) > len(e["n"]):
                e["n"] = nome_de[raiz]
            e["cid"][cidade] = [round(total / 1000, 1), n]   # R$ mil
        cidades_feitas += 1

    empresas = []
    for raiz, e in emp.items():
        total = round(sum(v[0] for v in e["cid"].values()), 1)   # R$ mil, verdadeiro (todas as cidades)
        if total < PISO_MIL:
            continue
        nc = len(e["cid"])
        cids = sorted(e["cid"].items(), key=lambda kv: -kv[1][0])[:MAX_CIDADES]
        empresas.append({"d": raiz, "n": e["n"], "t": total, "nc": nc,
                         "c": [[c, v[0], v[1]] for c, v in cids]})
    empresas.sort(key=lambda x: -x["t"])

    out = {
        "uf": "CE", "fonte": "TCE-CE",
        "atualizado": datetime.date.today().isoformat(),
        "empresas": empresas,
    }
    SAIDA.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    kb = SAIDA.stat().st_size / 1024
    print(f"CE: {cidades_feitas} cidades, {len(empresas)} empresas -> {SAIDA.name} ({kb:.0f} KB)")


if __name__ == "__main__":
    main()
