"""Sorteia a amostra do FEVER usada na avaliação (80 afirmações por classe, semente fixa).

    python3 eval/amostra_fever.py shared_task_dev.jsonl

O arquivo de entrada é o conjunto de desenvolvimento público do FEVER (https://fever.ai/dataset/fever.html).
"""

import json
import random
import sys
from pathlib import Path

POR_CLASSE = 80
ROTULO = {"SUPPORTS": "supported", "REFUTES": "refuted", "NOT ENOUGH INFO": "not_enough_evidence"}

linhas = [json.loads(l) for l in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines() if l.strip()]
sorteio = random.Random(2026)
amostra = []
for original, rotulo in ROTULO.items():
    grupo = sorted((l for l in linhas if l["label"] == original), key=lambda l: l["id"])
    for l in sorteio.sample(grupo, POR_CLASSE):
        amostra.append({"id": f"fever-{l['id']}", "lang": "en", "label": rotulo, "claim": l["claim"]})
sorteio.shuffle(amostra)
saida = Path(__file__).with_name("fever.json")
saida.write_text("[\n" + ",\n".join("  " + json.dumps(a, ensure_ascii=False) for a in amostra) + "\n]\n", encoding="utf-8")
print(len(amostra), "afirmações em", saida)
