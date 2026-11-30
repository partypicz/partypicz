# PartyPicz album web server: serves every album at its own address,
# https://<album>.<your domain>, from the albums folder the album server fills.
# An address that is not an album gets "No album here".
FROM nginx:stable-alpine

ARG VERSION=dev
LABEL org.opencontainers.image.title="PartyPicz album" \
      org.opencontainers.image.description="Serves PartyPicz albums, each at its own address" \
      org.opencontainers.image.source="https://github.com/partypicz/partypicz" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}"

RUN apk upgrade --no-cache && rm -f /usr/share/nginx/html/*
COPY nginx/albums.conf /etc/nginx/templates/default.conf.template
COPY no-album.html /usr/share/nginx/html/no-album.html
COPY html/favicon.svg /usr/share/nginx/html/favicon.svg

# ALBUM_API: where the album server answers. (The nginx image fills the
# template above from the environment at start.)
ENV ALBUM_API=album-api:8000 \
    NGINX_ENVSUBST_FILTER=ALBUM_API

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -q -O /dev/null http://localhost/health || exit 1
