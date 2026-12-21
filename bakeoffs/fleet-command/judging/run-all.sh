#!/usr/bin/env bash
# Runs every packet for one seat, sequentially: bash run-all.sh <seat 1|2|3>
set -u
cd "$(dirname "$0")"
seat="$1"
for f in packets/*__seat"${seat}".json; do
  node run-seat.mjs "$f" || true
done
echo "seat ${seat} finished"
