# Mide la memoria y la CPU de SIDE B (el .exe y sus procesos de WebView2) durante unos segundos.
# Uso: powershell -ExecutionPolicy Bypass -File tools\medir.ps1 [-Segundos 20] [-Etiqueta "reposo"] [-Nombre SideB]
# Haz tres medidas: en reposo (sin música), reproduciendo y con el widget abierto.
param([int]$Segundos = 20, [string]$Etiqueta = "", [string]$Nombre = "SideB")
$raices = Get-Process -Name $Nombre -ErrorAction SilentlyContinue
if (-not $raices) { Write-Error "SIDE B no está abierto"; exit 1 }
$todos = Get-CimInstance Win32_Process
$ids = [System.Collections.Generic.HashSet[int]]::new()
$pend = [System.Collections.Generic.Queue[int]]::new()
foreach ($r in $raices) { $pend.Enqueue($r.Id) }
while ($pend.Count) {  # el .exe y todos sus hijos de WebView2 (no el navegador que abra)
  $id = $pend.Dequeue()
  if (-not $ids.Add($id)) { continue }
  $todos | Where-Object { $_.ParentProcessId -eq $id -and $_.Name -in "$Nombre.exe", 'msedgewebview2.exe' } | ForEach-Object { $pend.Enqueue([int]$_.ProcessId) }
}
$antes = @{}; foreach ($p in Get-Process -Id @($ids)) { $antes[$p.Id] = $p.TotalProcessorTime.TotalSeconds }
Start-Sleep -Seconds $Segundos
$procs = Get-Process -Id @($ids) -ErrorAction SilentlyContinue
$cpu = ($procs | ForEach-Object { $_.TotalProcessorTime.TotalSeconds - $antes[$_.Id] } | Measure-Object -Sum).Sum
$ram = ($procs | Measure-Object WorkingSet64 -Sum).Sum / 1MB
$priv = ($procs | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB
"{0,-12} procesos {1,2}  RAM {2,5:N0} MB (privada {3,5:N0} MB)  CPU {4,5:N1} % de un núcleo" -f $Etiqueta, $procs.Count, $ram, $priv, ($cpu / $Segundos * 100)
