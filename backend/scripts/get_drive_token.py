"""Script local de un solo uso para obtener el GOOGLE_REFRESH_TOKEN de tu Drive.

Uso:
1. Descarga tu archivo OAuth de tipo "Aplicación de escritorio" desde Google Cloud Console
   y guárdalo como `backend/scripts/client_secret.json` (NO se sube a Git).
2. Ejecuta:
   python backend/scripts/get_drive_token.py
3. Autoriza con tu cuenta de Google en el navegador y copia las 3 variables que imprime
   para cargarlas en Modal Secrets (`mi-editor-secrets`).
"""

from pathlib import Path
from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ["https://www.googleapis.com/auth/drive"]


def main() -> None:
    secret_path = Path(__file__).parent / "client_secret.json"
    if not secret_path.exists():
        print(f"ERROR: No se encontró {secret_path}")
        print("Descarga tu OAuth Client ID (Desktop app) desde Google Cloud Console")
        print("y guárdalo con ese nombre.")
        return

    flow = InstalledAppFlow.from_client_secrets_file(str(secret_path), SCOPES)
    creds = flow.run_local_server(port=0, access_type="offline", prompt="consent")

    print("\n=== COPIA ESTOS VALORES EN MODAL SECRETS (mi-editor-secrets) ===")
    print(f"GOOGLE_CLIENT_ID={creds.client_id}")
    print(f"GOOGLE_CLIENT_SECRET={creds.client_secret}")
    print(f"GOOGLE_REFRESH_TOKEN={creds.refresh_token}")
    print("================================================================\n")


if __name__ == "__main__":
    main()
