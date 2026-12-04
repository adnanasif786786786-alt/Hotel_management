# ---- Build stage: compile the Java sources ----
FROM eclipse-temurin:17-jdk AS build
WORKDIR /build
COPY src ./src
COPY lib ./lib
RUN mkdir -p bin && javac -encoding UTF-8 -cp "lib/*" -d bin src/*.java

# ---- Runtime stage: only what the app needs ----
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /build/bin ./bin
COPY lib ./lib
COPY db ./db
COPY web ./web

# Listen on all interfaces inside the container.
# The hosting platform sets PORT; database settings come from environment variables:
# DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD
ENV HOST=0.0.0.0

EXPOSE 8080
CMD ["java", "-cp", "bin:lib/*", "Main"]
