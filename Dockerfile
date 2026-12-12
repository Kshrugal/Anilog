# Build stage
FROM node:20-slim AS build

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install the exact dependency tree from package-lock.json
RUN npm ci

# Copy source code
COPY . .

# Set build-time arguments for Vite
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_STORAGE_BUCKET
ARG VITE_FIREBASE_MESSAGING_SENDER_ID
ARG VITE_FIREBASE_APP_ID
ARG VITE_FIREBASE_MEASUREMENT_ID

# Build the application
RUN npm run build && node server/build-config.mjs

# Production stage
FROM node:20-slim

WORKDIR /app

# Install runtime dependencies for the static app and Steam endpoints
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/server ./server

# Copy built files from build stage
COPY --from=build /app/dist ./dist

# Expose port (Cloud Run sets this automatically, but good for local)
ENV PORT=8080
EXPOSE 8080

# Start the application
CMD ["node", "server/index.mjs"]
