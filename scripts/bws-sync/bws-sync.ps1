param(
  [ValidateSet("putra", "putri", "campuran")]
  [string]$EventId = "putra",
  [string]$BwsPath = "",
  [int]$DayNo = 0,
  [int]$IntervalSec = 20,
  [string]$ApiUrl = "https://selekdapon.vercel.app/api/import/bws"
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName System.Windows.Forms

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SecretFile = Join-Path $ScriptDir "sync-secret.txt"

Clear-Host
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  BRIDGEMATE (.BWS) LIVE AUTO-SYNC - SELEKSI PRA PON JATIM 2026" -ForegroundColor Cyan
Write-Host "  Kategori : $($EventId.ToUpper())" -ForegroundColor Yellow
Write-Host "  Server   : $ApiUrl" -ForegroundColor Gray
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Load Sync Secret Key
$SyncKey = ""
if (Test-Path $SecretFile) {
  $SyncKey = (Get-Content $SecretFile -Raw).Trim()
}
if ([string]::IsNullOrWhiteSpace($SyncKey)) {
  Write-Host "File sync-secret.txt tidak ditemukan di folder ini." -ForegroundColor Yellow
  $SyncKey = (Read-Host "Masukkan BWS Sync Key dari admin").Trim()
  if ([string]::IsNullOrWhiteSpace($SyncKey)) {
    Write-Host "Sync Key kosong. Dibatalkan." -ForegroundColor Red
    exit 1
  }
  [System.IO.File]::WriteAllText($SecretFile, $SyncKey, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "Sync Key disimpan ke sync-secret.txt." -ForegroundColor Green
  Write-Host ""
}

# 2. Pick Session (dayNo 1..4) if not passed
if ($DayNo -lt 1 -or $DayNo -gt 4) {
  Write-Host "Pilih Sesi Papan yang sedang berlangsung:" -ForegroundColor White
  if ($EventId -eq "putra") {
    Write-Host "  [1] Sesi 1 - Jumat       (RR1-1 s/d RR1-7  | Papan 1-42)"
    Write-Host "  [2] Sesi 2 - Sabtu Pagi  (RR1-8 s/d RR1-11 | Papan 1-24)"
    Write-Host "  [3] Sesi 3 - Sabtu Siang (RR2-1 s/d RR2-5  | Papan 1-30)"
    Write-Host "  [4] Sesi 4 - Minggu      (RR2-6 s/d RR2-11 | Papan 1-36)"
  } elseif ($EventId -eq "putri") {
    Write-Host "  [1] Sesi 1 - Jumat       (RR1-1 s/d RR1-6  | Papan 1-48)"
    Write-Host "  [2] Sesi 2 - Sabtu Pagi  (RR1-7 s/d RR1-9  | Papan 1-24)"
    Write-Host "  [3] Sesi 3 - Sabtu Siang (RR2-1 s/d RR2-4  | Papan 1-32)"
    Write-Host "  [4] Sesi 4 - Minggu      (RR2-5 s/d RR2-9  | Papan 1-40)"
  } else {
    Write-Host "  [1] Sesi 1 - Jumat, 8 Jan 2027"
    Write-Host "  [2] Sesi 2 - Sabtu Pagi, 9 Jan 2027"
    Write-Host "  [3] Sesi 3 - Sabtu Siang, 9 Jan 2027"
    Write-Host "  [4] Sesi 4 - Minggu, 10 Jan 2027"
  }
  Write-Host ""
  while ($DayNo -lt 1 -or $DayNo -gt 4) {
    $ans = Read-Host "Masukkan nomor sesi (1 / 2 / 3 / 4)"
    if ($ans -match '^[1-4]$') {
      $DayNo = [int]$ans
    } else {
      Write-Host "Masukkan angka 1, 2, 3, atau 4." -ForegroundColor Yellow
    }
  }
  Write-Host ""
}

# 3. Pick .bws file (from argument, or native Windows File Picker dialog)
if ([string]::IsNullOrWhiteSpace($BwsPath) -or -not (Test-Path $BwsPath)) {
  Write-Host "Pilih file .bws aktif untuk $($EventId.ToUpper()) pada jendela File Explorer..." -ForegroundColor Cyan
  $dlg = New-Object System.Windows.Forms.OpenFileDialog
  $dlg.Title = "Pilih File Bridgemate (.bws) - $($EventId.ToUpper()) Sesi $DayNo"
  $dlg.Filter = "Bridgemate Database (*.bws)|*.bws|All Files (*.*)|*.*"
  $dlg.RestoreDirectory = $true
  if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    $BwsPath = $dlg.FileName
  } else {
    Write-Host "Tidak ada file .bws yang dipilih. Keluar." -ForegroundColor Red
    exit 1
  }
}

$BwsPath = (Resolve-Path $BwsPath).Path
$BwsName = [System.IO.Path]::GetFileName($BwsPath)
$TempCopy = Join-Path $env:TEMP ("selekdapon_sync_" + $EventId + "_" + [guid]::NewGuid().ToString("N") + ".bws")

Write-Host "File dipantau : $BwsPath" -ForegroundColor Green
Write-Host "Target        : $($EventId.ToUpper()) | Sesi $DayNo | Interval $IntervalSec detik" -ForegroundColor Green
Write-Host "Mode baca     : Read-Only Copy (AMAN, tidak mengunci Bridgemate/BCS)" -ForegroundColor Gray
Write-Host "Tekan Ctrl+C untuk berhenti kapan saja." -ForegroundColor DarkGray
Write-Host "----------------------------------------------------------------" -ForegroundColor DarkGray

function Copy-FileSharedRead {
  param([string]$Source, [string]$Dest)
  $inStream = [System.IO.File]::Open(
    $Source,
    [System.IO.FileMode]::Open,
    [System.IO.FileAccess]::Read,
    [System.IO.FileShare]::ReadWrite
  )
  try {
    $outStream = [System.IO.File]::Create($Dest)
    try {
      $inStream.CopyTo($outStream)
    } finally {
      $outStream.Dispose()
    }
  } finally {
    $inStream.Dispose()
  }
}

function Compress-BytesGzip {
  param([byte[]]$Data)
  $ms = New-Object System.IO.MemoryStream
  try {
    $gz = New-Object System.IO.Compression.GZipStream($ms, [System.IO.Compression.CompressionLevel]::Optimal, $true)
    try {
      $gz.Write($Data, 0, $Data.Length)
    } finally {
      $gz.Dispose()
    }
    return $ms.ToArray()
  } finally {
    $ms.Dispose()
  }
}

function Send-BwsFile {
  param([string]$CopyPath, [string]$OrigName, [string]$EventId, [int]$DayNo, [string]$Url, [string]$Token, [bool]$FirstSync)

  $client = New-Object System.Net.Http.HttpClient
  $client.Timeout = [TimeSpan]::FromSeconds(45)
  try {
    $client.DefaultRequestHeaders.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", $Token)
    $form = New-Object System.Net.Http.MultipartFormDataContent
    try {
      $rawBytes = [System.IO.File]::ReadAllBytes($CopyPath)
      $gzBytes = Compress-BytesGzip -Data $rawBytes
      $fileContent = New-Object System.Net.Http.ByteArrayContent(,$gzBytes)
      $fileContent.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse("application/gzip")
      $form.Add($fileContent, "file", $OrigName)
      $form.Add((New-Object System.Net.Http.StringContent("gzip")), "compressed")
      $form.Add((New-Object System.Net.Http.StringContent($EventId)), "eventId")
      $form.Add((New-Object System.Net.Http.StringContent([string]$DayNo)), "dayNo")
      $form.Add((New-Object System.Net.Http.StringContent("1")), "autoCompleteRounds")
      $form.Add((New-Object System.Net.Http.StringContent($(if ($FirstSync) { "0" } else { "1" }))), "silentLog")

      $resp = $client.PostAsync($Url, $form).GetAwaiter().GetResult()
      $body = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
      return @{
        StatusCode = [int]$resp.StatusCode
        Ok = $resp.IsSuccessStatusCode
        Body = $body
        RawKB = [math]::Round($rawBytes.Length / 1024, 1)
        GzKB = [math]::Round($gzBytes.Length / 1024, 1)
      }
    } finally {
      $form.Dispose()
    }
  } finally {
    $client.Dispose()
  }
}

$lastStamp = ""
$lastHash = ""
$firstSync = $true

try {
  while ($true) {
    $ts = Get-Date -Format "HH:mm:ss"
    try {
      if (-not (Test-Path $BwsPath)) {
        Write-Host "[$ts] Menunggu file $BwsName..." -ForegroundColor Yellow
      } else {
        $fi = Get-Item $BwsPath
        $stamp = "$($fi.LastWriteTimeUtc.Ticks):$($fi.Length)"

        if ($stamp -ne $lastStamp -or $firstSync) {
          Copy-FileSharedRead -Source $BwsPath -Dest $TempCopy
          $hash = (Get-FileHash -Path $TempCopy -Algorithm SHA256).Hash

          if ($hash -ne $lastHash) {
            Write-Host "[$ts] Perubahan terdeteksi, mengirim $BwsName (GZip)..." -ForegroundColor Cyan
            $res = Send-BwsFile -CopyPath $TempCopy -OrigName $BwsName -EventId $EventId -DayNo $DayNo -Url $ApiUrl -Token $SyncKey -FirstSync $firstSync

            if ($res.Ok) {
              $lastStamp = $stamp
              $lastHash = $hash
              $firstSync = $false
              try {
                $json = $res.Body | ConvertFrom-Json
                Write-Host "[$ts] OK ($($res.RawKB) KB -> $($res.GzKB) KB): $($json.message)" -ForegroundColor Green
              } catch {
                Write-Host "[$ts] OK ($($res.RawKB) KB -> $($res.GzKB) KB, HTTP $($res.StatusCode))" -ForegroundColor Green
              }
            } else {
              $errMsg = $res.Body
              try {
                $jErr = $res.Body | ConvertFrom-Json
                if ($jErr.error) { $errMsg = $jErr.error }
              } catch {}
              Write-Host "[$ts] GAGAL (HTTP $($res.StatusCode)): $errMsg" -ForegroundColor Red
            }
          } else {
            $lastStamp = $stamp
          }
        }
      }
    } catch {
      Write-Host "[$ts] Gangguan sementara: $($_.Exception.Message) (coba lagi $IntervalSec dtk)" -ForegroundColor Yellow
    }

    Start-Sleep -Seconds $IntervalSec
  }
} finally {
  if (Test-Path $TempCopy) {
    Remove-Item $TempCopy -Force -ErrorAction SilentlyContinue
  }
}
