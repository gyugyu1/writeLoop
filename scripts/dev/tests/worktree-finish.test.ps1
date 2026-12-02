#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$finishScript = Join-Path $PSScriptRoot '..\worktree-finish.ps1'
$junctionScript = Join-Path $PSScriptRoot '..\worktree-junctions.ps1'
$tempRoot = (Resolve-Path -LiteralPath $env:TEMP).ProviderPath.TrimEnd('\')
$fixture = [IO.Path]::GetFullPath((Join-Path $tempRoot "WriteLoop finish %SystemRoot% &! $([guid]::NewGuid())"))
$comparison = [StringComparison]::OrdinalIgnoreCase
$source = Join-Path $fixture 'source'
$sourcePrivate = Join-Path $source 'private'
$canary = Join-Path $sourcePrivate 'canary.txt'
$cleanupSummary = 'CLEANUP: OK (0 junctions remaining; safe to archive workspace)'

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}

function Invoke-TestGit([string]$At) {
    $output = & git -C $At @args
    if ($LASTEXITCODE -ne 0) { throw "git $args failed (exit $LASTEXITCODE)." }
    $output
}

function Invoke-TestJunctions([string]$Action) {
    $output = @(& $junctionScript -Action $Action -Worktree $worktree -SourceRoot $source 3>&1)
    if ($LASTEXITCODE -ne 0) { throw "Junction $Action failed: $($output -join ' | ')" }
    $output
}

function Invoke-TestFinish {
    param(
        [int]$ExpectedCode = 0,
        [string]$At = $repo,
        [string]$Branch = 'worker',
        [string]$WorktreePath = $worktree,
        [string]$SourceRoot = $source,
        [string]$MergeMode = 'auto',
        [switch]$DryRun
    )
    $options = @{
        Branch = $Branch
        Worktree = $WorktreePath
        SourceRoot = $SourceRoot
        MergeMode = $MergeMode
        DryRun = $DryRun
    }
    Push-Location -LiteralPath $At
    try {
        $output = @(& $finishScript @options 3>&1 | ForEach-Object { [string]$_ })
        if ($LASTEXITCODE -ne $ExpectedCode) {
            throw "Finish returned $LASTEXITCODE, expected $ExpectedCode. $($output -join ' | ')"
        }
        $output
    } finally {
        Pop-Location
    }
}

function Assert-JunctionPresent {
    $entry = Get-Item -LiteralPath $junction -Force
    Assert-True ($entry.LinkType -eq 'Junction' -and $entry.Target -contains $sourcePrivate) 'Worker junction changed.'
}

function Assert-CleanupSucceeded([string[]]$Output, [string]$Mode) {
    $afterSha = Invoke-TestGit $repo rev-parse --short HEAD
    Assert-True ($Output[0] -ceq "MERGED: worker -> main ($Mode, $beforeSha..$afterSha)") 'Wrong merge summary.'
    Assert-True ($Output -contains "$workerSha worker change") 'Merged commit was omitted.'
    Assert-True ($Output[-1] -ceq $cleanupSummary) 'Missing cleanup summary.'
    Assert-True (-not (Test-Path -LiteralPath $junction)) 'Worker junction is still present.'
    Assert-True ((Invoke-TestJunctions status) -ceq 'OK: 0 junctions') 'Worker status still reports junctions.'
}

function Add-TestMainCommit([switch]$Conflict) {
    $file = 'main.txt'
    if ($Conflict) { $file = 'shared.txt' }
    [IO.File]::WriteAllText((Join-Path $repo $file), 'main content')
    Invoke-TestGit $repo add -- $file
    Invoke-TestGit $repo commit -q -m 'main change'
    Invoke-TestGit $repo rev-parse --short HEAD
}

function Remove-TestAlias([string]$Path) {
    $entry = Get-Item -LiteralPath $Path -Force
    Assert-True ($entry.LinkType -eq 'Junction') "Expected a fixture junction at $Path."
    [IO.Directory]::Delete($entry.FullName)
}

function Invoke-Test([string]$Name, [scriptblock]$Body) {
    $casePath = Join-Path $fixture "case-$script:passed"
    $repo = Join-Path $casePath ('repo-' + [char]0xD55C)
    $worktree = "$repo-worker"
    $junction = Join-Path $worktree 'private'
    [IO.Directory]::CreateDirectory($repo) | Out-Null
    try {
        Invoke-TestGit $repo init -q -b main
        Invoke-TestGit $repo config user.name 'Worktree Finish Test'
        Invoke-TestGit $repo config user.email 'worktree-test@example.invalid'
        Invoke-TestGit $repo config core.excludesFile (Join-Path $fixture 'unused-gitignore')
        [IO.File]::WriteAllText((Join-Path $repo 'shared.txt'), 'base content')
        Invoke-TestGit $repo add -- shared.txt
        Invoke-TestGit $repo commit -q -m 'base commit'
        $beforeSha = Invoke-TestGit $repo rev-parse --short HEAD

        Invoke-TestGit $repo worktree add -q -b worker -- $worktree
        [IO.File]::WriteAllText((Join-Path $worktree 'shared.txt'), 'worker content')
        Invoke-TestGit $worktree add -- shared.txt
        Invoke-TestGit $worktree commit -q -m 'worker change'
        $workerSha = Invoke-TestGit $worktree rev-parse --short HEAD
        $null = Invoke-TestJunctions setup
        Assert-JunctionPresent

        & $Body
    } catch {
        throw "FAIL: $Name. $($_.Exception.Message)"
    } finally {
        if ([IO.Directory]::Exists($worktree)) {
            $null = Invoke-TestJunctions cleanup
        }
        Assert-True ([IO.File]::ReadAllText($canary) -ceq 'source content') 'Source file changed.'
    }
    $script:passed++
    "PASS: $Name"
}

$passed = 0
Assert-True ($fixture.StartsWith($tempRoot + '\', $comparison)) 'Fixture must be inside TEMP.'
Assert-True (-not (Test-Path -LiteralPath $fixture)) 'Fixture already exists.'
$oldGlobalConfig = $env:GIT_CONFIG_GLOBAL
$oldSystemConfig = $env:GIT_CONFIG_NOSYSTEM
[IO.Directory]::CreateDirectory($fixture) | Out-Null
try {
    [IO.Directory]::CreateDirectory($sourcePrivate) | Out-Null
    [IO.File]::WriteAllText($canary, 'source content')
    $env:GIT_CONFIG_GLOBAL = Join-Path $fixture 'unused-gitconfig'
    $env:GIT_CONFIG_NOSYSTEM = '1'

    Invoke-Test 'DryRun lists the pending commit and leaves HEAD and the junction intact' {
        $output = @(Invoke-TestFinish -DryRun)
        Assert-True ($output.Count -eq 3 -and $output[0] -ceq "$workerSha worker change" -and
            $output[1] -ceq 'OK: 1 junctions' -and $output[2] -eq $junction) 'Unexpected DryRun output.'
        Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD) -ceq $beforeSha) 'DryRun advanced HEAD.'
        Assert-JunctionPresent
    }

    Invoke-Test 'auto fast-forwards and cleans up the worker junction' {
        $output = @(Invoke-TestFinish)
        Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD) -ceq $workerSha) 'HEAD did not fast-forward.'
        Assert-CleanupSucceeded $output 'ff-only'
    }

    Invoke-Test 'auto merges diverged branches and cleans up the worker junction' {
        $beforeSha = Add-TestMainCommit
        $output = @(Invoke-TestFinish)
        Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD^1) -ceq $beforeSha) 'Wrong first parent.'
        Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD^2) -ceq $workerSha) 'Wrong second parent.'
        Assert-CleanupSucceeded $output 'merge'
    }

    Invoke-Test 'ff-only rejects divergence and leaves the junction intact' {
        $beforeSha = Add-TestMainCommit
        $output = @(Invoke-TestFinish -MergeMode ff-only -ExpectedCode 1)
        Assert-True ($output -contains 'fatal: Not possible to fast-forward, aborting.') 'Missing Git failure reason.'
        Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD) -ceq $beforeSha) 'Rejected merge advanced HEAD.'
        Assert-JunctionPresent
    }

    Invoke-Test 'merge conflict reports failure and leaves the junction intact' {
        $beforeSha = Add-TestMainCommit -Conflict
        $output = @(Invoke-TestFinish -ExpectedCode 1)
        Assert-True (($output -join ' ') -match 'CONFLICT .*shared\.txt') 'Missing conflict details.'
        Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD) -ceq $beforeSha) 'Conflicted merge advanced HEAD.'
        Assert-JunctionPresent
    }

    Invoke-Test 'overlapping or invalid paths and missing branches exit 2 before merging' {
        $nestedRepo = Join-Path $repo 'nested'
        $nestedWorker = Join-Path $repo 'other'
        [IO.Directory]::CreateDirectory($nestedRepo) | Out-Null
        [IO.Directory]::CreateDirectory($nestedWorker) | Out-Null
        $alias = Join-Path $casePath 'repo-alias'
        New-Item -ItemType Junction -Path $alias -Target $repo | Out-Null
        try {
            $null = Invoke-TestFinish -WorktreePath $repo -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath "$repo\." -At $nestedRepo -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath $nestedWorker -At $nestedRepo -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath $casePath -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath $source.ToUpperInvariant() -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath $sourcePrivate -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath $source -SourceRoot $sourcePrivate -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath $worktree -SourceRoot (Join-Path $worktree 'missing') -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath $alias -ExpectedCode 2

            $extendedSource = '\\?\' + $source
            if ($source.StartsWith('\\')) { $extendedSource = '\\?\UNC\' + $source.Substring(2) }
            $null = Invoke-TestFinish -WorktreePath $extendedSource -ExpectedCode 2

            Push-Location -LiteralPath $source
            try {
                $shortSource = & cmd.exe /d /v:off /c 'for %I in (.) do @echo %~sI'
            } finally {
                Pop-Location
            }
            if ($shortSource -and $shortSource -ne $source) {
                $null = Invoke-TestFinish -WorktreePath $shortSource -ExpectedCode 2
            }

            $null = Invoke-TestFinish -At $casePath -ExpectedCode 2
            $null = Invoke-TestFinish -Branch 'missing' -ExpectedCode 2
            $null = Invoke-TestFinish -WorktreePath (Join-Path $casePath 'missing') -ExpectedCode 2
            Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD) -ceq $beforeSha) 'An input error advanced HEAD.'
            Assert-JunctionPresent
        } finally {
            Remove-TestAlias $alias
        }
    }

    Invoke-Test 'merge mode uses a regular merge and cleans up the worker junction' {
        $beforeSha = Add-TestMainCommit
        $output = @(Invoke-TestFinish -MergeMode merge)
        Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD^2) -ceq $workerSha) 'Wrong second parent.'
        Assert-CleanupSucceeded $output 'merge'
    }

    Invoke-Test 'auto leaves the junction intact after an unrelated fast-forward error' {
        [IO.File]::WriteAllText((Join-Path $repo 'shared.txt'), 'uncommitted content')
        $output = @(Invoke-TestFinish -ExpectedCode 1)
        Assert-True ($output[0] -like 'ERROR: git merge ff-only failed*') 'Auto retried after a local-change error.'
        Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD) -ceq $beforeSha) 'Failed merge advanced HEAD.'
        Assert-JunctionPresent
    }

    Invoke-Test 'a junction outside the helper scan blocks the archive confirmation' {
        $directory = Join-Path $worktree 'deep\one\two\three\four'
        [IO.Directory]::CreateDirectory($directory) | Out-Null
        $deepLink = Join-Path $directory 'link'
        New-Item -ItemType Junction -Path $deepLink -Target $sourcePrivate | Out-Null
        try {
            $output = @(Invoke-TestFinish -ExpectedCode 1)
            Assert-True ($output -contains "ERROR: Reparse point remains: $deepLink") 'Missing remaining junction.'
            Assert-True (($output -join ' ') -match 'Do not delete or archive the workspace') 'Missing deletion warning.'
            Assert-True ($output -notcontains $cleanupSummary) 'The script declared a linked worktree safe.'
            Assert-True ((Invoke-TestGit $repo rev-parse --short HEAD) -ceq $workerSha) 'Cleanup check changed the merge.'
        } finally {
            Remove-TestAlias $deepLink
        }
    }
} finally {
    $env:GIT_CONFIG_GLOBAL = $oldGlobalConfig
    $env:GIT_CONFIG_NOSYSTEM = $oldSystemConfig
    $resolvedFixture = (Resolve-Path -LiteralPath $fixture).ProviderPath
    $fixtureEntry = Get-Item -LiteralPath $resolvedFixture -Force
    Assert-True ($resolvedFixture -eq $fixture -and $resolvedFixture.StartsWith($tempRoot + '\', $comparison) -and
        -not ($fixtureEntry.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Fixture safety check failed.'
    $remaining = @(Get-ChildItem -LiteralPath $resolvedFixture -Recurse -Force -Attributes ReparsePoint)
    Assert-True ($remaining.Count -eq 0) 'Fixture still contains links. Temporary files were left in place.'
    Remove-Item -LiteralPath $resolvedFixture -Recurse -Force
}

"Tests: $passed passed"
