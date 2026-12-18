#!/usr/bin/env sh
# Makes every raster icon from the one drawing in frontend/public/favicon.svg:
#   build/appicon.png                     1024 px, the desktop app's icon
#   build/windows/icon.ico                16 to 256 px, the Windows exe's icon
#   frontend/public/favicon.ico           16 / 32 / 48 px, for browsers without SVG icons
#   frontend/public/apple-touch-icon.png  180 px, on the app's background (iOS has no transparency)
# Run it after changing favicon.svg, then rebuild. Needs Microsoft Edge (to draw the SVG exactly
# as a browser does), ImageMagick's `magick` and Python. Set EDGE to use another Chromium browser.
set -e
cd "$(dirname "$0")/.."
EDGE=${EDGE:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}
root=$(cygpath -m "$PWD")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
wtmp=$(cygpath -m "$tmp")

# One page with the icon at every size, drawn once and cut apart below.
# Each line: size, left, top.
places="1024 0 0
256 1040 0
128 1040 270
64 1040 410
48 1040 480
32 1040 540
24 1040 580
16 1040 610"
{
  echo '<!doctype html><style>html,body{margin:0;background:transparent}img,div{position:absolute}</style>'
  echo "$places" | while read -r size x y; do
    echo "<img src=\"file:///$root/frontend/public/favicon.svg\" width=\"$size\" height=\"$size\" style=\"left:${x}px;top:${y}px\">"
  done
  # The touch icon: the mark with a margin, on the app's background.
  echo '<div style="left:1040px;top:640px;width:180px;height:180px;background:#0b0f14">'
  echo "<img src=\"file:///$root/frontend/public/favicon.svg\" width=\"140\" height=\"140\" style=\"left:20px;top:20px\"></div>"
} > "$tmp/icons.html"

"$EDGE" --headless=new --no-first-run --hide-scrollbars --force-device-scale-factor=1 \
  --default-background-color=00000000 --user-data-dir="$wtmp/profile" --window-size=1300,1024 \
  --screenshot="$wtmp/icons.png" "file:///$wtmp/icons.html" 2>/dev/null
[ -f "$tmp/icons.png" ] || { echo "icons.sh: the browser did not write a screenshot" >&2; exit 1; }

# magick is a Windows program: give it Windows paths ($wtmp), not the shell's ($tmp).
cut() { magick "$wtmp/icons.png" -crop "$1x$1+$2+$3" +repage "PNG32:$wtmp/$1.png"; }
echo "$places" | while read -r size x y; do cut "$size" "$x" "$y"; done
magick "$wtmp/icons.png" -crop 180x180+1040+640 +repage -alpha off "$wtmp/touch.png"

# Packs the PNGs of the given sizes into an .ico as they are (compressed), which ImageMagick
# does not do: it stores every size uncompressed and the file comes out ten times larger.
ico() {
  out=$1; shift
  python - "$wtmp" "$out" "$@" <<'PY'
import struct, sys
tmp, out, sizes = sys.argv[1], sys.argv[2], [int(s) for s in sys.argv[3:]]
blobs = [open(f"{tmp}/{s}.png", "rb").read() for s in sizes]
offset = 6 + 16 * len(sizes)
head = struct.pack("<HHH", 0, 1, len(sizes))
for s, b in zip(sizes, blobs):
    head += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(b), offset)
    offset += len(b)
open(out, "wb").write(head + b"".join(blobs))
PY
}

cp "$tmp/1024.png" build/appicon.png
ico build/windows/icon.ico 16 24 32 48 64 128 256
ico frontend/public/favicon.ico 16 32 48
cp "$tmp/touch.png" frontend/public/apple-touch-icon.png
echo "icons written: build/appicon.png build/windows/icon.ico frontend/public/favicon.ico frontend/public/apple-touch-icon.png"
