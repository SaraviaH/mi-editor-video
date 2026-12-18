# Guía de conexión paso a paso (GitHub + Google Drive + Modal + Netlify)

## Paso 1: Subir este repositorio a GitHub
1. Crea un repositorio vacío (puede ser **Privado**) en https://github.com/new (por ejemplo `mi-editor-video`).
2. Conecta el remoto y sube la rama `main`:
   ```powershell
   git remote add origin https://github.com/SaraviaH/mi-editor-video.git
   git push -u origin main
   ```

---

## Paso 2: Obtener credenciales de tu Google Drive (gratis, sin tarjeta)
1. Entra a https://console.cloud.google.com/ y crea un proyecto nuevo (ej. `mi-editor-video`).
2. En el menú ve a **APIs y servicios → Biblioteca**, busca **Google Drive API** y pulsa **Habilitar**.
3. Ve a **APIs y servicios → Pantalla de consentimiento de OAuth**:
   - Tipo: **Externo** (en modo *Prueba*).
   - Agrega tu correo (`josesaraviahuaman@gmail.com`) en **Usuarios de prueba**.
4. Ve a **APIs y servicios → Credenciales → + Crear credenciales → ID de cliente de OAuth**:
   - Tipo de aplicación: **Aplicación de escritorio**.
   - Descarga el archivo JSON y guárdalo como `backend/scripts/client_secret.json` (Git lo ignora automáticamente).
5. Ejecuta una sola vez en tu PC:
   ```powershell
   pip install google-auth-oauthlib
   python backend/scripts/get_drive_token.py
   ```
   Se abrirá tu navegador para autorizar tu Drive y la terminal imprimirá 3 valores:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REFRESH_TOKEN`

---

## Paso 3: Configurar y desplegar Modal.com (GPU NVIDIA T4 — \$30/mes gratis)
1. Crea tu cuenta en https://modal.com/ (plan Starter con \$30/mes gratis).
2. En tu PC instala Modal e inicia sesión:
   ```powershell
   pip install modal
   modal setup
   ```
3. Crea el secreto `mi-editor-secrets` en Modal (desde https://modal.com/secrets o con el comando):
   ```powershell
   modal secret create mi-editor-secrets `
     GOOGLE_CLIENT_ID="TU_CLIENT_ID" `
     GOOGLE_CLIENT_SECRET="TU_CLIENT_SECRET" `
     GOOGLE_REFRESH_TOKEN="TU_REFRESH_TOKEN" `
     APP_SECRET="ELIGE_UNA_CLAVE_PERSONAL_SEGURA" `
     DRIVE_ROOT_FOLDER="MiEditorVideo"
   ```
4. Despliega el backend por primera vez:
   ```powershell
   cd backend
   modal deploy modal_app.py
   ```
   Modal te mostrará una URL parecida a:
   `https://tu-usuario--mi-editor-video-web-api.modal.run` (**guárdala**).

### Despliegue automático de Modal en cada `git push` (opcional pero recomendado)
1. En Modal → **Settings → API Tokens**, crea un token (`MODAL_TOKEN_ID` y `MODAL_TOKEN_SECRET`).
2. En tu repo de GitHub → **Settings → Secrets and variables → Actions**, agrega ambos secretos.
3. Desde ese momento, cada cambio en `backend/` se desplegará solo a Modal.

---

## Paso 4: Desplegar la web en Netlify
1. Entra a https://app.netlify.com/ → **Add new project → Import an existing project → GitHub**.
2. Selecciona tu repositorio `mi-editor-video`.
3. Netlify detectará automáticamente `netlify.toml` (`base = "frontend"`, `command = "npm run build"`, `publish = "dist"`).
4. (Opcional) En **Environment variables**, añade `VITE_API_URL` con tu URL de Modal.
5. Pulsa **Deploy**.

---

## Paso 5: ¡A editar!
1. Abre tu web en Netlify (o localmente con `cd frontend; npm run dev`).
2. Pulsa el botón **Modal** arriba a la derecha, pega tu URL de Modal y tu `APP_SECRET`, y pulsa **Probar conexión**.
3. Sube tus videos a `Google Drive / MiEditorVideo / 01_Originales/` (la carpeta se crea automáticamente la primera vez que pulsas **Leer Drive**).
4. Pulsa **Generar Proxy 480p (GPU)**, edita fluido sin lag y pulsa **Exportar GPU**: tu video 1080p aparecerá directo en `MiEditorVideo / 04_Renderizados/`.
