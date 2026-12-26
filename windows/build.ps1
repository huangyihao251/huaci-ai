param([switch]$Test)
$ErrorActionPreference='Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
  $fx=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
  $refs=@('UIAutomationClient','UIAutomationTypes','WindowsBase') | ForEach-Object { "/reference:$fx\WPF\$_.dll" }
  & "$fx\csc.exe" /nologo /out:Import.exe Import.cs
  if($LASTEXITCODE -ne 0){throw 'Cannot build type library importer'}
  & .\Import.exe
  if($LASTEXITCODE -ne 0){throw 'Cannot load Windows UI Automation'}
  & "$fx\csc.exe" /link:Uia.dll /nologo /optimize+ /codepage:65001 /target:winexe /out:HuaCiSelection.exe /reference:System.dll /reference:System.Core.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll @refs Selection.cs
  if($LASTEXITCODE -ne 0){throw 'Build failed'}
  if($Test){
    & "$fx\csc.exe" /link:Uia.dll /nologo /optimize+ /codepage:65001 /target:exe /out:TestSelection.exe /main:TestSelection /reference:System.dll /reference:System.Core.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll @refs "/r:$fx\WPF\PresentationCore.dll" "/r:$fx\WPF\PresentationFramework.dll" /r:System.Xaml.dll TestSelection.cs
    if($LASTEXITCODE -ne 0){throw 'Fixture build failed'}
    & .\TestSelection.exe
    if($LASTEXITCODE -ne 0){throw 'Selection test failed'}
  }
} finally {Pop-Location}
