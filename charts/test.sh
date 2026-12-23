#!/usr/bin/env bash
# Tests for the Helm chart: renders it with helm template in each setup and checks the output.
# Usage: charts/test.sh   (needs helm 3.8+ on PATH)
set -uo pipefail
cd "$(dirname "$0")/model-building"

fails=0
render() { helm template hus . --namespace hus "$@" 2>&1; }
# doc KIND NAME: one rendered document (between --- separators) by kind and name
doc() { awk -v k="kind: $1" -v n="  name: $2" 'BEGIN{RS="\n---\n"} index($0, k"\n") && index($0, n"\n")' <<<"$out"; }
ok()  { printf '  ok   %s\n' "$1"; }
bad() { printf '  FAIL %s\n' "$1"; fails=$((fails + 1)); }
has()     { grep -qF -- "$2" <<<"$1" && ok "$3" || bad "$3 (missing: $2)"; }
hasnt()   { grep -qF -- "$2" <<<"$1" && bad "$3 (found: $2)" || ok "$3"; }
renders() { [ $? -eq 0 ] && ok "$1 renders" || { bad "$1 does not render"; echo "$out" | head -5; }; }
refuses() { local msg=$1; shift; out=$(render "$@"); if [ $? -ne 0 ] && grep -qF -- "$msg" <<<"$out"; then ok "refused: $msg"; else bad "not refused: $msg"; echo "$out" | head -3; fi; }

echo "lint"
helm lint . --set publicUrl=https://hus.example.se >/dev/null && ok "helm lint" || bad "helm lint"
for f in ci/*-values.yaml; do helm lint . -f "$f" >/dev/null && ok "helm lint $f" || bad "helm lint $f"; done

echo "SQLite (default): one API pod, database on a kept PVC"
out=$(render --set publicUrl=https://hus.example.se --set adminEmail=me@example.se); renders "default"
api=$(doc Deployment hus-model-building-api)
has "$api" "replicas: 1" "one API pod"
has "$api" "type: Recreate" "old pod stops before the new one opens the file"
has "$api" "mountPath: /data" "data volume mounted at /data"
has "$api" "claimName: hus-model-building-data" "data volume is the chart's PVC"
has "$api" "value: /data/model-building.db" "DATABASE_PATH on the volume"
has "$api" "mountPath: /tmp" "writable /tmp (the root filesystem is read-only)"
has "$api" 'value: "https://hus.example.se"' "PUBLIC_URL"
has "$api" 'value: "me@example.se"' "ADMIN_EMAIL"
has "$api" "fsGroup: 65532" "PVC writable by the nonroot user"
has "$api" "docker.io/rehn/model-building-api:$(awk '/^appVersion:/{gsub(/"/,"",$2); print $2}' Chart.yaml)" "API image tag defaults to appVersion"
hasnt "$api" "DATABASE_URL" "no DATABASE_URL"
pvc=$(doc PersistentVolumeClaim hus-model-building-data)
has "$pvc" "storage: 1Gi" "PVC size"
has "$pvc" 'helm.sh/resource-policy: keep' "PVC survives helm uninstall"
web=$(doc Deployment hus-model-building-web)
has "$web" 'value: "http://hus-model-building-api:8080"' "web finds the API service"
has "$web" "docker.io/rehn/model-building-web:" "web image"
has "$(doc Service hus-model-building-api)" "port: 8080" "API service"
has "$(doc Service hus-model-building-web)" "port: 3000" "web service"
hasnt "$out" "kind: Secret" "no secret without Postgres"
hasnt "$out" "kind: Ingress" "no ingress unless asked"
hasnt "$out" "kind: HTTPRoute" "no route unless asked"

out=$(render --set publicUrl=https://hus.example.se --set image.api.tag=0.1.0); renders "image tag"
has "$(doc Deployment hus-model-building-api)" "docker.io/rehn/model-building-api:0.1.0" "image.api.tag"

out=$(render --set publicUrl=https://hus.example.se --set database.sqlite.persistence.existingClaim=my-claim); renders "existing claim"
has "$(doc Deployment hus-model-building-api)" "claimName: my-claim" "uses the existing claim"
hasnt "$out" "kind: PersistentVolumeClaim" "creates no PVC of its own"

echo "Ingress"
out=$(render --set ingress.enabled=true --set ingress.host=hus.example.se --set ingress.tls.enabled=true --set ingress.tls.secretName=hus-tls); renders "ingress"
has "$(doc Deployment hus-model-building-api)" 'value: "https://hus.example.se"' "PUBLIC_URL from the ingress host"
ing=$(doc Ingress hus-model-building)
has "$ing" 'host: "hus.example.se"' "ingress host"
has "$ing" "name: hus-model-building-web" "ingress points at the web service"
has "$ing" "secretName: hus-tls" "ingress TLS"
out=$(render --set ingress.enabled=true --set ingress.host=hus.example.se); renders "ingress without TLS"
has "$(doc Deployment hus-model-building-api)" 'value: "http://hus.example.se"' "http PUBLIC_URL without TLS"

echo "HTTPRoute (Gateway API)"
out=$(render --set httpRoute.enabled=true --set 'httpRoute.hostnames[0]=hus.example.se' --set 'httpRoute.parentRefs[0].name=gw' --set 'httpRoute.parentRefs[0].namespace=gateway-system' --set httpRoute.tls=true); renders "httproute"
has "$(doc Deployment hus-model-building-api)" 'value: "https://hus.example.se"' "PUBLIC_URL from the route's hostname"
route=$(doc HTTPRoute hus-model-building)
has "$route" "apiVersion: gateway.networking.k8s.io/v1" "Gateway API v1"
has "$route" '- "hus.example.se"' "hostname"
has "$route" "name: gw" "parent Gateway"
has "$route" "namespace: gateway-system" "its namespace"
has "$route" "name: hus-model-building-web" "route points at the web service"
has "$route" "port: 3000" "on the service port"
refuses "httpRoute.enabled needs httpRoute.parentRefs" --set httpRoute.enabled=true --set 'httpRoute.hostnames[0]=hus.example.se'
refuses "httpRoute.enabled needs httpRoute.hostnames" --set httpRoute.enabled=true --set 'httpRoute.parentRefs[0].name=gw'
refuses "Use either ingress or httpRoute" --set httpRoute.enabled=true --set 'httpRoute.hostnames[0]=a.example.se' --set 'httpRoute.parentRefs[0].name=gw' --set ingress.enabled=true --set ingress.host=a.example.se

echo "Your own Postgres"
out=$(render --set publicUrl=https://hus.example.se --set database.type=postgres --set database.postgres.url='postgres://u:p@db.example.se/hus' --set api.replicas=2); renders "postgres url"
has "$(doc Secret hus-model-building)" "DATABASE_URL: $(printf 'postgres://u:p@db.example.se/hus' | base64 -w0)" "URL in the app secret"
api=$(doc Deployment hus-model-building-api)
has "$api" "key: DATABASE_URL" "API reads DATABASE_URL"
has "$api" "name: hus-model-building" "from the chart's secret"
has "$api" "replicas: 2" "more than one API pod is fine with Postgres"
has "$api" "type: RollingUpdate" "rolling updates with Postgres"
hasnt "$api" "mountPath: /data" "no data volume on the API"
hasnt "$out" "kind: PersistentVolumeClaim" "no SQLite PVC"
out=$(render --set publicUrl=https://hus.example.se --set database.type=postgres --set database.postgres.existingSecret=pgsec --set database.postgres.existingSecretKey=url); renders "postgres secret"
api=$(doc Deployment hus-model-building-api)
has "$api" "name: pgsec" "secret name"
has "$api" "key: url" "secret key"
hasnt "$out" "kind: Secret" "no URL copied into a secret of the chart's"

echo "Refused setups"
refuses "publicUrl" --set adminEmail=me@example.se
refuses "SQLite allows one API pod" --set publicUrl=https://hus.example.se --set api.replicas=2
refuses "database.postgres.url or database.postgres.existingSecret" --set publicUrl=https://hus.example.se --set database.type=postgres
refuses "database.type" --set publicUrl=https://hus.example.se --set database.type=mysql

echo
[ $fails -eq 0 ] && echo "all chart tests passed" || { echo "$fails chart test(s) failed"; exit 1; }
