# Dewy Awake: sección "Scroll parallax" para el tema Horizon

Copia versionada de los archivos instalados en el tema de Shopify:

- `sections/scroll-parallax.liquid`: la sección. Carga GSAP 3.12.5 y ScrollTrigger
  desde cdnjs, solo en las páginas que la usan.
- `blocks/_parallax-panel.liquid`: cada panel (imagen + titular, editables).
- `assets/scroll-parallax.js`: comportamiento (escala 0.7→1.2 y opacidad 0→1 en
  600px con `power2.out`; parallax 20 % más lento; respeta "reducir movimiento").
- `assets/scroll-parallax.css`: estilos.

También se añadieron al tema las etiquetas del editor en
`locales/en.default.schema.json` (`names.scroll_parallax`, `names.parallax_panel`,
`settings.parallax_image_width`, `info.scroll_parallax_motion`).

## Página de ventas (secciones `sp-*`)

Secciones editables al estilo de PagePilot, usadas por la plantilla
`templates/product.frame.json` (asignada al marco de vídeo):

- `sp-urgency`: barra de urgencia ("Order by Dec 16 for Christmas delivery").
- `sp-badges`: sellos de confianza (envío, entrega, sonido, garantía).
- `sp-feature`: imagen y texto; si no eliges imagen, usa la foto n.º X del producto.
- `sp-steps`: "cómo funciona" en 3 pasos.
- `sp-compare`: tabla comparativa.
- `sp-faq`: preguntas frecuentes desplegables (`<details>`).
- `sp-guarantee`: garantía con botón de compra.

Estilos compartidos en `assets/sales-page.css`. Sin reseñas inventadas: las
reseñas reales llegarán con una app como Judge.me tras las primeras ventas.
