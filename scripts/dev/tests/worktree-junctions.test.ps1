#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$scriptPath = Join-Path $PSScriptRoot '..\worktree-junctions.ps1'
$relativePaths = @('private', 'node_modules', 'apps\frontend\node_modules', 'apps\mobile\node_modules')
$tempPath = (Resolve-Path -LiteralPath $env:TEMP).ProviderPath.TrimEnd('\')
$fixture = [IO.Path]::GetFullPath((Join-Path $tempPath "WriteLoop junction test %SystemRoot% &! $([guid]::NewGuid())"))
$source = Join-Path $fixture 'source'
$worktree = Join-Path $fixture 'source-worktree'
$otherWorktree = Join-Path $fixture 'other-worktree'
$alternateSource = Join-Path $fixture 'alternate-source'
$ignoredLink = Join-Path $worktree 'node_modules\package-link'

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}

function New-Directory([string]$Path) {
    [IO.Directory]::CreateDirectory($Path) | Out-Null
}

function Invoke-TestAction {
    param(
        [string]$Action,
        [int]$ExpectedCode = 0,
        [string]$At = $worktree,
        [string]$From = $source
    )
    $output = @(& $scriptPath -Action $Action -Worktree $At -SourceRoot $From 3>&1)
    if ($LASTEXITCODE -ne $ExpectedCode) {
        throw "$Action returned $LASTEXITCODE, expected $ExpectedCode. $($output -join ' | ')"
    }
    $output | ForEach-Object { [string]$_ }
}

function Assert-OriginalFiles {
    foreach ($relative in $relativePaths) {
        $file = Join-Path $source "$relative\canary.txt"
        Assert-True ([IO.File]::ReadAllText($file) -ceq "source $relative") "Source content changed: $relative"
    }
}

function Invoke-Test([string]$Name, [scriptblock]$Body) {
    try {
        & $Body
    } catch {
        throw "FAIL: $Name. $($_.Exception.Message)"
    }
    $script:passed++
}

$passed = 0
Assert-True ($fixture.StartsWith($tempPath + '\', [StringComparison]::OrdinalIgnoreCase)) 'Fixture must be inside TEMP.'
Assert-True (-not (Test-Path -LiteralPath $fixture)) 'Fixture already exists.'
New-Directory $fixture
try {
    foreach ($relative in $relativePaths) {
        New-Directory (Join-Path $source $relative)
        [IO.File]::WriteAllText((Join-Path $source "$relative\canary.txt"), "source $relative")
    }
    New-Directory (Join-Path $worktree 'apps\frontend')
    New-Directory (Join-Path $worktree 'apps\mobile')
    New-Directory $otherWorktree
    Push-Location -LiteralPath $fixture
    try {
        $shortFixture = & cmd.exe /d /v:off /c 'for %I in (.) do @echo %~sI'
    } finally {
        Pop-Location
    }
    $shortSource = $null
    if ($shortFixture -and $shortFixture -ne $fixture) {
        $shortSource = Join-Path $shortFixture 'source'
    }

    Invoke-Test 'setup and status report four junctions' {
        $setup = @(Invoke-TestAction setup)
        $status = @(Invoke-TestAction status)
        Assert-True ($setup[0] -eq 'OK: setup (4 linked, 0 skipped)') 'Wrong setup summary.'
        Assert-True ($status.Count -eq 5 -and $status[0] -eq 'OK: 4 junctions') 'Wrong status count.'
        foreach ($relative in $relativePaths) {
            $link = Join-Path $worktree $relative
            $entry = Get-Item -LiteralPath $link -Force
            Assert-True ($entry.LinkType -eq 'Junction') "Not a junction: $relative"
            Assert-True ($entry.Target -contains (Join-Path $source $relative)) "Wrong target: $relative"
            Assert-True ($setup -contains "LINKED: $relative") "Setup omitted $relative."
            Assert-True ($status -contains $link) "Status omitted $relative."
        }
    }

    Invoke-Test 'setup is idempotent' {
        $setup = @(Invoke-TestAction setup)
        Assert-True ($setup[0] -eq 'OK: setup (0 linked, 4 skipped)') 'Rerun did not skip all four junctions.'
        Assert-True (@($setup -like '*already linked*').Count -eq 4) 'Missing already-linked messages.'
        if ($shortSource) {
            $link = Join-Path $worktree 'private'
            Assert-True ((Get-Item -LiteralPath $link -Force).LinkType -eq 'Junction') 'Expected a fixture junction.'
            [IO.Directory]::Delete($link)
            New-Item -ItemType Junction -Path $link -Target (Join-Path $shortSource 'private') | Out-Null
            $setup = @(Invoke-TestAction setup)
            Assert-True ($setup[0] -eq 'OK: setup (0 linked, 4 skipped)') 'An alias for the same target was refused.'
        }
    }

    Invoke-Test 'cleanup removes four junctions and preserves every source file' {
        $output = @(Invoke-TestAction cleanup)
        Assert-True ($output.Count -eq 5 -and $output[-1] -eq 'OK: 0 junctions remaining') 'Wrong cleanup summary.'
        foreach ($relative in $relativePaths) {
            $link = Join-Path $worktree $relative
            Assert-True ($output -contains "REMOVED: $link") "Cleanup omitted $relative."
        }
        Assert-OriginalFiles
    }

    Invoke-Test 'status reports zero after cleanup' {
        $status = @(Invoke-TestAction status)
        Assert-True ($status.Count -eq 1 -and $status[0] -eq 'OK: 0 junctions') 'Expected zero junctions.'
    }

    Invoke-Test 'setup refuses ordinary entries and cleanup preserves them' {
        $localPath = Join-Path $worktree 'private'
        $localFile = Join-Path $localPath 'local.txt'
        New-Directory $localPath
        [IO.File]::WriteAllText($localFile, 'local directory content')
        $null = Invoke-TestAction setup -ExpectedCode 1
        $null = Invoke-TestAction cleanup
        Assert-True ([IO.File]::ReadAllText($localFile) -ceq 'local directory content') 'Local directory content changed.'

        $ordinaryFile = Join-Path $otherWorktree 'private'
        [IO.File]::WriteAllText($ordinaryFile, 'local file content')
        $null = Invoke-TestAction setup -At $otherWorktree -ExpectedCode 1
        $null = Invoke-TestAction cleanup -At $otherWorktree
        Assert-True ([IO.File]::ReadAllText($ordinaryFile) -ceq 'local file content') 'Local file changed.'
        [IO.File]::Delete($ordinaryFile)
        Assert-OriginalFiles
    }

    Invoke-Test 'equal, nested, and missing roots exit with code 2' {
        $extendedSource = '\\?\' + $source
        if ($source.StartsWith('\\')) { $extendedSource = '\\?\UNC\' + $source.Substring(2) }
        foreach ($action in @('setup', 'status', 'cleanup')) {
            $null = Invoke-TestAction $action -At ($source.ToUpperInvariant() + '\.\') -ExpectedCode 2
            $null = Invoke-TestAction $action -At $extendedSource -ExpectedCode 2
            $null = Invoke-TestAction $action -At (Join-Path $source 'apps') -ExpectedCode 2
            $null = Invoke-TestAction $action -At $source -From (Join-Path $source 'apps') -ExpectedCode 2
            $null = Invoke-TestAction $action -At (Join-Path $fixture 'missing') -ExpectedCode 2
            if ($shortSource) {
                $null = Invoke-TestAction $action -At $shortSource -ExpectedCode 2
                $null = Invoke-TestAction $action -At (Join-Path $source 'apps') -From $shortSource -ExpectedCode 2
            }
        }
        Assert-OriginalFiles
    }

    Invoke-Test 'setup skips missing directories and refuses an unexpected junction target' {
        New-Directory (Join-Path $alternateSource 'private')
        New-Directory (Join-Path $alternateSource 'apps\frontend\node_modules')
        $setup = @(Invoke-TestAction setup -At $otherWorktree -From $alternateSource)
        Assert-True ($setup[0] -eq 'OK: setup (1 linked, 3 skipped)') 'Wrong summary for missing directories.'
        Assert-True ($setup -contains 'SKIP: node_modules (source directory missing)') 'Source skip was omitted.'
        Assert-True ($setup -contains 'SKIP: apps\frontend\node_modules (worktree parent missing)') 'Parent skip was omitted.'

        $conflict = @(Invoke-TestAction setup -At $otherWorktree -ExpectedCode 1)
        Assert-True (@($conflict -like '*Unexpected reparse point target*').Count -eq 1) 'Target mismatch warning was omitted.'
        $link = Get-Item -LiteralPath (Join-Path $otherWorktree 'private') -Force
        Assert-True ($link.Target -contains (Join-Path $alternateSource 'private')) 'Existing junction was modified.'
        $null = Invoke-TestAction cleanup -At $otherWorktree
    }

    Invoke-Test 'cleanup ignores package links and refuses aliased worktree roots' {
        $extraLink = Join-Path $worktree 'apps\frontend\custom'
        $target = Join-Path $source 'private'
        New-Directory (Join-Path $worktree 'node_modules')
        New-Item -ItemType Junction -Path $ignoredLink -Target $target | Out-Null
        New-Item -ItemType Junction -Path $extraLink -Target $target | Out-Null

        $null = Invoke-TestAction cleanup -At $extraLink -ExpectedCode 2
        $null = Invoke-TestAction cleanup -At $worktree -From $extraLink -ExpectedCode 2
        $status = @(Invoke-TestAction status)
        Assert-True ($status.Count -eq 2 -and $status[0] -eq 'OK: 1 junctions' -and $status[1] -eq $extraLink) 'Unexpected status paths.'
        $cleanup = @(Invoke-TestAction cleanup)
        Assert-True ($cleanup.Count -eq 2 -and $cleanup[0] -eq "REMOVED: $extraLink") 'Unexpected cleanup paths.'
        Assert-True ((Get-Item -LiteralPath $ignoredLink -Force).LinkType -eq 'Junction') 'A package link was removed.'
        Assert-OriginalFiles
    }
} finally {
    foreach ($testWorktree in @($worktree, $otherWorktree)) {
        if ([IO.Directory]::Exists($testWorktree)) {
            $null = Invoke-TestAction cleanup -At $testWorktree
        }
    }
    # The package link is deliberately excluded from normal cleanup.
    if (Test-Path -LiteralPath $ignoredLink) {
        $entry = Get-Item -LiteralPath $ignoredLink -Force
        Assert-True ($entry.LinkType -eq 'Junction') 'Expected a junction for the fixture package link.'
        [IO.Directory]::Delete($ignoredLink)
    }
    $resolvedFixture = (Resolve-Path -LiteralPath $fixture).ProviderPath
    $links = @(Get-ChildItem -LiteralPath $resolvedFixture -Recurse -Force -Attributes ReparsePoint)
    Assert-True ($resolvedFixture -eq $fixture -and $links.Count -eq 0) 'Fixture safety check failed. Temporary files were left in place.'
    [IO.Directory]::Delete($resolvedFixture, $true)
}

"Tests: $passed passed"
