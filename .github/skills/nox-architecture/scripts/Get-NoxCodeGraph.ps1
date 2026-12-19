[CmdletBinding()]
param(
	[string] $Root,
	[string] $OutDir,
	[string] $File,
	[string] $Type,
	[string] $Package,
	[int] $History = 6,
	[int] $CoChanged = 5,
	[int] $LogLimit = 400
)

$ErrorActionPreference = 'Stop'

if (-not $Root) {
	$Root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))
}

$Root = [System.IO.Path]::GetFullPath($Root).TrimEnd('\', '/')

if (-not $OutDir) {
	$OutDir = Join-Path $Root '.github\skills\nox-architecture\references\graph'
}

$IndexFile = Join-Path (Split-Path -Parent $OutDir) 'code-graph.md'
$SkipDirs = '\\(bin|obj|Library|Temp)\\|/(bin|obj|Library|Temp)/'

function Get-RelPath {
	param([string] $Full)

	$rel = $Full.Substring($Root.Length)

	if ($rel.StartsWith('\') -or $rel.StartsWith('/')) {
		$rel = $rel.Substring(1)
	}

	return $rel.Replace('\', '/')
}

function Get-PackageOf {
	param([string] $Rel)

	$segments = $Rel.Split('/')

	if ($segments.Length -gt 1 -and $segments[0] -eq 'Packages') {
		return $segments[1]
	}

	return ''
}

$AsmdefCache = @{}

function Get-AsmdefName {
	param([string] $Dir)

	if ($AsmdefCache.ContainsKey($Dir)) {
		return $AsmdefCache[$Dir]
	}

	$cursor = $Dir
	$name   = ''

	while ($cursor -and $cursor.Length -ge $Root.Length) {
		$asmdefs = [System.IO.Directory]::GetFiles($cursor, '*.asmdef')

		if ($asmdefs.Length -gt 0) {
			$raw = [System.IO.File]::ReadAllText($asmdefs[0])

			if ($raw -match '"name"\s*:\s*"([^"]+)"') {
				$name = $Matches[1]
			}

			break
		}

		$parent = [System.IO.Path]::GetDirectoryName($cursor)

		if ($parent -eq $cursor) {
			break
		}

		$cursor = $parent
	}

	$AsmdefCache[$Dir] = $name
	return $name
}

function Read-Text {
	param([string] $Path)

	return [System.IO.File]::ReadAllText($Path)
}

function Read-PackageHistory {
	param([string] $PackageDir, [string] $PackageName, [int] $Limit, [int] $MaxCo)

	$fileHistory = @{}
	$co          = @{}

	$lines = & git -C $PackageDir log "-n$Limit" --date=short '--pretty=format:@@@%h|%ad|%s' --name-only -- . 2>$null

	if (-not $lines) {
		return @{ History = $fileHistory; Co = $co }
	}

	$current = $null
	$files   = New-Object System.Collections.Generic.List[string]

	$flush = {
		if ($null -eq $current) {
			return
		}

		if ($files.Count -eq 0) {
			return
		}

		$unique = $files | Sort-Object -Unique

		foreach ($f in $unique) {
			if (-not $fileHistory.ContainsKey($f)) {
				$fileHistory[$f] = New-Object System.Collections.Generic.List[string]
			}

			if ($fileHistory[$f].Count -lt $History) {
				$fileHistory[$f].Add($current)
			}
		}

		if ($unique.Count -le 60) {
			foreach ($f in $unique) {
				if (-not $co.ContainsKey($f)) {
					$co[$f] = @{}
				}

				foreach ($g in $unique) {
					if ($g -eq $f) {
						continue
					}

					if ($co[$f].ContainsKey($g)) {
						$co[$f][$g] = $co[$f][$g] + 1
					}
					else {
						$co[$f][$g] = 1
					}
				}
			}
		}
	}

	foreach ($line in $lines) {
		if ($line.StartsWith('@@@')) {
			& $flush
			$current = $line.Substring(3)
			$files.Clear()
			continue
		}

		if (-not $line) {
			continue
		}

		if ($line -like '*.cs') {
			$files.Add(('Packages/' + $PackageName + '/' + $line.Replace('\', '/')))
		}
	}

	& $flush

	return @{ History = $fileHistory; Co = $co }
}

function ConvertTo-CoTop {
	param([hashtable] $Map, [int] $Max)

	if (-not $Map -or $Map.Count -eq 0) {
		return @()
	}

	return @(
		$Map.GetEnumerator() |
			Sort-Object Value -Descending |
			Select-Object -First $Max |
			ForEach-Object { $_.Key }
	)
}

function Build-Graph {
	$packagesDir = Join-Path $Root 'Packages'

	if (-not (Test-Path -LiteralPath $packagesDir -PathType Container)) {
		throw "Packages folder not found under $Root"
	}

	$packages = @(Get-ChildItem -LiteralPath $packagesDir -Directory | Where-Object { $_.Name -like 'nox.*' } | Sort-Object Name)

	$sources = New-Object System.Collections.Generic.List[object]
	$pkgFiles = @{}

	foreach ($pkg in $packages) {
		$pkgFiles[$pkg.Name] = New-Object System.Collections.Generic.List[int]

		$files = Get-ChildItem -LiteralPath $pkg.FullName -Recurse -File -Filter '*.cs' |
			Where-Object { $_.FullName -notmatch $SkipDirs } |
			Sort-Object FullName

		foreach ($f in $files) {
			$pkgFiles[$pkg.Name].Add($sources.Count)
			$sources.Add($f)
		}
	}

	$nodes = New-Object System.Collections.Generic.List[object]
	$typeDecl = @{}

	for ($i = 0; $i -lt $sources.Count; $i++) {
		$full = $sources[$i].FullName
		$rel  = Get-RelPath -Full $full
		$text = Read-Text -Path $full
		$clean = [regex]::Replace($text, '(?s)/\*.*?\*/', ' ')
		$clean = [regex]::Replace($clean, '(?m)//.*$', ' ')
		$clean = [regex]::Replace($clean, '"(?:\\.|[^"\\])*"', '""')

		$types = @(
			[regex]::Matches($clean, '\b(?:class|struct|interface|enum|record)\s+([A-Za-z_][A-Za-z0-9_]*)') |
				ForEach-Object { $_.Groups[1].Value } |
				Sort-Object -Unique
		)

		$namespaces = @(
			[regex]::Matches($clean, '\bnamespace\s+([A-Za-z_][A-Za-z0-9_\.]*)') |
				ForEach-Object { $_.Groups[1].Value } |
				Sort-Object -Unique
		)

		$usings = @(
			[regex]::Matches($clean, '(?m)^\s*using\s+(?:static\s+)?([A-Za-z_][A-Za-z0-9_\.]*)\s*;') |
				ForEach-Object { $_.Groups[1].Value } |
				Sort-Object -Unique
		)

		$tokens = @(
			[regex]::Matches($clean, '\b[A-Z][A-Za-z0-9_]{1,}\b') |
				ForEach-Object { $_.Value } |
				Sort-Object -Unique
		)

		$node = [pscustomobject]@{
			Index      = $i
			Path       = $rel
			Full       = $full
			Package    = Get-PackageOf -Rel $rel
			Assembly   = Get-AsmdefName -Dir ([System.IO.Path]::GetDirectoryName($full))
			Namespaces = $namespaces
			Types      = $types
			Usings     = $usings
			Tokens     = $tokens
			Uses       = (New-Object System.Collections.Generic.HashSet[string])
			UsedBy     = (New-Object System.Collections.Generic.HashSet[string])
		}

		foreach ($t in $types) {
			if (-not $typeDecl.ContainsKey($t)) {
				$typeDecl[$t] = New-Object System.Collections.Generic.List[int]
			}

			$typeDecl[$t].Add($i)
		}

		$nodes.Add($node)
	}

	for ($i = 0; $i -lt $nodes.Count; $i++) {
		$node = $nodes[$i]

		foreach ($token in $node.Tokens) {
			if (-not $typeDecl.ContainsKey($token)) {
				continue
			}

			$candidates = @($typeDecl[$token] | Where-Object { $_ -ne $i })

			if ($candidates.Count -eq 0) {
				continue
			}

			if ($candidates.Count -gt 1) {
				$preferred = @()

				foreach ($candidate in $candidates) {
					$other = $nodes[$candidate]

					if (@($node.Usings | Where-Object { $other.Namespaces -contains $_ }).Count -gt 0) {
						$preferred += $candidate
					}
				}

				if ($preferred.Count -eq 0) {
					$preferred = @($candidates | Where-Object { $nodes[$_].Package -eq $node.Package })
				}

				if ($preferred.Count -eq 0 -or $preferred.Count -gt 4) {
					continue
				}

				$candidates = $preferred
			}

			foreach ($candidate in $candidates) {
				$other = $nodes[$candidate]
				[void] $node.Uses.Add($other.Path)
				[void] $other.UsedBy.Add($node.Path)
			}
		}
	}

	$historyByPackage = @{}
	$coByPackage = @{}

	foreach ($pkg in $packages) {
		$result = Read-PackageHistory -PackageDir $pkg.FullName -PackageName $pkg.Name -Limit $LogLimit -MaxCo $CoChanged
		$historyByPackage[$pkg.Name] = $result.History
		$coByPackage[$pkg.Name] = $result.Co
	}

	if (-not (Test-Path -LiteralPath $OutDir -PathType Container)) {
		New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
	}

	$totalEdges = 0
	$crossEdges = 0
	$pkgStats   = @()

	foreach ($pkg in $packages) {
		$out = [ordered]@{}

		foreach ($index in $pkgFiles[$pkg.Name]) {
			$node = $nodes[$index]
			$relInPkg = $node.Path.Substring(('Packages/' + $pkg.Name + '/').Length)
			$hist = @()
			$co = @()

			if ($historyByPackage[$pkg.Name].ContainsKey($node.Path)) {
				foreach ($entry in $historyByPackage[$pkg.Name][$node.Path]) {
					$parts = $entry.Split('|', 3)

					if ($parts.Length -eq 3) {
						$hist += [ordered]@{ hash = $parts[0]; date = $parts[1]; subject = $parts[2] }
					}
				}
			}

			if ($coByPackage[$pkg.Name].ContainsKey($node.Path)) {
				$co = ConvertTo-CoTop -Map $coByPackage[$pkg.Name][$node.Path] -Max $CoChanged
			}

			$out[$node.Path] = [ordered]@{
				file       = $relInPkg
				package    = $node.Package
				assembly   = $node.Assembly
				namespaces = @($node.Namespaces)
				types      = @($node.Types)
				usings     = @($node.Usings)
				uses       = @($node.Uses | Sort-Object)
				usedBy     = @($node.UsedBy | Sort-Object)
				co         = @($co)
				history    = @($hist)
			}

			$totalEdges += $node.Uses.Count

			foreach ($target in $node.Uses) {
				if ((Get-PackageOf -Rel $target) -ne $pkg.Name) {
					$crossEdges++
				}
			}
		}

		$jsonPath = Join-Path $OutDir ($pkg.Name + '.json')
		[System.IO.File]::WriteAllText($jsonPath, ($out | ConvertTo-Json -Depth 6 -Compress))

		$md = New-Object System.Text.StringBuilder
		[void] $md.AppendLine(('# ' + $pkg.Name + ' - code graph'))
		[void] $md.AppendLine()
		[void] $md.AppendLine(('_{0} files. Query one file with `-File <path>` for edges and history._' -f $pkgFiles[$pkg.Name].Count))
		[void] $md.AppendLine()
		[void] $md.AppendLine('| file | types | uses | used by | last commit |')
		[void] $md.AppendLine('|------|-------|------|---------|-------------|')

		foreach ($index in $pkgFiles[$pkg.Name]) {
			$node = $nodes[$index]
			$relInPkg = $node.Path.Substring(('Packages/' + $pkg.Name + '/').Length).Replace('|', '\|')
			$types = @($node.Types) -join ', '
			$last = ''

			if ($historyByPackage[$pkg.Name].ContainsKey($node.Path) -and $historyByPackage[$pkg.Name][$node.Path].Count -gt 0) {
				$first = $historyByPackage[$pkg.Name][$node.Path][0].Split('|', 3)

				if ($first.Length -eq 3) {
					$last = ($first[1] + ' ' + $first[2]).Replace('|', '\|')
				}
			}

			[void] $md.AppendLine(('| {0} | {1} | {2} | {3} | {4} |' -f $relInPkg, $types, $node.Uses.Count, $node.UsedBy.Count, $last))
		}

		[System.IO.File]::WriteAllText((Join-Path $OutDir ($pkg.Name + '.md')), $md.ToString())
		$pkgStats += [pscustomobject]@{ Package = $pkg.Name; Files = $pkgFiles[$pkg.Name].Count }
	}

	$hubList = $nodes | Sort-Object { $_.UsedBy.Count } -Descending | Select-Object -First 20

	$index = New-Object System.Text.StringBuilder
	[void] $index.AppendLine('# Nox code graph')
	[void] $index.AppendLine()
	[void] $index.AppendLine(('Generated by `scripts/Get-NoxCodeGraph.ps1` from {0} `.cs` files in {1} packages ({2} file edges, {3} cross-package). Regenerate after new files or commits.' -f $nodes.Count, $packages.Count, $totalEdges, $crossEdges))
	[void] $index.AppendLine()
	[void] $index.AppendLine('Use this instead of chaining `git log` / `git show` calls when you need the surroundings or the history of a file.')
	[void] $index.AppendLine()
	[void] $index.AppendLine('## Query')
	[void] $index.AppendLine()
	[void] $index.AppendLine('```powershell')
	[void] $index.AppendLine('powershell -NoProfile -ExecutionPolicy Bypass -File .github/skills/nox-architecture/scripts/Get-NoxCodeGraph.ps1 -File Packages/nox.ui/Runtime/declarative/UiReconciler.cs')
	[void] $index.AppendLine('powershell -NoProfile -ExecutionPolicy Bypass -File .github/skills/nox-architecture/scripts/Get-NoxCodeGraph.ps1 -Type UiKeyboard')
	[void] $index.AppendLine('powershell -NoProfile -ExecutionPolicy Bypass -File .github/skills/nox-architecture/scripts/Get-NoxCodeGraph.ps1 -Package nox.terminal')
	[void] $index.AppendLine('```')
	[void] $index.AppendLine()
	[void] $index.AppendLine('## Layout')
	[void] $index.AppendLine()
	[void] $index.AppendLine('- `graph/<package>.json`: one node per file: `types`, `namespaces`, `usings`, `uses` (files whose types this file names), `usedBy`, `co` (most co-changed files in the same commits), `history` (last commits touching the file).')
	[void] $index.AppendLine('- `graph/<package>.md`: one line per file (types, edge counts, last commit).')
	[void] $index.AppendLine()
	[void] $index.AppendLine('## Most referenced files')
	[void] $index.AppendLine()
	[void] $index.AppendLine('| file | used by | types |')
	[void] $index.AppendLine('|------|---------|-------|')
	foreach ($hub in $hubList) {
		[void] $index.AppendLine(('| {0} | {1} | {2} |' -f $hub.Path, $hub.UsedBy.Count, (@($hub.Types) -join ', ')))
	}
	[void] $index.AppendLine()
	[void] $index.AppendLine('## Packages')
	[void] $index.AppendLine()
	[void] $index.AppendLine('| package | files |')
	[void] $index.AppendLine('|---------|-------|')
	foreach ($stat in $pkgStats) {
		[void] $index.AppendLine(('| {0} | {1} |' -f $stat.Package, $stat.Files))
	}

	[System.IO.File]::WriteAllText($IndexFile, $index.ToString())
	Write-Output ('wrote {0} ({1} files, {2} edges, {3} cross-package)' -f $OutDir, $nodes.Count, $totalEdges, $crossEdges)
}

function Load-GraphNodes {
	param([string] $PackageName)

	$path = Join-Path $OutDir ($PackageName + '.json')

	if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
		throw "Graph not generated: run Get-NoxCodeGraph.ps1 without -File/-Type first."
	}

	$json = [System.IO.File]::ReadAllText($path) | ConvertFrom-Json
	$list = @()

	foreach ($prop in $json.PSObject.Properties) {
		$list += $prop.Value
	}

	return $list
}

function Show-File {
	param([string] $Query)

	$query = $Query.Replace('\', '/')

	if (-not $query.StartsWith('Packages/')) {
		$candidates = @(Get-ChildItem -LiteralPath (Join-Path $Root 'Packages') -Directory | Where-Object { $_.Name -like 'nox.*' } | ForEach-Object { $_.Name } | Where-Object { $query.StartsWith($_ + '/') })

		if ($candidates.Count -gt 0) {
			$query = 'Packages/' + $query
		}
	}

	$package = Get-PackageOf -Rel $query

	if (-not $package) {
		throw "Cannot resolve package for '$Query'. Expected Packages/<package>/... or <package>/..."
	}

	$nodes = Load-GraphNodes -PackageName $package
	$node = $nodes | Where-Object { $_.file -eq $query.Substring(('Packages/' + $package + '/').Length) -or $_.file -like ('*' + $query) }

	if (-not $node) {
		$node = $nodes | Where-Object { $_.file.EndsWith($query) }
	}

	if (-not $node) {
		throw "Node not found: $Query"
	}

	Write-Output ('Packages/' + $package + '/' + $node.file)
	Write-Output ('  assembly   : ' + $node.assembly)
	Write-Output ('  namespaces : ' + (@($node.namespaces) -join ', '))
	Write-Output ('  types      : ' + (@($node.types) -join ', '))
	Write-Output ('  uses (' + @($node.uses).Count + '):')
	foreach ($u in @($node.uses)) { Write-Output ('    - ' + $u) }
	Write-Output ('  used by (' + @($node.usedBy).Count + '):')
	foreach ($u in @($node.usedBy)) { Write-Output ('    - ' + $u) }
	Write-Output ('  co-changed :')
	foreach ($u in @($node.co)) { Write-Output ('    - ' + $u) }
	Write-Output ('  history :')
	foreach ($h in @($node.history)) { Write-Output ('    - ' + $h.date + ' ' + $h.hash + ' ' + $h.subject) }
}

function Show-Type {
	param([string] $Name)

	$files = @(Get-ChildItem -LiteralPath $OutDir -File -Filter '*.json' | Sort-Object Name)

	foreach ($file in $files) {
		$json = [System.IO.File]::ReadAllText($file.FullName) | ConvertFrom-Json

		foreach ($prop in $json.PSObject.Properties) {
			$node = $prop.Value

			if (@($node.types | Where-Object { $_ -eq $Name }).Count -gt 0) {
				Write-Output ('declared in ' + $prop.Name)
				Write-Output ('  assembly : ' + $node.assembly)
				Write-Output ('  used by  : ' + (@($node.usedBy) -join ', '))

				foreach ($h in @($node.history)) { Write-Output ('  history  : ' + $h.date + ' ' + $h.hash + ' ' + $h.subject) }
			}
		}
	}
}

if ($File) {
	Show-File -Query $File
	return
}

if ($Type) {
	Show-Type -Name $Type
	return
}

if ($Package) {
	$md = Join-Path $OutDir ($Package + '.md')

	if (Test-Path -LiteralPath $md -PathType Leaf) {
		Read-Text -Path $md
		return
	}

	throw "Unknown package or graph not generated: $Package"
}

Build-Graph
