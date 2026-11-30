FROM alpine:3.22 AS build

RUN --mount=type=bind,target=/source,readonly \
    --mount=type=tmpfs,target=/build \
    --mount=type=secret,id=teamflow_build_ca \
    if [ -f /run/secrets/teamflow_build_ca ]; then \
      cp /run/secrets/teamflow_build_ca /etc/ssl/certs/ca-certificates.crt; \
      export NODE_EXTRA_CA_CERTS=/run/secrets/teamflow_build_ca; \
    fi; \
    apk add --no-cache nodejs npm && \
    cp -r /source/. /build/ && cd /build && \
    npm ci --cache /build/npm-cache --no-audit --no-fund && \
    npm run build && mv dist /site

FROM nginx:1.28-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --chown=nginx:nginx --from=build /site /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=6 \
  CMD ["wget", "-Y", "off", "-q", "-O", "/dev/null", "http://127.0.0.1/api/v1/health"]
