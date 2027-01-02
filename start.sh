#!/bin/bash
set -e

node server.js &
sleep 3

Xvfb :99 -screen 0 1280x720x24 -ac &
export DISPLAY=:99
sleep 2

pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink sink_name=virtual_speaker sink_properties=device.description=Virtual_Speaker
pactl set-default-sink virtual_speaker

chromium-browser --no-sandbox --disable-gpu --kiosk \
  --autoplay-policy=no-user-gesture-required \
  --window-size=1280,720 http://localhost:3000 &
sleep 5

# تجهيز روابط RTMP (يدعم قناة واحدة أو عدة قنوات مفصولة بفاصلة)
IFS=',' read -ra URLS <<< "${YOUTUBE_RTMP_URLS}"
TEE_OUTPUTS=""
for url in "${URLS[@]}"; do
  clean_url=$(echo "$url" | xargs)
  if [ -n "$clean_url" ]; then
    TEE_OUTPUTS="${TEE_OUTPUTS}[f=flv:onfail=ignore]${clean_url}|"
  fi
done
TEE_OUTPUTS="${TEE_OUTPUTS%|}"

# بث مستقر بدون لاك أو تأخير: 720p @ 30fps, 3000kbps CBR, Keyframe كل ثانيتين
timeout 21000 ffmpeg -y \
  -f x11grab -video_size 1280x720 -framerate 30 -i :99.0 \
  -f pulse -i virtual_speaker.monitor \
  -c:v libx264 -preset veryfast -tune zerolatency \
  -b:v 3000k -minrate 3000k -maxrate 3000k -bufsize 6000k \
  -pix_fmt yuv420p -g 60 -keyint_min 60 \
  -c:a aac -b:a 128k -ar 44100 \
  -f tee -map 0:v -map 1:a "${TEE_OUTPUTS}" || true