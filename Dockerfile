FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV CI=true
RUN npm install --global pnpm@12.4.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
RUN pnpm install --frozen-lockfile
COPY service/src ./service/src
COPY scripts/qr-entry.mjs scripts/standby-entry.mjs ./scripts/
RUN pnpm build && pnpm prune --prod

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production SEATRELIST_CONTAINER_HOST=0.0.0.0
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY service/public ./service/public
COPY service/templates ./service/templates
COPY deployments ./deployments
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 80 8787
CMD ["node", "dist/service/src/main.js"]
