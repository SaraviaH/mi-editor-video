# Mi Editor de Video (Cloud GPU)

Editor de video web personal diseñado para funcionar **sin lag en laptops modestas** (edita sobre copias *proxy* ligeras en 480p y renderiza en Full HD 1080p con **GPU NVIDIA T4** en Modal.com guardando directo en Google Drive).

## Arquitectura

- **`frontend/`**: Interfaz React + TypeScript + Vite + Tailwind + Zustand desplegada en **Netlify**.
- **`backend/`**: Motor Python + FastAPI + FFmpeg (`h264_nvenc`) desplegado en **Modal.com** (GPU bajo demanda, escala a \$0 cuando no renderizas).
- **Google Drive**: Almacenamiento automático en la carpeta `MiEditorVideo/`:
  - `01_Originales/` — tus clips originales en alta calidad
  - `02_Proxies/` — copias ligeras 480p generadas por GPU
  - `03_Proyectos/` — archivos `.json` con tu timeline
  - `04_Renderizados/` — videos finales listos para descargar

## Atajos de teclado

| Tecla | Acción |
| :--- | :--- |
| `Espacio` | Reproducir / Pausar |
| `S` | Dividir clip en el cabezal |
| `Supr` / `Backspace` | Eliminar clip o texto seleccionado |
| `Ctrl + Z` / `Ctrl + Y` | Deshacer / Rehacer |

## Cómo conectar todo y desplegar

Sigue la guía paso a paso en [`SETUP.md`](./SETUP.md).
