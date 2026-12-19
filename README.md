# Core Memory
A web-based application for keeping track of and visualizing the user's important memories, stages in life and progress.


## Run with Docker

```
docker compose up
```

Then open http://localhost:8080. Add `-d` to run it in the background, and `--build` after changing the code.

- **Port:** set `CORE_MEMORY_PORT` to use something other than 8080. The app has no login, so it is only reachable from your own computer.
- **Data:** the database, pictures and backups live in the `core-memory_data` Docker volume. `docker compose down` keeps them; `docker compose down -v` **deletes** them.
- **Existing data:** on the very first start, `Backend-Core-Memory/var/data_dev.db` and `public/uploads` are copied in if they exist. After that the two copies are independent.
- **Copy the data out:** `docker compose cp app:/data ./core-memory-data`
