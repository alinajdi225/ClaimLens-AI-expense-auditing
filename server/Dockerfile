# Build context: repository root (the seed script reads samples/).
FROM node:22-alpine
WORKDIR /app/server
ENV NODE_ENV=production
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/src ./src
COPY server/scripts ./scripts
COPY samples /app/samples
USER node
EXPOSE 5000
CMD ["node", "src/server.js"]
