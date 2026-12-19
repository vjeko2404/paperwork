# One image: the API, the built web app, and the command-line tools that take PDFs and photos apart.

FROM node:24-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY api/Paperwork.Api.csproj ./
RUN dotnet restore
COPY api/ ./
RUN dotnet publish -c Release -o /app --no-restore

# "base" is the API without the web app; `docker build --target base` is handy for API-only work.
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS base
# poppler-utils: pdfinfo, pdftoppm, pdftotext. imagemagick: phone photos (rotation, HEIC) to JPEG;
# libheif-plugin-libde265 is the decoder iPhone HEIC photos need. The fonts are for PDFs that do
# not embed theirs.
RUN apt-get update \
    && apt-get install -y --no-install-recommends poppler-utils imagemagick libheif-plugin-libde265 \
       fonts-liberation fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=api /app ./
ENV DATA_DIR=/data \
    WEB_ROOT=/app/wwwroot \
    HOME=/tmp \
    DOTNET_gcServer=0
EXPOSE 8080
ENTRYPOINT ["dotnet", "Paperwork.Api.dll"]

FROM base AS final
COPY --from=web /web/dist ./wwwroot
