# Reserva por gRPC

## Predicción previa al cambio del contrato
Antes de probar cantidad = 3 solo en Pedidos: Inventario seguirá esperando el campo 2. Ignorará el campo 3 desconocido y cantidad tendrá su valor predeterminado 0. Espero INVALID_ARGUMENT y HTTP 400, sin descuento de stock.

## 504 y reintentos
Con Inventario recién reiniciado, envié 15 HERNANDEZ-USB con RETARDO_MS=3000. Pedidos respondió 504 a los 2 segundos, pero Inventario terminó la reserva y el stock quedó en 10. El deadline no deshace la operación: un reintento sin idempotencia podría descontar otra vez si alcanzan las existencias; en este caso, repetir 15 fallaría por stock insuficiente.

## Resultado del cambio de número
Al reiniciar Pedidos con cantidad = 3 y mantener Inventario con cantidad = 2, el pedido de 15 devolvió 400: «La cantidad debe ser un entero mayor que cero». Se cumplió la predicción: Protocol Buffers identifica los campos por su número y el servidor recibió cantidad = 0. Restauré = 2, reinicié Pedidos y la misma solicitud devolvió 201; la reserva fallida no había descontado stock.

## Evidencias
Las imágenes de capturas/ son capturas reales de Postman: 01–04 corresponden al ejercicio 2; 05–09 al ejercicio 4; 10 y 11 documentan el cambio de contrato y su restauración. El escenario 504 parte de un reinicio independiente de Inventario, con 25 unidades.
