"""Gera data/taco.json a partir da planilha oficial da TACO, 4a edicao (NEPA/Unicamp, 2011).

As medidas caseiras vem da Tabela de Medidas Referidas da POF/IBGE, ligadas por tools/medidas.json,
um mapa conferido a mao entre o nome na TACO (regex) e o nome na POF.

Uso: pip install xlrd && python3 tools/build-taco.py Taco_4a_edicao_2011.xls pof_medidas_caseiras.csv
Os dois arquivos estao em https://github.com/brolesi/taco (pasta data).
"""
import csv
import json
import re
import sys
from pathlib import Path

import xlrd

KCAL, PROTEIN, FAT, CARBS, FIBER, SODIUM = 3, 5, 6, 8, 9, 17
# Nomes que as pessoas usam e a tabela nao traz.
ALIASES = [
    (r"^Arroz, tipo", "branco"), (r"^Carne, bovina", "bife boi"), (r"^Mandioca", "aipim macaxeira"),
    (r"^Abóbora", "jerimum moranga"), (r"^Porco", "carne suina"), (r"^Frango", "galinha"),
    (r"^Macarrão", "massa espaguete"), (r"^Ovo", "ovos"), (r"^Tangerina", "mexerica bergamota"),
    (r"^Café, infusão", "coado passado filtrado preto sem açúcar"), (r"^Café, pó", "moído"),
    (r"^Lingüiça, porco", "toscana suína"), (r"coxão mole", "colchão"), (r"coxão duro", "colchão"),
]


def number(cell):
    """Tr (traços) e NA (não aplicável) valem zero; vazio e * são dado ausente."""
    if isinstance(cell, float):
        return max(0.0, cell)
    return 0.0 if str(cell).strip().upper() in ("TR", "NA") else None


KINDS = [
    "colher de sopa", "colher de arroz", "colher de sobremesa", "colher de chá", "concha", "escumadeira", "pegador",
    "unidade média", "unidade pequena", "unidade grande", "unidade", "fatia", "filé médio", "filé pequeno", "bife", "pedaço médio",
    "pedaço pequeno", "folha média", "ramo médio", "ramo", "gomo", "posta média", "xícara de chá", "coxa média", "coxa grande", "asa média",
    "peito médio", "sobrecoxa média", "copo americano", "copo médio", "copo grande", "copo de cafezinho", "colher de café", "ponta de faca",
]


def load_measures(path):
    """{alimento da POF: {medida: gramas}}, so com a fonte primaria ("Arroz cozido - colher de sopa cheia")."""
    found = {}
    with open(path, encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            source, grams = r["descricao_fonte"], float(r["quantidade_g"] or 0)
            if " - " not in source or not grams:
                continue
            food, label = (x.strip() for x in source.split(" - ", 1))
            if re.search(r"\d|/|Guia|porção|metade|meia", label):
                continue
            label = re.sub(r"\bcolher (arroz|sopa)\b", r"colher de \1", label).replace("colher de servir", "colher de arroz")
            kind = next((k for k in KINDS if label.startswith(k)), None)
            if kind:
                table = found.setdefault(food, {})
                if kind not in table or re.search(r"chei[ao]", label):
                    table[kind] = grams
    return found


POF = load_measures(sys.argv[2])
MAP = json.loads((Path(__file__).parent / "medidas.json").read_text(encoding="utf-8"))


def label(kind, name):
    if re.search(r"^Carne, bovina,.*(grelhad|milanesa)", name):
        return kind.replace("unidade média", "bife médio").replace("unidade pequena", "bife pequeno").replace("unidade grande", "bife grande")
    if name.startswith("Frango,") and kind == "colher de sopa":
        return "colher de sopa, desfiado"
    return kind


def measures(name):
    for rule in MAP:
        if re.search(rule["taco"], name):
            if "medidas" in rule:
                return rule["medidas"]
            table = POF.get(rule["pof"]) or sys.exit(f"Sem medidas na POF: {rule}")
            only = rule.get("so")
            return [[label(k, name), table[k]] for k in KINDS if k in table and (not only or k in only)][:6]
    return None


sheet = xlrd.open_workbook(sys.argv[1]).sheet_by_index(0)
foods, skipped = [], []
for i in range(sheet.nrows):
    row = sheet.row_values(i)
    if not isinstance(row[0], float) or not str(row[1]).strip():
        continue
    name = re.sub(r"\s+", " ", str(row[1])).strip()
    kcal, protein, fat, carbs = (number(row[c]) for c in (KCAL, PROTEIN, FAT, CARBS))
    if None in (kcal, protein, fat, carbs):
        skipped.append(name)
        continue
    fiber, sodium = number(row[FIBER]), number(row[SODIUM])
    food = {
        "key": f"taco:{int(row[0])}", "name": name, "calories": round(kcal), "carbs": round(carbs, 1),
        "fat": round(fat, 1), "protein": round(protein, 1), "fiber": None if fiber is None else round(fiber, 1),
        "sodium": None if sodium is None else round(sodium),
    }
    alt = " ".join(words for pattern, words in ALIASES if re.search(pattern, name))
    if alt:
        food["alt"] = alt
    units = measures(name)
    if units:
        food["measures"] = units
    foods.append(food)

out = Path(__file__).parent.parent / "data" / "taco.json"
out.write_text(json.dumps(foods, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"{len(foods)} alimentos, {sum('measures' in f for f in foods)} com medidas; fora por falta de dados: {skipped}")
