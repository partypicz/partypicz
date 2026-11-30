# PartyPicz album server: every album's photos, pages and reactions, and the album tools.
# Built from the album/ folder (it carries the pages in web/html):
#   docker build -f album/api/Dockerfile album
#   docker run ... partypicz-album-api                 serve (port 8000)
#   docker run ... partypicz-album-api help            the tools
FROM python:3.12-alpine

ARG VERSION=dev
LABEL org.opencontainers.image.title="PartyPicz album server" \
      org.opencontainers.image.description="Albums, reactions and album tools for PartyPicz" \
      org.opencontainers.image.source="https://github.com/partypicz/partypicz" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}"

RUN apk upgrade --no-cache && apk add --no-cache ffmpeg && mkdir -p /data /albums /photos /music-in

WORKDIR /app
COPY api/albums.py api/server.py api/cli.py api/level_music.py ./
# The pages (templates for every album) and the samples: the Jane & Harry album and the default songs.
COPY web/html/ /app/engine/
COPY --chmod=755 api/partypicz-album /usr/local/bin/partypicz-album

ENV ALBUMS_DIR=/albums \
    ENGINE_DIR=/app/engine \
    DB=/data/reactions.db \
    PORT=8000 \
    ALBUM_DOMAIN= \
    ALBUM_ADMIN_TOKEN= \
    PUID= \
    PGID= \
    PYTHONDONTWRITEBYTECODE=1

EXPOSE 8000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)" || exit 1

ENTRYPOINT ["partypicz-album"]
CMD ["serve"]
