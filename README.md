<div align="center">

<img src="assets/icon.png" alt="Poodle" width="112" />

# 🐩 Poodle

### Cámaras de tu casa, en vivo y en tu red local

![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?style=for-the-badge&logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.88-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-1.4-FBF0DF?style=for-the-badge&logo=bun&logoColor=000000)
![VLC](https://img.shields.io/badge/Video-LibVLC-orange?style=for-the-badge&logo=vlc&logoColor=white)

Poodle se conecta directamente con cámaras IP compatibles con iCSee/Xiongmai para ver RTSP, cambiar la calidad, mover el lente PTZ y ampliar digitalmente la imagen.

</div>

## 📋 Contenido

- [Qué hace la app](#-qué-hace-la-app)
- [Cómo fluye el video](#-cómo-fluye-el-video)
- [Cómo funciona el zoom](#-cómo-funciona-el-zoom-digital)
- [Cómo se mueve la cámara](#-cómo-funciona-ptz-onvif)
- [Tecnologías](#-stack-tecnológico)
- [Estructura](#-estructura-del-proyecto)
- [Instalación y desarrollo](#-instalación-y-desarrollo)
- [Crear un APK local](#-crear-un-apk-local)
- [Configurar una cámara](#-configurar-una-cámara)
- [Red y credenciales](#-red-y-credenciales)
- [Verificaciones](#-verificaciones)

## 🎯 Qué hace la app

- Guarda varias cámaras y sus credenciales en el teléfono.
- Muestra una cámara en la pantalla principal, en pantalla completa o en una cuadrícula de hasta tres cámaras.
- Cambia entre los streams Liviano y HD que ofrece la cámara.
- Amplía la imagen con pellizco y permite recorrerla arrastrando con un dedo.
- Envía movimientos PTZ mediante ONVIF a las cámaras compatibles. En los modelos de doble lente, el control está pensado para mover el lente inferior.

Poodle se conecta a las cámaras desde la red local. No usa una cuenta, nube o servidor propio para retransmitir el video.

> **Estado del proyecto:** la detección de movimiento y las notificaciones todavía no están implementadas.

## 🎥 Cómo fluye el video

La UI no decodifica RTSP directamente. React Native configura y presenta un reproductor nativo; LibVLC abre el stream y decodifica los cuadros en Android o iOS.

```mermaid
flowchart LR
    A[HomeScreen] --> B[useCameras]
    B <-->|leer y guardar| C[(SecureStore)]
    B --> D[Cámara activa + calidad]
    D --> E[useCameraPlayer]
    E --> F[makeRtspUrl]
    F --> G[useVlcPlayer<br/>rn-vlc-plyr]
    G --> H[Nitro Module<br/>Kotlin / Swift]
    H --> I[LibVLC nativo]
    I <-->|RTSP · puerto 554| J[Cámara IP]
    I --> K[VlcPlayerView<br/>TextureView en Android]
    K --> L[Preview o pantalla completa]
    I -. estado y tamaño del video .-> E
```

### Recorrido paso a paso

1. **La app carga las cámaras.** `useCameras` recupera la lista guardada con `expo-secure-store` y selecciona la primera cámara disponible.
2. **Se construye el stream.** `useCameraPlayer` usa `makeRtspUrl` para formar una URL con la IP, usuario, contraseña, canal `1` y calidad elegida. El stream se solicita por RTSP en el puerto `554`.
3. **Se crea el reproductor.** `useVlcPlayer` crea un player nativo de `rn-vlc-plyr`. Poodle lo configura en silencio, con reproducción automática y `network-caching=300` para reducir la espera del stream.
4. **LibVLC abre y decodifica el video.** `rn-vlc-plyr` conecta el objeto de player de JavaScript con LibVLC mediante Nitro Modules. En Android, el player adjunta su salida de video a una vista VLC respaldada por `TextureView`.
5. **React Native presenta la salida.** `VlcPlayerView` muestra esa superficie y dibuja por encima los nombres, indicadores, botones y estados de conexión.
6. **El estado vuelve a la UI.** Poodle escucha cambios de estado para mostrar “Conectando…” o errores. También escucha `videoSizeChange`; ese tamaño sirve para limitar el paneo del zoom al área real de la imagen.

### Preview, pantalla completa y cuadrícula

La tarjeta principal y la pantalla completa reutilizan el mismo objeto de player. Abrir el modal no vuelve a solicitar el stream ni inicia una segunda decodificación para esa cámara. El modal solo cambia la vista que presenta el video y agrega controles encima.

La cuadrícula crea un player independiente para cada una de las tres cámaras visibles. Cada player abre el stream Liviano para reducir la carga de red y decodificación.

El botón Liviano usa el stream `1`; HD usa el stream `0`. Esos números corresponden al formato RTSP que usan actualmente estas cámaras y pueden variar entre fabricantes o firmware.

## 🔎 Cómo funciona el zoom digital

El zoom es una transformación de la vista de video en el teléfono. No manda órdenes de zoom óptico a la cámara ni cambia el lente.

- **Pellizco:** React Native Gesture Handler detecta el cambio de distancia entre los dedos.
- **Escala:** Reanimated aplica la transformación con valores compartidos en el hilo de UI; el nivel se limita de `1×` a `4×`.
- **Punto de enfoque:** el pellizco conserva como referencia el punto entre los dedos, así la zona se amplía alrededor de donde tocás.
- **Paneo:** después de ampliar, un arrastre con un dedo desplaza la ventana visible por el cuadro sin bajar el nivel de zoom.
- **Límites:** VLC informa el ancho y alto del stream. Poodle usa esas dimensiones y las del modal para que el arrastre no se pierda fuera de la imagen.
- **Restablecer:** tocar el indicador de zoom vuelve a `1×` y centra la imagen.

Al ampliar se ve una parte del cuadro en cada momento. El paneo permite recorrer el resto del cuadro conservando la ampliación.

## 🕹️ Cómo funciona PTZ ONVIF

PTZ es una ruta independiente del reproductor. VLC solo se ocupa del video; los movimientos de la cámara se envían con solicitudes HTTP y mensajes SOAP ONVIF.

1. Al abrir **Rotación**, Poodle consulta los perfiles ONVIF de la cámara y busca uno que anuncie configuración PTZ.
2. La app conserva el token de ese perfil mientras el control está abierto.
3. Al tocar una flecha, Poodle envía `ContinuousMove` al servicio PTZ con una velocidad pequeña y un timeout corto.
4. Luego envía `Stop` para detener el movimiento, incluso si la solicitud de movimiento falla.

La autenticación usa el desafío HTTP Digest que devuelve la cámara. `expo-crypto` calcula los valores Digest; la solicitud incluye el usuario y la contraseña de la cámara, pero no se manda a un backend. La disponibilidad depende de que el firmware tenga ONVIF habilitado y publique un perfil PTZ compatible.

## 🛠️ Stack tecnológico

| Tecnología                   | Para qué se usa                                              |
| ---------------------------- | ------------------------------------------------------------ |
| Expo SDK 58 y React Native   | App móvil y ciclo de desarrollo nativo                       |
| TypeScript                   | Tipos para cámaras, streams y estados                        |
| Bun                          | Instalación de dependencias y scripts                        |
| `rn-vlc-plyr` y LibVLC       | Abrir y decodificar streams RTSP en el dispositivo           |
| Nitro Modules                | Puente nativo entre JavaScript, Kotlin/Swift y el player VLC |
| React Native Gesture Handler | Reconocer pellizco y arrastre                                |
| Reanimated y Worklets        | Aplicar escala y paneo en el hilo de UI                      |
| `expo-secure-store`          | Persistir la configuración y credenciales de las cámaras     |
| `expo-crypto`                | Calcular la respuesta HTTP Digest de ONVIF                   |
| Expo Config Plugins          | Generar configuración Android de red, icono y splash desde `app.json` |

Poodle necesita un development build o una compilación nativa porque VLC, Nitro Modules, Gesture Handler y Reanimated incluyen código nativo. Expo Go no incluye estos módulos.

## 🗂️ Estructura del proyecto

```text
App.tsx                              # Raíces de Gesture Handler y Safe Area
plugins/
└── with-camera-network-security.js  # Allowlist de HTTP cleartext para Android
src/features/cameras/
├── components/
│   ├── camera-fullscreen-modal.tsx   # Player fullscreen, cuadrícula, zoom y controles
│   ├── camera-preview-card.tsx       # Preview de la cámara activa
│   ├── camera-setup-modal.tsx        # Formulario de cámara
│   ├── camera-selector.tsx           # Selector de cámaras y entrada a cuadrícula
│   └── ptz-controls.tsx              # Control visual de rotación
├── hooks/
│   ├── use-cameras.ts                # Estado y persistencia de cámaras
│   ├── use-camera-player.ts          # URL, player VLC, estado y tamaño del stream
│   └── use-camera-zoom.ts            # Pellizco, escala y paneo
├── screens/
│   └── home-screen.tsx               # Composición de la pantalla principal
├── services/
│   └── onvif-diagnostics.ts          # Perfiles ONVIF, Digest y movimientos PTZ
├── types/
│   └── camera.ts                     # Tipos de configuración y calidad
└── utils/
    ├── rtsp.ts                       # Construcción de la URL RTSP
    └── storage.ts                    # Persistencia segura y migración
```

## 🚀 Instalación y desarrollo

### Requisitos

- Bun `1.4.4`, indicado en `package.json`.
- Android Studio y Android SDK para Android.
- macOS y Xcode para iOS.
- Cámara compatible con RTSP; ONVIF es necesario para usar el control PTZ.

### Instalar dependencias

Desde la raíz del repositorio:

```bash
bun install
```

### Iniciar la app

```bash
# Iniciar Metro para una app development build instalada
bun run start

# Compilar e iniciar en Android
bun run android

# Compilar e iniciar en iOS (macOS + Xcode)
bun run ios
```

Para depurar una cámara desde un teléfono, conectá la computadora y el teléfono a una red donde ambos puedan alcanzar la IP local de la cámara. Para `bun run android`, podés usar un emulador abierto o un teléfono con depuración USB habilitada.

## 📦 Crear un APK local

Para compilar el APK sin dejar el teléfono conectado:

```bash
cd android
./gradlew assembleRelease
```

El archivo queda en:

```text
android/app/build/outputs/apk/release/app-release.apk
```

La variante release está firmada actualmente con la clave debug del proyecto y sirve para pruebas locales. Antes de publicar la app hay que configurar una clave de firma de producción.

Después de cambiar dependencias nativas, `app.json` o los config plugins, sincronizá Android antes del build:

```bash
bunx expo prebuild --platform android
```

Ese comando actualiza los proyectos nativos existentes. Evitá `--clean` si no querés regenerarlos desde cero.

## 📷 Configurar una cámara

1. En iCSee, abrí la configuración y entrá en **Conexión NVR/PC**.
2. Habilitá ONVIF y anotá la IP local, el usuario y la contraseña que muestra la cámara. El modelo también tiene que ofrecer RTSP en la red.
3. En Poodle, abrí la configuración, agregá la cámara e ingresá esos datos.
4. Guardá la cámara y comprobá que aparezca el indicador de conexión.

Poodle no busca cámaras automáticamente. La dirección debe ser una IP local accesible desde el teléfono. Actualmente usa RTSP por el puerto `554`, canal `1` y ONVIF por HTTP en el puerto `8899`. Algunos modelos pueden usar rutas RTSP o perfiles ONVIF diferentes.

## 🔐 Red y credenciales

- Las conexiones de video y control van directamente del teléfono a la cámara; no pasan por un backend de Poodle.
- Las credenciales se guardan con `expo-secure-store` en el dispositivo.
- Android permite HTTP sin TLS únicamente a las IP definidas en `allowedIps` dentro de `app.json`. Para sumar una cámara con otra IP, actualizá esa lista y volvé a compilar Android. El plugin mantiene el tráfico cleartext bloqueado para otros destinos.
- iOS incluye el texto de uso de red local en `app.json` para el permiso del sistema.
- No guardes nombres de usuario ni contraseñas en el código, commits, capturas públicas o reportes.

## 🧪 Scripts y verificaciones

```bash
bun run start        # Expo/Metro
bun run android      # Compilar y abrir Android
bun run ios          # Compilar y abrir iOS
bun run lint         # ESLint
bun run format:check # Verificar Prettier
bunx @expo/agent-cli typecheck
bunx @expo/agent-cli smoke --android
```

El smoke de Android necesita un emulador o teléfono disponible; verifica el bundle y que la app arranque sin errores.

---

<div align="center">

Hecho para ver lo que pasa en casa, sin salir de tu red local. 🏠

</div>
