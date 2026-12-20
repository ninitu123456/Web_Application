param([string]$OutputPath)
$ErrorActionPreference = 'Stop'
$sourceRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if (-not $OutputPath) { $OutputPath = Join-Path (Split-Path $sourceRoot -Parent) 'FindIt-source.zip' }
$OutputPath = [IO.Path]::GetFullPath($OutputPath)
if (Test-Path -LiteralPath $OutputPath) { throw "Archive already exists: $OutputPath. Choose a new -OutputPath." }

function Test-Excluded([string]$RelativePath) {
    # Presentation screenshots/decks and research are evidence, not app source.
    if ($RelativePath -match '^(presentation|research)/') { return $true }
    $parts = $RelativePath -split '/'
    foreach ($part in $parts) {
        if ($part -match '^(\.git|node_modules|dist|coverage|\.?cache|logs?|\.venv|venv|__pycache__|test-results|playwright-report)$') { return $true }
    }
    $name = $parts[-1]
    if ($name -like '.env*' -and $name -ne '.env.example') { return $true }
    return $name -match '\.(log|zip|pyc|tsbuildinfo|pem|key|p12|pfx)$'
}

# Explicit additions avoid sweeping unrelated, untracked research/evidence into
# the submission. Existing tracked assets, SQL, migrations and seeds are kept.
$sourceFiles = @(& git -c "safe.directory=$sourceRoot" -c core.quotepath=false -C $sourceRoot ls-files)
if ($LASTEXITCODE -ne 0) { throw 'Packaging requires the working Git checkout; ZIP recipients can use the supplied archive directly.' }
$sourceFiles += @('database/scripts/check-inventory.js', 'scripts/package-source.ps1', 'docs/SUBMISSION-REPORT.md', 'client/scripts/logout-regression.mjs')
$sourceFiles = @($sourceFiles | Sort-Object -Unique | Where-Object { -not (Test-Excluded $_) })
foreach ($required in @('README.md', 'package.json', 'package-lock.json', 'client/package-lock.json', '.env.example', 'client/.env.example', 'database/database-schema.sql', 'docs/SUBMISSION-REPORT.md')) {
    if ($required -notin $sourceFiles) { throw "Required source missing: $required" }
}
foreach ($relativePath in $sourceFiles) {
    $absolutePath = [IO.Path]::GetFullPath((Join-Path $sourceRoot $relativePath))
    if (-not $absolutePath.StartsWith($sourceRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw "Unsafe source path: $relativePath" }
    $item = Get-Item -LiteralPath $absolutePath
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Expected regular source file: $relativePath" }
    # High-confidence credential patterns; synthetic test passwords and env
    # variable references are source code, not deployed secrets.
    if ($item.Extension -match '^\.(js|mjs|ts|tsx|json|md|sql|ya?ml|txt)$' -or $item.Name -in @('.npmrc', '.env.example')) {
        $content = [IO.File]::ReadAllText($absolutePath)
        if ($content -match '-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bAKIA[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bsk-proj-[A-Za-z0-9_-]{40,}\b|\bre_[A-Za-z0-9]{24,}\b|_authToken\s*=\s*(?!\$\{)[A-Za-z0-9_-]{20,}') {
            throw "Potential credential found; inspect before packaging: $relativePath"
        }
    }
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archiveStream = [IO.File]::Open($OutputPath, [IO.FileMode]::CreateNew)
$archive = New-Object IO.Compression.ZipArchive($archiveStream, [IO.Compression.ZipArchiveMode]::Create, $false)
try {
    foreach ($relativePath in $sourceFiles) {
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $sourceRoot $relativePath), "FindIt/$relativePath", [IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally { $archive.Dispose(); $archiveStream.Dispose() }

$verification = [IO.Compression.ZipFile]::OpenRead($OutputPath)
try {
    if ($verification.Entries.Count -ne $sourceFiles.Count) { throw 'ZIP file count mismatch' }
    foreach ($entry in $verification.Entries) {
        if (-not $entry.FullName.StartsWith('FindIt/') -or (Test-Excluded $entry.FullName.Substring(7))) { throw "Unexpected ZIP entry: $($entry.FullName)" }
        $entryStream = $entry.Open()
        try { $entryStream.CopyTo([IO.Stream]::Null) } finally { $entryStream.Dispose() }
    }
} finally { $verification.Dispose() }
Write-Output "Created and verified $OutputPath ($($sourceFiles.Count) files)."
Get-FileHash -LiteralPath $OutputPath -Algorithm SHA256 | Format-List
