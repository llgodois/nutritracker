"""Gera vendor/ocr/{det,rec}.onnx e chars.json a partir dos modelos PP-OCRv6 small (Apache-2.0).

Os modelos vem no pacote rapidocr do PyPI (pasta rapidocr/models). Este script so os deixa menores:
guarda os pesos em 16 bits e, no reconhecimento, mantem apenas os caracteres usados em rotulos em portugues.

Uso: pip install onnx rapidocr==3.10.1 && python3 tools/build-ocr.py <pasta rapidocr/models>
"""
import json
import string
import sys
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

OUT = Path(__file__).parent.parent / "vendor" / "ocr"
KEEP = set(string.ascii_letters + string.digits + string.punctuation + " ÁÀÂÃÇÉÊÍÓÔÕÚÜáàâãçéêíóôõúüñÑ°ºªµμ•·×")


def prune(model):
    """Tira da ultima camada as colunas dos caracteres que nao interessam."""
    chars = next(p.value for p in model.metadata_props if p.key == "character").split("\n")
    weights = [t for t in model.graph.initializer if t.dims and t.dims[-1] > 10000]
    table = [""] + chars[: weights[0].dims[-1] - 2] + [" "]  # 0 e o "vazio" do CTC
    assert len(table) == weights[0].dims[-1], (len(table), weights[0].dims)
    index = [i for i, c in enumerate(table) if i == 0 or c in KEEP]
    for t in weights:
        t.CopyFrom(numpy_helper.from_array(numpy_helper.to_array(t)[..., index], t.name))
    dim = model.graph.output[0].type.tensor_type.shape.dim[-1]
    dim.dim_value = len(index)
    del model.graph.value_info[:]  # tamanhos antigos anotados no arquivo
    del model.metadata_props[:]
    return [table[i] for i in index]


def halve(model):
    casts = []
    for t in model.graph.initializer:
        a = numpy_helper.to_array(t)
        if t.data_type == TensorProto.FLOAT and a.nbytes > 2048:
            assert np.abs(a).max() < 60000
            name = t.name
            t.CopyFrom(numpy_helper.from_array(a.astype(np.float16), name + "_h"))
            casts.append(helper.make_node("Cast", [name + "_h"], [name], to=TensorProto.FLOAT))
    nodes = casts + list(model.graph.node)
    del model.graph.node[:]
    model.graph.node.extend(nodes)


OUT.mkdir(parents=True, exist_ok=True)
for kind in ("det", "rec"):
    m = onnx.load(str(Path(sys.argv[1]) / f"PP-OCRv6_{kind}_small.onnx"))
    if kind == "rec":
        chars = prune(m)
        (OUT / "chars.json").write_text(json.dumps(chars, ensure_ascii=False), encoding="utf-8")
        print(len(chars), "caracteres")
    halve(m)
    onnx.checker.check_model(m)
    onnx.save(m, str(OUT / f"{kind}.onnx"))
