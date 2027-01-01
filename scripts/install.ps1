# Installs or updates OpenTabs for Chrome, Edge, Brave and other Chromium browsers on Windows.
# Run the same command again to update. Set OPENTABS_DIR to use another folder.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $releases = 'https://github.com/ShauryaKesarwani/OpenTabs/releases/latest/download'
  $source = if ($env:OPENTABS_ZIP_URL) { $env:OPENTABS_ZIP_URL } else { "$releases/opentabs-chrome.zip" }
  $folder = if ($env:OPENTABS_DIR) { $env:OPENTABS_DIR } else { Join-Path $HOME 'OpenTabs-extension' }
  $folder = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($folder).TrimEnd('\')
  $work = "$folder.new"
  $backup = "$folder.old"

  function Get-OpenTabsVersion($path) {
    $manifest = Join-Path $path 'manifest.json'
    if (-not (Test-Path -LiteralPath $manifest)) { return }
    $json = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($json.name -eq 'OpenTabs') { $json.version }
  }

  # An interrupted update leaves the previous version in the backup.
  if ((Test-Path -LiteralPath $backup) -and -not (Test-Path -LiteralPath $folder) -and (Get-OpenTabsVersion $backup)) {
    Move-Item -LiteralPath $backup -Destination $folder
  }
  $current = Get-OpenTabsVersion $folder
  if ((Test-Path -LiteralPath $folder) -and -not $current -and (Get-ChildItem -LiteralPath $folder -Force | Select-Object -First 1)) {
    throw "$folder already holds other files. Set OPENTABS_DIR to another folder and run this again."
  }
  foreach ($path in $work, $backup) {
    if (-not (Test-Path -LiteralPath $path)) { continue }
    if (-not (Get-OpenTabsVersion $path) -and (Get-ChildItem -LiteralPath $path -Force | Select-Object -First 1)) { throw "Move or delete $path, then run this again." }
    Remove-Item -LiteralPath $path -Recurse -Force
  }

  Write-Host 'Downloading OpenTabs...'
  $zip = Join-Path ([IO.Path]::GetTempPath()) "opentabs-$([guid]::NewGuid()).zip"
  try {
    Invoke-WebRequest -Uri $source -OutFile $zip -UseBasicParsing
    Expand-Archive -LiteralPath $zip -DestinationPath $work
    $latest = Get-OpenTabsVersion $work
    if (-not $latest) { throw 'The download is not an OpenTabs build. Nothing was changed.' }
    if (Test-Path -LiteralPath $folder) { Move-Item -LiteralPath $folder -Destination $backup }
    try { Move-Item -LiteralPath $work -Destination $folder }
    catch {
      if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup -Destination $folder }
      throw
    }
    if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force }
  } finally {
    foreach ($path in $zip, $work) { if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force } }
  }

  Write-Host ''
  if ($current -eq $latest) { Write-Host "OpenTabs $latest is already the latest version." }
  elseif ($current) {
    Write-Host "Updated OpenTabs from $current to $latest."
    Write-Host 'Open chrome://extensions (edge://extensions in Edge) and click the reload arrow on OpenTabs.'
  } else {
    Write-Host "Downloaded OpenTabs $latest to $folder"
    Write-Host ''
    Write-Host 'Add it to your browser once:'
    Write-Host '  1. Open chrome://extensions (edge://extensions in Edge).'
    Write-Host '  2. Turn on Developer mode.'
    Write-Host '  3. Click Load unpacked and choose the folder above.'
    Write-Host ''
    Write-Host 'Keep the folder where it is. Run the same command later to update.'
  }
}
