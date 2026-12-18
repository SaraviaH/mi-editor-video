"""Script local de un solo uso para obtener el GOOGLE_REFRESH_TOKEN de tu Drive.

Guarda automáticamente las variables en `backend/.env` (ignorado por Git) para
cargarlas directo a Modal Secrets (`mi-editor-secrets`).
"""

import secrets
from pathlib import Path
from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ["https://www.googleapis.com/auth/drive"]


def main() -> None:
    secret_path = Path(__file__).parent / "client_secret.json"
    if not secret_path.exists():
        print(f"ERROR: No se encontró {secret_path}")
        return

    flow = InstalledAppFlow.from_client_secrets_file(str(secret_path), SCOPES)
    creds = flow.run_local_server(
        port=0,
        access_type="offline",
        prompt="consent",
        authorization_prompt_message="Abre este enlace si no se abrió automáticamente:\n{url}",
        success_message="¡Autorización de Google Drive completada! Ya puedes cerrar esta pestaña.",
    )

    env_path = Path(__file__).resolve().parent.parent / ".env"
    app_secret = secrets.token_urlsafe(18)
    env_content = (
        f"GOOGLE_CLIENT_ID={creds.client_id}\n"
        f"GOOGLE_CLIENT_SECRET={creds.client_secret}\n"
        f"GOOGLE_REFRESH_TOKEN={creds.refresh_token}\n"
        f"APP_SECRET={app_secret}\n"
        f"DRIVE_ROOT_FOLDER=MiEditorVideo\n"
    )
    env_path.write_text(env_content, encoding="utf-8")
    print(f"DRIVE_OAUTH_OK: credenciales guardadas en {env_path}")


if __name__ == "__main__":
    main()
