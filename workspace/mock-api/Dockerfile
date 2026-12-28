FROM node:20.11-bookworm-slim
WORKDIR /app
COPY data ./data
COPY src ./src
COPY scripts ./scripts
EXPOSE 8787 8788 8789
CMD ["node", "src/proxy-server.mjs"]
