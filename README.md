# Reserva de stock por gRPC y readiness

Desde esta carpeta, con Docker Desktop iniciado:

```sh
docker compose up --build -d
```

Inventario escucha por HTTP en `localhost:3001` y por gRPC en `localhost:50051`. Pedidos escucha en `localhost:3000` y utiliza `Reservar` por gRPC para comprobar y descontar stock en una sola operación.
Para probar el caso solicitado, ejecuta los siguientes comandos en orden:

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

El primer pedido debe devolver 201, el segundo 409 y el stock debe quedar en 10. Los datos están en memoria: para reiniciarlos, ejecuta `docker compose down` y luego vuelve a iniciar los servicios. Una reserva que termina después de que Pedidos agote su tiempo de espera puede descontar stock aunque el cliente reciba un error; para un sistema real harían falta mecanismos de confirmación o idempotencia.

## Ejecución local (rama grpc)

En una terminal:

```sh
cd inventario
npm ci
npm run build
npm start
```

En otra terminal:

```sh
cd pedidos
npm ci
npm run build
npm start
```

`npm run dev` también está disponible en ambos servicios. Pedidos usa `INVENTARIO_GRPC=localhost:50051`, `INVENTARIO_URL=http://localhost:3001` para readiness y `TIMEOUT=2000` ms. Inventario usa `GRPC_PORT=50051` y `RETARDO_MS=1000`. Docker configura el destino gRPC como `inventario:50051` y copia los contratos en ambas imágenes.

## Práctica de reserva

Importar `inventario/proto/inventario.proto` en una solicitud gRPC de Postman con destino `localhost:50051`, sin TLS. Seleccionar `Inventario / Reservar` y enviar:

```json
{"sku":"MOUSE-USB","cantidad":30}
```

La respuesta contiene `sku`, `reservado` y `restante`. Los errores se traducen en Pedidos: `INVALID_ARGUMENT` → 400, `NOT_FOUND` → 404, `FAILED_PRECONDITION` → 409, `UNAVAILABLE` → 503 y `DEADLINE_EXCEEDED` → 504. Se conservan `ConsultarStock`, la reserva HTTP y todas las rutas de métricas y reportes.

El producto de la práctica es `HERNANDEZ-USB`, con 25 unidades. Reiniciar Inventario antes de cada escenario independiente. Dos pedidos HTTP de 15 unidades devuelven 201 y 409. Para el timeout, reiniciar Inventario con `RETARDO_MS=3000 npm start`: Pedidos responde 504 a los 2 segundos, pero la reserva puede terminar y descontar stock después. Esperar al menos 3 segundos y consultar `GET http://localhost:3001/stock/HERNANDEZ-USB`.

En Docker, el escenario lento se inicia con `RETARDO_MS=3000 docker compose up -d --force-recreate inventario`; para volver al retardo normal, ejecutar `docker compose up -d --force-recreate inventario` sin esa variable.

## Verificación y entrega

Desde la raíz, después de compilar ambos servicios:

```sh
node scripts/verificar-grpc.cjs
```

El script inicia instancias aisladas en puertos libres y comprueba reservas gRPC, errores HTTP, concurrencia, workers, saturación del pool, bloqueo, métricas, indisponibilidad y descuento posterior al deadline. Al finalizar cierra sus procesos. Las capturas de Postman, el análisis y el informe editable se encuentran en `docs/grpc/`. Los resultados de la comprobación de los contenedores están en `docs/grpc/docker-resultados.json`.
