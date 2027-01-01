# Multi-stage Dockerfile untuk Railway Singapore & Server Kantor (On-Premise)
# Menggunakan cargo-chef agar dependensi Rust ter-cache cepat antar rebuild.

FROM rust:1-bookworm AS chef
RUN apt-get update && apt-get install -y --no-install-recommends \
    pkg-config \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/* \
    && cargo install cargo-chef --locked
WORKDIR /app

FROM chef AS planner
COPY . .
RUN cargo chef prepare --recipe-path recipe.json

FROM chef AS builder
COPY --from=planner /app/recipe.json recipe.json
RUN cargo chef cook --release --recipe-path recipe.json
COPY . .
RUN cargo build --release --bin tki-api --bin tki-seed

FROM debian:bookworm-slim AS runtime
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libssl3 \
    wget \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --create-home tki \
    && mkdir -p /app/data/objects \
    && chown -R tki:tki /app

COPY --from=builder /app/target/release/tki-api /usr/local/bin/tki-api
COPY --from=builder /app/target/release/tki-seed /usr/local/bin/tki-seed

COPY certs/supabase-prod-ca.crt /app/supabase-prod-ca.crt

USER tki

ENV APP_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" >/dev/null || exit 1

CMD ["tki-api"]
