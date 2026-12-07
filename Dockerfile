FROM node:22-alpine

# ffmpeg levert ffprobe (technische gegevens) en ffmpeg (afbeeldingen uit video)
RUN apk add --no-cache ffmpeg tini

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
