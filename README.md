# Control de Gastos — PWA Instalable (Foco: Héctor / Banco Bolivariano)

PWA instalable en Android e iPhone con **login Google OAuth 2.0**, **actualización automática en vivo** (sin desinstalar ni reinstalar) y **ciclos salariales reales de Banco Bolivariano**:
- El ciclo inicia el día del pago de fin de mes en Bolivariano (incluye la quincena de `$300` alrededor del día 10).
- Termina 1 día antes del siguiente pago de fin de mes.
- **2 columnas de saldo**:
  - **`Saldo Mes`**: solo ingresos y egresos del ciclo actual (inicia en `$0.00` cada pago de fin de mes).
  - **`Saldo Histórico`**: saldo real acumulado de Banco Bolivariano que cuadra entre todos los meses.

## Backend desplegado vía `clasp`
Proyecto Apps Script: `17rDvZ_rMg0S3r9EdB8FJjDoAVkPw-MaolViEjcntR-otycXWQt7LiJ_K`
Archivo API: `WebApp_Control_de_Gastos_API.js` (v1.1.0)

## Publicación en GitHub Pages (auto-actualizable)
1. Crea o usa el repo `hectorgarciaec/control-de-gastos-pwa` y sube el contenido de `pwa/` a `main`.
2. Activa **Settings → Pages → Source: GitHub Actions**.
3. Abre `https://hectorgarciaec.github.io/control-de-gastos-pwa/` en Chrome (Android) → **Instalar aplicación**, o Safari (iPhone) → **Agregar a pantalla de inicio**.
4. Cada cambio publicado en `main` con nueva versión en `version.json` / `sw.js` se actualiza solo en vivo sin reinstalar.

## Nota de seguridad (Banco Bolivariano y SAP Corporación El Rosado)
- La app **NO** almacena contraseñas bancarias ni de SAP, y **NO** evade 2FA/OTP/CAPTCHA.
- Para captura automática legal y segura de movimientos se mantiene **Avisos24 Premium** (`$1.79/mes`, notifica ingresos y egresos) + carga automática de `.xls` / roles `.pdf` en Drive (o integradores Open Banking regulados como Prometeo).
