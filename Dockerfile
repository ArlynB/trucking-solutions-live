# Compile Vite/React.
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Serve React and both Python optimizers from the same origin.
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=10000
COPY optimizer_core.py multi_truck_optimizer.py server.py ./
COPY --from=build /app/dist ./dist
EXPOSE 10000
CMD ["python", "server.py"]
