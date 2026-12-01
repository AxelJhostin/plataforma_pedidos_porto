import path from "node:path";
import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";

const definicion = protoLoader.loadSync(path.join(__dirname, "../proto/inventario.proto"), {
    keepCase: true,
    defaults: true,
});
const paquete = grpc.loadPackageDefinition(definicion) as any;
const cliente = new paquete.inventario.Inventario(
    process.env.INVENTARIO_GRPC ?? "localhost:50051",
    grpc.credentials.createInsecure(),
);

export const HTTP_DE: Record<number, number> = {
    [grpc.status.INVALID_ARGUMENT]: 400,
    [grpc.status.NOT_FOUND]: 404,
    [grpc.status.FAILED_PRECONDITION]: 409,
    [grpc.status.UNAVAILABLE]: 503,
    [grpc.status.DEADLINE_EXCEEDED]: 504,
};

interface Reserva {
    sku: string;
    reservado: number;
    restante: number;
}

export function reservar(sku: string, cantidad: number, timeoutMs: number): Promise<Reserva> {
    return new Promise((resolve, reject) => {
        cliente.reservar({sku, cantidad}, {deadline: new Date(Date.now() + timeoutMs)},
            (error: grpc.ServiceError | null, respuesta: Reserva) => {
                if (error) reject(error);
                else resolve(respuesta);
            });
    });
}
