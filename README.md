# Gestor de Gastos Personales — Frontend

Aplicación Angular con una arquitectura organizada por responsabilidades. Los nombres y las mayúsculas de las carpetas forman parte de las rutas de importación.

## Estructura

```text
src/
├── main.ts                         # Arranque en navegador
├── main.server.ts                  # Arranque para SSR
├── server.ts                       # Servidor de Angular
└── app/
    ├── Paginas/                    # Pantallas asociadas a rutas
    │   ├── inicio-sesion/
    │   ├── registro/
    │   ├── panel/
    │   ├── registro-movimiento/     # Creación y edición
    │   └── listado-movimientos/
    ├── Componentes/                # Elementos visuales sin ruta propia
    │   ├── app/                    # Contenedor raíz y RouterOutlet
    │   └── confirmar-eliminacion/  # Diálogo reutilizable sin llamadas HTTP
    ├── Services/                   # API, sesión y coordinación de operaciones
    ├── Models/                     # Contratos de datos y tipos compartidos
    ├── Guards/                     # Reglas de acceso a las rutas
    ├── Interceptors/               # Interceptores HTTP y envío del JWT
    ├── Validators/                 # Validadores de formularios Angular
    ├── Utils/                      # Fechas, importes exactos, filtros y mensajes
    ├── Configuracion/              # Rutas y proveedores de navegador y servidor
    └── Tests/
        ├── Unitarios/              # Pruebas existentes de unidades y componentes
        └── Integracion/            # Pruebas existentes de navegación e integración
```

Cada página mantiene juntos su TypeScript, plantilla y estilos. El panel utiliza una plantilla inline en su componente. Los elementos visuales reutilizables se ubican en `Componentes` y comunican acciones mediante entradas y eventos.

## Responsabilidades y dependencias

- `Paginas` administra formularios, estados de pantalla y navegación. Solicita datos a `Services`; no utiliza `HttpClient` directamente.
- `Componentes` presenta información. El diálogo de eliminación recibe datos y emite confirmar/cancelar; la página administra la operación.
- `Services` centraliza las llamadas `/api`, la autenticación y las señales de invalidación. `operacion-sesion.ts` protege las respuestas de operaciones asociadas a una sesión. Ningún servicio importa páginas o componentes.
- `Models` define `UsuarioAutenticado`, los contratos de autenticación, categorías y movimientos. No depende de servicios ni contiene lógica visual.
- `Guards` e `Interceptors` consumen el servicio de autenticación. Los permisos y la propiedad de los datos también se validan en el backend.
- `Validators` adapta las comprobaciones de entrada a `ValidatorFn`. Reutiliza funciones de `Utils` sin hacer solicitudes HTTP.
- `Utils` contiene funciones compartidas sin estado de sesión. Los cálculos y el transporte financiero conservan los decimales exactos mediante `lossless-json`.
- `Configuracion` conecta las rutas, páginas, guards e interceptores con los proveedores de Angular y SSR.

Para una funcionalidad nueva, ubicar sus contratos en `Models`, sus llamadas al backend en `Services` y su pantalla en `Paginas`. Extraer los elementos visuales reutilizables a `Componentes`. Importar los contratos directamente desde `Models`, sin reexportarlos desde servicios.

Ejemplos de ubicación:

```typescript
// Una página solicita datos mediante el servicio de su funcionalidad.
import { MovimientosService } from '../../Services/movimientos.service';

// El contrato se obtiene desde Models, independientemente del transporte HTTP.
import { MovimientoResponse } from '../../Models/movimiento.models';
```

## Ejecución en desarrollo

Desde esta carpeta, `Frontend/GestorPersonal` (donde está `package.json`):

```powershell
npm install
npm start
```

Abrir `http://localhost:4200`. El script de inicio aplica `proxy.conf.cjs` para comunicarse con el backend HTTPS. El backend debe estar ejecutándose con su perfil `https`.

```powershell
# Desde Backend, en otra terminal.
dotnet run --launch-profile https
```

## Verificación

```powershell
# Compila las versiones de navegador y servidor.
npm run build

# Ejecuta las pruebas existentes y termina.
npm test -- --watch=false
```

Este refactor conserva las URLs de la aplicación y los contratos de la API. Las pruebas existentes se trasladaron a `Tests` y sus imports se adaptaron; no se agregaron casos nuevos. El registro histórico de funcionalidades y verificaciones está en `../../historias-de-usuario-hechas.md`.
