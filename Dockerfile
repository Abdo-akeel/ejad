# نسخة Chrome الخفيفة لتوليد PDF. عند تحديث puppeteer-core خذ الرقم من PUPPETEER_REVISIONS
FROM ubuntu:24.04 AS chrome
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip
RUN curl -fsSLo /c.zip https://storage.googleapis.com/chrome-for-testing-public/160.0.8195.19/linux64/chrome-headless-shell-linux64.zip && unzip -q /c.zip -d / && mv /chrome-headless-shell-linux64 /opt/chrome

FROM node:22-bookworm-slim AS build
WORKDIR /app
# محرك الترحيل يُنزَّل هنا ليناسب صورة التشغيل، فلا يحتاج إنترنت عند البدء
ENV PRISMA_CLI_BINARY_TARGETS=debian-openssl-3.0.x
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund && rm -rf .next/cache

FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl fontconfig libnss3 libdbus-1-3 libexpat1 libgbm1 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libasound2t64 libatk1.0-0t64 libatk-bridge2.0-0t64 libatspi2.0-0t64 && rm -rf /var/lib/apt/lists/* && useradd --create-home ejad
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=chrome /opt/chrome /opt/chrome
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 CHROME_PATH=/opt/chrome/chrome-headless-shell PDF_NO_SANDBOX=1
COPY --from=build --chown=ejad:ejad /app ./
USER ejad
EXPOSE 3000
CMD ["node", "scripts/hosted.mjs"]
