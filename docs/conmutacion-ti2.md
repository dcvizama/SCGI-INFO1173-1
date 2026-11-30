# Conmutación a TI2 (Kubero)

**Sprint 3 — SCRUM-140:** Ejecutar la conmutación a HTTP real si el backend de TI2 está disponible — RF5, RF6, RNF2
**Responsable:** Cristóbal Pichara

La app funciona contra el backend de TI2 desplegado en Kubero:
`https://inframanager-api.inf.uct.cl/api`. El mecanismo de conmutación está
descrito en `docs/conmutacion-api.md`; aquí queda lo que se ajustó y lo que se
verificó.

## Configuración

En `mobile/.env` (no se sube al repositorio):

    EXPO_PUBLIC_API_DESTINO=ti2
    EXPO_PUBLIC_API_URL_MOCK=https://scgi-info1173-1.onrender.com/api
    EXPO_PUBLIC_API_URL_TI2=https://inframanager-api.inf.uct.cl/api

Para volver al mock basta con `EXPO_PUBLIC_API_DESTINO=mock`. Después de cada
cambio: `npx expo start -c`.

## Cuentas de prueba en Kubero

| Rol | Correo | Nombre |
|---|---|---|
| Reportante | prueba.reportante@uct.cl | Nicolás González |
| Supervisor | prueba.supervisor@uct.cl | Camila Muñoz |
| Técnico | prueba.tecnico@uct.cl | Matías Rojas |

TI2 entregó las contraseñas por Discord. No se guardan en el repositorio.

Kubero permite 5 inicios de sesión cada 15 minutos por IP; al superarlo
responde 429.

## Ajustes en la app

| Cambio | Archivos |
|---|---|
| Cabecera `X-Client-Type: mobile` en todas las peticiones (con ella el login entrega el `refreshToken`) | `api/client.js` |
| Mensajes propios para 429 (límite de intentos) y 503 (servicio bloqueado) | `api/client.js` |
| Listas paginadas `{ datos, totalPages }` además de arreglos | `api/listas.js`, `services/assetService.js` |
| Activos en camelCase (`codigoQr`, `numeroSerie`) y con categoría, estado y ubicación como texto | `services/assetService.js` |
| Historial de fallas armado desde `GET /incidencias?id_activo=` (TI2 no tiene `/historial-fallas`) | `services/assetService.js` |
| Directorio de técnicos paginado (`totalPages`, 50 por página) | `services/incidentService.js` |
| Asignación con `POST /ordenes-trabajo/asignar` | `services/incidentService.js` |
| Sin `GET /notificaciones` en TI2: el reportante recibe una lista vacía | `api/config.js`, `services/notificationService.js` |
| Renovación del token: un 401 canjea el `refreshToken` en `POST /autenticacion/renovar-token` y repite la petición una vez | `api/client.js`, `context/AuthContext.js`, `storage/secureStorage.js` |
| "Gestión del ticket" visible en Asignada (3) y En reparación (5); el único estado final es Cerrada (8) | `screens/incident/IncidentTrackingScreen.js` |

Duración de los tokens según TI2: acceso 15 minutos, `refreshToken` 7 días.

## Verificación con el script

`mock-server/probar-conmutacion-ti2.js` prueba las rutas del contrato contra
Kubero. Lee las contraseñas de variables de entorno de PowerShell:

    cd mock-server
    $env:TI2_CLAVE_REPORTANTE = "..."
    $env:TI2_CLAVE_SUPERVISOR = "..."
    $env:TI2_CLAVE_TECNICO = "..."
    node probar-conmutacion-ti2.js https://inframanager-api.inf.uct.cl/api

Cada ejecución crea una incidencia de prueba en Kubero.

Resultado del 30-11-2026, 02:34 UTC: 15 OK, 4 DIFERENCIA y 2 NO EXISTE.

- Las rutas que no existen son `GET /notificaciones` y
  `GET /activos/{id}/historial-fallas`. Quedó acordado con TI2 que no se
  implementan.
- El paso "Técnico marca Resuelta" responde 409. Es correcto: el script es
  anterior a los 8 estados y salta de Asignada a Resuelta.

La verificación del flujo completo es la del teléfono (sección siguiente).

Incidencias de prueba creadas por el script:
`fd56d50f-39be-4b01-a5f6-60fd9d2eab85`, `635de585-ea2f-4361-aeec-ceed1e698681`,
`1cca3202-751d-4fc2-a0cb-008f74e8d0de`, `f13e3af3-a229-4b50-9983-2b7ab07dfb98`,
`cd60e22b-46b6-4001-b678-0d970e0e8378`.

## Verificación en el teléfono (30-11-2026)

App en Expo Go, modo `ti2`.

### Equipos con código QR

| Código | Respuesta | Resultado en la app |
|---|---|---|
| UCT-AUD-1001 | 200 | Abre el reporte |
| UCT-CMP-1002 | 200 | Abre el reporte |
| UCT-RED-1003 | 200 | Abre el reporte |
| UCT-ELC-1004 | 200 | Abre el reporte |
| UCT-MOB-1005 | 200 | Abre el reporte |
| UCT-BAJ-1006 | 200 | Abre el reporte (debería bloquearlo: está dado de baja) |
| UCT-CMP-1003, UCT-BAJ-1001 | 404 | "Equipo no encontrado" |
| UCT-CMP-102, UCT-BAJ-106, UCT-CMP-10002 | — | "Formato inválido", sin consultar la API |

### Renovación del token

Con la app abierta más de 15 minutos, al recargar la bandeja:

    GET  /v1/incidencias                    | HTTP 401
    POST /v1/autenticacion/renovar-token    | HTTP 200
    GET  /v1/incidencias                    | HTTP 200

La sesión sigue abierta, sin volver al login.

### Ciclo de vida de 8 estados

| Estado | Rol | Petición | HTTP |
|---|---|---|---|
| 1 Pendiente de revisión | Reportante | `POST /incidencias` | 201 |
| 2 Clasificada | Supervisor | `PATCH /incidencias/{id}/clasificacion` | 200 |
| 3 Asignada | Supervisor | `POST /ordenes-trabajo/asignar` | 201 |
| 4 En diagnóstico | Técnico | `PATCH /incidencias/{id}/estado` | 200 |
| 5 En reparación | Técnico | `PATCH /incidencias/{id}/estado` | 200 |
| 6 Resuelta | Técnico | `PATCH /incidencias/{id}/estado` | 200 |
| 7 Verificada | Supervisor | `PATCH /incidencias/{id}/estado` | 200 |
| 8 Cerrada | Supervisor | `PATCH /incidencias/{id}/estado` | 200 |

Incidencias usadas:

- `0cc5a9fd-01c2-4cc7-9154-4e98394b77e8`: estados 1, 2 y 3. Quedó asignada al
  reportante por error y el técnico recibió "Acceso denegado", que es la
  respuesta correcta de TI2.
- `445d36cd-fd70-43ec-bebe-07eb2e468aa1`: estados 1, 3, 4, 5, 6, 7 y 8.

El historial muestra quién hizo cada cambio y su comentario.

## Correcciones de TI2

Informadas a TI2 y verificadas desde la app el 30-11-2026:

| Problema | Corrección verificada |
|---|---|
| `GET /usuarios?rol=TECNICO` devolvía también al reportante, y el supervisor podía asignarle un ticket | Devuelve solo usuarios con rol `TECNICO` |
| `POST /ordenes-trabajo/asignar` aceptaba una incidencia en Pendiente de revisión (1) y la dejaba en Asignada (3) sin pasar por Clasificada (2) | Responde 409: "Solo se puede asignar una orden de trabajo a una incidencia en estado 'Clasificada'" |

El camino normal sigue funcionando: clasificar (1 a 2) y después asignar (2 a 3).
Con esto se confirmó a TI2 que, por parte de la app, la API puede quedar cerrada.