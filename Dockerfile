# syntax=docker/dockerfile:1
# Node 24 LTS: node:sqlite works without flags (needs >= 22.13)
FROM node:24-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

EXPOSE 8080
CMD ["npm", "start"]
