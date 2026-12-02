# Mejoras pendientes

## LAT-001 — Reducir latencia y evaluar motor nativo Windows

**Estado:** pendiente, a petición del usuario. No iniciar migración a C++ todavía.

**Seguimiento:** [Issue #1 — Probar la aplicación sin Bluetooth](https://github.com/sgalvez/worlde/issues/1).

**Problema:** se percibe mucho retraso al tocar el Worlde. El usuario confirmó que escucha por Bluetooth y por ahora no puede comparar con salida por cable. La conexión MIDI USB y la generación de audio funcionan, pero la latencia física tecla–parlante aún no está medida.

**Hipótesis principal:** la salida Bluetooth añade codificación, transporte y almacenamiento en búfer. No se ha aislado cuánto del retraso corresponde a esa salida, al navegador, al driver o a la envolvente del sonido. Reescribir en C++ no elimina el búfer del receptor Bluetooth.

### Mitigaciones ya disponibles

- AudioContext solicita `latencyHint: 'interactive'` desde la primera versión.
- Opción **Respuesta rápida**, apagada por defecto: limita el ataque a 2 ms y reemplaza el compresor con anticipación por saturación sin memoria. Cambia ligeramente el timbre y la dinámica; no elimina latencia del sistema ni Bluetooth.
- Actualizaciones del teclado agrupadas por cuadro y del monitor MIDI cada 200 ms, sin retrasar el despacho de las notas de audio.
- Indicadores de `baseLatency`, `outputLatency` y percentil 95 de entrega MIDI; el diagnóstico JSON añade tiempo del manejador y cantidad de muestras. Son estimaciones parciales, no mediciones físicas completas.

### Próximos pasos, cuando se retome

1. Comparar Bluetooth con parlantes integrados o audífonos por cable, usando el mismo sonido y ataque, con respuesta rápida activada. Registrar dispositivo, navegador y métricas del diagnóstico.
2. Medir latencia física tecla–sonido con un procedimiento reproducible (captura externa sincronizada del accionamiento y sonido). Separar estos resultados de los tiempos declarados por el navegador.
3. Si persiste por cable, investigar driver, búferes, procesamiento de salida de Windows y carga del hilo principal. Fijar como objetivo inicial de evaluación menos de 20 ms y, de ser viable, alrededor de 10 ms, sin cortes con acordes; es una meta, no una garantía ni un resultado actual.
4. Probar un motor **nativo Windows en C++**, MIDI local y audio WASAPI de baja latencia; evaluar ASIO si existe driver compatible. Comparar búferes soportados —por ejemplo 64/128/256 muestras—, estabilidad y latencia total. 128 muestras a 48 kHz son 2,67 ms por bloque, no la latencia completa.
5. Decidir migración según mediciones. La ruta crítica MIDI/audio debe permanecer en Windows y fuera de WSL/HTTP. La interfaz web podría mantenerse solo para controles, sin transportar las notas en tiempo real.

**Criterio de cierre:** documentar antes/después y estabilidad con el Worlde real, y acordar con el usuario una respuesta satisfactoria. Si el límite lo impone Bluetooth, dejarlo explícito y evitar atribuir al lenguaje una mejora que depende del dispositivo de salida.

### Referencias

- [Bluetooth SIG: origen del retraso en A2DP](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/a2dp_v1-4-1_1752513648/A2DP_v1.4.1/out/en/index-en.html)
- [Microsoft: WASAPI, ASIO y audio de baja latencia](https://learn.microsoft.com/en-us/windows-hardware/drivers/audio/low-latency-audio)
- [Web Audio: implementación del compresor con anticipación](https://www.w3.org/TR/webaudio/#DynamicsCompressorNode)
- [MDN: estimación de latencia de salida](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency)
