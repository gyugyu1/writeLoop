#Requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('setup', 'status', 'cleanup')]
    [string]$Action,

    [Parameter(Mandatory)]
    [string]$Worktree,

    [string]$SourceRoot = 'C:\WriteLoop'
)

$ErrorActionPreference = 'Stop'
$comparison = [StringComparison]::OrdinalIgnoreCase
$relativePaths = @('private', 'node_modules', 'apps\frontend\node_modules', 'apps\mobile\node_modules')

function Get-FullFileSystemPath([string]$Path) {
    $provider = $null
    $drive = $null
    $nativePath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath(
        $Path, [ref]$provider, [ref]$drive)
    if ($provider.Name -ne 'FileSystem') {
        throw "Expected a filesystem path: $Path"
    }

    # Extended paths can name the same directory as a regular drive or UNC path.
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

    $fullPath = [IO.Path]::GetFullPath($nativePath)
    if ($fullPath -eq [IO.Path]::GetPathRoot($fullPath)) {
        return $fullPath
    }
    return $fullPath.TrimEnd('\')
}

function Get-PathEntry([string]$Path) {
    try {
        Get-Item -LiteralPath $Path -Force
    } catch [System.Management.Automation.ItemNotFoundException] {
        return
    }
}

function Assert-NoReparseAncestor([string]$Path, [string]$StopBefore) {
    for ($current = $Path; $current -and $current -ne $StopBefore; $current = [IO.Path]::GetDirectoryName($current)) {
        $entry = Get-PathEntry $current
        if ($entry -and ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Reparse point in directory path: $current"
        }
    }
}

function Resolve-RootPath([string]$Path) {
    if (-not ('WriteLoop.WorktreeJunctions.NativePath' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace WriteLoop.WorktreeJunctions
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
                return result.ToString();
            }
        }
    }
}
'@
    }

    # Resolve the nearest existing path so even an absent source can be compared safely.
    $existing = $Path
    $suffix = ''
    while ($existing) {
        if (Get-PathEntry $existing) {
            $resolved = Get-FullFileSystemPath ([WriteLoop.WorktreeJunctions.NativePath]::Resolve($existing))
            return [IO.Path]::Combine($resolved, $suffix)
        }
        $suffix = [IO.Path]::Combine([IO.Path]::GetFileName($existing), $suffix)
        $existing = [IO.Path]::GetDirectoryName($existing)
    }
    return $Path
}

function Assert-SeparateRoots([string]$WorktreePath, [string]$SourcePath) {
    $worktreePrefix = $WorktreePath.TrimEnd('\') + '\'
    $sourcePrefix = $SourcePath.TrimEnd('\') + '\'
    if ($worktreePrefix.StartsWith($sourcePrefix, $comparison) -or $sourcePrefix.StartsWith($worktreePrefix, $comparison)) {
        throw 'Worktree and SourceRoot must be separate directories.'
    }
}

function Get-WorktreeJunctions {
    Get-ChildItem -LiteralPath $worktreePath -Recurse -Depth 3 -Force -Attributes ReparsePoint |
        Where-Object { $_.FullName -notmatch '\\node_modules\\.+' }
}

function Invoke-JunctionCommand([string]$Arguments, [string]$Link, [string]$Target) {
    # Let cmd expand quoted paths once so literal %, !, and shell metacharacters survive.
    $startInfo = [Diagnostics.ProcessStartInfo]::new()
    $startInfo.FileName = Join-Path ([Environment]::SystemDirectory) 'cmd.exe'
    $startInfo.Arguments = '/d /v:off /c ' + $Arguments
    $startInfo.UseShellExecute = $false
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $startInfo.EnvironmentVariables['WRITELOOP_JUNCTION_LINK'] = $Link
    $startInfo.EnvironmentVariables['WRITELOOP_JUNCTION_TARGET'] = $Target

    $process = [Diagnostics.Process]::Start($startInfo)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $process.WaitForExit()
        if ($process.ExitCode -ne 0) {
            $detail = ($stderr.GetAwaiter().GetResult() + $stdout.GetAwaiter().GetResult()).Trim()
            throw "cmd exited $($process.ExitCode) for '$Link'. $detail"
        }
    } finally {
        $process.Dispose()
    }
}

try {
    $worktreePath = Get-FullFileSystemPath $Worktree
    $sourcePath = Get-FullFileSystemPath $SourceRoot
    Assert-SeparateRoots $worktreePath $sourcePath
    if (-not [IO.Directory]::Exists($worktreePath)) {
        throw "Worktree directory does not exist: $worktreePath"
    }
    Assert-NoReparseAncestor $worktreePath
    Assert-NoReparseAncestor $sourcePath
    $worktreePath = Resolve-RootPath $worktreePath
    $sourcePath = Resolve-RootPath $sourcePath
    Assert-SeparateRoots $worktreePath $sourcePath
} catch {
    Write-Output "ERROR: $($_.Exception.Message)"
    exit 2
}

try {
    switch ($Action) {
        'setup' {
            $linked = 0
            $results = @(
                foreach ($relative in $relativePaths) {
                    $target = Join-Path $sourcePath $relative
                    $link = Join-Path $worktreePath $relative
                    $parent = [IO.Path]::GetDirectoryName($link)

                    if (-not (Test-Path -LiteralPath $target -PathType Container)) {
                        "SKIP: $relative (source directory missing)"
                        continue
                    }
                    Assert-NoReparseAncestor $parent $worktreePath
                    if (-not (Test-Path -LiteralPath $parent -PathType Container)) {
                        "SKIP: $relative (worktree parent missing)"
                        continue
                    }

                    $entry = Get-PathEntry $link
                    if ($entry) {
                        if (-not ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                            throw "Path already exists: $link"
                        }

                        $existingTarget = [string]($entry.Target | Select-Object -First 1)
                        $sameTarget = $false
                        if ($entry.PSIsContainer -and $existingTarget) {
                            try {
                                if (-not [IO.Path]::IsPathRooted($existingTarget)) {
                                    $existingTarget = Join-Path $parent $existingTarget
                                }
                                $existingTarget = Get-FullFileSystemPath $existingTarget
                                $sameTarget = [string]::Equals($existingTarget, $target, $comparison)
                                if (-not $sameTarget -and [IO.Directory]::Exists($existingTarget)) {
                                    $sameTarget = [string]::Equals(
                                        (Resolve-RootPath $existingTarget), (Resolve-RootPath $target), $comparison)
                                }
                            } catch {
                                Write-Warning "Cannot resolve reparse point target: $link. $($_.Exception.Message)"
                                exit 1
                            }
                        }
                        if ($sameTarget) {
                            "SKIP: $relative (already linked)"
                            continue
                        }
                        Write-Warning "Unexpected reparse point target: $link -> $existingTarget (expected $target)"
                        exit 1
                    }

                    Invoke-JunctionCommand 'mklink /J "%WRITELOOP_JUNCTION_LINK%" "%WRITELOOP_JUNCTION_TARGET%"' -Link $link -Target $target
                    $linked++
                    "LINKED: $relative"
                }
            )
            "OK: setup ($linked linked, $($results.Count - $linked) skipped)"
            $results
        }
        'status' {
            $junctions = @(Get-WorktreeJunctions)
            "OK: $($junctions.Count) junctions"
            $junctions | ForEach-Object { $_.FullName }
        }
        'cleanup' {
            foreach ($junction in @(Get-WorktreeJunctions)) {
                try {
                    $link = $junction.FullName
                    Assert-NoReparseAncestor ([IO.Path]::GetDirectoryName($link)) $worktreePath
                    $entry = Get-PathEntry $link
                    if ($entry -and ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                        Invoke-JunctionCommand 'rmdir "%WRITELOOP_JUNCTION_LINK%"' -Link $link
                        "REMOVED: $link"
                    }
                } catch {
                    Write-Warning $_.Exception.Message
                }
            }

            $remaining = @(Get-WorktreeJunctions)
            if ($remaining.Count) {
                "ERROR: $($remaining.Count) junctions remaining"
                $remaining | ForEach-Object { $_.FullName }
                exit 1
            }
            'OK: 0 junctions remaining'
        }
    }
} catch {
    Write-Output "ERROR: $($_.Exception.Message)"
    exit 1
}

exit 0
