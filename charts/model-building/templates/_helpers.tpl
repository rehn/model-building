{{- define "mb.name" -}}
{{- .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "mb.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 50 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 50 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "mb.labels" -}}
app.kubernetes.io/name: {{ include "mb.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{- end -}}

{{/* Selector labels for one part: include "mb.selector" (list . "api") */}}
{{- define "mb.selector" -}}
{{- $ := index . 0 -}}
app.kubernetes.io/name: {{ include "mb.name" $ }}
app.kubernetes.io/instance: {{ $.Release.Name }}
app.kubernetes.io/component: {{ index . 1 }}
{{- end -}}

{{- define "mb.image" -}}
{{- $ := index . 0 -}}
{{- $img := index . 1 -}}
{{- printf "%s/%s:%s" $.Values.image.registry $img.repository (default $.Chart.AppVersion $img.tag) -}}
{{- end -}}

{{/* The address people open: publicUrl, else the route's or the ingress's host. */}}
{{- define "mb.publicUrl" -}}
{{- if .Values.publicUrl -}}
{{- .Values.publicUrl | trimSuffix "/" -}}
{{- else if and .Values.httpRoute.enabled .Values.httpRoute.hostnames -}}
{{- printf "%s://%s" (ternary "https" "http" .Values.httpRoute.tls) (first .Values.httpRoute.hostnames) -}}
{{- else if and .Values.ingress.enabled .Values.ingress.host -}}
{{- printf "%s://%s" (ternary "https" "http" .Values.ingress.tls.enabled) .Values.ingress.host -}}
{{- else -}}
{{- fail "Set publicUrl (the address people open, like https://hus.example.se), or enable the httpRoute (or the ingress) with a host." -}}
{{- end -}}
{{- end -}}

{{/* Checks the values make sense together. */}}
{{- define "mb.validate" -}}
{{- $t := .Values.database.type -}}
{{- if not (has $t (list "sqlite" "postgres")) -}}
{{- fail (printf "database.type must be sqlite or postgres, not %q." $t) -}}
{{- end -}}
{{- if and (eq $t "sqlite") (gt (int .Values.api.replicas) 1) -}}
{{- fail "SQLite allows one API pod: set api.replicas to 1, or use database.type=postgres." -}}
{{- end -}}
{{- $pg := .Values.database.postgres -}}
{{- if and (eq $t "postgres") (not $pg.url) (not $pg.existingSecret) -}}
{{- fail "With database.type=postgres, set database.postgres.url or database.postgres.existingSecret." -}}
{{- end -}}
{{- end -}}

{{/* Where the API finds DATABASE_URL, as a secretKeyRef body (name + key). */}}
{{- define "mb.databaseUrlRef" -}}
{{- $pg := .Values.database.postgres -}}
{{- if $pg.existingSecret -}}
name: {{ $pg.existingSecret }}
key: {{ $pg.existingSecretKey }}
{{- else -}}
name: {{ include "mb.fullname" . }}
key: DATABASE_URL
{{- end -}}
{{- end -}}

{{- define "mb.podSecurity" -}}
runAsNonRoot: true
seccompProfile:
  type: RuntimeDefault
{{- end -}}

{{- define "mb.containerSecurity" -}}
allowPrivilegeEscalation: false
capabilities:
  drop: [ALL]
{{- end -}}

{{/* A storage quantity (1Gi, 500Mi, 2T ...) in bytes, as a float. */}}
{{- define "mb.bytes" -}}
{{- $q := toString . -}}
{{- $m := dict "Ki" 1024.0 "Mi" 1048576.0 "Gi" 1073741824.0 "Ti" 1099511627776.0 "K" 1000.0 "M" 1000000.0 "G" 1000000000.0 "T" 1000000000000.0 "" 1.0 -}}
{{- $num := regexFind "^[0-9.]+" $q -}}
{{- $unit := trimPrefix $num $q -}}
{{- mulf (float64 $num) (get $m $unit) -}}
{{- end -}}

{{/* The size to ask for on the data PVC: the setting, but never less than the volume already has (a PVC cannot shrink, so an upgrade would fail). */}}
{{- define "mb.pvcSize" -}}
{{- $size := .Values.database.sqlite.persistence.size -}}
{{- $old := lookup "v1" "PersistentVolumeClaim" .Release.Namespace (printf "%s-data" (include "mb.fullname" .)) -}}
{{- if $old -}}
{{- $have := dig "spec" "resources" "requests" "storage" "" $old -}}
{{- if and $have (gt (include "mb.bytes" $have | float64) (include "mb.bytes" $size | float64)) -}}{{- $size = $have -}}{{- end -}}
{{- end -}}
{{- $size -}}
{{- end -}}
