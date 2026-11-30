"""Export a single run journal as JSON for comparisons and ablations."""
import argparse
import json
from collections import Counter
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("task", type=Path)
parser.add_argument("--mode", required=True,
                    choices=["native", "full", "without-abi", "without-ecl", "without-rme"])
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()

def read_jsonl(path):
    with path.open(encoding="utf-8") as stream:
        return [json.loads(line) for line in stream if line.strip()]

run = args.task / "run"
population = read_jsonl(run / "population.jsonl")
journal = run / "vcr" / "events.jsonl"
events = read_jsonl(journal) if journal.is_file() else []
if (args.mode == "native") == bool(events):
    parser.error("journal does not match the requested native or VCR run")
scores = {row["candidate"]: row for row in events if row["type"] == "score"}
data = {
    "task": args.task.name,
    "mode": args.mode,
    "budget": json.loads((run / "budget.json").read_text(encoding="utf-8")),
    "population": population,
    "event_counts": Counter(row["type"] for row in events),
    "latest_scores": list(scores.values()),
    "provider_exposure": [row for row in events if row["type"] == "provider"],
}
args.output.parent.mkdir(parents=True, exist_ok=True)
with args.output.open("x", encoding="utf-8") as stream:
    json.dump(data, stream, ensure_ascii=False, indent=2, allow_nan=False)
    stream.write("\n")
