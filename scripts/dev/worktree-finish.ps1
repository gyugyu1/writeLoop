#Requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$Branch,

    [Parameter(Mandatory)]
    [string]$Worktree,

    [string]$SourceRoot = 'C:\WriteLoop',

    [ValidateSet('auto', 'ff-only', 'merge')]
    [string]$MergeMode = 'auto',

    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$comparison = [StringComparison]::OrdinalIgnoreCase
$junctionScript = Join-Path $PSScriptRoot 'worktree-junctions.ps1'

function Get-FullFileSystemPath([string]$Path) {
    $provider = $null
    $drive = $null
    $nativePath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath(
        $Path, [ref]$provider, [ref]$drive)
    if ($provider.Name -ne 'FileSystem') {
        throw "Expected a filesystem path: $Path"
    }
    if ($nativePath.StartsWith('\\?\UNC\', $comparison)) {
        $nativePath = '\\' + $nativePath.Substring(8)
    } elseif ($nativePath -match '^\\\\[?.]\\[a-z]:\\') {
        $nativePath = $nativePath.Substring(4)
    } elseif ($nativePath.StartsWith('\\?\', $comparison) -or $nativePath.StartsWith('\\.\', $comparison)) {
        throw "Unsupported device path: $Path"
    }
    if ($nativePath -match '[*?]') {
        throw "Invalid filesystem path: $Path"
    }
    return [IO.Path]::GetFullPath($nativePath)
}

function Resolve-DirectoryPath([string]$Path, [switch]$RejectReparsePoints, [switch]$AllowMissing) {
    if (-not ('WriteLoop.WorktreeFinish.NativePath' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace WriteLoop.WorktreeFinish
{
    public static class NativePath
    {
        private const uint ShareAll = 7;
        private const uint OpenExisting = 3;
        private const uint BackupSemantics = 0x02000000;

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern SafeFileHandle CreateFile(string path, uint access, uint share,
            IntPtr security, uint creation, uint flags, IntPtr template);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern uint GetFinalPathNameByHandle(SafeFileHandle handle, StringBuilder path,
            uint capacity, uint flags);

        public static string Resolve(string path)
        {
            using (var handle = CreateFile(path, 0, ShareAll, IntPtr.Zero, OpenExisting, BackupSemantics, IntPtr.Zero))
            {
                if (handle.IsInvalid) { throw new Win32Exception(); }
                var result = new StringBuilder(32768);
                uint length = GetFinalPathNameByHandle(handle, result, (uint)result.Capacity, 0);
                if (length == 0) { throw new Win32Exception(); }
                if (length >= result.Capacity) { throw new InvalidOperationException("Resolved path is too long."); }
                return result.ToString();
            }
        }
    }
}
'@
    }

    # The junction helper allows a missing source root, but rejects reparse ancestors.
    $resolved = $null
    $suffix = ''
    for ($current = $Path; $current; $current = [IO.Path]::GetDirectoryName($current)) {
        try {
            $entry = Get-Item -LiteralPath $current -Force
        } catch [System.Management.Automation.ItemNotFoundException] {
            if (-not $resolved) {
                if (-not $AllowMissing) { throw "Directory does not exist: $Path" }
                $suffix = [IO.Path]::Combine([IO.Path]::GetFileName($current), $suffix)
            }
            continue
        }
        if ($RejectReparsePoints -and ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Reparse point in directory path: $current"
        }
        if (-not $resolved) {
            if (-not $entry.PSIsContainer) { throw "Expected a directory: $current" }
            $resolved = Get-FullFileSystemPath ([WriteLoop.WorktreeFinish.NativePath]::Resolve($current))
            if (-not $RejectReparsePoints) { break }
        }
    }
    if (-not $resolved) { throw "Cannot resolve directory path: $Path" }
    return [IO.Path]::Combine($resolved, $suffix)
}

function Assert-SeparatePaths([string]$Path, [string]$Other, [string]$OtherName) {
    $prefix = $Path.TrimEnd('\') + '\'
    $otherPrefix = $Other.TrimEnd('\') + '\'
    if ($prefix.StartsWith($otherPrefix, $comparison) -or $otherPrefix.StartsWith($prefix, $comparison)) {
        throw "Worktree and $OtherName must be separate directories."
    }
}

function Invoke-GitMerge([string]$Flag) {
    # PowerShell 5.1 can turn captured native stderr into a PowerShell error.
    $ErrorActionPreference = 'Continue'
    $previousLocale = $env:LC_ALL
    try {
        $env:LC_ALL = 'C'
        $output = @(& git merge $Flag -- $branchRef 2>&1 | ForEach-Object { [string]$_ })
        return [pscustomobject]@{ Code = $LASTEXITCODE; Output = $output }
    } finally {
        $env:LC_ALL = $previousLocale
    }
}

function Assert-NoRemainingReparsePoints([string]$Path) {
    # The helper scans known junction locations. Check the whole tree before declaring it safe.
    $pending = [Collections.Generic.Stack[string]]::new()
    $pending.Push($Path)
    while ($pending.Count) {
        $directory = $pending.Pop()
        foreach ($entry in [IO.Directory]::EnumerateFileSystemEntries($directory)) {
            $attributes = [IO.File]::GetAttributes($entry)
            if ($attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "Reparse point remains: $entry"
            }
            if ($attributes -band [IO.FileAttributes]::Directory) {
                $pending.Push($entry)
            }
        }
    }
}

try {
    # Git for Windows returns paths in UTF-8.
    $previousEncoding = [Console]::OutputEncoding
    try {
        [Console]::OutputEncoding = [Text.UTF8Encoding]::new()
        $repoRoot = & git rev-parse --show-toplevel 2>$null
    } finally {
        [Console]::OutputEncoding = $previousEncoding
    }
    if ($LASTEXITCODE -ne 0) { throw 'Run this script from a Git working tree.' }

    $branchRef = "refs/heads/$Branch"
    if ($Branch -match '[\x00-\x20"]') { throw "Invalid branch name: $Branch" }
    & git show-ref --verify --quiet -- $branchRef
    if ($LASTEXITCODE -ne 0) { throw "Local branch does not exist: $Branch" }

    $worktreePath = Get-FullFileSystemPath $Worktree
    if (-not [IO.Directory]::Exists($worktreePath)) {
        throw "Worktree directory does not exist: $worktreePath"
    }
    $worktreePath = Resolve-DirectoryPath $worktreePath -RejectReparsePoints
    $sourcePath = Resolve-DirectoryPath (Get-FullFileSystemPath $SourceRoot) -RejectReparsePoints -AllowMissing
    $currentPath = Resolve-DirectoryPath (Get-FullFileSystemPath (Get-Location).Path)
    $repoPath = Resolve-DirectoryPath (Get-FullFileSystemPath $repoRoot)
    Assert-SeparatePaths $worktreePath $currentPath 'the current directory'
    Assert-SeparatePaths $worktreePath $repoPath 'the current repository'
    Assert-SeparatePaths $worktreePath $sourcePath 'SourceRoot'

    $beforeSha = & git rev-parse --short HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve the current HEAD.' }
    $currentBranch = & git rev-parse --abbrev-ref HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve the current branch.' }
} catch {
    Write-Output "ERROR: $($_.Exception.Message)"
    exit 2
}

if ($DryRun) {
    & git log --oneline "$beforeSha..$branchRef" --
    & $junctionScript -Action status -Worktree $Worktree -SourceRoot $SourceRoot
    exit 0
}

$usedMode = 'ff-only'
if ($MergeMode -eq 'merge') {
    $usedMode = 'merge'
    $mergeResult = Invoke-GitMerge '--no-edit'
} else {
    $mergeResult = Invoke-GitMerge '--ff-only'
    # Other failures (for example, an existing merge) must not trigger a second merge.
    if ($MergeMode -eq 'auto' -and $mergeResult.Code -ne 0 -and
        $mergeResult.Output -ccontains 'fatal: Not possible to fast-forward, aborting.') {
        $usedMode = 'merge'
        $mergeResult = Invoke-GitMerge '--no-edit'
    }
}

if ($mergeResult.Code -ne 0) {
    Write-Output "ERROR: git merge $usedMode failed (exit $($mergeResult.Code))."
    $mergeResult.Output
    exit 1
}

try {
    $cleanupOutput = @(& $junctionScript -Action cleanup -Worktree $Worktree -SourceRoot $SourceRoot 3>&1)
    if ($LASTEXITCODE -ne 0) {
        $cleanupOutput | ForEach-Object { [string]$_ }
        throw "Junction cleanup exited with code $LASTEXITCODE."
    }
    Assert-NoRemainingReparsePoints $worktreePath
} catch {
    Write-Output "ERROR: $($_.Exception.Message)"
    Write-Warning 'Do not delete or archive the workspace. Junction cleanup or verification failed.'
    exit 1
}

$afterSha = & git rev-parse --short HEAD
if ($LASTEXITCODE -ne 0) {
    Write-Output 'ERROR: Cannot resolve HEAD after the merge.'
    exit 1
}
$mergedCommits = & git log --oneline "$beforeSha..$afterSha" --
if ($LASTEXITCODE -ne 0) { exit 1 }
Write-Output "MERGED: $Branch -> $currentBranch ($usedMode, $beforeSha..$afterSha)"
$mergedCommits
Write-Output 'CLEANUP: OK (0 junctions remaining; safe to archive workspace)'
exit 0
