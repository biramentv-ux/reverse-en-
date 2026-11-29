# syntax=docker/dockerfile:1
# Reproduce the same allowlisted / and /studio/ static build as GitHub Pages.
FROM node:22-alpine AS build
WORKDIR /source
COPY scripts/build-pages.mjs scripts/build-pages.mjs
COPY scripts/check-public-release.mjs scripts/check-public-release.mjs
COPY vercel.json vercel.json
COPY tests/pages-build.test.mjs tests/pages-build.test.mjs
COPY tests/public-release.test.mjs tests/public-release.test.mjs
COPY site/ site/
COPY apps/vector-dj/public/ apps/vector-dj/public/
RUN node --test tests/pages-build.test.mjs tests/public-release.test.mjs \
    && node scripts/build-pages.mjs \
    && test -s _site/index.html \
    && test -s _site/studio/index.html

# Runtime contains only the generated allowlisted static website, not the source tree,
# Electron, reverse-engineering tools, audio files, QA routes, or Node dependencies.
FROM nginxinc/nginx-unprivileged:stable-alpine
LABEL org.opencontainers.image.title="VECTOR DJ Studio web PWA" \
      org.opencontainers.image.description="Static DJ studio web application at /studio/"
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chown=101:101 /source/_site/ /usr/share/nginx/html/
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/studio/ || exit 1
