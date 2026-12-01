<#
.SYNOPSIS
    Pulls Building, Floor, Section, Desk and Room places from Microsoft Places
    (Get-PlaceV3), links every desk and room to its floor, section and building,
    and prints the result as a table.

.REQUIREMENTS
    Install-Module MicrosoftPlaces -Scope CurrentUser
    You need a Places admin role (or another role that can read places).

.EXAMPLE
    .\Get-PlacesDeskRoomReport.ps1
    .\Get-PlacesDeskRoomReport.ps1 -CsvPath .\PlacesReport.csv
    .\Get-PlacesDeskRoomReport.ps1 -BuildingName "HQ*"
#>
[CmdletBinding()]
param(
    [string]$CsvPath,
    [string]$BuildingName = '*',
    [switch]$SkipConnect
)

$ErrorActionPreference = 'Stop'

# --- Connect --------------------------------------------------------------
if (-not $SkipConnect) {
    Import-Module MicrosoftPlaces
    Connect-MicrosoftPlaces
}

# Read a property without failing when it is missing (properties differ by type)
function Get-Prop {
    param($Object, [string[]]$Names)
    foreach ($n in $Names) {
        if ($null -ne $Object -and $Object.PSObject.Properties[$n] -and
            $null -ne $Object.$n -and "$($Object.$n)" -ne '') { return $Object.$n }
    }
    return $null
}

# --- Get places by type ---------------------------------------------------
Write-Host 'Getting places from Microsoft Places...' -ForegroundColor Cyan
$buildings = @(Get-PlaceV3 -Type Building)
$floors    = @(Get-PlaceV3 -Type Floor)
$sections  = @(Get-PlaceV3 -Type Section)
$desks     = @(Get-PlaceV3 -Type Desk)
$rooms     = @(Get-PlaceV3 -Type Room)

Write-Host ("Buildings: {0}  Floors: {1}  Sections: {2}  Desks: {3}  Rooms: {4}" -f `
    $buildings.Count, $floors.Count, $sections.Count, $desks.Count, $rooms.Count)

# --- Lookup of every place by PlaceId -------------------------------------
$byId = @{}
foreach ($p in $buildings + $floors + $sections + $desks + $rooms) {
    if ($p.PlaceId) { $byId[[string]$p.PlaceId] = $p }
}

# Walk up through ParentId until a Building is found.
# Desk -> Section -> Floor -> Building (a desk or room can also sit directly on a floor)
function Resolve-Hierarchy {
    param($Place)
    $result = @{ Section = $null; Floor = $null; Building = $null }
    $current = $Place
    $guard = 0
    while ($current -and $current.ParentId -and $guard -lt 10) {
        $parent = $byId[[string]$current.ParentId]
        if (-not $parent) { break }
        switch ([string]$parent.Type) {
            'Section'  { if (-not $result.Section)  { $result.Section  = $parent } }
            'Floor'    { if (-not $result.Floor)    { $result.Floor    = $parent } }
            'Building' { $result.Building = $parent; return $result }
        }
        $current = $parent
        $guard++
    }
    return $result
}

# --- Build the report -----------------------------------------------------
$report = foreach ($place in $desks + $rooms) {
    $h = Resolve-Hierarchy -Place $place
    $b = $h.Building

    [PSCustomObject]@{
        Type             = $place.Type
        Name             = $place.DisplayName
        Email            = Get-Prop $place @('EmailAddress','PrimarySmtpAddress','Mailbox')
        Capacity         = Get-Prop $place @('Capacity')
        Section          = $h.Section.DisplayName
        Floor            = $h.Floor.DisplayName
        FloorLabel       = Get-Prop $h.Floor @('Label','SortOrder')
        Building         = $b.DisplayName
        Street           = Get-Prop $b @('Street')
        City             = Get-Prop $b @('City')
        State            = Get-Prop $b @('State')
        PostalCode       = Get-Prop $b @('PostalCode')
        Country          = Get-Prop $b @('CountryOrRegion','Country')
        PlaceId          = $place.PlaceId
        BuildingId       = $b.PlaceId
    }
}

$report = $report |
    Where-Object { ($_.Building -like $BuildingName) -or ($BuildingName -eq '*') } |
    Sort-Object Building, Floor, Section, Type, Name

# Desks and rooms that have no building in their parent chain
$orphans = @($report | Where-Object { -not $_.Building })
if ($orphans.Count) {
    Write-Warning "$($orphans.Count) desk(s)/room(s) are not linked to a building (check ParentId)."
}

# --- Output ---------------------------------------------------------------
$report |
    Format-Table Building, Floor, Section, Type, Name, Capacity, Email, City, Country -AutoSize -Wrap

# Count per building
$report | Group-Object Building | ForEach-Object {
    [PSCustomObject]@{
        Building = if ($_.Name) { $_.Name } else { '(no building)' }
        Desks    = @($_.Group | Where-Object Type -eq 'Desk').Count
        Rooms    = @($_.Group | Where-Object Type -eq 'Room').Count
    }
} | Format-Table -AutoSize

if ($CsvPath) {
    $report | Export-Csv -Path $CsvPath -NoTypeInformation -Encoding UTF8
    Write-Host "Report saved to $CsvPath" -ForegroundColor Green
}
