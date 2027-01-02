#!/bin/bash
set -e

node server.js &
sleep 3

Xvfb :99 -screen 0 1280x720x24 -ac &
export DISPLAY=:99

for i in $(seq 1 15); do
  if [ -e /tmp/.X11-unix/X99 ]; then
    break
  fi
  sleep 1
done

pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink sink_name=virtual_speaker sink_properties=device.description=Virtual_Speaker
pactl set-default-sink virtual_speaker
export PULSE_SINK=virtual_speaker

chromium-browser --no-sandbox --kiosk \
  --disable-features=TranslateUI --no-first-run --no-default-browser-check \
  --autoplay-policy=no-user-gesture-required \
  --window-size=1280,720 http://localhost:3000 &
sleep 5

IFS=',' read -ra URLS <<< "${YOUTUBE_RTMP_URLS}"
TEE_OUTPUTS=""
for url in "${URLS[@]}"; do
  clean_url=$(echo "$url" | xargs)
  if [ -n "$clean_url" ]; then
    TEE_OUTPUTS="${TEE_OUTPUTS}[f=flv:onfail=ignore]${clean_url}|"
  fi
done
TEE_OUTPUTS="${TEE_OUTPUTS%|}"

timeout 21000 ffmpeg -y \
  -f x11grab -draw_mouse 0 -video_size 1280x720 -framerate 30 -i :99.0 \
  -f pulse -i virtual_speaker.monitor \
  -stream_loop -1 -i bg_music.mp3 \
  -filter_complex "[2:a]volume=0.25[bg];[1:a][bg]amix=inputs=2:duration=first[aout]" \
  -map 0:v -map "[aout]" \
  -c:v libx264 -preset ultrafast -tune zerolatency -profile:v main \
  -r 30 -g 60 -keyint_min 60 -sc_threshold 0 \
  -b:v 3000k -minrate 3000k -maxrate 3000k -bufsize 6000k \
  -pix_fmt yuv420p \
  -c:a aac -b:a 128k -ar 44100 -ac 2 \
  -f tee "${TEE_OUTPUTS}" || true