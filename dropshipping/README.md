# Dropshipping: generador de anuncios TikTok/Reels

## Plan de negocio (belleza, EE. UU.)

- **Producto estrella:** varita facial frío/calor (`contrast-sculptor`) a
  $59.99 + gua sha como complemento por $19.99. Es la categoría de dispositivo
  más vendida en el Black Friday 2026 de TikTok Shop (la marca líder la vende a
  $150–200), lo que nos da un precio de referencia alto. Nunca se usan nombres
  de marcas de la competencia.
- **Segunda prueba:** mascarilla LED a $79.99 + serum. Hay más competencia y
  más riesgo regulatorio (solo afirmaciones cosméticas).
- **Resto del catálogo:** solo como complementos o contenido orgánico. Con
  precios de $20–35 no aguantan un CPA de Meta de $40–60.
- **Regla de rentabilidad:** antes de gastar en anuncios, ejecuta
  `python dropshipping/economics.py dropshipping/catalog/beauty.json --cpa <tu CPA>`.
  Si el CPA real supera el *BE CPA*, se pierde dinero en cada venta.

### Fase de prueba de anuncios

1. Pedir una muestra al proveedor y grabar clips reales (unboxing, uso, antes/después).
2. Lanzar de 10 a 15 vídeos (todos los ángulos) en una campaña ABO, con
   $20–30 por conjunto de anuncios y día, durante 4–5 días. Presupuesto: unos
   $500–800.
3. Cortar los anuncios con una tasa de enganche (3 s) inferior al 25 % o un
   CTR inferior al 1 %. Escalar en un 20 % al día los que tengan CPA < BE CPA.
4. Si no hay ningún anuncio con CPA < BE CPA tras unos $500, se cambia de
   ángulo o de producto. No se insiste.

Genera vídeos verticales (9:16) en inglés para vender productos en EE. UU.,
con voz, subtítulos palabra por palabra y música, usando el pipeline de
MoneyPrinterTurbo.

## Archivos

- `catalog/beauty.json`: catálogo del nicho belleza (5 productos, precios y
  costes estimados, beneficios, oferta, términos de búsqueda y hashtags).
- `build_ads.py`: convierte el catálogo en un lote para `cli.py --batch-file`
  (un vídeo por producto × ángulo de anuncio) y en un archivo de captions.
- `hooks/wand-hooks.json`: 17 hooks para la varita, adaptados de las 50 fórmulas
  (Organic Ecom). Con `--hooks` se genera un vídeo por hook con el mismo cuerpo,
  para medir solo el hook: `python dropshipping/build_ads.py dropshipping/catalog/beauty.json --hooks dropshipping/hooks/wand-hooks.json --platform meta`.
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
