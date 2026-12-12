FROM node:22-alpine

# ffmpeg levert ffprobe (technische gegevens) en ffmpeg (afbeeldingen uit video, omzetten voor de browser)
# font-dejavu is het lettertype voor de titel op de bibliotheekafbeeldingen
# mesa-va-gallium en libva zijn voor GPU-versnelling (VAAPI) op AMD en Intel
# mesa-vulkan-ati is het Vulkan-stuurprogramma voor AMD (voor HDR omzetten op de GPU met libplacebo)
RUN apk add --no-cache ffmpeg tini libva mesa-va-gallium mesa-dri-gallium mesa-vulkan-ati font-dejavu

# Standaard OCI-label: hieruit lezen updaters (zoals Cockpit) het versienummer
ARG VERSION=
LABEL org.opencontainers.image.version=$VERSION \
      org.opencontainers.image.source=https://github.com/jobberns82/cue

WORKDIR /app
COPY package.json ./
COPY src ./src

ENV NODE_ENV=production \
    PORT=8096 \
    DATA_DIR=/data

VOLUME ["/data"]
EXPOSE 8096

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:8096/System/Info/Public >/dev/null || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
