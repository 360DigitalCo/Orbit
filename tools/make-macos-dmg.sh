#!/usr/bin/env bash
# Builds Orbit.app and Orbit.dmg from the compiled program file(s).
#
#   tools/make-macos-dmg.sh <version> <out-dir> <orbit-binary> [<second-binary>]
#
# Give one binary for a single-architecture build, or two (Apple silicon and Intel) to get one
# universal Orbit.dmg that runs on both. Runs on a Mac (needs sips, iconutil, lipo, codesign and
# hdiutil). Without them (for example when testing the layout on another system) the icon, the
# merge, the signature and the disk image are skipped, and only Orbit.app is written.
set -euo pipefail

VERSION="${1:?version}"; OUT="${2:?output folder}"; BIN1="${3:?program file}"; BIN2="${4:-}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
APP="$OUT/Orbit.app"
have() { command -v "$1" >/dev/null 2>&1; }

rm -rf "$APP" "$OUT/dmgroot" "$OUT/Orbit.dmg"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

# 1. The program: both architectures in one file when two are given.
if [ -n "$BIN2" ] && have lipo; then
  lipo -create -output "$APP/Contents/MacOS/orbit" "$BIN1" "$BIN2"
else
  cp "$BIN1" "$APP/Contents/MacOS/orbit"
fi
chmod +x "$APP/Contents/MacOS/orbit"
# lipo and copying both invalidate the signature Apple silicon requires; sign the program file
# with an ad-hoc identity. The bundle itself is left unsigned on purpose: Orbit updates itself by
# replacing this one file, which would break a signature on the whole bundle.
if have codesign; then codesign --force -s - "$APP/Contents/MacOS/orbit"; fi

# 2. The icon, from assets/orbit.png (512 px).
if have sips && have iconutil; then
  SET="$OUT/orbit.iconset"; rm -rf "$SET"; mkdir -p "$SET"
  for s in 16 32 64 128 256 512; do sips -z "$s" "$s" "$HERE/assets/orbit.png" --out "$SET/s$s.png" >/dev/null; done
  cp "$SET/s16.png"  "$SET/icon_16x16.png";      cp "$SET/s32.png"  "$SET/icon_16x16@2x.png"
  cp "$SET/s32.png"  "$SET/icon_32x32.png";      cp "$SET/s64.png"  "$SET/icon_32x32@2x.png"
  cp "$SET/s128.png" "$SET/icon_128x128.png";    cp "$SET/s256.png" "$SET/icon_128x128@2x.png"
  cp "$SET/s256.png" "$SET/icon_256x256.png";    cp "$SET/s512.png" "$SET/icon_256x256@2x.png"
  cp "$SET/s512.png" "$SET/icon_512x512.png"
  rm -f "$SET"/s*.png
  iconutil -c icns "$SET" -o "$APP/Contents/Resources/orbit.icns"
  rm -rf "$SET"
else
  echo "sips/iconutil not found: Orbit.app has no icon." >&2
fi

# 3. Info.plist. The camera, microphone and location texts are required: without them macOS
# ends the program the first time a web page asks for one of those.
MINOS="11.0"; [ -n "$BIN2" ] && MINOS="10.12"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleExecutable</key><string>orbit</string>
  <key>CFBundleIconFile</key><string>orbit</string>
  <key>CFBundleIdentifier</key><string>app.orbit.Orbit</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>CFBundleName</key><string>Orbit</string>
  <key>CFBundleDisplayName</key><string>Orbit</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION}</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>LSMinimumSystemVersion</key><string>${MINOS}</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key><true/>
  <key>NSCameraUsageDescription</key><string>Websites you visit in Orbit can ask to use your camera. Orbit asks you first.</string>
  <key>NSMicrophoneUsageDescription</key><string>Websites you visit in Orbit can ask to use your microphone. Orbit asks you first.</string>
  <key>NSLocationWhenInUseUsageDescription</key><string>Websites you visit in Orbit can ask for your location. Orbit asks you first.</string>
</dict>
</plist>
PLIST
printf 'APPL????' > "$APP/Contents/PkgInfo"

# 4. The disk image: Orbit.app and a shortcut to Applications to drag it onto.
if have hdiutil; then
  mkdir -p "$OUT/dmgroot"
  cp -R "$APP" "$OUT/dmgroot/Orbit.app"
  ln -s /Applications "$OUT/dmgroot/Applications"
  hdiutil create -volname "Orbit" -srcfolder "$OUT/dmgroot" -ov -format UDZO "$OUT/Orbit.dmg"
  rm -rf "$OUT/dmgroot"
  echo "Wrote $OUT/Orbit.dmg"
else
  echo "hdiutil not found: wrote $APP only." >&2
fi
