# PartyPicz album API: the reactions (loves and likes) and the album tools.
#   docker run ... partypicz-album-api                    serve the reactions API on :8000
#   docker run ... partypicz-album-api build-album        build the album from /photos into /album
#   docker run ... partypicz-album-api level-music        level /music-in into /site/music
#   docker run ... partypicz-album-api reset-reactions    delete every reaction
FROM python:3.12-alpine

ARG VERSION=dev
LABEL org.opencontainers.image.title="PartyPicz album API" \
      org.opencontainers.image.description="Reactions API and album tools for the PartyPicz album" \
      org.opencontainers.image.source="https://github.com/partypicz/partypicz" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}"

RUN apk upgrade --no-cache && apk add --no-cache ffmpeg && mkdir -p /data /album /photos /site

WORKDIR /app
COPY reactions.py build_album.py level_music.py ./
COPY --chmod=755 partypicz-album /usr/local/bin/partypicz-album

ENV DB=/data/reactions.db \
    PHOTOS_JSON=/album/photos.json \
    PORT=8000 \
    PUID= \
    PGID= \
    PYTHONDONTWRITEBYTECODE=1

EXPOSE 8000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)" || exit 1

ENTRYPOINT ["partypicz-album"]
CMD ["serve"]
