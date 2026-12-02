# Solo consulta. Ejecutar en PowerShell de WINDOWS, no en un navegador Linux.
# No instala controladores, no cambia dispositivos y no requiere administrador.
$ErrorActionPreference = 'Stop'
Write-Host "`nWORLDE MINI - Diagnostico de Windows`n"

Write-Host 'Dispositivos USB/audio presentes:'
try {
    Get-PnpDevice -PresentOnly | Where-Object {
        $_.FriendlyName -match 'WORLDE|MIDI|USB Audio' -or $_.Class -eq 'MEDIA'
    } | Select-Object Status, Class, FriendlyName, InstanceId | Format-Table -AutoSize
} catch { Write-Warning "No se pudo consultar Plug and Play: $_" }

# Enumeracion WinMM; no abre ni reserva los puertos MIDI.
if (-not ('WorldeMidiDiagnostics' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WorldeMidiDiagnostics {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct MidiInCaps {
        public ushort manufacturerId;
        public ushort productId;
        public uint driverVersion;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string name;
        public uint support;
    }
    [DllImport("winmm.dll")]
    public static extern uint midiInGetNumDevs();
    [DllImport("winmm.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    public static extern uint midiInGetDevCapsW(UIntPtr id, out MidiInCaps caps, uint size);
}
'@
}
Write-Host 'Entradas MIDI disponibles en Windows (WinMM):'
$count = [WorldeMidiDiagnostics]::midiInGetNumDevs()
if ($count -eq 0) { Write-Warning 'No hay entradas MIDI. Revisa cable de datos, puerto USB y Administrador de dispositivos.' }
for ($i = 0; $i -lt $count; $i++) {
    $caps = New-Object WorldeMidiDiagnostics+MidiInCaps
    $size = [System.Runtime.InteropServices.Marshal]::SizeOf($caps)
    $result = [WorldeMidiDiagnostics]::midiInGetDevCapsW([UIntPtr]::new([uint64]$i), [ref]$caps, [uint32]$size)
    if ($result -eq 0) { Write-Host "  [$i] $($caps.name)" } else { Write-Warning "Entrada $i : error $result" }
}
Write-Host "`nSalidas de audio presentes:"
try { Get-PnpDevice -PresentOnly -Class AudioEndpoint | Select-Object Status, FriendlyName | Format-Table -AutoSize }
catch { Write-Warning "No se pudieron enumerar salidas: $_" }
Write-Host 'Servidor local:'
try {
    $response = Invoke-WebRequest -Uri 'http://localhost:3000' -UseBasicParsing -TimeoutSec 5
    Write-Host "  HTTP $($response.StatusCode) - abre http://localhost:3000 en Edge o Chrome."
} catch { Write-Warning 'No responde localhost:3000. Ejecuta npm start en la carpeta worlde de WSL.' }
