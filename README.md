# Worlde Mini Studio

**[Abrir la aplicación en GitHub Pages](https://sgalvez.github.io/worlde/)**

Disponible en **https://sgalvez.github.io/worlde/**. Abre el enlace en Edge o Chrome de Windows; no necesitas iniciar WSL ni localhost.

Sintetizador local para tocar un Worlde Mini USB y escuchar por los parlantes del computador. Sin dependencias de npm, cuentas, fuentes externas ni descargas de muestras.

## GitHub Pages

El sitio está publicado en [https://sgalvez.github.io/worlde/](https://sgalvez.github.io/worlde/). El workflow `.github/workflows/pages.yml` verifica el código y publica solo `public/` al actualizar `main`. En Settings → Pages del repositorio, la fuente debe ser **GitHub Actions**. El despliegue inicial se verificó correctamente.

En Pages no necesitas Node ni WSL: abre el enlace HTTPS en Edge/Chrome de Windows y permite MIDI. Los sonidos se generan localmente. El alojamiento no reduce el búfer de Bluetooth. Las rutas son relativas para funcionar tanto en `/worlde/` como en localhost.

## Ejecutar una copia local (opcional)

En WSL:

```bash
cd /home/sgalvez/personal/worlde
npm start
```

En **Edge o Chrome de Windows**, abre **http://localhost:3000**.

1. Conecta el Worlde por USB.
2. Pulsa **Activar audio**.
3. Pulsa **Conectar MIDI** y acepta el permiso del navegador.
4. Selecciona el Worlde si hay varias entradas. Toca.

**Probar sonido** reproduce una frase sin necesitar el controlador. Para detener el servidor, usa Ctrl+C en su terminal. Para reiniciarlo, repite `npm start`. Requiere Node.js 20 o posterior. Si el puerto está ocupado, usa `PORT=3001 npm start` y abre `http://localhost:3001` (la ayuda de la pantalla y el diagnóstico PowerShell muestran el puerto predeterminado).

## Cómo funciona en WSL + Windows

```text
Worlde Mini ── USB MIDI ──> Edge/Chrome en Windows
                                 │
                       sintetizador Web Audio
                                 │
                       salida de audio de Windows

WSL ── HTTP localhost:3000 ──> archivos de la interfaz
```

El Worlde envía notas y controles; el navegador genera el audio. El USB permanece en Windows. No requiere pasar el teclado a WSL con usbipd, instalar un DAW ni acceder a un puerto serie/COM. El servidor escucha solo en loopback y sirve únicamente los archivos de `public/` incluidos en su lista; no recibe ni guarda notas. MIDI y audio se procesan en el navegador.

El navegador solicita acceso MIDI sin SysEx. La salida de audio es la predeterminada del sistema; selecciona los parlantes en Windows. Un clic activa el audio según las reglas del navegador. Mantén esta página abierta. Al perder foco o esconderse la página se silencian las notas existentes para evitar notas atascadas.

## Sonidos y controles

- Piano eléctrico, pad cálido, pluck cristal y bajo analógico: sonidos sintetizados, no muestras de piano acústico.
- Hasta 32 voces incluyendo colas, velocidad MIDI, volumen, brillo, ataque y cola de liberación.
- Teclado en pantalla con mouse/táctil, y teclado del computador: `A W S E D F T G Y H U J K`.
- `Z`/`X` cambia la octava del teclado **virtual**; el Worlde conserva las notas que envía.
- Espacio sostiene las notas virtuales; `Esc` / **Silenciar todo** detiene todas las voces y la prueba de audio.
- Pitch bend ±2 semitonos; CC1 vibrato, CC7 volumen de canal, CC11 expresión, CC64 sustain, CC74 brillo global.
- CC120 silencia el canal; CC123 libera sus notas respetando sustain; CC121 restablece sustain, pitch, modulación y expresión.
- Los canales MIDI conservan sustain, bend y volumen independientes, con el mismo sonido seleccionado para todos. Los pads generan notas con ese sonido; no hay kit de percusión.
- Monitor MIDI de los últimos 24 eventos y diagnóstico JSON descargable, sin envío a un servidor.

## Las 16 perillas del Worlde

En **Tus perillas, tu sonido**, despliega los controles. Pulsa **Aprender** bajo una función y gira la perilla deseada. Repite para las demás. Las 16 funciones son volumen, brillo, ataque, cola, decaimiento, nivel sostenido, resonancia, panorama, mezcla del segundo oscilador, desafinación, velocidad/profundidad del vibrato, afinación y formas/frecuencia de los osciladores.

La asociación se guarda por nombre/fabricante del dispositivo, canal y número CC en el almacenamiento del navegador. Recargar conserva las asociaciones; cambiar de navegador, origen (localhost/Pages), nombre del dispositivo o canal requiere volver a asignar. Dos dispositivos del mismo modelo/nombre comparten el perfil. Aprender reemplaza cualquier asociación previa de ese control; Cancelar termina el aprendizaje. **Borrar asignaciones** restaura el manejo estándar. El pedal CC64 y los mensajes de modo CC120–127 quedan reservados.

Configura las perillas como **Continuous / Absolute**, como explica la sección 5.1.5 del [manual oficial completo](https://www.worlde.com.cn/static/upload/file/20210318/1616047221319585.pdf). Se interpretan valores absolutos 0–127; los encoders configurados en modo relativo requieren cambiar su preset en el editor de Worlde. La aplicación no escribe en la memoria del controlador. No se asumen números CC de fábrica: pueden variar entre presets. Los parámetros de envolvente se aplican a notas nuevas; los otros también afectan las notas sostenidas. Respuesta rápida limita el ataque a 2 ms.

Puedes probar las funciones con sus controles en pantalla antes de asignarlas. Las asignaciones tienen prioridad sobre los CC estándar y aparecen en el diagnóstico descargable. Los controles de sonido son globales; sustain, pitch bend y los volúmenes MIDI estándar siguen separados por canal.

## Diagnóstico

**Retraso al tocar:** prueba una salida por cable o parlantes integrados; Bluetooth puede agregar demora fuera del control de esta aplicación. Activa **Respuesta rápida** para limitar el ataque a 2 ms y sustituir el compresor por saturación sin anticipación. Cambia ligeramente el sonido. Los indicadores Motor/Salida/Entrega MIDI son parciales, no la latencia física completa. La investigación y posible motor C++ quedaron pendientes en [BACKLOG.md](BACKLOG.md), por petición del usuario.

**No aparece el Worlde:** confirma que usas el navegador de Windows (no Chromium de WSL). Prueba cable de datos y otro puerto USB; cierra otros programas musicales. Comprueba permisos MIDI junto a la dirección del navegador. El dispositivo puede tener un nombre genérico. Si lo habías adjuntado a WSL con usbipd, debes devolverlo a Windows antes de usar esta aplicación.

**Llegan notas pero no se oye:** activa audio, prueba la frase de demostración, revisa volumen de la interfaz, mezclador de Windows y salida predeterminada. Selecciona otro sonido para restablecer controles MIDI. Si cambias la salida, recarga y activa audio otra vez.

**No abre la copia local:** mantén `npm start` funcionando y prueba `http://127.0.0.1:3000`. Si desactivaste el reenvío localhost de WSL, revisa esa configuración. No abras mediante una IP de LAN: Web MIDI necesita un contexto seguro, como localhost.

Consulta opcional desde **PowerShell de Windows**, sin administrador:

```powershell
& '\\wsl.localhost\Ubuntu\home\sgalvez\personal\worlde\scripts\diagnostico-windows.ps1'
```

El script solo enumera dispositivos presentes, entradas MIDI WinMM y salidas de audio, y consulta el servidor local. No modifica controladores ni reclama puertos. Su ejecución puede depender de la política de scripts de tu Windows; no necesitas cambiarla para usar la aplicación. Alternativamente revisa el Administrador de dispositivos y **Descargar diagnóstico** en la interfaz.

## Validación

```bash
npm run check
npm test
```

Las pruebas de Node verifican interpretación MIDI, note-on con velocidad cero, pitch bend, mensajes incompletos y separación por canal/puerto. La interfaz se verificó además en Chromium con audio, acordes, sustain, silencio y diseño móvil.

**Prueba física:** el usuario confirmó el 1 de diciembre de 2026 que el Worlde aparece y suena en el navegador de Windows. La sesión de Codex en WSL no pudo ejecutar PowerShell (`UtilBindVsockAnyPort: socket failed 1`), y su navegador automatizado es Linux; esa limitación no afecta al uso desde Windows. El script PowerShell se entrega como ayuda y no se ejecutó en el host durante esta sesión.

## Referencias

- [Manual oficial Worlde Mini](https://www.worlde.com.cn/static/upload/file/20210318/1616040623752172.pdf)
- [Microsoft: acceder a aplicaciones WSL desde Windows por localhost](https://learn.microsoft.com/en-us/windows/wsl/networking)
- [Microsoft: USB en WSL y exclusividad del dispositivo mientras está adjuntado](https://learn.microsoft.com/en-us/windows/wsl/connect-usb)
- [MDN: Web MIDI y permisos](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/requestMIDIAccess)
- [MDN: Web Audio AudioContext](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext)
