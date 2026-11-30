# PartyPicz album: the landing page and the photo album, served by nginx.
# Your own content is mounted over the samples:
#   /usr/share/nginx/html/site          site.json, img/, music/
#   /usr/share/nginx/html/album/photos  the built album (build-album)
FROM nginx:stable-alpine

ARG VERSION=dev
LABEL org.opencontainers.image.title="PartyPicz album" \
      org.opencontainers.image.description="Landing page, photo album and slideshow for after the event" \
      org.opencontainers.image.source="https://github.com/partypicz/partypicz" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}"

RUN apk upgrade --no-cache && apk add --no-cache jq

COPY nginx/ /opt/partypicz/nginx/
COPY html/ /usr/share/nginx/html/
# The pages are templates: 40-partypicz.sh renders them from site.json at every start.
# The samples move aside: they fill the site and album folders when those are empty.
RUN mkdir -p /opt/partypicz/templates/album /opt/partypicz/sample \
 && cp /usr/share/nginx/html/index.html /opt/partypicz/templates/index.html \
 && cp /usr/share/nginx/html/album/index.html /opt/partypicz/templates/album/index.html \
 && mv /usr/share/nginx/html/site /opt/partypicz/sample/site \
 && mv /usr/share/nginx/html/album/photos /opt/partypicz/sample/photos \
 && mkdir -p /usr/share/nginx/html/site /usr/share/nginx/html/album/photos
COPY --chmod=755 40-partypicz.sh /docker-entrypoint.d/40-partypicz.sh

# ALBUM_API: where the reactions API answers. PUBLIC_URL: the site's address,
# for the pictures in link previews (https://photos.example.com). PUID/PGID: owner
# of the sample files copied into an empty folder you mounted.
ENV ALBUM_API=album-api:8000 \
    PUBLIC_URL= \
    PUID= \
    PGID=

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
