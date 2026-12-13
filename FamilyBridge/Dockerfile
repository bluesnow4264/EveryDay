FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY public ./public
COPY shared ./shared
COPY server.js circle.js billing.mjs api.mjs play.mjs ./
ENV HOST=0.0.0.0 PORT=3000 NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node","server.js"]
