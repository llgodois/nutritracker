"""Gera data/produtos.json: produtos vendidos no Brasil do Open Food Facts (ODbL), já filtrados.

Uso (baixa 1,6 GB em fluxo, sem gravar o arquivo):
  curl -sS https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.openfoodfacts.org.products.csv.gz | zcat | python3 tools/build-produtos.py
"""
import collections
import json
import re
import sys
import unicodedata
from pathlib import Path

ACCENTS = str.maketrans("", "", "".join(map(chr, range(0x300, 0x370))))
JUNK = re.compile(r"^(teste?|produto|sem nome|unknown|desconhecido|null|none)$", re.I)
# Álcool e adoçantes têm calorias fora de carboidrato, gordura e proteína.
LOOSE = re.compile(r"alcohol|beer|wine|spirit|sweetener|chewing|diet|sugar-free|zero|bala|chiclete|cerveja|vinho|vodka|gin\b|whisky|adocante", re.I)

# Erro comum de cadastro: valores da porção no lugar dos de 100 g. Nestes alimentos secos, pouca caloria denuncia.
DRY = [(re.compile(r"\b(doritos|ruffles|cheetos|fandangos|salgadinho|batata palha|biscoito|bolacha|cookie|wafer|torrada|pipoca|amendoim|castanha|chocolate (ao leite|amargo|branco)|barra de chocolate|granola|miojo|lamen|macarrao instantaneo|pacoca)\b"), 300),
       (re.compile(r"\b(pao|paes|bisnaguinha|torta|bolo|panetone)\b"), 150),
       (re.compile(r"\b(arroz|feijao|macarrao|espaguete|farinha|aveia|acucar|fuba|polvilho)\b.*\b(kg|500g|1kg|tipo 1|cru)\b"), 250),
       (re.compile(r"\b(oleo|azeite)\b"), 700)]
WET = re.compile(r"\b(bebida|leite|iogurte|sorvete|picole|shake|drink|agua|suco|pate|creme|molho|pasta|pudim|mousse|sobremesa|gelatina|zero|refrigerante|cerveja|cha|cafe|massa|atum|sardinhas?|milho para|em oleo|queijo|recheado de)\b")


def plain(s):
    return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFD", s.lower()).translate(ACCENTS)).strip()


def num(s):
    try:
        v = float(s)
    except ValueError:
        return None
    return v if 0 <= v < 1e5 else None


def tidy(name):
    name = re.sub(r"\s+", " ", name.replace("&quot;", '"').replace("&amp;", "&")).strip(" .,-")
    return name[0].upper() + (name[1:].lower() if name.isupper() and len(name) > 5 else name[1:]) if name else ""


why, rows = collections.Counter(), {}
head = None
for line in sys.stdin:
    cells = line.rstrip("\n").split("\t")
    if head is None:
        head = {k: i for i, k in enumerate(cells)}
        continue
    if "en:brazil" not in line or len(cells) != len(head):
        continue
    g = lambda k: cells[head[k]]
    if "en:brazil" not in g("countries_tags"):
        continue
    why["total"] += 1
    name, code = tidy(g("product_name")), g("code")
    brand = re.sub(r"\s+", " ", g("brands").split(",")[0]).strip()
    kcal = num(g("energy-kcal_100g"))
    if kcal is None and num(g("energy_100g")) is not None:
        kcal = num(g("energy_100g")) / 4.184
    carbs, fat, protein, fiber, sodium = (num(g(k + "_100g")) for k in ("carbohydrates", "fat", "proteins", "fiber", "sodium"))
    if len(name) < 3 or JUNK.match(name) or not re.search(r"[a-zA-Z]{3}", name) or not re.fullmatch(r"\d{8,14}", code):
        why["sem nome ou código"] += 1
        continue
    if None in (kcal, carbs, fat, protein):
        why["sem tabela completa"] += 1
        continue
    if "en:nutrition-facts" not in g("states_tags") and g("data_quality_errors_tags"):
        why["erro marcado"] += 1
        continue
    total = 4 * carbs + 9 * fat + 4 * protein
    loose = LOOSE.search(plain(name) + " " + g("categories_tags"))
    low, high = total - 2.5 * (fiber or 0), total
    gap = 0 if low <= kcal <= high else min(abs(kcal - low), abs(kcal - high))
    if kcal > 905 or carbs + fat + protein > 102 or (gap > max(12, kcal * 0.12) and not (loose and abs(kcal - total) < 260)) or kcal == total == 0 and not loose and not re.search(r"water|agua|tea|cha|coffee|cafe|salt|sal\b|tempero|refrigerante|drink|beverage", plain(name) + g("categories_tags")):
        why["conta não fecha"] += 1
        continue
    words = plain(name)
    if not WET.search(words) and any(r.search(words) and kcal < least for r, least in (DRY[1:2] if DRY[1][0].match(words) else DRY)):
        why["valor da porção"] += 1
        if "-v" in sys.argv:
            print("  fora:", name, brand, round(kcal))
        continue
    if fiber is not None and fiber > 60:
        fiber = None
    if sodium is not None and sodium > 40:
        sodium = None
    portion = num(g("serving_quantity"))
    if portion is not None and not (3 <= portion <= 600 and portion != 100):
        portion = None
    row = [code, name[:80], brand[:40], round(kcal), round(carbs, 1), round(fat, 1), round(protein, 1),
           None if fiber is None else round(fiber, 1), None if sodium is None else round(sodium * 1000), None if portion is None else round(portion, 1)]
    row = [int(v) if isinstance(v, float) and v == int(v) else v for v in row]
    while row[-1] is None:
        row.pop()
    # O mesmo produto em embalagens diferentes: fica um por nome, marca e calorias, com os outros códigos à parte.
    scans = num(g("unique_scans_n")) or 0
    rows.setdefault((plain(name), plain(brand), round(kcal)), []).append((-scans, -int(g("last_modified_t") or 0), row))

foods, extra = [], 0
for same in rows.values():
    same.sort(key=lambda r: r[:2])
    foods.append((same[0][0], same[0][2], [r[2][0] for r in same[1:]]))
    extra += len(same) - 1
# Ordem de desempate da busca: fabricados no Brasil (789 e 790), depois os mais escaneados.
foods.sort(key=lambda f: (not f[1][0].startswith(("789", "790")), f[0], plain(f[1][1])))
out = Path(__file__).parent.parent / "data" / "produtos.json"
out.write_text(json.dumps({"foods": [f[1] for f in foods], "same": {c: f[1][0] for f in foods for c in f[2]}}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(dict(why), f"{len(foods)} produtos, {extra} códigos repetidos, {out.stat().st_size // 1024} KB")
