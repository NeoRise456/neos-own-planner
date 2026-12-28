# The PowerSync Service with our config inside, for production (docker-compose.prod.yml).
# An exact version, never `latest`; docker-compose.yml (development) uses the same one.
FROM journeyapps/powersync-service:1.32.4
COPY powersync.yaml /config/powersync.yaml
ENV POWERSYNC_CONFIG_PATH=/config/powersync.yaml
# The API and the replication in one process.
CMD ["start", "-r", "unified"]
