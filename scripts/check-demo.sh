#!/bin/sh
set -eu
docker build -t civicresolve .
id=$(docker run -d -p 127.0.0.1::8000 civicresolve)
trap 'docker rm -f "$id" >/dev/null' EXIT
base="http://$(docker port "$id" 8000/tcp)"
docker exec "$id" python -m unittest discover -s tests -v
curl -fsS --retry 10 --retry-all-errors --retry-delay 3 "$base/api/health" | grep -q online
curl -fsS "$base/" | grep -qi '<html'
echo "API and web interface responded."
