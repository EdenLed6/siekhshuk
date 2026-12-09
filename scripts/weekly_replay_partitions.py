"""Partition an oversized, complete weekly replay by exact branch identity.

No price/status reinterpretation. Every event is replayed once, and no branch
spans multiple partitions. Per-partition global baselines must not be summed.
"""
import hashlib
import json
from contextlib import ExitStack
from pathlib import Path

MAX_INPUT_BYTES = 384 * 1024 * 1024

def partition_weekly(raw, directory, *, parts=8, max_bytes=MAX_INPUT_BYTES):
    if not 2 <= parts <= 32 or max_bytes <= 0:
        raise ValueError("Invalid partition limits")
    directory = Path(directory)
    directory.mkdir(exist_ok=False)
    paths, counts = {}, {}
    with Path(raw).open("rb") as source, ExitStack() as stack:
        header_line = source.readline()
        header = json.loads(header_line)
        if header.get("type") != "header" or header.get("version") != 1 or header.get("completeness") != "cached-full-files" or not header.get("chain"):
            raise ValueError("Invalid weekly header")
        streams = {}
        total = 0
        ended = False
        for line in source:
            row = json.loads(line)
            if ended:
                raise ValueError("Records after weekly footer")
            if row.get("type") == "end":
                if type(row.get("count")) is not int or row["count"] != total:
                    raise ValueError("Weekly count mismatch")
                ended = True
                continue
            branch = row.get("branch")
            if row.get("type") != "event" or not isinstance(branch, str) or len(branch.split("|")) != 3 or branch.split("|")[0] != header["chain"]:
                raise ValueError("Invalid weekly branch")
            index = int.from_bytes(hashlib.sha256(branch.encode("utf-8")).digest()[:8], "big") % parts
            if index not in streams:
                path = directory / ("weekly-" + str(index) + ".ndjson")
                paths[index] = path
                counts[index] = 0
                streams[index] = stack.enter_context(path.open("xb"))
                streams[index].write(header_line)
            stream = streams[index]
            if stream.tell() + len(line) + 128 > max_bytes:
                raise ValueError("Weekly partition exceeds memory budget")
            stream.write(line)
            counts[index] += 1
            total += 1
        if not ended:
            raise ValueError("Missing weekly footer")
        for index, stream in streams.items():
            stream.write((json.dumps({"type":"end","count":counts[index]}, separators=(",",":")) + "\n").encode())
    if sum(counts.values()) != total:
        raise ValueError("Weekly partition count mismatch")
    return [(paths[i], counts[i]) for i in sorted(paths)]

def weekly_outcomes(data):
    """Count final canonical outcomes for identities touched by this weekly input.

    These are not raw retailer stock flags and not the complete physical baseline.
    """
    rows=data["weeklyRows"]
    physical=data["physical"]
    counts=physical["byView"].get("weekly",{"identities":0,"available":0,"notAvailable":0})
    states=physical["byViewStatus"].get("weekly",{})
    keys={"identities","available","notAvailable"}
    allowed={"available","unverified","inactive","conflict","stale","absent","failed"}
    if (type(rows) is not int or rows<0 or set(counts)!=keys or not set(states)<=allowed or
        any(type(n) is not int or n<0 for n in [*counts.values(),*states.values()]) or
        counts["identities"]>rows or counts["available"]+counts["notAvailable"]!=counts["identities"] or
        sum(states.values())!=counts["identities"] or states.get("available",0)!=counts["available"]):
        raise ValueError("Weekly outcome count mismatch")
    return dict(counts),dict(states)

def summarize_captured_chains(records):
    """Sum only branch-disjoint, chain-specific weekly identities, not ranges."""
    identities={"identities":0,"available":0,"notAvailable":0}
    states={}
    seen=set()
    completed=0
    rows=0
    for record in records:
        chain=record["chain"]
        if chain in seen:raise ValueError("Duplicate replay chain")
        seen.add(chain)
        if record.get("replay")!="completed":continue
        if record["capture"]!="captured":raise ValueError("Uncaptured replay result")
        counts,breakdown=weekly_outcomes({"weeklyRows":record["weeklyRows"],"physical":{
            "byView":{"weekly":record["weeklyIdentities"]},
            "byViewStatus":{"weekly":record["weeklyResolvedStatuses"]}}})
        rows+=record["weeklyRows"]
        completed+=1
        for key,n in counts.items():identities[key]+=n
        for key,n in breakdown.items():states[key]=states.get(key,0)+n
    return {"chainsCompleted":completed,"weeklyRows":rows,"weeklyIdentities":identities,
            "weeklyResolvedStatuses":states,"scope":"captured-chain weekly identities only"}
