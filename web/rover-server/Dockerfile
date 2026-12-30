# docker build -f web/rover-server/Dockerfile -t rover-rally web
FROM node:22-slim
ENV NODE_ENV=production ROVER_DATA=/data PORT=8080
WORKDIR /app
COPY rover-server/package.json rover-server/package-lock.json rover-server/
RUN cd rover-server && npm ci --omit=dev
COPY rover-pack rover-pack
COPY rover-server rover-server
RUN mkdir /data && chown node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# Node gets the signals itself, so a stop lets running races end.
CMD ["node", "--disable-warning=ExperimentalWarning", "rover-server/server.mjs"]
