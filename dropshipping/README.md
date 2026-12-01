# Dropshipping: generador de anuncios TikTok/Reels

Genera vídeos verticales (9:16) en inglés para vender productos en EE. UU.,
con voz, subtítulos palabra por palabra y música, usando el pipeline de
MoneyPrinterTurbo.

## Archivos

- `catalog/beauty.json`: catálogo del nicho belleza (5 productos, precios y
  costes estimados, beneficios, oferta, términos de búsqueda y hashtags).
- `build_ads.py`: convierte el catálogo en un lote para `cli.py --batch-file`
  (un vídeo por producto × ángulo de anuncio) y en un archivo de captions.
- `out/`: salida generada (ignorada por git).

Ángulos de anuncio: `problem` (problema/solución), `pov` (testimonio UGC),
`demo` (cómo funciona) y `gift` (regalo de temporada).

## Configuración (una vez)

En `config.toml`:

1. Un proveedor de IA con saldo para escribir los guiones, por ejemplo
   `llm_provider = "openai"`, `openai_api_key` y `openai_model_name`.
2. `pexels_api_keys = ["..."]` (gratis en pexels.com/api) para el vídeo de
   stock, **o** clips reales del producto (ver abajo).

## Uso

```bash
# 1. Construir el lote (por defecto: ángulos problem, pov, demo → 15 vídeos)
python dropshipping/build_ads.py dropshipping/catalog/beauty.json

# Solo algunos productos/ángulos
python dropshipping/build_ads.py dropshipping/catalog/beauty.json \
  --products led-face-mask,ice-roller --angles problem,gift

# 2. Revisar primero los guiones (barato, solo IA)
uv run python cli.py --batch-file dropshipping/out/beauty.jsonl --stop-at script

# 3. Generar los vídeos
uv run python cli.py --batch-file dropshipping/out/beauty.jsonl
```

Los vídeos quedan en `storage/tasks/<task-id>/`. Los captions y hashtags para
publicar están en `dropshipping/out/beauty.captions.md`, en el mismo orden.

## Usar clips reales del producto (recomendado)

El vídeo de stock no muestra tu producto. Descarga los vídeos del proveedor
(AliExpress/CJ suelen incluirlos), guárdalos p. ej. en
`dropshipping/catalog/media/led-mask/` y añádelos al producto:

```json
"media": ["media/led-mask/1.mp4", "media/led-mask/2.mp4"]
```

Las rutas son relativas al catálogo. Con `media` el lote usa
`video_source: local` en lugar de Pexels.

## Cumplimiento

El prompt del guion limita las afirmaciones a lo cosmético (nada de "cura",
"trata", FDA, médicos ni resultados garantizados). Revisa igualmente cada
guion antes de publicar y marca los anuncios como contenido de pago cuando
lo sean.
