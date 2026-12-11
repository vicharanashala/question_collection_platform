# ================================
# Stage 1: Build
# ================================
FROM node:22-alpine AS build

WORKDIR /app

COPY package.json ./
RUN npm ci

COPY . .

ARG VITE_IS_ENABLED_ANVESHAN=false
ENV VITE_IS_ENABLED_ANVESHAN=$VITE_IS_ENABLED_ANVESHAN

RUN npm run build

# ================================
# Stage 2: Production runtime
# ================================
FROM nginx:alpine AS runtime

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]