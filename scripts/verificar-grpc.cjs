// Ejecutar después de compilar ambos servicios: node scripts/verificar-grpc.cjs
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const net = require('node:net');
const path = require('node:path');
const {createRequire} = require('node:module');
const requireInventario = createRequire(path.resolve('inventario/package.json'));
const grpc = requireInventario('@grpc/grpc-js');
const loader = requireInventario('@grpc/proto-loader');
const procesos = [];
const clientes = [];
const esperar = ms => new Promise(r => setTimeout(r, ms));
async function puerto() {
    const s = net.createServer().listen(0, '127.0.0.1');
    await once(s, 'listening'); const p = s.address().port;
    await new Promise(r => s.close(r)); return p;
}
async function iniciar(servicio, env) {
    const p = spawn(process.execPath, ['dist/index.js'], {
        cwd: path.resolve(servicio), env: {...process.env, ...env}, stdio: 'pipe',
    });
    procesos.push(p);
    let salida = ''; p.stdout.on('data', b => salida += b); p.stderr.on('data', b => salida += b);
    for (let i = 0; i < 100; i++) {
        if (p.exitCode !== null) throw new Error(salida);
        try { if ((await fetch(`http://127.0.0.1:${env.PORT}/health`)).ok) return p; } catch {}
        await esperar(30);
    }
    throw new Error('No arrancó ' + servicio + ': ' + salida);
}
async function detener(p) {
    if (p.exitCode !== null || p.signalCode !== null) return;
    const fin = once(p, 'exit'); p.kill(); await fin;
}
async function main() {
    const ip = await puerto(), pp = await puerto(), gp = await puerto();
    const invEnv = {PORT: String(ip), GRPC_PORT: String(gp), RETARDO_MS: '30'};
    let inv = await iniciar('inventario', invEnv);
    const pedidosEnv = {PORT: String(pp), INVENTARIO_URL: `http://127.0.0.1:${ip}`,
        INVENTARIO_GRPC: `127.0.0.1:${gp}`, TIMEOUT: '500', MAX_TRABAJADORES: '1', MAX_COLA: '1'};
    let ped = await iniciar('pedidos', pedidosEnv);
    const api = async (ruta, body, port = pp) => {
        const r = await fetch(`http://127.0.0.1:${port}${ruta}`, body === undefined ? {} : {
            method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
        });
        return {status: r.status, body: await r.json(), retry: r.headers.get('retry-after')};
    };
    const pkg = grpc.loadPackageDefinition(loader.loadSync('inventario/proto/inventario.proto', {defaults: true}));
    const c = new pkg.inventario.Inventario(`127.0.0.1:${gp}`, grpc.credentials.createInsecure()); clientes.push(c);
    const reservar = body => new Promise((resolve, reject) => c.reservar(body, {deadline: Date.now()+3000}, (e,r) => e ? reject(e) : resolve(r)));
    for (const [body, code] of [
        [{sku:'MOUSE-USB',cantidad:0},grpc.status.INVALID_ARGUMENT],
        [{sku:'MOUSE-USB',cantidad:-1},grpc.status.INVALID_ARGUMENT],
        [{sku:'TABLET-10',cantidad:1},grpc.status.NOT_FOUND],
        [{sku:'MOUSE-USB',cantidad:999},grpc.status.FAILED_PRECONDITION],
    ]) await assert.rejects(reservar(body), e => e.code === code);
    assert.deepEqual(await reservar({sku:'MOUSE-USB',cantidad:30}), {sku:'MOUSE-USB',reservado:30,restante:10});
    console.log('OK gRPC: validaciones y descuento');
    assert.equal((await api('/health/ready')).status,200);
    assert.equal((await api('/pedidos',{sku:'HERNANDEZ-USB',cantidad:15})).status,201);
    assert.equal((await api('/pedidos',{sku:'HERNANDEZ-USB',cantidad:15})).status,409);
    assert.equal((await api('/pedidos',{sku:'TABLET-10',cantidad:1})).status,404);
    assert.equal((await api('/pedidos',{sku:'MOUSE-USB',cantidad:0})).status,400);
    const concurrentes = await Promise.all([1,2].map(() => api('/pedidos',{sku:'Laptop-14',cantidad:4})));
    assert.deepEqual(concurrentes.map(r=>r.status).sort(),[201,409]);
    assert.equal((await api('/stock/Laptop-14',undefined,ip)).body.disponible,1);
    console.log('OK HTTP: 201, 400, 404, 409 y reservas concurrentes sin sobreventa');
    for (const modo of ['worker','pool']) {
        assert.equal((await api(`/reporte/${modo}?n=100`)).body.primos,25);
        assert.equal((await api(`/reporte/${modo}?n=1`)).status,400);
    }
    const carga = await Promise.all([1,2,3].map(()=>api('/reporte/pool?n=2000000')));
    assert.deepEqual(carga.map(r=>r.status).sort(),[200,200,503]);
    assert.equal(carga.find(r=>r.status===503).retry,'1');
    const bloqueo = api('/reporte/bloqueante'); await esperar(200);
    const inicio = Date.now(); await api('/health'); assert.ok(Date.now()-inicio>2000); await bloqueo;
    assert.ok((await api('/metricas')).body.bucle.maxMs>2000);
    assert.equal((await api('/stock/Teclado-ES/reservar',{cantidad:1},ip)).status,200);
    console.log('OK prácticas previas: HTTP, worker, pool, rechazo, bloqueo y métricas');
    await detener(inv);
    assert.equal((await api('/health')).status,200);
    assert.equal((await api('/health/ready')).status,503);
    assert.equal((await api('/pedidos',{sku:'HERNANDEZ-USB',cantidad:1})).status,503);
    console.log('OK Inventario detenido: liveness 200, readiness y pedido 503');
    inv = await iniciar('inventario',{...invEnv,RETARDO_MS:'1000'});
    await detener(ped); ped = await iniciar('pedidos',pedidosEnv);
    assert.equal((await api('/pedidos',{sku:'HERNANDEZ-USB',cantidad:15})).status,504);
    await esperar(1100);
    assert.equal((await api('/stock/HERNANDEZ-USB',undefined,ip)).body.disponible,10);
    assert.equal((await api('/pedidos')).body.length,0);
    console.log('OK deadline: 504, descuento tardío y ningún pedido registrado');
    const contrato = require('node:fs').readFileSync('pedidos/proto/inventario.proto','utf8');
    assert.equal(contrato,require('node:fs').readFileSync('inventario/proto/inventario.proto','utf8'));
    assert.match(contrato,/int32 cantidad = 2;/);
    console.log('OK contratos idénticos, cantidad = 2');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
    clientes.forEach(c=>c.close());
    for (const p of procesos.reverse()) await detener(p);
});
