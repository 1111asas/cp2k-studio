# Tcl variable substitution keeps the path a single argument.
set studio_path $env(CP2K_VISUAL_FILE)
unset env(CP2K_VISUAL_FILE)
set studio_type [string tolower [file extension $studio_path]]
set studio_wait [expr {[file size $studio_path] < 16777216 ? "all" : "1"}]
if {[catch {
    if {$studio_type eq ".xyz" || $studio_type eq ".extxyz"} {
        mol new $studio_path type xyz waitfor $studio_wait
    } else {
        mol new $studio_path waitfor $studio_wait
    }
    display resetview
} err]} {
    tk_messageBox -title "CP2K Studio / VMD" -icon error -message "Cannot load $studio_path\n$err"
}
unset studio_type studio_path studio_wait
