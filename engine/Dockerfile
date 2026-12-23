FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
COPY src src
RUN mvn -q -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/target/transit-engine-1.0.0.jar /app/engine.jar
EXPOSE 8080
ENV DEMO_GTFS_DIR=/data/demo/gtfs
ENV DEMO_SNAPSHOT=/data/demo/realtime-snapshot.json
ENTRYPOINT ["java", "-jar", "/app/engine.jar"]
