#!/usr/bin/env bash
set -euo pipefail

asset_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project_dir="$(cd "$asset_dir/../../.." && pwd)"

# The generated sheet contains 4 columns and 2 rows. Keep the same crop,
# scale and transparent 4:3 canvas throughout the eight-frame cycle.
ffmpeg -hide_banner -loglevel error -y \
  -loop 1 -framerate 12.5 -i "$asset_dir/run-cycle.png" \
  -filter_complex "[0:v]crop=w=floor(iw/4):h=floor(ih/2):x='mod(n,4)*iw/4':y='floor(mod(n,8)/4)*ih/2',trim=end_frame=8,setpts=N/(12.5*TB),scale=192:192:flags=lanczos,pad=256:192:(ow-iw)/2:0:color=black@0,split[frames][colors];[colors]palettegen=reserve_transparent=1:stats_mode=full[palette];[frames][palette]paletteuse=dither=sierra2_4a:alpha_threshold=160[out]" \
  -map '[out]' -frames:v 8 -loop 0 -final_delay 8 \
  "$project_dir/images/runner-tab-female-wrc.gif"
