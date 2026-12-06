# INFINITE

Pieza de arte generativo en caracteres ASCII: una escalera suspendida en el espacio, estrellas, planetas y una figura que camina hacia una puerta de luz. El mismo frontend HTML, CSS y JavaScript se utiliza en la web y en la aplicación de escritorio.

## Tecnologías

- HTML, CSS y JavaScript sin proceso de build para la web.
- Canvas 2D y Anime.js para la composición y sus animaciones.
- Rust y Tauri 2 para el ciclo de vida y la ventana de escritorio.

No se añade WebAssembly: el perfil medido señala el coste de las operaciones de dibujo de Canvas, no cálculos que se beneficien de trasladarse a Rust. La web y el escritorio cargan los mismos archivos fuente.

## Versión web

Abre `index.html` en un navegador o publica el contenido del repositorio desde la raíz con GitHub Pages. Las rutas de CSS y JavaScript son relativas y la web no requiere Rust, Node.js ni Tauri.

## Aplicación de escritorio

### Requisitos

- Rust estable y Cargo.
- Tauri CLI 2: `cargo install tauri-cli --version "^2"`.
- Node.js 18 o posterior (solo para preparar los archivos estáticos que se empaquetan).
- Dependencias de Tauri de la plataforma: Microsoft C++ Build Tools y WebView2 en Windows; WiX Toolset v3 para MSI y NSIS para instaladores `.exe`; Xcode Command Line Tools en macOS; WebKitGTK y las bibliotecas de desarrollo de Tauri en Linux. Consulta la [guía oficial de prerrequisitos de Tauri](https://v2.tauri.app/start/prerequisites/).

### Desarrollo y paquetes

Desde la raíz del repositorio:

```text
cd src-tauri
cargo tauri dev
```

Para compilar los instaladores:

```text
cd src-tauri
cargo tauri build
```

El build prepara `src-tauri/frontend/` a partir de `index.html`, `css/` y `js/`. Es una carpeta generada e ignorada por Git; conserva las rutas relativas sin incluir el repositorio completo en el paquete. No se necesita un servidor local. Los artefactos quedan en `src-tauri/target/release/bundle/` y deben publicarse en GitHub Releases, no en la raíz.

En Windows, puedes ejecutar la app sin instalarla abriendo `src-tauri/target/release/infinite.exe`. Para instalarla, ejecuta `src-tauri/target/release/bundle/nsis/INFINITE_1.0.0_x64-setup.exe` o abre el instalador MSI; después, inicia **INFINITE** desde el menú Inicio.

La compilación se realiza en el sistema operativo de destino. Windows, macOS y Linux requieren sus respectivas herramientas de plataforma.

## Licencia

El código del proyecto se distribuye bajo MIT; la licencia de Anime.js se conserva por separado en [ANIME-LICENSE.md](./ANIME-LICENSE.md).
