FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY examples ./examples
ENV HOST=0.0.0.0
ENV PORT=4420
ENV DATA_DIR=/data
ENV PACKS_DIR=/app/examples
EXPOSE 4420
CMD ["node", "--experimental-sqlite", "src/index.ts"]
