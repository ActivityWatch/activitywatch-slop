#!/usr/bin/env python3
"""One-way mirror: copy buckets and events from the prod AW instance into slop.

Prod is only ever read (GET requests through ReadOnlyClient). Slop gets the
same bucket ids, so the webui shows prod hosts as-is. Re-running is
incremental: for each bucket, the tail of slop events from the last mirrored
timestamp onward is dropped and re-copied, which picks up heartbeat-extended
events.

Buckets that exist only in slop (e.g. experiment telemetry) are never touched.

    scripts/mirror-prod.py                    # full history, all buckets
    scripts/mirror-prod.py --since 90d        # first import, last 90 days only
    scripts/mirror-prod.py --buckets aw-watcher-window_erb-m2.localdomain
    AW_PROD_APIKEY=... scripts/mirror-prod.py # if prod requires an API key
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

PROD_PORT = 5600
SLOP_PORT = 5688
CHUNK = timedelta(days=31)


class Client:
    def __init__(self, port: int, apikey: str | None = None):
        self.base = f"http://127.0.0.1:{port}/api/0"
        self.apikey = apikey

    def _req(self, method: str, path: str, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method)
        req.add_header("Content-Type", "application/json")
        if self.apikey:
            req.add_header("Authorization", f"Bearer {self.apikey}")
        with urllib.request.urlopen(req, timeout=300) as r:
            raw = r.read()
        return json.loads(raw) if raw else None

    def get(self, path: str):
        return self._req("GET", path)

    def info(self):
        return self.get("/info")

    def buckets(self) -> dict:
        return self.get("/buckets/")

    def events(self, bucket: str, start=None, end=None, limit=-1) -> list:
        q = {"limit": str(limit)}
        if start:
            q["start"] = start.isoformat()
        if end:
            q["end"] = end.isoformat()
        return self.get(f"/buckets/{_q(bucket)}/events?{urllib.parse.urlencode(q)}")


class ReadOnlyClient(Client):
    """Prod: GET only. Any other method is a bug."""

    def _req(self, method, path, body=None):
        if method != "GET":
            raise RuntimeError(f"refusing {method} {path} against prod")
        return super()._req(method, path, body)


class SlopClient(Client):
    def create_bucket(self, b: dict):
        self._req(
            "POST",
            f"/buckets/{_q(b['id'])}",
            {"client": b.get("client", "mirror-prod"), "type": b["type"],
             # legacy prod buckets may have whitespace in hostname, which create rejects
             "hostname": re.sub(r"\s+", "_", b["hostname"])},
        )

    def insert(self, bucket: str, events: list):
        for i in range(0, len(events), 5000):
            self._req("POST", f"/buckets/{_q(bucket)}/events", events[i : i + 5000])

    def delete_event(self, bucket: str, eid):
        self._req("DELETE", f"/buckets/{_q(bucket)}/events/{eid}")


def _q(s: str) -> str:
    return urllib.parse.quote(s, safe="")


def _ts(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def _parse_since(s: str) -> datetime:
    if s.endswith("d"):
        return datetime.now(timezone.utc) - timedelta(days=int(s[:-1]))
    return _ts(s).astimezone(timezone.utc)


def _strip(e: dict) -> dict:
    return {"timestamp": e["timestamp"], "duration": e["duration"], "data": e["data"]}


def mirror_bucket(prod: Client, slop: SlopClient, b: dict, slop_buckets: dict, since):
    bid = b["id"]
    now = datetime.now(timezone.utc) + timedelta(days=1)
    if bid not in slop_buckets:
        slop.create_bucket(b)
        start = since or _ts(b.get("created") or "2010-01-01T00:00:00+00:00")
    else:
        last = slop.events(bid, limit=1)
        if last:
            start = _ts(last[0]["timestamp"])
            # drop the overlapping tail; it is re-copied from prod below
            for e in slop.events(bid, start=start):
                slop.delete_event(bid, e["id"])
        else:
            start = since or _ts(b.get("created") or "2010-01-01T00:00:00+00:00")

    seen: set = set()
    copied = 0
    t = start
    while t < now:
        t2 = min(t + CHUNK, now)
        batch = [e for e in prod.events(bid, start=t, end=t2) if e["id"] not in seen]
        seen.update(e["id"] for e in batch)
        if batch:
            slop.insert(bid, [_strip(e) for e in batch])
            copied += len(batch)
        t = t2
    return copied


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--prod-port", type=int, default=PROD_PORT)
    ap.add_argument("--slop-port", type=int, default=SLOP_PORT)
    ap.add_argument("--since", help="first-import cutoff: '90d' or ISO date")
    ap.add_argument("--buckets", help="comma-separated bucket ids (default: all)")
    args = ap.parse_args(argv)

    if args.prod_port == args.slop_port:
        sys.exit("prod and slop ports must differ")
    prod = ReadOnlyClient(args.prod_port, os.environ.get("AW_PROD_APIKEY"))
    slop = SlopClient(args.slop_port, os.environ.get("AW_SLOP_APIKEY"))

    pi, si = prod.info(), slop.info()
    if si.get("profile") != "slop":
        sys.exit(f"target on :{args.slop_port} reports profile={si.get('profile')!r}, not 'slop'; refusing")
    if pi.get("device_id") == si.get("device_id"):
        sys.exit("prod and slop report the same device_id; refusing")

    since = _parse_since(args.since) if args.since else None
    pb, sb = prod.buckets(), slop.buckets()
    wanted = set(args.buckets.split(",")) if args.buckets else None
    total = 0
    failed: list = []
    for bid, b in sorted(pb.items()):
        if wanted and bid not in wanted:
            continue
        try:
            n = mirror_bucket(prod, slop, b, sb, since)
        except urllib.error.HTTPError as e:
            failed.append(bid)
            print(f"   FAILED  {bid}: HTTP {e.code} {e.read()[:200]!r}", flush=True)
            continue
        total += n
        print(f"{n:>9}  {bid}", flush=True)
    print(f"mirrored {total} events from :{args.prod_port} (profile={pi.get('profile')}) to :{args.slop_port}")
    if failed:
        print(f"{len(failed)} bucket(s) failed: {', '.join(failed)}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
