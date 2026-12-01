Connect-MicrosoftPlaces

# Get all places and index them by PlaceId
$places = foreach ($t in 'Building','Floor','Section','Desk','Room') { Get-PlaceV3 -Type $t }
$byId = @{}
$places | ForEach-Object { $byId[$_.PlaceId] = $_ }

# For each desk/room, walk up ParentId to find section, floor and building
$places | Where-Object { $_.Type -in 'Desk','Room' } | ForEach-Object {
    $info = @{}
    $p = $byId[$_.ParentId]
    while ($p) { $info[$p.Type] = "$($p.DisplayName) ($($p.PlaceId))"; $p = $byId[$p.ParentId] }

    [PSCustomObject]@{
        Building = $info.Building
        Floor    = $info.Floor
        Section  = $info.Section
        Type     = $_.Type
        Name     = "$($_.DisplayName) ($($_.PlaceId))"
    }
} | Sort-Object Building, Floor, Section, Type, Name | Format-Table -AutoSize
