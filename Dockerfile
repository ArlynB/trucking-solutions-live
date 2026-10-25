# Compile the existing Vite/React site.
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Serve the compiled site and existing Python optimizer from one origin.
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=10000
COPY optimizer_core.py server.py ./
COPY --from=build /app/dist ./dist
EXPOSE 10000
CMD ["python", "server.py"]
