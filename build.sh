#!/bin/bash
set -euo pipefail

source_dir="$(cd "$(dirname "$0")" && pwd)"
build_dir="$source_dir/build"
mkdir -p "$build_dir"
bundle="$build_dir/CCF 会议日历.app"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources/web" "$build_dir/Calendar.iconset"
cp "$source_dir/Info.plist" "$bundle/Contents/Info.plist"
cp "$source_dir"/web/* "$bundle/Contents/Resources/web/"
cp "$source_dir/CCFDDL-LICENSE.txt" "$bundle/Contents/Resources/"

architectures=()
for architecture in arm64 x86_64; do
    swiftc -parse-as-library -target "$architecture-apple-macosx13.0" -module-cache-path "$build_dir/modules" -O \
        "$source_dir/main.swift" -o "$build_dir/CCFCalendar-$architecture"
    architectures+=("$build_dir/CCFCalendar-$architecture")
done
lipo -create "${architectures[@]}" -output "$bundle/Contents/MacOS/CCFCalendar"
swift -module-cache-path "$build_dir/modules" "$source_dir/icon.swift" "$build_dir/Calendar.iconset"
python3 "$source_dir/make_icns.py" "$build_dir/Calendar.iconset" "$bundle/Contents/Resources/AppIcon.icns"
xattr -cr "$bundle"
codesign --force --sign - "$bundle"
codesign --verify --strict "$bundle"
