# Theoros: everything in one container, on one port.
#
# An existing PostgreSQL 15 data directory can be mounted as it is: the first
# start converts it to 18, see docker/ut-upgrade-db.

# Only the server program of PostgreSQL 15, to read such a directory
FROM postgres:15-alpine AS pg15
RUN mkdir -p /opt/pg15/bin /opt/pg15/lib/postgresql /opt/pg15/share /opt/pg15/deps \
 && cp /usr/local/bin/postgres /opt/pg15/bin/ \
 && cp /usr/local/lib/postgresql/*.so /opt/pg15/lib/postgresql/ \
 && rm -f /opt/pg15/lib/postgresql/llvmjit.so \
 && cp -r /usr/local/share/postgresql /opt/pg15/share/ \
 && ldd /opt/pg15/bin/postgres /opt/pg15/lib/postgresql/*.so 2>/dev/null \
    | awk '$3 ~ /^\// && $3 !~ /ld-musl/ {print $3}' | sort -u | xargs -I{} cp -L {} /opt/pg15/deps/


FROM node:26-alpine AS build
RUN apk add --no-cache bash zip imagemagick libwebp-tools openssl
WORKDIR /build

# Dependencies first, so source changes do not reinstall them
COPY server/package*.json server/
COPY dashboard/package*.json dashboard/
COPY sdk/browser/package*.json sdk/browser/
COPY docs/package*.json docs/
RUN for dir in server dashboard sdk/browser docs; do npm ci --prefix "$dir" || exit 1; done

COPY shared shared
COPY sdk sdk
RUN npm run build --prefix sdk/browser

COPY dashboard dashboard
# Project key for tracking the dashboard itself (optional)
ARG VITE_TRACKER_PROJECT_KEY
RUN VITE_API_URL=/api npm run build --prefix dashboard

COPY scripts scripts
COPY docs docs
RUN bash scripts/build-sdk-zips.sh && npm run build --prefix docs

COPY server server
RUN npm run build --prefix server && npm prune --omit=dev --prefix server

# Pre-compress text assets; the server picks the .gz when the client accepts it
RUN find dashboard/dist docs/.vitepress/dist sdk/browser/dist -type f \
      \( -name '*.js' -o -name '*.mjs' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' \) \
      -size +1k -exec gzip -k9 {} +

# Country lookup is optional: without a licence key it is disabled
ARG MAXMIND_LICENSE_KEY
RUN mkdir -p /geoip && if [ -n "$MAXMIND_LICENSE_KEY" ]; then \
      wget -q "https://download.maxmind.com/app/geoip_download?edition_id=GeoLite2-Country&license_key=${MAXMIND_LICENSE_KEY}&suffix=tar.gz" -O /tmp/geoip.tar.gz && \
      tar -xzf /tmp/geoip.tar.gz -C /tmp && \
      cp /tmp/GeoLite2-Country_*/GeoLite2-Country.mmdb /geoip/; \
    fi


FROM postgres:18-alpine

RUN apk add --no-cache libatomic libstdc++ tini \
 && addgroup -g 1001 -S app \
 && adduser -S -u 1001 -G app app \
 && mkdir -p /data/wal /data/geoip /backups \
 && chown app:app /data/wal /data/geoip

COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=pg15 /opt/pg15 /opt/pg15

WORKDIR /app
COPY --from=build /build/server/package.json ./
COPY --from=build /build/server/node_modules ./node_modules
COPY --from=build /build/server/dist ./dist
COPY --from=build /build/dashboard/dist ./public/dashboard
COPY --from=build /build/sdk/browser/dist ./public/sdk
COPY --from=build /build/docs/.vitepress/dist ./public/docs
COPY --from=build /build/docs/public/downloads ./public/downloads
COPY --from=build --chown=app:app /geoip/ /data/geoip/
COPY LICENSE ./
COPY docker/ /usr/local/bin/

ENV NODE_ENV=production \
    PGDATA=/var/lib/postgresql/data/18 \
    PORT=3000 \
    POSTGRES_USER=tracker \
    POSTGRES_DB=tracker \
    DASHBOARD_PATH=/app/public/dashboard \
    SDK_PATH=/app/public/sdk \
    DOCS_PATH=/app/public/docs \
    SDK_DOWNLOADS_PATH=/app/public/downloads \
    WAL_DIR=/data/wal \
    GEOIP_DB_PATH=/data/geoip/GeoLite2-Country.mmdb

EXPOSE 3000
VOLUME ["/var/lib/postgresql/data", "/data/wal"]
STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -q --spider "http://127.0.0.1:${PORT}/health" || exit 1

ENTRYPOINT ["tini", "--", "ut-start"]
CMD []
