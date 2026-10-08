FROM node:22-bookworm-slim AS frontend-build

WORKDIR /app
COPY package.json ./package.json
COPY frontend/package.json frontend/package-lock.json ./frontend/
RUN npm ci --prefix frontend
COPY frontend ./frontend
RUN npm run build --prefix frontend -- --configLoader runner

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=5001 \
    RECEIPT_STORAGE_PATH=/app/backend/uploads/receipts
WORKDIR /app

COPY package.json ./package.json
COPY backend/package.json backend/package-lock.json ./backend/
RUN npm ci --omit=dev --prefix backend
COPY backend/src ./backend/src
COPY backend/scripts ./backend/scripts
COPY --from=frontend-build /app/frontend/dist ./frontend/dist
RUN mkdir -p /app/backend/uploads/receipts /app/backend/uploads/csv-imports \
    && chown -R node:node /app/backend/uploads

USER node
EXPOSE 5001
CMD ["node", "backend/src/server.js"]
