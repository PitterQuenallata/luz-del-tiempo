FROM node:22-alpine
WORKDIR /app
# ffmpeg: convertir WAV/FLAC a MP3 al subir o desde Medios (ocupan 4–10 veces menos)
RUN apk add --no-cache ffmpeg

RUN corepack enable && corepack prepare pnpm@10.18.3 --activate
COPY package.json ./
RUN pnpm install --prod --no-frozen-lockfile

COPY src ./src

ENV NODE_ENV=production
EXPOSE 4100
USER node
CMD ["node_modules/.bin/tsx", "src/index.ts"]
