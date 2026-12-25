"""Dívida (RGF, Anexo 02): coluna vazia de período futuro não é dívida zero (Cordeiro-RJ, 2026)."""
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import atualizar  # noqa: E402
from coletor import siconfi  # noqa: E402


def item(per, conta, v):
    return {"coluna": f"Até o {per}º Quadrimestre", "cod_conta": conta, "valor": v, "periodicidade": "Q"}


BASE = [item(1, "DividaConsolidadaLiquida", 85.0), item(2, "DividaConsolidadaLiquida", 62.0), item(2, "RGF2ReceitaCorrenteLiquida", 167.0),
        item(3, "LimiteDefinidoPorResolucaoDoSenadoFederal", 120.0), item(3, "LimiteDeAlerta", 108.0), item(3, "DividaConsolidadaLiquida", 0)]


def test_coluna_so_com_limites_nao_vira_divida_zero():
    d = siconfi.ler_rgf2(BASE, 2)
    assert (d["periodo"], d["dcl"], d["rcl"]) == (2, 62.0, 167.0)
    assert siconfi.ler_rgf2(BASE)["periodo"] == 2


def test_nao_le_periodo_que_ainda_nao_foi_entregue():
    assert siconfi.ler_rgf2(BASE + [item(3, "DividaConsolidada", 5.0)], 2)["periodo"] == 2


def test_relatorio_em_branco_nao_e_divida_zero_mas_divida_zero_de_verdade_vale():
    assert siconfi.ler_rgf2([item(3, "LimiteDeAlerta", 108.0), item(3, "DividaConsolidadaLiquida", 0)], 3) is None
    d = siconfi.ler_rgf2([item(3, "RGF2ReceitaCorrenteLiquida", 10.0), item(3, "DividaConsolidadaLiquida", 0)], 3)
    assert (d["periodo"], d["dcl"]) == (3, 0.0)


def test_leitura_antiga_errada_e_refeita():
    h = date(2026, 12, 25)
    ruim = {"periodo": 3, "periodicidade": "Q", "rcl": 0.0, "dcl": 0.0}
    assert atualizar.divida_suspeita(ruim, 2026, h) and atualizar.divida_suspeita(ruim, 2019, h)
    assert atualizar.divida_suspeita({"periodo": 2, "periodicidade": "S", "rcl": 9.0}, 2026, h)
    assert not atualizar.divida_suspeita({**ruim, "lido": 2}, 2026, h)
    assert not atualizar.divida_suspeita({"periodo": 3, "periodicidade": "Q", "rcl": 9.0}, 2025, h)


def test_receita_digitada_na_linha_errada_nao_vira_divida_zero():
    """Matinha-MA 2017: tudo zero e a receita no lugar do percentual."""
    assert siconfi.ler_rgf2([item(3, "PercentualDaDividaConsolidadaSobreARCL", 40808133.46), item(3, siconfi.CONTAS_RGF2["pct_dc"], 40808133.46)], 3) is None
