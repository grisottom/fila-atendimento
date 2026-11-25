{{/* URL pública (com porta) de um host: https://host:porta */}}
{{- define "sat.url" -}}
{{- printf "%s://%s:%s" .root.Values.exposure.scheme .host .root.Values.exposure.port -}}
{{- end -}}

{{/* Imagem de um componente construído pela pipeline */}}
{{- define "sat.image" -}}
{{- printf "%s/%s:%s" .root.Values.image.registry .name .root.Values.image.tag -}}
{{- end -}}

{{/* Labels comuns; recebe dict "root" e "name" */}}
{{- define "sat.labels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: sat-atendimento
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
{{- end -}}
