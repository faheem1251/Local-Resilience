# ---------------------------------------------------
# STAGE 1: Builder
# ---------------------------------------------------
FROM node:24-alpine AS builder

WORKDIR /app

# Copy package manifests first (optimizes Docker layer caching)
COPY package*.json ./

# Install all dependencies (including devDependencies like typescript)
RUN npm ci

# Copy tsconfig and source code
COPY tsconfig.json ./
COPY src ./src

# Compile TypeScript into JavaScript (outputs to /app/dist)
RUN npm run build

# ---------------------------------------------------
# STAGE 2: Runner (Production)
# ---------------------------------------------------
FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

# Install production dependencies only
COPY package*.json ./
RUN npm ci --only=production

# Copy compiled JavaScript output from Stage 1
COPY --from=builder /app/dist ./dist

# Expose port 3000
EXPOSE 3000

# Use a non-root user for security
USER node

# Start application
CMD ["node", "dist/index.js"]