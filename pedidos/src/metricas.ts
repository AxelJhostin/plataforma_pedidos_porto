// Mide desde que entra la petición hasta que termina la respuesta.
import { Request, Response, NextFunction } from "express";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { availableParallelism } from "node:os";

const UMBRAL_LENTA_MS = Number(process.env.UMBRAL_LENTA_MS ?? 1000);
const retardoBucle = monitorEventLoopDelay({ resolution: 10 });
retardoBucle.enable();

interface Estadistica {
    peticiones: number;
    totalMs: number;
    maxMs: number;
    lentas: number;
}

const porRuta = new Map<string, Estadistica>();

export function medirLatencia(req: Request, res: Response, next: NextFunction): void {
    const inicio = performance.now();
    res.on("finish", () => {
        const ms = performance.now() - inicio;
        const clave = `${req.method} ${req.path}`;
        const estadistica = porRuta.get(clave) ?? {
            peticiones: 0,
            totalMs: 0,
            maxMs: 0,
            lentas: 0
        };

        estadistica.peticiones += 1;
        estadistica.totalMs += ms;
        estadistica.maxMs = Math.max(estadistica.maxMs, ms);
        if (ms > UMBRAL_LENTA_MS) estadistica.lentas += 1;
        porRuta.set(clave, estadistica);
    });
    next();
}

export function resumenMetricas() {
    return {
        umbralLentaMs: UMBRAL_LENTA_MS,
        bucle: {
            p50Ms: Math.round(retardoBucle.percentile(50) / 1e6),
            p99Ms: Math.round(retardoBucle.percentile(99) / 1e6),
            maxMs: Math.round(retardoBucle.max / 1e6)
        },
        nucleos: availableParallelism(),
        rutas: [...porRuta].map(([ruta, e]) => ({
            ruta,
            peticiones: e.peticiones,
            promedioMs: e.totalMs / e.peticiones,
            maxMs: e.maxMs,
            lentas: e.lentas
        }))
    };
}
