# Reserva de stock por gRPC y readiness

Desde esta carpeta, con Docker Desktop iniciado:

```sh
docker compose up --build -d
```

Inventario escucha por HTTP en `localhost:3001` y por gRPC en `localhost:50051`. Pedidos escucha en `localhost:3000` y utiliza `Reservar` por gRPC para comprobar y descontar stock en una sola operación.
Para probar la reserva:

```sh
curl -i -X POST http://localhost:3000/pedidos -H 'Content-Type: application/json' -d '{"sku":"MOUSE-USB","cantidad":30}'
curl -i -X POST http://localhost:3000/pedidos -H 'Content-Type: application/json' -d '{"sku":"MOUSE-USB","cantidad":30}'
curl -i http://localhost:3001/stock/MOUSE-USB
curl -i http://localhost:3000/health
curl -i http://localhost:3000/health/ready
docker compose stop inventario
curl -i http://localhost:3000/health
curl -i http://localhost:3000/health/ready
```

El primer pedido devuelve 201 y el segundo 409. Quedan 10 unidades. El stock y los pedidos se guardan en memoria y se reinician al volver a arrancar cada servicio.

Si Pedidos agota su tiempo de espera, Inventario puede terminar la reserva y descontar stock de todas formas. No hay idempotencia ni compensación de reservas.

## Ejecución local (rama grpc)

Para iniciar Inventario:

```sh
cd inventario
npm ci
npm run build
npm start
```

Para iniciar Pedidos en otra terminal:

```sh
cd pedidos
npm ci
npm run build
npm start
```

`npm run dev` también está disponible en ambos servicios. Pedidos usa `INVENTARIO_GRPC=localhost:50051`, `INVENTARIO_URL=http://localhost:3001` para readiness y `TIMEOUT=2000` ms. Inventario usa `GRPC_PORT=50051` y `RETARDO_MS=1000`. Docker configura el destino gRPC como `inventario:50051` y copia los contratos en ambas imágenes.

## Reserva desde Postman

En Postman, importar `inventario/proto/inventario.proto` y conectar a `localhost:50051` sin TLS. Elegir `Inventario / Reservar`:

```json
{"sku":"MOUSE-USB","cantidad":30}
```

La respuesta contiene `sku`, `reservado` y `restante`. Los errores se traducen en Pedidos: `INVALID_ARGUMENT` → 400, `NOT_FOUND` → 404, `FAILED_PRECONDITION` → 409, `UNAVAILABLE` → 503 y `DEADLINE_EXCEEDED` → 504.

`HERNANDEZ-USB` empieza con 25 unidades. Al enviar dos pedidos HTTP de 15, el primero devuelve 201 y el segundo 409. Reiniciar Inventario antes de probar otro escenario.

Para probar el timeout, iniciar Inventario con `RETARDO_MS=3000 npm start`. Pedidos devuelve 504 a los 2 segundos. Pasados al menos 3 segundos, consultar `GET http://localhost:3001/stock/HERNANDEZ-USB` para ver si se descontó el stock.

En Docker, el escenario lento se inicia con `RETARDO_MS=3000 docker compose up -d --force-recreate inventario`; para volver al retardo normal, ejecutar `docker compose up -d --force-recreate inventario` sin esa variable.

## Pruebas

Desde la raíz, después de compilar ambos servicios:

```sh
node scripts/verificar-grpc.cjs
```

El script levanta los servicios en puertos libres y los cierra al terminar. Prueba las reservas, los errores HTTP, las peticiones simultáneas, los reportes, las métricas y el timeout.

Las capturas y el análisis están en `docs/grpc/`. Las pruebas de Docker quedaron en `docs/grpc/docker-resultados.json`.
