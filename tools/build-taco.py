"""Gera data/taco.json a partir da planilha oficial da TACO, 4a edicao (NEPA/Unicamp, 2011).

Uso: pip install xlrd && python3 tools/build-taco.py Taco_4a_edicao_2011.xls
"""
import json
import re
import sys
from pathlib import Path

import xlrd

KCAL, PROTEIN, FAT, CARBS, FIBER = 3, 5, 6, 8, 9
# Nomes que as pessoas usam e a tabela nao traz.
ALIASES = [
    (r"^Arroz, tipo", "branco"), (r"^Carne, bovina", "bife boi"), (r"^Mandioca", "aipim macaxeira"),
    (r"^Abóbora", "jerimum moranga"), (r"^Porco", "carne suina"), (r"^Frango", "galinha"),
    (r"^Macarrão", "massa espaguete"), (r"^Ovo", "ovos"), (r"^Tangerina", "mexerica bergamota"),
]


def number(cell):
    """Tr (traços) e NA (não aplicável) valem zero; vazio e * são dado ausente."""
    if isinstance(cell, float):
        return max(0.0, cell)
    return 0.0 if str(cell).strip().upper() in ("TR", "NA") else None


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
    fiber = number(row[FIBER])
    food = {
        "key": f"taco:{int(row[0])}", "name": name, "calories": round(kcal), "carbs": round(carbs, 1),
        "fat": round(fat, 1), "protein": round(protein, 1), "fiber": None if fiber is None else round(fiber, 1),
    }
    alt = " ".join(words for pattern, words in ALIASES if re.search(pattern, name))
    if alt:
        food["alt"] = alt
    foods.append(food)

out = Path(__file__).parent.parent / "data" / "taco.json"
out.write_text(json.dumps(foods, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"{len(foods)} alimentos; fora por falta de dados: {skipped}")
