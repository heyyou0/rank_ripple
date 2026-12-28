FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json server.mjs backend.mjs group_core.cjs city_core.cjs edition.json preview.html ./
RUN mkdir -p /app/data && chown node:node /app/data
USER node
ENV PORT=8000 DATA_DIR=/app/data
EXPOSE 8000
CMD ["node","server.mjs"]
