"""Gera data/pof.json: composicao (IBGE, POF 2008-2009) e medidas caseiras dos mesmos alimentos.

Uso: pdftotext -layout liv50002.pdf pof.txt && python3 tools/build-pof.py pof.txt pof_medidas_caseiras.csv
PDF: https://biblioteca.ibge.gov.br/visualizacao/livros/liv50002.pdf
CSV: https://github.com/brolesi/taco (pasta data/processed/pof)
"""
import csv
import json
import re
import sys
from pathlib import Path

ROW = re.compile(r"\s*(\d{7})\s+(.+?)\s{2,}(\d{1,2})\s+(.+?)\s{2,}([\d.,\- ]+)$")
PREP = {
    "Cru(a)": "cru", "Cozido(a)": "cozido", "Grelhado(a)/brasa/churrasco": "grelhado", "Assado(a)": "assado", "Frito(a)": "frito",
    "Empanado(a)/à milanesa": "à milanesa", "Refogado(a)": "refogado", "Molho vermelho": "com molho vermelho", "Molho branco": "com molho branco",
    "Ao alho e óleo": "ao alho e óleo", "Com manteiga/óleo": "com manteiga ou óleo", "Ao vinagrete": "ao vinagrete", "Ensopado": "ensopado",
    "Mingau": "mingau", "Sopa": "sopa", "Não se aplica": "",
}
MEASURES = {
    "COLHER DE SOPA": "colher de sopa", "COLHER DE ARROZ/SERVIR": "colher de arroz", "CONCHA": "concha", "ESCUMADEIRA": "escumadeira",
    "UNIDADE": "unidade", "UNIDADE PEQUENA": "unidade pequena", "FATIA": "fatia", "PEDACO": "pedaço", "BIFE": "bife", "FILE": "filé",
    "COPO AMERICANO": "copo americano", "COPO MEDIO": "copo médio", "XICARA DE CHA": "xícara de chá", "POTE": "pote", "PACOTE": "pacote",
    "COLHER DE SOBREMESA": "colher de sobremesa", "COLHER DE CHA": "colher de chá", "POSTA": "posta", "COXA": "coxa", "SOBRECOXA": "sobrecoxa",
    "ESPETINHO": "espetinho", "BARRA": "barra", "LATA (350 ML)": "lata de 350 ml", "GARRAFA (600 ML)": "garrafa de 600 ml",
}
ALIASES = [("Cachorro-quente", "hot dog dogão"), ("Nescafé", "café solúvel instantâneo em pó"), ("Café tipo expresso", "espresso"), ("Strogonoff", "estrogonofe"), ("Pão de sal", "francês cacetinho"), ("Aipim", "mandioca macaxeira")]


def table(lines, title, columns):
    start = next(i for i, line in enumerate(lines) if title in line and "composição de alimentos" in line)
    out = {}
    for line in lines[start:]:
        m = ROW.match(line)
        if m and len(m[5].split()) == columns:
            out.setdefault((m[1], m[3]), (re.sub(r"\s+", " ", m[2]), m[4].strip(), m[5].split()))
    return out


def number(s):
    return None if s == "-" else float(s.replace(".", "").replace(",", "."))


lines = Path(sys.argv[1]).read_text(encoding="utf-8").split("\n")
energy, minerals = table(lines, "Tabela 1 - Energia, macronutrientes", 5), table(lines, "Tabela 3 - Minerais", 11)
measures = {}
with open(sys.argv[2], encoding="utf-8") as fh:
    for r in csv.DictReader(fh):
        label = MEASURES.get(r["descricao_medida"])
        if label and float(r["quantidade_g"] or 0) > 0:
            measures.setdefault((r["codigo_alimento"], r["codigo_preparacao"]), {})[label] = float(r["quantidade_g"])

preps = {}
for code, prep in energy:
    preps.setdefault(code, set()).add(prep)
foods, names, skipped = [], set(), []
for (code, prep), (name, how, cells) in energy.items():
    kcal, protein, fat, carbs, fiber = map(number, cells)
    title = name if not PREP[how] else f"{name}, {PREP[how]}"
    # O IBGE repete os valores do cozido na linha "cru"; só serve quando é a única forma do alimento (frutas, saladas).
    if re.search(r"orgânic", name) or title in names or (how == "Cru(a)" and len(preps[code]) > 1):
        continue
    macros = [v or 0 for v in (protein, fat, carbs)]
    expected = 4 * macros[0] + 9 * macros[1] + 4 * macros[2]
    # Traço é dado ausente: só vale zero se as calorias fecharem com o resto.
    drink = re.search(r"^(Cerveja|Chopp|Aguardente|Cacha|Rum|Vodka|U.sque|Whisky|Champanhe|Sidra|Martini|Conhaque|Drink)", name)  # calorias do álcool
    if kcal is None or not drink and (None in (protein, fat, carbs) and abs(expected - kcal) > max(15, kcal * 0.15)):
        skipped.append(title)
        continue
    names.add(title)
    mineral = minerals.get((code, prep))
    salt = (number(mineral[2][5]), number(mineral[2][6])) if mineral else (None, None)
    food = {
        "key": f"pof:{code}-{prep}", "name": title, "calories": round(kcal), "carbs": round(macros[2], 1), "fat": round(macros[1], 1),
        "protein": round(macros[0], 1), "fiber": 0 if fiber is None and not macros[2] else None if fiber is None else round(fiber, 1),
        "sodium": None if salt[0] is None else round(salt[0] + (salt[1] or 0)),
    }
    alt = " ".join(words for word, words in ALIASES if name.startswith(word))
    if alt:
        food["alt"] = alt
    units = measures.get((code, prep), {})
    if units:
        food["measures"] = [[label, units[label]] for label in MEASURES.values() if label in units][:6]
    foods.append(food)

out = Path(__file__).parent.parent / "data" / "pof.json"
out.write_text(json.dumps(foods, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"{len(foods)} alimentos, {sum('measures' in f for f in foods)} com medidas; {len(skipped)} fora por falta de dados: {skipped[:25]}")
