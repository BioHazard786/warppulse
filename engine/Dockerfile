FROM golang:1.27 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath \
    -ldflags "-s -w -X github.com/BioHazard786/warppulse/engine/internal/config.Version=${VERSION}" \
    -o /out/ ./cmd/warppulse-engine ./cmd/warppulse-agent

# No shell or curl in this image, hence the binary's own -healthcheck flag.
FROM gcr.io/distroless/static-debian12
# One image, two binaries: run the remote probe with --entrypoint /warppulse-agent.
COPY --from=build /out/warppulse-engine /out/warppulse-agent /
# Same uid as the web container so both can write the shared SQLite file.
USER 1000:1000
ENV WARPPULSE_DB_PATH=/data/warppulse.db WARPPULSE_ENGINE_PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s CMD ["/warppulse-engine", "-healthcheck"]
ENTRYPOINT ["/warppulse-engine"]
