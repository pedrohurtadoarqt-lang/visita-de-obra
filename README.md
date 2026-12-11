# Visita de Obra

PWA para arquitectos, aparejadores y jefes de obra: graba la visita de forma continua, permite hacer fotos sin detener la grabación y genera automáticamente el **Acta de Visita de Obra** en **PDF** y **Word (.docx)**.

**App publicada:** https://pedrohurtadoarqt-lang.github.io/visita-de-obra/

## Uso

1. Abre la app en el móvil e instálala (iPhone: Safari → Compartir → *Añadir a pantalla de inicio*; Android: Chrome → ⋮ → *Instalar app*).
2. En **Ajustes** introduce tus claves de AssemblyAI y de Anthropic (se guardan solo en el dispositivo) y pulsa *Probar conexión*.
3. Pulsa **Iniciar nueva visita** y di en voz alta la obra, la dirección y quién está presente.
4. Pulsa **FOTO** cuando quieras: cada foto queda ligada al instante exacto de la grabación.
5. **Finalizar visita** → la app transcribe, identifica a los interlocutores y redacta el acta. Revísala, corrige lo que haga falta y descárgala en PDF o Word.

Sin cobertura, el audio y las fotos se guardan en el móvil y se procesan solos al recuperar la conexión.

## Arquitectura

- **Frontend sin servidor:** React + Vite + Tailwind, PWA con service worker (vite-plugin-pwa). Alojado en GitHub Pages.
- **Almacenamiento offline:** IndexedDB (`idb`). El audio se guarda en trozos de 5 s mientras se graba, para no perder nada si el móvil se apaga.
- **Audio:** `MediaRecorder` a 64 kbps (Opus en Android/Chrome, AAC en iPhone). Si el sistema corta el micrófono, se abre un tramo nuevo con su desfase temporal para mantener las fotos alineadas.
- **Fotos:** cámara dentro de la app (no se sale de la página, así no se corta el audio), redimensionadas a 1200 px en JPEG (~400 KB).
- **Paso 1 – Transcripción + diarización:** AssemblyAI (servidor EU por defecto), `speaker_labels`, español. Se usa AssemblyAI y no Deepgram porque Deepgram no admite llamadas directas desde el navegador.
- **Paso 2 – Redacción multimodal:** Claude (`claude-opus-5-5` por defecto) recibe la transcripción con tiempos y cada foto con su marca de tiempo y la conversación de ±1 min; devuelve el acta como JSON estructurado (salida estructurada con esquema Zod). Una comprobación posterior garantiza que cada foto aparece exactamente una vez.
- **Exportación:** `docx` y `pdfmake`, generados en el propio móvil.

El procesado es reanudable: cada paso (subida, transcripción, acta) se guarda en el dispositivo.

### Limitación conocida (iPhone)

Una web no puede grabar con la pantalla bloqueada ni con otra app en primer plano. La app mantiene la pantalla encendida (Wake Lock) mientras graba; si el sistema corta el micrófono, se reanuda en un tramo nuevo al volver.

## Desarrollo

```bash
npm install
npm run dev      # servidor local
npx vitest run   # pruebas
npm run build    # compilación (BASE_PATH=/ para servir en raíz)
```

Cada push a `main` se publica automáticamente en GitHub Pages (`.github/workflows/deploy.yml`).
