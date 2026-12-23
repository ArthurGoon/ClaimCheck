"""Sorteia afirmações do FEVER para a avaliação, com o mesmo número por classe e semente fixa.

    python3 eval/amostra_fever.py shared_task_dev.jsonl --semente 2026 --saida eval/fever.json
    python3 eval/amostra_fever.py shared_task_dev.jsonl --semente 2027 --saida eval/fever_novas.json \
        --fora eval/fever.json eval/fever_ajuste.json

Com --fora, o sorteio pula as afirmações dos arquivos citados e também as que se apoiam nos mesmos artigos.
O arquivo de entrada é o conjunto de desenvolvimento público do FEVER (https://fever.ai/dataset/fever.html).
"""

import argparse
import json
import random
from pathlib import Path

ROTULO = {"SUPPORTS": "supported", "REFUTES": "refuted", "NOT ENOUGH INFO": "not_enough_evidence"}

args = argparse.ArgumentParser()
args.add_argument("entrada", type=Path)
args.add_argument("--semente", type=int, default=2026)
args.add_argument("--por-classe", type=int, default=80)
args.add_argument("--fora", type=Path, nargs="*", default=[])
args.add_argument("--saida", type=Path, required=True)
args = args.parse_args()


def artigos(linha):
    return {e[2] for conjunto in linha["evidence"] for e in conjunto if e[2]}


linhas = [json.loads(l) for l in args.entrada.read_text(encoding="utf-8").splitlines() if l.strip()]
ids_fora = {int(a["id"].split("-")[1]) for arquivo in args.fora for a in json.loads(arquivo.read_text(encoding="utf-8"))}
artigos_fora = set().union(*(artigos(l) for l in linhas if l["id"] in ids_fora))
sorteio = random.Random(args.semente)
amostra = []
for original, rotulo in ROTULO.items():
    grupo = [l for l in linhas if l["label"] == original and l["id"] not in ids_fora and not artigos(l) & artigos_fora]
    for l in sorteio.sample(sorted(grupo, key=lambda l: l["id"]), args.por_classe):
        amostra.append({"id": f"fever-{l['id']}", "lang": "en", "label": rotulo, "claim": l["claim"]})
sorteio.shuffle(amostra)
args.saida.write_text("[\n" + ",\n".join("  " + json.dumps(a, ensure_ascii=False) for a in amostra) + "\n]\n", encoding="utf-8")
print(len(amostra), "afirmações em", args.saida)
