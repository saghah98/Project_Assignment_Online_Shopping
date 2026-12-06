FROM nginx:alpine

# Build from the repository root: docker build -f frontend/Dockerfile -t shop-frontend .
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY frontend/public /usr/share/nginx/html
COPY product-images /usr/share/nginx/html/product-images

EXPOSE 80

