"""Gera data/lanches.json: lanches de rede (tabelas oficiais) e hamburgueres montados a partir dos ingredientes.

Uso: pdftotext -f 1 -l 1 -layout bk.pdf bk.txt && python3 tools/build-lanches.py bk.txt
PDF: http://bk-latam-prod.s3.amazonaws.com/sites/burgerking.com.br/files/documents/F07_TABEL_A_NUTRICIONAL_42X29_2c7_1907.pdf
Itens com "per": "unidade" trazem os valores de 1 unidade, porque a rede nao informa o peso.
"""
import json
import re
import sys
from pathlib import Path

DATA = Path(__file__).parent.parent / "data"
TABLE = {f["key"]: f for name in ("taco", "pof") for f in json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))}
KEYS = ("calories", "carbs", "fat", "protein", "fiber", "sodium")
BURGER = "hamburger burguer burger hamburgueria lanche"
foods = []

# ---------- Montados: gramas de cada ingrediente, ja pronto ----------
# Carne: USDA FoodData Central, ground beef patty 80/20, cooked, broiled, mais 1% de sal (393 mg de sodio por 100 g de carne).
TABLE["blend"] = dict(zip(KEYS, (271, 0, 17.8, 25.7, 0, 75 + 393)))
NAMES = {"pof:8000103-99": "pão", "blend": "carne", "taco:467": "queijo", "taco:524": "maionese", "pof:8101005-99": "bacon", "taco:77": "alface", "taco:157": "tomate",
         "taco:401": "frango empanado", "taco:417": "hambúrguer", "taco:439": "presunto", "taco:490": "ovo", "taco:45": "milho", "pof:8501503-99": "batata palha"}
PAO, CARNE, QUEIJO, MAIO, BACON, ALFACE, TOMATE, FRANGO, INDUSTRIAL, PRESUNTO, OVO, MILHO, PALHA = NAMES
GOURMET = f"{BURGER} gourmet caseiro x-burger x-burguer xburguer cheeseburger"
MADE = [
    ("Hambúrguer artesanal", f"{GOURMET} x-salada", {PAO: 70, CARNE: 120, QUEIJO: 30, MAIO: 20}, "carne de 160 g crua"),
    ("Hambúrguer artesanal com bacon", f"{GOURMET} x-bacon", {PAO: 70, CARNE: 120, QUEIJO: 30, BACON: 20, MAIO: 20}, "carne de 160 g crua"),
    ("Hambúrguer artesanal com salada", f"{GOURMET} x-salada alface tomate", {PAO: 70, CARNE: 120, QUEIJO: 30, ALFACE: 15, TOMATE: 30, MAIO: 20}, "carne de 160 g crua"),
    ("Hambúrguer artesanal duplo", GOURMET, {PAO: 70, CARNE: 240, QUEIJO: 60, MAIO: 20}, "duas carnes de 160 g cruas"),
    ("Hambúrguer smash", GOURMET, {PAO: 60, CARNE: 60, QUEIJO: 20, MAIO: 15}, "carne de 80 g crua"),
    ("Hambúrguer smash duplo", GOURMET, {PAO: 60, CARNE: 120, QUEIJO: 40, MAIO: 15}, "duas carnes de 80 g cruas"),
    ("Hambúrguer de frango crocante", f"{BURGER} artesanal empanado chicken", {PAO: 70, FRANGO: 130, QUEIJO: 20, ALFACE: 15, MAIO: 20}, ""),
    ("X-salada", f"{BURGER} xsalada cheese salada", {PAO: 70, INDUSTRIAL: 56, QUEIJO: 20, ALFACE: 15, TOMATE: 30, MAIO: 15}, ""),
    ("X-bacon", f"{BURGER} xbacon cheese", {PAO: 70, INDUSTRIAL: 56, QUEIJO: 20, BACON: 20, MAIO: 15}, ""),
    ("X-egg", f"{BURGER} xegg cheese egg ovo", {PAO: 70, INDUSTRIAL: 56, QUEIJO: 20, OVO: 50, MAIO: 15}, ""),
    ("X-tudo", f"{BURGER} xtudo cheese tudo", {PAO: 70, INDUSTRIAL: 56, QUEIJO: 20, PRESUNTO: 20, BACON: 20, OVO: 50, ALFACE: 15, TOMATE: 30, MILHO: 20, PALHA: 15, MAIO: 20}, ""),
]
for i, (name, alt, parts, note) in enumerate(MADE):
    weight = sum(parts.values())
    food = {"key": f"lanche:{i + 1}", "name": name, "alt": alt}
    for k in KEYS:
        v = sum((TABLE[p][k] or 0) * g / 100 for p, g in parts.items()) / weight * 100
        food[k] = round(v) if k in ("calories", "sodium") else round(v, 1)
    food["measures"] = [["unidade", weight], ["metade", weight / 2]]
    food["source"] = "estimativa pelos ingredientes: " + ", ".join(f"{NAMES[p]} {g} g" for p, g in parts.items()) + (f" ({note})" if note else "")
    foods.append(food)

# ---------- McDonald's: paginas de produto em mcdonalds.com.br, jan/2027. kcal, carbo, gordura, proteina, sodio ----------
MC = {
    "Big Mac": (524, 43, 27, 26, 928), "Quarterão com Queijo": (566, 39, 31, 32, 1052), "Duplo Quarterão": (836, 39, 52, 52, 1257),
    "Cheddar McMelt": (509, 33, 29, 29, 906), "Duplo Cheddar McMelt": (854, 36, 56, 52, 1482), "McNífico Bacon": (595, 40, 34, 32, 1101),
    "Hambúrguer": (242, 29, 8, 13, 469), "Cheeseburger": (291, 30, 12, 15, 647), "Duplo Cheeseburger": (428, 31, 22, 25, 963),
    "Duplo Burger Bacon": (441, 35, 22, 27, 958), "Triplo Burger": (549, 36, 29, 34, 1152), "Tasty Turbo 1 carne": (800, 41, 55, 36, 851),
    "McChicken": (403, 42, 18, 17, 712), "McCrispy Chicken Deluxe": (593, 53, 28, 32, 1125),
    "McFritas média": (295, 35, 15, 4.8, 262), "McFritas grande": (422, 50, 22, 6.9, 375),
    "Chicken McNuggets, 4 unidades": (155, 10, 8.6, 9, 300), "Chicken McNuggets, 6 unidades": (232, 16, 13, 14, 450), "Chicken McNuggets, 10 unidades": (387, 26, 21, 24, 750),
    "Casquinha de baunilha": (170, 31, 3.9, 3.2, None), "McFlurry Ovomaltine Rocks chocolate": (431, 74, 13, 5.2, None),
    "McFlurry Ovomaltine Rocks morango": (453, 86, 9.8, 5.6, None), "McShake Ovomaltine": (635, 120, 13, 10, None),
}
MC_ALT = "mcdonalds mcdonald s bigmac macdonalds macdonald mc mac donalds donald mequi fast food"
skipped = []


def closes(name, kcal, carbs, fat, protein):
    ok = abs(4 * carbs + 9 * fat + 4 * protein - kcal) <= max(15, kcal * 0.1)
    if not ok:
        skipped.append(name)
    return ok


for i, (name, (kcal, carbs, fat, protein, sodium)) in enumerate(MC.items()):
    if closes(name, kcal, carbs, fat, protein):
        extra = " batata frita" if "Fritas" in name else " sorvete" if sodium is None else " nugget frango" if "Nuggets" in name else " lanche sanduíche hambúrguer hamburger"
        foods.append({"key": f"rede:mc{i + 1}", "name": name, "brand": "McDonald's", "alt": MC_ALT + extra, "calories": kcal, "carbs": carbs, "fat": fat, "protein": protein,
                      "fiber": None, "sodium": sodium, "per": "unidade", "measures": [["unidade", 100]], "source": "site do McDonald's Brasil, janeiro de 2027"})

# ---------- Burger King: tabela nutricional oficial em PDF, duas colunas por linha ----------
number = lambda s: float(re.sub(r"\(.*", "", s).replace("*", "").replace(".", "").replace(",", ".").strip() or 0)
seen = set()
for line in Path(sys.argv[1]).read_text(encoding="utf-8").split("\n"):
    parts = re.split(r" {2,}", line.strip())
    for at, grams in enumerate(parts):
        if not re.fullmatch(r"[\d,]+ ?g", grams) or at == 0 or len(parts) < at + 10:
            continue
        size = parts[at - 1] if re.fullmatch(r"pequen[oa]|médi[oa]|grande", parts[at - 1]) else ""
        name = re.sub(r"\s+", " ", re.sub(r"®|TM", "", parts[at - 2 if size else at - 1])).strip()
        cells = parts[at + 1:at + 10]
        if re.search(r"Molho|Ketchup|Mostarda|Maionese|Farofa|Amendoim$|Canudo|Levíssima", name) or not re.search(r"[A-Za-z]{3}", name):
            continue
        kcal, _, carbs, protein, fat, _, _, fiber, sodium = map(number, cells)
        title = name.replace("WHOPPER", "Whopper") + (f", {size}" if size else "")
        g = number(grams.replace("g", ""))
        if title in seen or not closes("BK " + title, kcal, carbs, fat, protein):
            continue
        seen.add(title)
        per = lambda v, d=1: round(v / g * 100, d) if d else round(v / g * 100)
        sweet = re.search(r"Casquinha|Sundae|Mix|Shake", title)
        foods.append({"key": f"rede:bk{len(seen)}", "name": title, "brand": "Burger King", "alt": "burger king bk burguer fast food " + ("sorvete" if sweet else "batata frita" if "Batata" in title else "lanche sanduíche hambúrguer hamburger"),
                      "calories": per(kcal, 0), "carbs": per(carbs), "fat": per(fat), "protein": per(protein), "fiber": per(fiber), "sodium": per(sodium, 0),
                      "measures": [["unidade", g]], "source": "tabela oficial do Burger King Brasil, 2017"})
(DATA / "lanches.json").write_text(json.dumps(foods, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(foods), "lanches; fora porque a conta não fecha:", skipped)
if "-v" in sys.argv:
    for f in foods:
        g = f["measures"][0][1] / 100
        print(f["name"], "|", f.get("brand", ""), f["measures"][0][1], "g:", *(round(f[k] * g, 1) if f[k] is not None else "-" for k in KEYS), f["source"] if f["key"].startswith("lanche") else "")
